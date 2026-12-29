// The phone page's Tools page, over the board and the keys: a search, the pins with Edit and Presets, and the tools it is given in groups
// that fold, where a Shape set has one tile. While pins are edited a tap on a tool pins or unpins it; at any other time it picks the tool.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, undoBar, icon16, CROSS_PATH } = window.uiKit
  const { iconKey } = window.phoneRows
  const { toolKey, findTool, leavesOf, leafNamed, placeTool, searchTools } = window.toolGuide
  const { PLACES } = window.modeColumn
  const { openPresets, presetButton } = window.presetSheet
  const { searchPresets } = window.presetList
  const { toolPicture, groupPicture, toolName, penpaName, wrapping, wrappingName, shapeSetsOf } = window.toolPictures

  // The tools whose pictures a folded group's row shows.
  const PREVIEWS = 4

  // Plain words for what the line and edge tools draw, which their names lack.
  const LINE_WORDS = ['loop', 'cross']
  const wordsOf = (tool) => (['lines', 'edges'].includes(placeTool(tool).group) ? LINE_WORDS : [])

  const svg = (inner, attrs = '') => `<svg viewBox="0 0 16 16" aria-hidden="true" ${attrs}>${inner}</svg>`
  const FOLD_ICON = svg('<path d="M6 3.5l4.5 4.5L6 12.5"/>')
  const PIN_ICON = svg('<path d="M5.5 1.5h5l-.8 4.2 2.3 2.8H4l2.3-2.8z"/><path d="M8 8.5v6"/>', 'class="ph-tool-pin"')
  const CLEAR_ICON = icon16(CROSS_PATH)
  const UP_ICON = svg('<path d="M3.5 10L8 5.5l4.5 4.5"/>')
  const DOWN_ICON = svg('<path d="M3.5 6L8 10.5 12.5 6"/>')
  const UNPIN_ICON = svg('<circle cx="8" cy="8" r="6.5"/><path d="M5 8h6"/>')

  function textKey (text, onPress) {
    const button = el('button', { type: 'button', class: 'ph-text' }, [text])
    button.addEventListener('click', onPress)
    return button
  }

  // `groups` is a `toolTree`. `onPick` is called with the tool picked.
  function createToolsPage (groups, pins, onPick) {
    const leaves = groups.flatMap(leavesOf).map((leaf) => leafNamed(leaf, toolName(leaf.tool), wordsOf(leaf.tool)))
    const tools = leaves.map(({ tool }) => tool)
    const sets = shapeSetsOf(tools)
    const offer = undoBar()
    let isEditing = false
    let hasOpened = false

    const offerUnpinned = (tool) => (undo) => offer.show(`Unpinned ${toolName(tool)}.`, `Undo unpin of ${toolName(tool)}`, undo)

    const isInUse = (tool) => toolKey(tool) === toolKey(engine.getTool())

    // `toolNow()` is the tool a tap picks or pins, and the button is pressed while one of `alike` is in use.
    function toolButton (toolNow, children, spoken, alike = [toolNow()]) {
      const button = el('button', { type: 'button', class: 'ph-tool' }, children)
      button.insertAdjacentHTML('beforeend', PIN_ICON)
      button.addEventListener('click', () => (isEditing ? pins.toggle(toolNow(), offerUnpinned(toolNow())) : onPick(toolNow())))
      function show () {
        button.setAttribute('aria-pressed', String(isEditing ? pins.has(toolNow()) : alike.some(isInUse)))
        button.setAttribute('aria-label', isEditing ? `Pin ${toolName(toolNow())}` : spoken)
      }
      show()
      return { button, show }
    }

    const nameSpan = (text) => el('span', { class: 'ph-tool-name' }, [text])
    const tile = (tool, picture) => toolButton(() => tool, [picture, nameSpan(wrappingName(tool))], toolName(tool))

    // By Shape set, the size or colour used last, which its tile picks.
    const lastUsed = new Map()
    const noteUsed = () => sets.forEach((set) => {
      const used = set.variants.find(({ tool }) => isInUse(tool))
      if (used) {
        lastUsed.set(set, used.tool)
      }
    })
    noteUsed()
    engine.on('change', noteUsed)

    // While pins are edited the tile has the name of the one it pins.
    function setTile (set, picture) {
      const toolNow = () => lastUsed.get(set) ?? set.first
      const name = nameSpan('')
      const { button, show: showButton } = toolButton(toolNow, [picture, name], set.name, set.variants.map(({ tool }) => tool))
      function show () {
        name.textContent = isEditing ? wrappingName(toolNow()) : wrapping(set.name)
        showButton()
      }
      show()
      return { button, show }
    }

    const grouped = []
    const allPictures = (tools) => tools.map(toolPicture)
    const setOf = (tool) => sets.find(({ variants }) => variants.some((variant) => variant.tool === tool))
    // The tools a group's tiles stand for: of a Shape set the one its tile is drawn with.
    const tiledTools = (group) => [...new Set(leavesOf(group).map(({ tool }) => setOf(tool)?.first ?? tool))]

    // Pictures are drawn when they are first seen: all of them at once would hold up the page's first opening.
    function tilesOf (group) {
      const tools = tiledTools(group)
      const places = tools.map(() => el('span'))
      const made = tools.map((tool, i) => (setOf(tool) ? setTile(setOf(tool), places[i]) : tile(tool, places[i])))
      grouped.push(...made)
      return {
        node: el('div', { class: 'ph-tool-grid' }, made.map(({ button }) => button)),
        draw: () => allPictures(tools).forEach((picture, i) => places[i].replaceWith(picture))
      }
    }

    // A group of several parts and nothing else is too long to open at once, so its parts fold too.
    const hasParts = ({ children }) => children.length > 1 && children.every(({ tool }) => !tool)
    function fold (group, isPart = false) {
      const contents = !isPart && hasParts(group) ? group.children.map((part) => fold(part, true)) : [tilesOf(group)]
      const inside = el('div', { class: 'ph-fold-inside', hidden: '' }, contents.map(({ node }) => node))
      const previews = el('span', { class: 'ph-fold-previews', 'aria-hidden': 'true' })
      const row = el('button', { type: 'button', class: 'ph-fold-row', 'aria-expanded': 'false' }, [
        ...(isPart ? [] : [groupPicture(group)]), el('span', { class: 'ph-fold-name' }, [group.label]), previews
      ])
      row.insertAdjacentHTML('beforeend', FOLD_ICON)
      let isDrawn = false
      row.addEventListener('click', () => {
        if (!isDrawn) {
          isDrawn = true
          contents.forEach(({ draw }) => draw())
        }
        inside.hidden = !inside.hidden
        row.setAttribute('aria-expanded', String(!inside.hidden))
      })
      return {
        node: el('div', { class: isPart ? 'ph-fold is-part' : 'ph-fold', role: 'group', 'aria-label': group.label }, [row, inside]),
        draw: () => previews.replaceChildren(...allPictures(tiledTools(group).slice(0, PREVIEWS)))
      }
    }
    const groupFolds = groups.map((group) => fold(group))
    const folds = el('div', { class: 'ph-folds' }, groupFolds.map(({ node }) => node))

    const pinned = el('div')
    const edit = textKey('Edit', () => setEditing(!isEditing))
    const showPresets = () => openPresets(pins, offer.show)
    const presets = textKey('Presets', showPresets)
    const pinSection = el('section', { 'aria-label': 'Pinned' }, [el('div', { class: 'ph-tools-head' }, [el('h2', {}, ['Pinned']), presets, edit]), pinned])

    // Kept from one drawing to the next, so the button just pressed can keep the focus.
    const editRows = new Map()
    function editRow (tool) {
      const key = toolKey(tool)
      if (!editRows.has(key)) {
        const name = toolName(tool)
        const step = (icon, by, word) => {
          const button = iconKey(icon, { 'aria-label': `Move ${name} ${word}` }, () => {
            pins.move(tool, pins.at(pins.indexOf(tool) + by), by < 0)
            button.focus()
          })
          return button
        }
        const up = step(UP_ICON, -1, 'up')
        const down = step(DOWN_ICON, 1, 'down')
        const unpin = iconKey(UNPIN_ICON, { 'aria-label': `Unpin ${name}` }, () => pins.remove(tool, offerUnpinned(tool)))
        editRows.set(key, { up, down, node: el('div', { class: 'ph-pin-row', role: 'listitem' }, [toolPicture(tool), nameSpan(name), up, down, unpin]) })
      }
      return editRows.get(key)
    }

    function editList (list) {
      const rows = list.map(editRow)
      rows.forEach(({ up, down }, i) => {
        up.disabled = i === 0
        down.disabled = i === rows.length - 1
      })
      const nodes = rows.map(({ node }) => node)
      if (nodes.length > PLACES) {
        nodes.splice(PLACES, 0, el('p', { class: 'ph-tools-note' }, ['Not beside the keys:']))
      }
      return el('div', { role: 'list', 'aria-label': 'Pinned, in order' }, nodes)
    }

    function drawPins () {
      const list = pins.snapshot().map((pin) => findTool(tools, pin))
      pinned.replaceChildren(
        ...(list.length ? [] : [el('p', { class: 'ph-tools-note' }, ['Nothing is pinned.'])]),
        ...(isEditing
          ? [editList(list), el('p', { class: 'ph-tools-note' }, ['Tap a tool below to pin or unpin it.'])]
          : [el('div', { class: 'ph-tool-grid' }, list.map((tool) => tile(tool, toolPicture(tool)).button))]))
    }

    const search = el('input', {
      type: 'text', class: 'ph-field', 'aria-label': 'Search tools', placeholder: 'Search tools', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search'
    })
    const clear = iconKey(CLEAR_ICON, { 'aria-label': 'Clear the search' }, () => {
      clearSearch()
      search.focus()
    })
    const presetsFound = el('section', { class: 'ph-found-presets', 'aria-label': 'Matching presets' })
    const results = el('section', { class: 'ph-found', 'aria-label': 'Found' })
    const none = el('p', { class: 'ph-tools-note', role: 'status' })
    let shownResults = []

    function clearSearch () {
      search.value = ''
      drawFound()
    }

    // Off the search, so the pins it brought are seen.
    function leaveSearch () {
      clearSearch()
      body.scrollTop = 0
    }

    const heading = (text) => el('h2', { class: 'ph-sheet-heading' }, [text])

    // Beside a tool's name is what Penpa+ calls it, or the older name there that the search matched.
    function resultOf ([{ tool }, { oldName }]) {
      const more = oldName ? `Penpa+: ${oldName}` : penpaName(tool)
      return toolButton(() => tool, [toolPicture(tool), nameSpan(toolName(tool)), ...(more ? [el('span', { class: 'ph-tool-more' }, [more])] : [])], toolName(tool))
    }

    function drawFound () {
      const found = searchTools(leaves, search.value)
      const isSearching = found !== null
      clear.hidden = search.value === ''
      results.hidden = !isSearching
      const presets = searchPresets(search.value)
      presetsFound.hidden = presets.length === 0
      presetsFound.replaceChildren(heading('Presets'), ...presets.map((preset) =>
        el('div', { class: 'ph-preset-row' }, [presetButton(pins, preset, tools, offer.show, leaveSearch)])))
      pinSection.hidden = folds.hidden = isSearching
      shownResults = isSearching ? [...found].sort(([, a], [, b]) => a.score - b.score).map(resultOf) : []
      results.replaceChildren(...(presets.length && shownResults.length ? [heading('Tools')] : []), ...shownResults.map(({ button }) => button))
      none.textContent = isSearching && found.size === 0 && presets.length === 0 ? 'No tool or preset matches.' : ''
    }
    search.addEventListener('input', () => {
      drawFound()
      body.scrollTop = 0
    })
    // Puts the phone's keyboard away, off the tools found.
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        search.blur()
      }
    })

    function draw () {
      drawPins()
      ;[...grouped, ...shownResults].forEach(({ show }) => show())
    }

    function setEditing (to) {
      isEditing = to
      node.classList.toggle('is-editing', to)
      edit.textContent = to ? 'Done' : 'Edit'
      draw()
    }

    const body = el('div', { class: 'ph-tools-body' }, [pinSection, folds, none, presetsFound, results])
    const node = el('section', { class: 'ph-tools', 'aria-label': 'Tools', hidden: '' }, [
      el('div', { class: 'ph-tools-search' }, [search, clear]), body, el('div', { class: 'ph-offer' }, [offer.node])
    ])
    engine.ignoreChangesIn(node)
    pins.onChange(draw)

    return {
      node,
      showPresets,
      // The groups stay as they were left.
      open () {
        clearSearch()
        setEditing(false)
        if (!hasOpened) {
          hasOpened = true
          groupFolds.forEach(({ draw }) => draw())
        }
        node.hidden = false
        body.scrollTop = 0
      },
      close () {
        node.hidden = true
        offer.clear()
      }
    }
  }

  window.toolsPage = { createToolsPage }
})()
