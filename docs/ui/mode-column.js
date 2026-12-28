// The first pins beside the keypad, in one column or two, or with no pins the tools its answer check calls for, and the tool in use where it is none of them. A tap picks one, a tap on the
// one in use opens or closes its choices in the keypad, and a hold shows its names and Unpin, or Pin.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, undoBar } = window.uiKit
  const { findTool, toolKey, toolCall, toolRef, toolOfKey } = window.toolGuide
  const { createFollower } = window.pinList
  const { styleSample } = window.stylePictures
  const { toolPicture, toolName, penpaName, wrappingName } = window.toolPictures

  const PLACES = 8
  const PLACES_IN_ONE_COLUMN = 4
  // For each layer an answer check compares, the tools that draw its marks. Digits writes one figure in a cell, Number more.
  const ANSWER_TOOLS = {
    surface: ['surface/'],
    number: ['sudoku/1', 'number/1'],
    loopline: ['line/1'],
    loopedge: ['lineE/1'],
    wall: ['wall/'],
    square: ['symbol/square_LL'],
    circle: ['combi/blwh'],
    tri: ['combi/shaka'],
    arrow: ['combi/arrowS'],
    math: ['combi/magnets'],
    battleship: ['combi/battleship'],
    tent: ['combi/tents'],
    star: ['combi/star'],
    akari: ['combi/akari'],
    mine: ['combi/mines']
  }
  const { HOLD_MS, DRAG_START_PX } = window.boardTouch
  const ARROW = '<svg class="ph-arrow" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>'

  // A layer or a tool this grid has no use for is left out.
  function answerTools (tools) {
    return engine.getCheckedLayers().flatMap((layer) => ANSWER_TOOLS[layer] ?? []).map(toolOfKey).filter((tool) => findTool(tools, tool))
  }

  function createModeColumn (tools, pins, keypad) {
    const node = el('div', { class: 'ph-modes', role: 'group', 'aria-label': 'Pinned modes' })
    const follow = createFollower(pins)
    // Its Undo stands in the place of the pin just removed until the offer ends, so no other pin moves meanwhile.
    const offer = undoBar(() => draw())
    let removed = null
    let drawn = ''

    const nameOf = (pin) => toolName(findTool(tools, pin))
    const bothNamesOf = (pin) => [nameOf(pin), penpaName(findTool(tools, pin))].filter(Boolean).join(': ')

    function unpin (pin) {
      const at = pins.indexOf(pin)
      pins.remove(pin, (undo) => {
        removed = { pin, at }
        offer.show(`Unpinned ${nameOf(pin)}.`, `Undo unpin of ${nameOf(pin)}`, undo)
      })
    }

    function openHeld (pin) {
      const isPinned = pins.has(pin)
      const button = el('button', { type: 'button', class: 'ph-row' }, [isPinned ? 'Unpin' : 'Pin'])
      button.addEventListener('click', () => {
        window.phoneSheet.close()
        if (isPinned) {
          unpin(pin)
        } else {
          pins.toggle(pin)
        }
      })
      window.phoneSheet.open(bothNamesOf(pin), [button])
    }

    function onHold (button, act) {
      let timer = null
      let start = null
      let isHeld = false
      const stop = () => clearTimeout(timer)
      button.addEventListener('pointerdown', (e) => {
        stop()
        isHeld = false
        if (e.isPrimary && e.button === 0) {
          start = e
          timer = setTimeout(() => {
            isHeld = true
            window.vibration.tick('hold')
            act()
          }, HOLD_MS)
        }
      })
      button.addEventListener('pointermove', (e) => {
        if (start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > DRAG_START_PX) {
          stop()
        }
      })
      button.addEventListener('pointerup', stop)
      button.addEventListener('pointercancel', stop)
      // The click of a lifted finger would land on the sheet that has just opened under it.
      button.addEventListener('touchend', (e) => {
        if (isHeld && e.cancelable) {
          e.preventDefault()
        }
      })
      button.addEventListener('contextmenu', (e) => e.preventDefault())
    }

    function pick (pin) {
      if (toolKey(pin) !== toolKey(engine.getTool())) {
        follow()
        engine.setTool(toolCall(pins.at(pins.indexOf(pin))))
      } else if (keypad.choicesBehind()) {
        keypad.toggleChoices()
      }
    }

    function strip (tool, isOpen) {
      const style = tool.styles.find((entry) => entry.style === engine.getTool().style)
      const bar = el('span', { class: 'ph-strip', 'aria-hidden': 'true' })
      bar.classList.toggle('is-open', isOpen)
      bar.classList.toggle('is-on-white', Boolean(style?.sample))
      bar.innerHTML = `${style && !style.swatch ? styleSample(style.name, null, style.sample, null) : ''}${ARROW}`
      if (style?.swatch) {
        bar.prepend(el('span', { class: 'ph-colour', style: `background:${style.swatch}` }))
      }
      return bar
    }

    function modeButton (pin, isCurrent) {
      const behind = isCurrent ? keypad.choicesBehind() : null
      const tool = findTool(tools, pin)
      const button = el('button', { type: 'button', class: 'ph-mode', 'aria-pressed': String(isCurrent), 'aria-label': nameOf(pin) }, [
        el('span', { class: 'ph-mode-face' }, [toolPicture(tool), el('span', { class: 'ph-mode-name' }, [wrappingName(tool)])])
      ])
      if (behind) {
        const isOpen = keypad.isChoosing()
        button.setAttribute('aria-expanded', String(isOpen))
        button.setAttribute('aria-label', `${nameOf(pin)}, tap for ${isOpen ? 'the keys' : behind}`)
        button.append(strip(tool, isOpen))
      }
      button.addEventListener('click', () => pick(pin))
      onHold(button, () => openHeld(pin))
      return button
    }

    // A name with no room under its picture is drawn smaller, and one that still has none is left out.
    const FITS = ['', 'is-tight', 'is-picture']
    function fitNames () {
      node.querySelectorAll('.ph-mode').forEach((button) => {
        const [face] = button.children
        FITS.some((fit) => {
          button.classList.remove(...FITS.filter(Boolean))
          if (fit) {
            button.classList.add(fit)
          }
          return face.scrollWidth <= face.clientWidth && face.scrollHeight <= face.clientHeight
        })
      })
    }
    new ResizeObserver(fitNames).observe(node)

    // Drawn again only when what it shows has changed, or a button would go from under the finger that holds it.
    function draw () {
      follow()
      if (removed && (!offer.isShown() || pins.has(removed.pin))) {
        removed = null
      }
      const current = engine.getTool()
      const places = pins.snapshot()
      if (removed) {
        places.splice(removed.at, 0, removed.pin)
      }
      const shown = (places.length ? places : answerTools(tools)).slice(0, PLACES)
      if (findTool(tools, current) && !shown.some((place) => toolKey(place) === toolKey(current))) {
        shown[Math.min(shown.length, PLACES - 1)] = toolRef(current)
      }
      const removedKey = removed && toolKey(removed.pin)
      const signature = JSON.stringify([shown.map(toolKey), removedKey, toolKey(current), current.style, keypad.choicesBehind(), keypad.isChoosing()])
      if (signature === drawn) {
        return
      }
      drawn = signature
      node.dataset.columns = shown.length > PLACES_IN_ONE_COLUMN ? 2 : Math.min(1, shown.length)
      node.replaceChildren(...shown.map((pin) => (toolKey(pin) === removedKey ? offer.node : modeButton(pin, toolKey(pin) === toolKey(current)))))
      fitNames()
    }

    pins.onChange(draw)
    return { node, draw }
  }

  window.modeColumn = { createModeColumn, answerTools, PLACES }
})()
