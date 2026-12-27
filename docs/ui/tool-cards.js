// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const MULTICOLOR_MODE = 'multicolor'
  const SWATCHES_IN_TWO_ROWS = 12
  const TWO_ROWS = 2
  const { NOTHING, AS_A_CLICK, SECOND_COLOUR_DOT, mouseRows, toolKey, findTool, chipLabel, nameParts } = window.toolGuide
  const { el, luminance, onDeskReady, toolNameNodes } = window.uiKit

  const MOUSE_BODY_SLACK_PX = 2

  function styleOf (tool, style) {
    return tool.styles.find((s) => s.style === style) ?? null
  }

  // No one ink holds a mid tone at 4.5:1; the better of white and black never falls under it.
  function inkOn (colour) {
    const lum = luminance(colour)
    return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? '#ffffff' : '#000000'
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

  const STYLE_ICON_PX = 20

  const svg = (inner) => `<svg width="${STYLE_ICON_PX}" height="${STYLE_ICON_PX}" viewBox="0 0 20 20" aria-hidden="true">${inner}</svg>`

  function styleSample (name, swatch, sample, digit) {
    const line = (attrs) => `<line x1="3" y1="10" x2="17" y2="10" stroke-linecap="round" ${attrs}/>`
    const ink = 'stroke="currentColor"'
    if (swatch) {
      return svg(`<rect class="ui-swatch" x="1" y="1" width="18" height="18" rx="3" fill="${swatch}" stroke="rgba(0,0,0,.3)"/>` +
                (digit === null ? '' : `<text x="10" y="14" text-anchor="middle" font-size="10" font-weight="700" font-family="system-ui,sans-serif" fill="${inkOn(swatch)}">${digit}</text>`))
    }
    const text = (label, extra = '', fill = 'currentColor') => svg(`${extra}<text x="10" y="14" text-anchor="middle" font-size="10" ` +
            `font-weight="700" font-family="system-ui,sans-serif" fill="${fill}">${label}</text>`)
    if (sample) {
      const { fontSize, text: digit, disc } = sample
      const drawnPx = 14
      // Penpa+ strokes the digit first and fills it on top, so the outline only shows outside the glyph.
      return svg(`${disc ? `<circle cx="10" cy="10" r="9" fill="${disc.fill}" stroke="${disc.stroke}" stroke-width="${disc.lineWidth}"/>` : ''}` +
                `<text x="10" y="14.5" text-anchor="middle" font-size="${drawnPx}" font-family="Helvetica,Arial,sans-serif" paint-order="stroke" ` +
                `stroke-linejoin="round" fill="${digit.fill}" stroke="${digit.stroke}" stroke-width="${digit.lineWidth * drawnPx / fontSize}">1</text>`)
    }
    switch (name) {
      case 'thin': return svg(line(`${ink} stroke-width="1"`))
      case 'thicker': return svg(line(`${ink} stroke-width="4.5"`))
      case 'dotted': return svg(line(`${ink} stroke-width="2.2" stroke-dasharray="0.1 3.6"`))
      case 'fat dots': return svg(line(`${ink} stroke-width="4.5" stroke-dasharray="0.1 6.5"`))
      case 'short': return svg(`<line x1="7" y1="10" x2="13" y2="10" ${ink} stroke-width="3" stroke-linecap="round"/>`)
      case 'double': return svg(`<line x1="3" y1="7" x2="17" y2="7" ${ink} stroke-width="1.5"/><line x1="3" y1="13" x2="17" y2="13" ${ink} stroke-width="1.5"/>`)
      case 'grey dot': return svg('<circle cx="10" cy="10" r="3.5" fill="#999"/>')
      case 'dotted line': return svg(line(`${ink} stroke-width="1.5" stroke-dasharray="2 2.5"`))
      case 'grey line': return svg(line('stroke="#999" stroke-width="2"'))
      case 'grey dots': return svg(line('stroke="#999" stroke-width="3" stroke-dasharray="0.1 4"'))
      case 'solid line': return svg(line(`${ink} stroke-width="2"`))
      case 'white': return text('1', '<rect x="2" y="2" width="16" height="16" rx="3" fill="#555"/>', '#fff')
      case 'white background': return text('1', '<rect x="2" y="2" width="16" height="16" rx="2" fill="#fff" stroke="#999"/>', '#222')
      case 'behind lines': return svg(`<circle cx="10" cy="10" r="5" fill="#bbb"/>${line(`${ink} stroke-width="2"`)}`)
      case 'in front of lines': return svg(`${line(`${ink} stroke-width="2"`)}<circle cx="10" cy="10" r="5" fill="#bbb"/>`)
    }
    return text(String(name).replace(/^style /, '#'))
  }

  const ORIENTATION_TURN = { R: 0, UR: -45, U: -90, UL: -135, L: 180, DL: 135, D: 90, DR: 45 }
  const ORIENTATION_NAMES = {
    R: 'right', UR: 'up and right', U: 'up', UL: 'up and left', L: 'left', DL: 'down and left', D: 'down', DR: 'down and right'
  }

  // What the Mode card's erase button says goes, null for a tool with no marks of its own.
  const ERASED_BY_MODE = {
    surface: () => 'shading',
    multicolor: () => 'shading',
    line: (submode) => (submode === '4' ? 'helper lines' : 'lines'),
    lineE: (submode) => ({ 4: 'helper edges', 5: 'erased edges' })[submode] ?? 'edge lines',
    wall: () => 'walls',
    number: (submode) => (submode === '3' || submode === '9' ? 'corner and side numbers' : 'numbers'),
    sudoku: (submode) => ({ 2: 'corner marks', 3: 'centre marks' })[submode] ?? 'numbers and centre marks',
    symbol: () => 'shapes',
    cage: () => 'cages',
    special: (submode) => ({ thermo: 'thermos', nobulbthermo: 'thermos without bulbs', arrows: 'sudoku arrows', direction: 'arrows', squareframe: 'rectangle frames', polygon: 'polygons' })[submode]
  }

  // The Setter page erases a whole layer from its Grid menu.
  function eraseButtons () {
    const button = () => el('button', { type: 'button', class: 'ui-erase-btn' })
    const mode = button()
    const layer = engine.isSetterPage ? null : button()
    layer?.append('Erase all my marks')
    const row = el('div', { class: 'ui-erase' }, [mode, ...(layer ? [layer] : [])])
    for (const [node, scope] of [[mode, 'mode'], [layer, 'layer']]) {
      node?.addEventListener('click', () => {
        engine.erase(scope)
        node.blur()
      })
    }
    return {
      row,
      name (tool) {
        const what = ERASED_BY_MODE[tool.mode]?.(tool.submode)
        mode.hidden = !what
        mode.textContent = what ? `Erase all ${what}` : ''
        row.hidden = !what && !layer
      },
      enable () {
        for (const [node, scope] of [[mode, 'mode'], [layer, 'layer']]) {
          if (node) {
            node.disabled = !engine.canErase(scope)
          }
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
    window.floatList(input, list)
    const characters = window.characterPicker.create(body)
    const erase = eraseButtons()
    body.replaceChildren(el('div', { class: 'ui-picker-row' }, [picker]), toolOptions, erase.row, characters.node)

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

    function styleGroup (tool, style, secondStyle) {
      const group = el('div', { role: 'group', 'aria-label': 'Style', class: 'ui-styles' })
      if (tool.styles.length === SWATCHES_IN_TWO_ROWS) {
        group.classList.add('is-grid')
        group.style.setProperty('--ui-swatch-columns', String(SWATCHES_IN_TWO_ROWS / TWO_ROWS))
      }
      const colourTool = tool.mode === 'surface' || tool.mode === MULTICOLOR_MODE
      tool.styles.forEach((s) => {
        const second = tool.mode === 'surface' && s.style === secondStyle
        const name = second ? `${s.name}, right-click colour` : s.name
        const button = pressButton({ class: second ? 'ui-stylebtn is-second' : 'ui-stylebtn', pressed: s.style === style, 'aria-label': name, title: name }, () => {
          if (tool.mode === MULTICOLOR_MODE) {
            engine.colourSelection(s.style)
          } else {
            engine.setTool({ mode: tool.mode, submode: tool.submode, style: s.style })
          }
        })
        button.innerHTML = styleSample(s.name, s.swatch, s.sample, colourTool ? s.key : null)
        if (tool.mode === 'surface') {
          button.addEventListener('contextmenu', (e) => {
            e.preventDefault()
            engine.setSetting('secondcolor', s.style)
            button.blur()
          })
        }
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, [colourTool ? 'Colour' : 'Style']), group]
    }

    function versionGroup (tool, versions, chosen) {
      const noun = tool.onOff ? 'Part' : 'Version'
      const group = el('div', { role: 'group', 'aria-label': `${noun}s`, class: 'ui-styles ui-versions' })
      versions.forEach(({ digit, picture, faint }) => {
        const name = `${noun} ${digit}`
        const button = el('button', {
          type: 'button',
          class: 'ui-stylebtn ui-versionbtn',
          'aria-label': name,
          title: name,
          // A part's button acts on the cell at the cursor, so it has no pressed state.
          ...(tool.onOff ? {} : { 'aria-pressed': String(digit === chosen) })
        }, [el('img', { src: picture, alt: '', ...(faint ? { class: 'is-faint' } : {}) }), el('span', { 'aria-hidden': 'true' }, [String(digit)])])
        button.addEventListener('click', () => {
          engine.pickVersion(digit)
          button.blur()
        })
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, [`${noun}s`]), group]
    }

    function orientationGroup (current) {
      const group = el('div', { role: 'group', 'aria-label': 'Orientation', class: 'ui-styles' })
      engine.listOrientations().forEach((direction) => {
        const name = ORIENTATION_NAMES[direction]
        const button = pressButton({ class: 'ui-stylebtn', pressed: direction === current, 'aria-label': name, title: name }, () => engine.setOrientation(direction))
        button.innerHTML = svg('<text x="10" y="10" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="700" ' +
                    `font-family="system-ui,sans-serif" fill="currentColor" transform="rotate(${ORIENTATION_TURN[direction]} 10 10)">A</text>`)
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, ['Orientation']), group]
    }

    function drawEdgesGroup (isOn) {
      const group = el('div', { role: 'group', 'aria-label': 'Draw on edges', class: 'ui-edges' })
      ;[[true, 'On'], [false, 'Off']].forEach(([value, name]) => {
        const button = pressButton({ class: 'ui-edgebtn', pressed: value === isOn }, () => engine.setSetting('draw_edges', value), [name])
        group.append(button)
      })
      return [el('div', { class: 'ui-sub' }, ['Draw on edges']), group]
    }

    function colourGroup (colour) {
      const picker = el('input', { type: 'color', class: 'ui-toolcolour', 'aria-label': 'Colour', value: colour })
      picker.addEventListener('input', () => engine.setToolColour(picker.value))
      picker.addEventListener('change', () => picker.blur())
      return [el('div', { class: 'ui-sub' }, ['Colour']), picker]
    }

    function renderToolOptions (target, tool, { style, secondStyle, orientation, edges, colour, versions, version }) {
      const parts = [...(versions ? versionGroup(tool, versions, version) : []), ...(tool.styles.length ? styleGroup(tool, style, secondStyle) : []), ...(colour ? colourGroup(colour) : []), ...(orientation ? orientationGroup(orientation) : []),
        ...(tool.drawsOnEdges ? drawEdgesGroup(edges) : [])]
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
          probe.append(el('div', { style: `height:${body.firstElementChild.offsetHeight}px` }), options, probeErase.row, characters)
          const heights = unseen.map((tool) => {
            // Number is the one tool with an orientation; which direction is picked changes no height.
            const orientation = tool.mode === 'number' && engine.listOrientations().length ? engine.listOrientations()[0] : null
            const versions = tool.mode === 'symbol' ? engine.listVersions(tool.submode) : null
            renderToolOptions(options, tool, { style: tool.styles[0]?.style ?? null, orientation, edges: false, colour: engine.toolTakesColour(tool) ? '#000000' : null, versions, version: null })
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
      mode.render(tool, { style: current.style, secondStyle: settings.secondcolor, orientation, edges: settings.draw_edges, colour: toolColour, versions, version })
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
