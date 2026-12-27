// The phone page's Tools page, over the board and the keys: a search, the pins with Edit and Presets, and the tools it is given in groups
// that fold. While pins are edited a tap on a tool pins or unpins it; at any other time it picks the tool.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, undoBar } = window.uiKit
  const { toolKey, findTool, placeTool, chipLabel, leavesOf, searchTools } = window.toolGuide
  const { PLACES } = window.modeColumn
  const { openPresets } = window.presetSheet
  const { toolPicture, groupPicture, tileName } = window.toolPictures

  // The tools whose pictures a folded group's row shows.
  const PREVIEWS = 4

  const svg = (inner, attrs = '') => `<svg viewBox="0 0 16 16" aria-hidden="true" ${attrs}>${inner}</svg>`
  const FOLD_ICON = svg('<path d="M6 3.5l4.5 4.5L6 12.5"/>')
  const PIN_ICON = svg('<path d="M5.5 1.5h5l-.8 4.2 2.3 2.8H4l2.3-2.8z"/><path d="M8 8.5v6"/>', 'class="ph-tool-pin"')
  const CLEAR_ICON = svg('<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>')
  const UP_ICON = svg('<path d="M3.5 10L8 5.5l4.5 4.5"/>')
  const DOWN_ICON = svg('<path d="M3.5 6L8 10.5 12.5 6"/>')
  const UNPIN_ICON = svg('<circle cx="8" cy="8" r="6.5"/><path d="M5 8h6"/>')

  const nameOf = (tool) => placeTool(tool).plainName

  function iconKey (icon, label, onPress) {
    const button = el('button', { type: 'button', class: 'ph-icon', 'aria-label': label })
    button.innerHTML = icon
    button.addEventListener('click', onPress)
    return button
  }

  function textKey (text, onPress) {
    const button = el('button', { type: 'button', class: 'ph-text' }, [text])
    button.addEventListener('click', onPress)
    return button
  }

  // `groups` is a `toolTree`. `onPick` is called with the tool picked.
  function createToolsPage (groups, pins, onPick) {
    const leaves = groups.flatMap(leavesOf)
    const tools = leaves.map(({ tool }) => tool)
    const offer = undoBar()
    let isEditing = false
    let hasOpened = false

    const offerUnpinned = (tool) => (undo) => offer.show(`Unpinned ${nameOf(tool)}.`, `Undo unpin of ${nameOf(tool)}`, undo)

    function toolButton (tool, children, spoken) {
      const button = el('button', { type: 'button', class: 'ph-tool' }, children)
      button.insertAdjacentHTML('beforeend', PIN_ICON)
      button.addEventListener('click', () => (isEditing ? pins.toggle(tool, offerUnpinned(tool)) : onPick(tool)))
      function show () {
        button.setAttribute('aria-pressed', String(isEditing ? pins.has(tool) : toolKey(tool) === toolKey(engine.getTool())))
        if (isEditing) {
          button.setAttribute('aria-label', `Pin ${nameOf(tool)}`)
        } else {
          button.setAttribute('aria-label', spoken)
        }
      }
      show()
      return { button, show }
    }

    const nameSpan = (text) => el('span', { class: 'ph-tool-name' }, [text])
    const tile = (tool, picture) => toolButton(tool, [picture, nameSpan(tileName(tool))], nameOf(tool))

    const grouped = []
    const allPictures = (tools) => tools.map(toolPicture)

    // Pictures are drawn when they are first seen: all of them at once would hold up the page's first opening.
    function tilesOf (group) {
      const tools = leavesOf(group).map(({ tool }) => tool)
      const places = tools.map(() => el('span'))
      const made = tools.map((tool, i) => tile(tool, places[i]))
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
        draw: () => previews.replaceChildren(...allPictures(leavesOf(group).slice(0, PREVIEWS).map(({ tool }) => tool)))
      }
    }
    const groupFolds = groups.map((group) => fold(group))
    const folds = el('div', { class: 'ph-folds' }, groupFolds.map(({ node }) => node))

    const pinned = el('div')
    const edit = textKey('Edit', () => setEditing(!isEditing))
    const presets = textKey('Presets', () => openPresets(pins, offer.show))
    const pinSection = el('section', { 'aria-label': 'Pinned' }, [el('div', { class: 'ph-tools-head' }, [el('h2', {}, ['Pinned']), presets, edit]), pinned])

    // Kept from one drawing to the next, so the button just pressed can keep the focus.
    const editRows = new Map()
    function editRow (tool) {
      const key = toolKey(tool)
      if (!editRows.has(key)) {
        const name = nameOf(tool)
        const step = (icon, by, word) => {
          const button = iconKey(icon, `Move ${name} ${word}`, () => {
            pins.move(tool, pins.at(pins.indexOf(tool) + by), by < 0)
            button.focus()
          })
          return button
        }
        const up = step(UP_ICON, -1, 'up')
        const down = step(DOWN_ICON, 1, 'down')
        const unpin = iconKey(UNPIN_ICON, `Unpin ${name}`, () => pins.remove(tool, offerUnpinned(tool)))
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
    const clear = iconKey(CLEAR_ICON, 'Clear the search', () => {
      search.value = ''
      drawFound()
      search.focus()
    })
    const results = el('section', { class: 'ph-found', 'aria-label': 'Found' })
    const none = el('p', { class: 'ph-tools-note', role: 'status' })
    let shownResults = []

    // Beside a tool's name is what Penpa+ calls it, or the older name there that the search matched.
    function resultOf ([{ tool }, { oldName }]) {
      const label = chipLabel(tool)
      const more = oldName ? `Penpa+: ${oldName}` : label === nameOf(tool) ? null : label
      return toolButton(tool, [toolPicture(tool), nameSpan(nameOf(tool)), ...(more ? [el('span', { class: 'ph-tool-more' }, [more])] : [])], nameOf(tool))
    }

    function drawFound () {
      const found = searchTools(leaves, search.value)
      const isSearching = found !== null
      clear.hidden = search.value === ''
      results.hidden = !isSearching
      pinSection.hidden = folds.hidden = isSearching
      shownResults = isSearching ? [...found].sort(([, a], [, b]) => a.score - b.score).map(resultOf) : []
      results.replaceChildren(...shownResults.map(({ button }) => button))
      none.textContent = isSearching && found.size === 0 ? 'No tool matches.' : ''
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

    const body = el('div', { class: 'ph-tools-body' }, [pinSection, folds, none, results])
    const node = el('section', { class: 'ph-tools', 'aria-label': 'Tools', hidden: '' }, [
      el('div', { class: 'ph-tools-search' }, [search, clear]), body, el('div', { class: 'ph-offer' }, [offer.node])
    ])
    engine.ignoreChangesIn(node)
    pins.onChange(draw)

    return {
      node,
      // The groups stay as they were left.
      open () {
        search.value = ''
        drawFound()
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
