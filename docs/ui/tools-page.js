// The phone page's Tools page, over the board and the keys: a search, the pins with Edit and Presets, and the tools it is given in groups
// that fold, where a Shape set has one tile. While pins are edited a tap on a tool pins or unpins it; at any other time it picks the tool.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, undoBar, icon16, CROSS_PATH } = window.uiKit
  const { templates } = window.phoneRows
  const { toolKey, findTool, leavesOf, leafNamed, placeTool, searchTools } = window.toolGuide
  const { PLACES } = window.modeColumn
  const { openPresets, presetButtons } = window.presetSheet
  const { searchPresets } = window.presetList
  const { pictureKeeper, groupPicture, toolName, penpaName, wrapping, wrappingName, shapeSetsOf } = window.toolPictures
  const { LitElement, html, nothing, repeat } = window.lit

  // The tools whose pictures a folded group's row shows.
  const PREVIEWS = 4

  // Plain words for what the line and edge tools draw, which their names lack.
  const LINE_WORDS = ['loop', 'cross']
  const wordsOf = (tool) => (['lines', 'edges'].includes(placeTool(tool).group) ? LINE_WORDS : [])

  const svg = (inner) => `<svg viewBox="0 0 16 16" aria-hidden="true">${inner}</svg>`
  const CLEAR_ICON = icon16(CROSS_PATH)
  const UP_ICON = svg('<path d="M3.5 10L8 5.5l4.5 4.5"/>')
  const DOWN_ICON = svg('<path d="M3.5 6L8 10.5 12.5 6"/>')
  const UNPIN_ICON = svg('<circle cx="8" cy="8" r="6.5"/><path d="M5 8h6"/>')

  const isInUse = (tool) => toolKey(tool) === toolKey(engine.getTool())
  const textKey = (text, onPress) => html`<button type="button" class="ph-text" @click=${onPress}>${text}</button>`
  const nameSpan = (text) => html`<span class="ph-tool-name">${text}</span>`
  const heading = (text) => html`<h2 class="ph-sheet-heading">${text}</h2>`
  const note = (text) => html`<p class="ph-tools-note">${text}</p>`

  class PhoneTools extends LitElement {
    static properties = { query: { state: true }, isEditing: { state: true }, isShown: { state: true } }

    constructor () {
      super()
      this.query = ''
      this.isEditing = false
      this.isShown = false
      this.hasOpened = false
      // The folds that are open, and those that have been, whose contents have their pictures.
      this.expanded = new Set()
      this.seen = new Set()
      // Each place a tool stands in keeps its own picture.
      this.pictures = pictureKeeper()
      this.offer = undoBar()
    }

    createRenderRoot () { return this }

    // Before it is on the page. `groups` is a `toolTree`. `onPick` is called with the tool picked.
    setUp (groups, pins, onPick) {
      const leaves = groups.flatMap(leavesOf).map((leaf) => leafNamed(leaf, toolName(leaf.tool), penpaName(leaf.tool), wordsOf(leaf.tool)))
      const tools = leaves.map(({ tool }) => tool)
      const { sets, setOf } = shapeSetsOf(tools)
      Object.assign(this, { leaves, tools, pins, onPick, sets, setOf })
      this.presetButton = presetButtons(pins, tools, this.offer.show, () => this.leaveSearch())

      // A group of several parts and nothing else is too long to open at once, so its parts fold too.
      const hasParts = ({ children }) => children.length > 1 && children.every(({ tool }) => !tool)
      let folds = 0
      const fold = (group, isPart) => {
        const tiled = [...new Set(leavesOf(group).map(({ tool }) => setOf(tool)?.first ?? tool))]
        const parts = !isPart && hasParts(group) ? group.children.map((part) => fold(part, true)) : null
        return { id: folds++, group, isPart, tiled, parts }
      }
      this.folds = groups.map((group) => fold(group, false))

      // By Shape set, the size or colour used last, which its tile picks.
      this.lastUsed = new Map()
      this.noteUsed()
      engine.on('change', () => this.noteUsed())
      pins.onChange(() => this.requestUpdate())
      engine.ignoreChangesIn(this)
    }

    noteUsed () {
      this.sets.forEach((set) => {
        const used = set.variants.find(({ tool }) => isInUse(tool))
        if (used) {
          this.lastUsed.set(set, used.tool)
        }
      })
    }

    pictureAt (place, tool) { return this.pictures(tool, `${place}:${toolKey(tool)}`) }

    offerUnpinned (tool) {
      return (undo) => this.offer.show(`Unpinned ${toolName(tool)}.`, `Undo unpin of ${toolName(tool)}`, undo)
    }

    press (tool) {
      if (this.isEditing) {
        this.pins.toggle(tool, this.offerUnpinned(tool))
      } else {
        this.onPick(tool)
      }
    }

    // `alike` are the tools any of which, in use, presses the button.
    toolButton (tool, children, spoken, alike = [tool]) {
      const isPressed = this.isEditing ? this.pins.has(tool) : alike.some(isInUse)
      return html`<button type="button" class="ph-tool" aria-pressed=${String(isPressed)} aria-label=${this.isEditing ? `Pin ${toolName(tool)}` : spoken} @click=${() => this.press(tool)}>${children}<svg viewBox="0 0 16 16" aria-hidden="true" class="ph-tool-pin"><path d="M5.5 1.5h5l-.8 4.2 2.3 2.8H4l2.3-2.8z"/><path d="M8 8.5v6"/></svg></button>`
    }

    tile (tool, picture) {
      return this.toolButton(tool, [picture, nameSpan(wrappingName(tool))], toolName(tool))
    }

    setTile (set, picture) {
      const tool = this.lastUsed.get(set) ?? set.first
      const name = this.isEditing ? wrappingName(tool) : wrapping(set.name)
      return this.toolButton(tool, [picture, nameSpan(name)], set.name, set.variants.map((variant) => variant.tool))
    }

    grid (fold) {
      // Pictures are drawn when they are first seen: all of them at once would hold up the page's first opening.
      const isSeen = this.seen.has(fold)
      return html`<div class="ph-tool-grid">${repeat(fold.tiled, toolKey, (tool) => {
        const picture = isSeen ? this.pictureAt(`tile ${fold.id}`, tool) : html`<span></span>`
        const set = this.setOf(tool)
        return set ? this.setTile(set, picture) : this.tile(tool, picture)
      })}</div>`
    }

    toggleFold (fold) {
      this.seen.add(fold)
      if (!this.expanded.delete(fold)) {
        this.expanded.add(fold)
      }
      this.requestUpdate()
    }

    // `isDrawn` says its row has its previews.
    foldOf (fold, isDrawn) {
      const { group, isPart, parts, tiled } = fold
      const isOpen = this.expanded.has(fold)
      const previews = isDrawn ? tiled.slice(0, PREVIEWS).map((tool) => this.pictureAt(`preview ${fold.id}`, tool)) : nothing
      // groupPicture too makes a node.
      if (!isPart) {
        fold.picture ??= groupPicture(group)
      }
      const contents = parts ? parts.map((part) => this.foldOf(part, this.seen.has(fold))) : this.grid(fold)
      return html`<div class=${isPart ? 'ph-fold is-part' : 'ph-fold'} role="group" aria-label=${group.label}><button type="button" class="ph-fold-row" aria-expanded=${String(isOpen)} @click=${() => this.toggleFold(fold)}>${isPart ? nothing : fold.picture}<span class="ph-fold-name">${group.label}</span><span class="ph-fold-previews" aria-hidden="true">${previews}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5"/></svg></button><div class="ph-fold-inside" ?hidden=${!isOpen}>${contents}</div></div>`
    }

    step (e, tool, by) {
      const button = e.currentTarget
      this.pins.move(tool, this.pins.at(this.pins.indexOf(tool) + by), by < 0)
      // Its row has moved, which takes the focus from it.
      this.performUpdate()
      button.focus()
    }

    editRow (tool, at, count) {
      const name = toolName(tool)
      const step = (icon, by, word, isOff) => templates.iconKey(icon, `Move ${name} ${word}`, (e) => this.step(e, tool, by), { isDisabled: isOff })
      const unpin = templates.iconKey(UNPIN_ICON, `Unpin ${name}`, () => this.pins.remove(tool, this.offerUnpinned(tool)))
      return html`<div class="ph-pin-row" role="listitem">${this.pictureAt('row', tool)}${nameSpan(name)}${step(UP_ICON, -1, 'up', at === 0)}${step(DOWN_ICON, 1, 'down', at === count - 1)}${unpin}</div>`
    }

    editList (list) {
      const items = list.map((tool, at) => ({ key: toolKey(tool), row: this.editRow(tool, at, list.length) }))
      if (items.length > PLACES) {
        items.splice(PLACES, 0, { key: 'note', row: note('Not beside the keys:') })
      }
      return html`<div role="list" aria-label="Pinned, in order">${repeat(items, ({ key }) => key, ({ row }) => row)}</div>`
    }

    pinned () {
      // Not before the first opening, so no picture is drawn at the page's.
      if (!this.hasOpened) {
        return nothing
      }
      const list = this.pins.snapshot().map((pin) => findTool(this.tools, pin))
      const empty = list.length ? nothing : note('Nothing is pinned.')
      return this.isEditing
        ? [empty, this.editList(list), note('Tap a tool below to pin or unpin it.')]
        : [empty, html`<div class="ph-tool-grid">${repeat(list, toolKey, (tool) => this.tile(tool, this.pictureAt('pin', tool)))}</div>`]
    }

    // Beside a tool's name is the Penpa+ name that the search matched, where its own does not hold the words.
    resultOf ([{ tool }, { oldName }]) {
      const more = oldName ? html`<span class="ph-tool-more">Penpa+: ${oldName}</span>` : nothing
      return this.toolButton(tool, [this.pictureAt('found', tool), nameSpan(toolName(tool)), more], toolName(tool))
    }

    showPresets () {
      openPresets(this.pins, this.offer.show)
    }

    setEditing (to) {
      this.isEditing = to
      this.performUpdate()
    }

    search (text) {
      this.query = text
      this.performUpdate()
    }

    scrollToTop () {
      this.querySelector('.ph-tools-body').scrollTop = 0
    }

    clearSearch () {
      this.search('')
      this.querySelector('input').focus()
    }

    // Off the search, so the pins it brought are seen.
    leaveSearch () {
      this.search('')
      this.scrollToTop()
    }

    onSearchInput (e) {
      this.search(e.target.value)
      this.scrollToTop()
    }

    // Puts the phone's keyboard away, off the tools found.
    onSearchKey (e) {
      if (e.key === 'Enter' && !e.isComposing) {
        e.target.blur()
      }
    }

    // The groups stay as they were left.
    open () {
      this.query = ''
      this.isEditing = false
      this.hasOpened = true
      this.isShown = true
      this.performUpdate()
      this.scrollToTop()
    }

    close () {
      this.isShown = false
      this.performUpdate()
      this.offer.clear()
    }

    searchBox (clear) {
      return html`<div class="ph-tools-search"><input type="text" class="ph-field" aria-label="Search tools" placeholder="Search tools" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" .value=${this.query} @input=${this.onSearchInput} @keydown=${this.onSearchKey}>${clear}</div>`
    }

    pinnedSection (isSearching) {
      const edit = textKey(this.isEditing ? 'Done' : 'Edit', () => this.setEditing(!this.isEditing))
      return html`<section aria-label="Pinned" ?hidden=${isSearching}><div class="ph-tools-head"><h2>Pinned</h2>${textKey('Presets', () => this.showPresets())}${edit}</div><div>${this.pinned()}</div></section>`
    }

    matchingPresets (presets) {
      const rows = repeat(presets, ({ key }) => key, (preset) => html`<div class="ph-preset-row">${this.presetButton(preset)}</div>`)
      return html`<section aria-label="Matching presets" ?hidden=${presets.length === 0}>${presets.length ? heading('Presets') : nothing}${rows}</section>`
    }

    foundTools (results, isSearching, hasPresets) {
      const rows = repeat(results, ([{ tool }]) => toolKey(tool), (result) => this.resultOf(result))
      return html`<section class="ph-found" aria-label="Found" ?hidden=${!isSearching}>${hasPresets && results.length ? heading('Tools') : nothing}${rows}</section>`
    }

    render () {
      const { query } = this
      const found = searchTools(this.leaves, query)
      const isSearching = found !== null
      const results = isSearching ? [...found].sort(([, a], [, b]) => a.score - b.score) : []
      const presets = searchPresets(query)
      const hasNone = isSearching && found.size === 0 && presets.length === 0
      const clear = query === '' ? nothing : templates.iconKey(CLEAR_ICON, 'Clear the search', () => this.clearSearch())
      return html`<section class=${this.isEditing ? 'ph-tools is-editing' : 'ph-tools'} aria-label="Tools" ?hidden=${!this.isShown}>${this.searchBox(clear)}<div class="ph-tools-body">${this.pinnedSection(isSearching)}<div class="ph-folds" ?hidden=${isSearching}>${this.folds.map((fold) => this.foldOf(fold, this.hasOpened))}</div><p class="ph-tools-note" role="status">${hasNone ? 'No tool or preset matches.' : nothing}</p>${this.matchingPresets(presets)}${this.foundTools(results, isSearching, presets.length > 0)}</div><div class="ph-offer">${this.offer.node}</div></section>`
    }
  }
  customElements.define('ph-tools', PhoneTools)

  // The page is its `node`, put on the page by the caller.
  function createToolsPage (groups, pins, onPick) {
    const node = el('ph-tools')
    node.setUp(groups, pins, onPick)
    return node
  }

  window.toolsPage = { createToolsPage }
})()
