// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const MULTICOLOR_MODE = 'multicolor'
  const SWATCHES_IN_TWO_ROWS = 12
  const TWO_ROWS = 2
  const { NOTHING, AS_A_CLICK, SECOND_COLOUR_DOT, mouseRows, toolKey, findTool, chipLabel, nameParts, optionGroups } = window.toolGuide
  const { el, onDeskReady, toolNameNodes } = window.uiKit
  const { inkOn, styleSample, mouseMark, orientationPicture } = window.stylePictures

  const MOUSE_BODY_SLACK_PX = 2

  function styleOf (tool, style) {
    return tool.styles.find((s) => s.style === style) ?? null
  }

  const styleColour = (tool, style) => styleOf(tool, style)?.swatch ?? null

  const dot = (colour) => el('i', { class: 'ui-dot', style: `background:${colour}` })

  // A text sample with no disc inked dark would vanish on the Board label's dark-theme ground: it takes the label's colour there. A
  // disc sample is its own background, so it stays.
  function readableOnLabel (sample) {
    if (!sample || sample.disc) {
      return sample
    }
    const { fill } = sample.text
    // Penpa+'s outline style has a clear fill, so its ink is its stroke.
    const inkKey = /^rgba\(.*, 0\)$/.test(fill) ? 'stroke' : 'fill'
    return inkOn(sample.text[inkKey]) === '#ffffff' ? { ...sample, text: { ...sample.text, [inkKey]: 'currentColor' } } : sample
  }

  function styleMark (tool, style, onLabel = false) {
    const entry = styleOf(tool, style)
    if (!entry) {
      return null
    }
    if (entry.swatch) {
      return dot(entry.swatch)
    }
    const mark = el('i', { class: 'ui-mark' })
    mark.innerHTML = styleSample(entry.name, null, onLabel ? readableOnLabel(entry.sample) : entry.sample, null)
    return mark
  }

  function headline (tool, style, held) {
    const name = chipLabel(tool)
    const mark = styleMark(tool, style)
    const h3 = el('h3', { class: 'ui-headline', title: name }, [
      ...(mark ? [mark] : []),
      el('span', { class: 'ui-hname' }, toolNameNodes(nameParts(tool)))
    ])
    if (held) {
      h3.append(el('span', { class: 'ui-held' }, ['held']))
    }
    return h3
  }

  function effectNodes (effect, secondColour) {
    return effect.split(SECOND_COLOUR_DOT).flatMap((text, i) => (i === 0 || !secondColour ? [text] : [dot(secondColour), text]))
  }

  const MODIFIERS = /(Ctrl|Shift|Alt)/

  function gestureNodes (gesture) {
    // The "+" is drawn at no size, as in a tooltip's keycaps: the text still names the chord as it is written.
    return gesture.split(MODIFIERS).flatMap((part, i) => {
      if (i % 2) {
        return el('kbd', {}, [part])
      }
      return part.startsWith('+') ? [el('span', { class: 'ui-key-join' }, ['+']), part.slice(1)] : part
    })
  }

  const keypad = (keys) => el('div', { class: 'ui-keypad' }, keys.map((key) => el('span', {}, [key])))

  function renderMouse (target, tool, style, held = false, secondColour = null) {
    const rows = mouseRows(tool)
    const row = (gesture, effect, cls, extra = []) => el('div', { class: `ui-mrow ${cls}` }, [
      el('span', { class: 'ui-mg' }, gestureNodes(gesture)), el('span', { class: 'ui-md' }, [...effectNodes(effect, secondColour), ...extra])
    ])
    const squareCells = engine.hasSquareCells()
    const shown = ([, effect, needs]) => effect !== NOTHING && effect !== AS_A_CLICK && (squareCells || !needs?.squareOnly)
    const main = [['Left click', rows.left], ['Right click', rows.right], ['Drag', rows.drag], ['Digit', rows.digit ?? NOTHING]]
    target.replaceChildren(headline(tool, style, held), el('div', { class: 'ui-mrows' }, [
      ...main.filter(shown)
        .map(([gesture, effect]) => row(gesture, effect, '', gesture === 'Drag' && rows.keypad ? [keypad(rows.keypad)] : [])),
      ...rows.more.filter(shown).map(([gesture, effect]) => row(gesture, effect, 'is-more'))
    ]))
  }

  // A height of 0 was read with no layout (the card closed), so it is not kept.
  function tallestOf (heights, tools, size, measure) {
    const keyOf = (tool) => `${toolKey(tool)}@${size}`
    const unseen = tools.filter((tool) => !heights.has(keyOf(tool)))
    const fresh = new Map(unseen.length ? measure(unseen).map((height, i) => [keyOf(unseen[i]), height]) : [])
    fresh.forEach((height, key) => {
      if (height > 0) {
        heights.set(key, height)
      }
    })
    return Math.max(0, ...tools.map((tool) => heights.get(keyOf(tool)) ?? fresh.get(keyOf(tool))))
  }

  function probeOf (body, width, cls = body.className) {
    const probe = el('div', { class: cls })
    probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${width}px;box-sizing:border-box;height:auto;`
    body.parentElement.append(probe)
    return probe
  }

  // Any colour: the dot it draws takes room in a row, which a measure without it misses.
  const PROBE_DOT_COLOUR = 'currentColor'
  const mouseHeights = new Map()

  function measureMouseBody (body, tools, width = body.clientWidth) {
    return tallestOf(mouseHeights, tools, `${width}/${getComputedStyle(body).fontSize}`, (unseen) => {
      const probe = probeOf(body, width, 'ui-body ui-mouse-probe')
      const heights = unseen.map((tool) => {
        renderMouse(probe, tool, tool.styles[0]?.style ?? null, true, PROBE_DOT_COLOUR)
        return probe.offsetHeight
      })
      probe.remove()
      return heights
    })
  }

  // The Mode card's erase button, by tool; no entry for a tool with no marks of its own.
  const ERASE_LABEL_BY_MODE = {
    surface: () => 'Erase all shading',
    multicolor: () => 'Erase all shading',
    line: (submode) => (submode === '4' ? 'Erase all helper lines' : 'Erase all lines'),
    // Clear grid lines has no marks to erase: this puts the lines back.
    lineE: (submode) => ({ 4: 'Erase all helper edges', 5: 'Restore all grid lines' })[submode] ?? 'Erase all edge lines',
    wall: () => 'Erase all walls',
    number: (submode) => (submode === '3' || submode === '9' ? 'Erase all corner and side numbers' : 'Erase all numbers'),
    sudoku: (submode) => ({ 2: 'Erase all corner marks', 3: 'Erase all centre marks' })[submode] ?? 'Erase all numbers and centre marks',
    symbol: () => 'Erase all shapes',
    cage: () => 'Erase all cages',
    special: (submode) => ({ thermo: 'Erase all thermos', nobulbthermo: 'Erase all thermos without bulbs', arrows: 'Erase all sudoku arrows', direction: 'Erase all arrows', squareframe: 'Erase all rectangle frames', polygon: 'Erase all polygons' })[submode]
  }

  // The Setter page erases a whole layer from its Grid menu.
  function eraseButtons () {
    const button = () => el('button', { type: 'button', class: 'ui-erase-btn' })
    const mode = button()
    const layer = engine.isSetterPage ? null : button()
    layer?.append('Erase all my marks')
    const buttons = [[mode, 'mode'], ...(layer ? [[layer, 'layer']] : [])]
    const row = el('div', { class: 'ui-erase' }, buttons.map(([node]) => node))
    for (const [node, scope] of buttons) {
      node.addEventListener('click', () => {
        engine.erase(scope)
        node.blur()
      })
    }
    return {
      row,
      name (tool) {
        const label = ERASE_LABEL_BY_MODE[tool.mode]?.(tool.submode)
        mode.hidden = !label
        mode.textContent = label ?? ''
        row.hidden = !label && !layer
      },
      enable () {
        for (const [node, scope] of buttons) {
          node.disabled = !engine.canErase(scope)
        }
      }
    }
  }

  function buildModeCard (body, tools) {
    const input = el('input', {
      type: 'text',
      role: 'combobox',
      'aria-label': 'Tool',
      'aria-autocomplete': 'list',
      'aria-haspopup': 'tree',
      'aria-expanded': 'false',
      'aria-controls': window.modeTree.TREE_ID,
      spellcheck: 'false',
      autocomplete: 'off',
      class: 'ui-search',
      placeholder: 'Search tools…'
    })
    const none = el('div', { class: 'ui-none', hidden: '' }, ['No tool matches.'])
    const toolTree = window.modeTree.createModeTree(tools, (tool) => pick(tool), (id) => {
      if (id) {
        input.setAttribute('aria-activedescendant', id)
      } else {
        input.removeAttribute('aria-activedescendant')
      }
    })
    const list = el('div', { class: 'ui-list', hidden: '' }, [toolTree.levels, toolTree.tree, none])
    const toolOptions = el('div', { class: 'ui-toolopts' })
    const picker = el('div', { class: 'ui-picker' }, [input, list])
    // A restacked column's field is too narrow for the tree's names.
    window.floatList(input, list, () => (body.closest('.is-restacked') ? body : input))
    const characters = window.characterPicker.create(body)
    const erase = eraseButtons()
    body.replaceChildren(el('div', { class: 'ui-picker-row' }, [picker]), toolOptions, characters.node, erase.row)

    let open = false
    const modeHeights = new Map()

    function showCurrent () {
      const current = findTool(tools, engine.getTool())
      input.value = current ? chipLabel(current) : ''
    }

    function close () {
      if (!open) {
        return
      }
      open = false
      list.hidden = true
      input.setAttribute('aria-expanded', 'false')
      input.removeAttribute('aria-activedescendant')
      showCurrent()
    }

    function pick (tool) {
      engine.setTool({ mode: tool.mode, submode: tool.submode })
      document.activeElement?.blur()
    }

    function filter () {
      none.hidden = toolTree.search(input.value) > 0
      if (toolTree.searching()) {
        list.scrollTop = 0
      }
    }

    function openList () {
      if (open) {
        return
      }
      open = true
      list.hidden = false
      input.setAttribute('aria-expanded', 'true')
      input.value = ''
      filter()
      toolTree.openBranchOf(engine.getTool())
      toolTree.scrollToSelected()
    }

    input.addEventListener('focus', openList)
    input.addEventListener('input', filter)
    picker.addEventListener('focusout', (e) => {
      if (!picker.contains(e.relatedTarget)) {
        close()
      }
    })
    picker.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        document.activeElement?.blur()
      } else if (e.target === input && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        if (toolTree.searching()) {
          toolTree.moveHighlight(e.key === 'ArrowDown' ? 1 : -1)
        } else {
          toolTree.focusSelected()
        }
      } else if (e.target !== input && e.target.closest('[role=treeitem]') && (e.key === 'Backspace' || (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey))) {
        e.preventDefault()
        input.focus()
        input.value = e.key === 'Backspace' ? input.value.slice(0, -1) : input.value + e.key
        filter()
      } else if (e.target === input && e.key === 'Enter') {
        e.preventDefault()
        const tool = toolTree.highlightedTool()
        if (tool && !toolTree.pinsHighlighted(e)) {
          pick(tool)
        }
      }
    })

    // Drops focus after a click, so a key press goes to the board.
    function pressButton ({ pressed, ...attrs }, onClick, children = []) {
      const button = el('button', { type: 'button', ...attrs, 'aria-pressed': String(pressed) }, children)
      button.addEventListener('click', () => {
        onClick()
        button.blur()
      })
      return button
    }

    function styleGroup (tool, { heading, isColour, entries }, { style, secondStyle }) {
      const group = el('div', { role: 'group', 'aria-label': 'Style', class: 'ui-styles' })
      if (entries.length === SWATCHES_IN_TWO_ROWS) {
        group.classList.add('is-grid')
        group.style.setProperty('--ui-swatch-columns', String(SWATCHES_IN_TWO_ROWS / TWO_ROWS))
      }
      entries.forEach((s) => {
        const clicks = tool.mode === 'surface' ? [s.style === style && 'left', s.style === secondStyle && 'right'].filter(Boolean) : []
        const name = clicks.includes('right') ? `${s.name}, right-click colour` : s.name
        const button = pressButton({ class: 'ui-stylebtn', pressed: s.style === style, 'aria-label': name, title: name }, () => {
          if (tool.mode === MULTICOLOR_MODE) {
            engine.colourSelection(s.style)
          } else {
            engine.setTool({ mode: tool.mode, submode: tool.submode, style: s.style })
          }
        })
        button.innerHTML = styleSample(s.name, s.swatch, s.sample, isColour ? s.key : null) + (clicks.length ? mouseMark(clicks) : '')
        if (tool.mode === 'surface') {
          button.addEventListener('contextmenu', (e) => {
            e.preventDefault()
            engine.setSetting('secondcolor', s.style)
            button.blur()
          })
        }
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, [heading]), group]
    }

    function versionGroup (tool, { heading, noun, entries }, { version }) {
      const group = el('div', { role: 'group', 'aria-label': heading, class: 'ui-styles ui-versions' })
      entries.forEach(({ digit, picture, faint }) => {
        const name = `${noun} ${digit}`
        const button = el('button', {
          type: 'button',
          class: 'ui-stylebtn ui-versionbtn',
          'aria-label': name,
          title: name,
          // A part's button acts on the cell at the cursor, so it has no pressed state.
          ...(tool.onOff ? {} : { 'aria-pressed': String(digit === version) })
        }, [el('img', { src: picture, alt: '', ...(faint ? { class: 'is-faint' } : {}) }), el('span', { 'aria-hidden': 'true' }, [String(digit)])])
        button.addEventListener('click', () => {
          engine.pickVersion(digit)
          button.blur()
        })
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, [heading]), group]
    }

    function orientationGroup (tool, { heading, entries }, { orientation }) {
      const group = el('div', { role: 'group', 'aria-label': heading, class: 'ui-styles' })
      entries.forEach(({ direction, name }) => {
        const button = pressButton({ class: 'ui-stylebtn', pressed: direction === orientation, 'aria-label': name, title: name }, () => engine.setOrientation(direction))
        button.innerHTML = orientationPicture(direction)
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, [heading]), group]
    }

    function drawEdgesGroup (tool, { heading, entries }, { edges }) {
      const group = el('div', { role: 'group', 'aria-label': heading, class: 'ui-edges' })
      entries.forEach(({ value, name }) => {
        const button = pressButton({ class: 'ui-edgebtn', pressed: value === edges }, () => engine.setSetting('draw_edges', value), [name])
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, [heading]), group]
    }

    function colourGroup (tool, { heading }, { colour }) {
      const picker = el('input', { type: 'color', class: 'ui-toolcolour', 'aria-label': heading, value: colour })
      picker.addEventListener('input', () => engine.setToolColour(picker.value))
      picker.addEventListener('change', () => picker.blur())
      return [el('div', { class: 'ui-sub' }, [heading]), picker]
    }

    const GROUPS = { versions: versionGroup, styles: styleGroup, colour: colourGroup, orientation: orientationGroup, edges: drawEdgesGroup }

    // `chosen` is what each group shows picked; a null `colour` leaves its group out.
    function renderToolOptions (target, tool, chosen) {
      const parts = optionGroups(tool).filter(({ kind }) => kind !== 'colour' || chosen.colour !== null)
        .flatMap((group) => GROUPS[group.kind](tool, group, chosen))
      target.replaceChildren(...parts)
      target.hidden = parts.length === 0
    }

    return {
      render (tool, shown) {
        toolTree.select(tool)
        if (!open) {
          showCurrent()
        }
        renderToolOptions(toolOptions, tool, shown)
        erase.name(tool)
        characters.show(tool.mode === 'number')
      },
      enableErase: erase.enable,
      // In place: a redraw would close a colour picker that is open.
      showPictures (versions) {
        toolOptions.querySelectorAll('.ui-versionbtn img').forEach((img, i) => {
          img.src = versions[i].picture
          img.classList.toggle('is-faint', versions[i].faint)
        })
      },
      measure (sized, width) {
        return tallestOf(modeHeights, sized, `${width}/${getComputedStyle(body).fontSize}`, (unseen) => {
          const probe = probeOf(body, width)
          const options = el('div', { class: 'ui-toolopts' })
          const characters = el('div', { class: 'ui-characters-row' }, [window.characterPicker.toggleButton()])
          const probeErase = eraseButtons()
          probe.append(el('div', { style: `height:${body.firstElementChild.offsetHeight}px` }), options, characters, probeErase.row)
          const heights = unseen.map((tool) => {
            // Which choice is picked changes no height.
            renderToolOptions(options, tool, { style: tool.styles[0]?.style ?? null, orientation: null, edges: false, colour: '#000000', version: null })
            probeErase.name(tool)
            characters.hidden = tool.mode !== 'number'
            return probe.offsetHeight
          })
          probe.remove()
          return heights
        })
      }
    }
  }

  onDeskReady(({ boardHead, cards, relayout, fit }) => {
    const tools = engine.listTools()
    // A tool the link does not list (Penpa+ was put in a hidden mode) is drawn with its mode's name alone.
    const toolFor = (current) => findTool(tools, current) ??
            { mode: current.mode, modeName: current.mode, submode: current.submode, submodeName: null, name: current.mode, labels: [], styles: [] }

    const titleBarName = el('span', { class: 'ui-tool-name', 'data-testid': 'board-tool-name' })
    const keycapTab = el('span', { class: 'ui-chip-num', hidden: '' })
    // `letter` null: no pin, so no keycap tab; '' is a pin with no jump key.
    cards.board.showKeycapTab = (letter) => {
      keycapTab.hidden = letter === null
      keycapTab.textContent = letter ?? ''
    }
    const titleBarMark = el('span', { class: 'ui-tool-mark' })
    const titleBarText = el('span', { class: 'ui-tool-text' })
    titleBarName.append(keycapTab, titleBarMark, titleBarText)
    boardHead.tool.append(titleBarName)

    const mode = buildModeCard(cards.mode.body, tools)

    const surfaceTool = tools.find((t) => t.mode === 'surface')

    // The pins and the current tool, so stepping through the pins never changes either card's height. Read only after pins.js is up.
    function sizedTools () {
      const keys = new Set([...window.pinList.list.snapshot(), engine.getTool()].map(toolKey))
      return tools.filter((tool) => keys.has(toolKey(tool)))
    }

    // `change` fires on every write Penpa+ makes to its page, the timer's tick included; most find the same tool, so those are not
    // redrawn. (The UI's own writes fire none: `desk.js` has the engine ignore its root.)
    let drawn = ''
    let drawnVersions = null
    function render () {
      const current = engine.getTool()
      const held = engine.getState().held
      const orientation = engine.getOrientation()
      const settings = engine.getSettings()
      const toolColour = engine.getToolColour()
      const secondColour = styleColour(surfaceTool, settings.secondcolor)
      const version = engine.getVersion()
      const versions = current.mode === 'symbol' ? engine.listVersions(current.submode) : null
      const now = `${toolKey(current)}/${current.style}/${orientation}/${held}/${secondColour}/${settings.draw_edges}/${toolColour !== null}/${version}`
      // A pick keeps its control, whose native picker a redraw would close; any other change of colour is shown in place.
      const picker = cards.mode.body.querySelector('.ui-toolcolour')
      if (picker && toolColour !== null && picker.value !== toolColour) {
        picker.value = toolColour
      }
      // Before the return below: what there is to erase changes with every edit.
      mode.enableErase()
      if (now === drawn) {
        if (versions !== drawnVersions) {
          drawnVersions = versions
          mode.showPictures(versions)
        }
        return
      }
      drawn = now
      drawnVersions = versions
      const tool = toolFor(current)
      renderMouse(cards.mouse.body, tool, current.style, held, secondColour)
      const mark = styleMark(tool, current.style, true)
      titleBarMark.replaceChildren(...(mark ? [mark] : []))
      // The bare tool word: the family word is on the chips and the Mouse card (#957).
      titleBarText.replaceChildren(nameParts(tool).name)
      // Not the element's text: a Number style's sample draws a digit.
      titleBarName.title = chipLabel(tool)
      mode.render(tool, { style: current.style, secondStyle: settings.secondcolor, orientation, edges: settings.draw_edges, colour: toolColour, version })
    }

    render()
    engine.on('change', render)
    // pins.js builds `window.pinList.list` in its own deskReady callback, which runs after this one: the fit waits for it.
    onDeskReady(() => {
      fit.mouseCardHeight = (cardWidth) => {
        const { node, body } = cards.mouse
        const bodyWidth = cardWidth - (node.offsetWidth - body.offsetWidth)
        return node.offsetHeight - body.offsetHeight + measureMouseBody(body, sizedTools(), bodyWidth) + MOUSE_BODY_SLACK_PX
      }
      fit.modeCardHeight = (cardWidth) => {
        const { node, body } = cards.mode
        return node.offsetHeight - body.offsetHeight + mode.measure(sizedTools(), cardWidth - (node.offsetWidth - body.offsetWidth))
      }
      relayout()
      const needs = () => [[cards.mouse.node, fit.mouseCardHeight], [cards.mode.node, fit.modeCardHeight]]
        .map(([node, height]) => (node.matches('[hidden], .is-folded') ? '' : `${node.offsetWidth}:${height(node.offsetWidth)}`)).join(' ')
      let sizedFor = sizedTools().map(toolKey).join(' ')
      let needed = needs()
      const resizeForTools = () => {
        const now = sizedTools().map(toolKey).join(' ')
        if (now === sizedFor) {
          return
        }
        sizedFor = now
        const need = needs()
        if (need === needed) {
          return
        }
        needed = need
        relayout()
      }
      window.pinList.list.onChange(resizeForTools)
      engine.on('change', resizeForTools)
    })
  })
})()
