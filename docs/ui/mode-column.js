// The first pins beside the keypad, in one column or two, then the last tools used that are not pinned, in what is left of one column.
// A tap picks one, a tap on the one in use opens or closes its choices in the keypad, and a hold shows its names and Unpin, or Pin.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, undoBar, icon16 } = window.uiKit
  const { findTool, toolKey, toolCall, toolRef } = window.toolGuide
  const { createFollower } = window.pinList
  const { styleSample } = window.stylePictures
  const { toolPicture, toolName, penpaName, wrappingName, shapeSetsOf } = window.toolPictures

  const PLACES = 8
  const PLACES_IN_ONE_COLUMN = 4
  const { HOLD_MS, DRAG_START_PX } = window.boardTouch
  const ARROW = '<svg class="ph-arrow" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>'
  const PLUS = icon16('<path d="M8 2.5v11M2.5 8h11"/>')

  const isAmong = (places, tool) => places.some((place) => toolKey(place) === toolKey(tool))

  const faceOf = (picture, name, more = []) => el('span', { class: 'ph-mode-face' }, [picture, el('span', { class: 'ph-mode-name' }, [name]), ...more])

  function createModeColumn (tools, pins, keypad, onAdd) {
    const node = el('div', { class: 'ph-modes', role: 'group', 'aria-label': 'Pinned modes' })
    const follow = createFollower(pins)
    // Its Undo stands in the place of the pin just removed until the offer ends, so no other pin moves meanwhile.
    const offer = undoBar(drawSoon)
    let removed = null
    // For this visit only. Each keeps its place until it leaves, so picking one moves none.
    let recent = []
    let uses = 0
    let drawn = ''

    const { setOf } = shapeSetsOf(tools)
    // Of a tool that is a Shape in one of several sizes, or none.
    const sizeOf = (tool) => (setOf(tool)?.isSized ? setOf(tool).variants.filter((variant) => variant.tool === tool).map(({ name }) => name) : [])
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
        // A style just chosen for the tool being left may not have been told as a change yet.
        draw()
        engine.setTool(toolCall(pins.has(pin) ? pins.at(pins.indexOf(pin)) : pin))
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
        faceOf(toolPicture(tool), wrappingName(tool), sizeOf(tool).map((size) => el('span', { class: 'ph-mode-size' }, [size])))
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

    function addButton () {
      const picture = el('span', { class: 'ph-picture', 'aria-hidden': 'true' })
      picture.innerHTML = PLUS
      const button = el('button', { type: 'button', class: 'ph-mode ph-add', 'aria-label': 'Add tools' }, [faceOf(picture, 'Add tools')])
      button.addEventListener('click', onAdd)
      return button
    }

    const longestUnused = () => recent.reduce((oldest, entry) => (entry.used < oldest.used ? entry : oldest))

    // Brings `recent` up to the tool in use, with no more than `room` in it. A tool in `places` has its button already.
    function noteUse (current, places, room) {
      recent = recent.filter(({ tool }) => !pins.has(tool))
      while (recent.length > room) {
        recent.splice(recent.indexOf(longestUnused()), 1)
      }
      // A tool a held Shift or Ctrl lends goes back when the key comes up.
      if (room === 0 || engine.getState().held || !findTool(tools, current) || isAmong(places, current)) {
        return
      }
      const entry = { tool: toolRef(current), used: ++uses }
      // Another size of a shape takes the place of the one before it.
      const set = setOf(current)
      const at = recent.findIndex(({ tool }) => toolKey(tool) === toolKey(current) || (set && setOf(tool) === set))
      if (at !== -1) {
        recent[at] = entry
      } else if (recent.length < room) {
        recent.push(entry)
      } else {
        recent[recent.indexOf(longestUnused())] = entry
      }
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

    // An unpin changes the pins before it offers its Undo, and an Undo ends its offer before it changes them: drawn in between, the tool
    // in use would be neither pinned nor just removed, and would take another's place.
    function drawSoon () {
      queueMicrotask(draw)
    }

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
      const hasAdd = places.length === 0
      const room = Math.max(0, PLACES_IN_ONE_COLUMN - places.length - (hasAdd ? 1 : 0))
      noteUse(current, places, room)
      // By the pins alone: a second column for a tool in use would change the size of the keys.
      const columns = places.length > PLACES_IN_ONE_COLUMN ? 2 : 1
      const shown = [...places.slice(0, PLACES), ...recent.map(({ tool }) => tool)]
      if (room === 0 && findTool(tools, current) && !isAmong(shown, current)) {
        const last = Math.min(shown.length, columns * PLACES_IN_ONE_COLUMN - 1)
        // An Undo there keeps its place.
        shown[removed && removed.at === last ? last - 1 : last] = toolRef(current)
      }
      const removedKey = removed && toolKey(removed.pin)
      const signature = JSON.stringify([shown.map(toolKey), hasAdd, removedKey, toolKey(current), current.style, keypad.choicesBehind(), keypad.isChoosing()])
      if (signature === drawn) {
        return
      }
      drawn = signature
      const focusedAt = [...node.children].findIndex((place) => place.contains(document.activeElement))
      node.dataset.columns = columns
      node.replaceChildren(...shown.map((pin) => (toolKey(pin) === removedKey ? offer.node : modeButton(pin, toolKey(pin) === toolKey(current)))), ...(hasAdd ? [addButton()] : []))
      fitNames()
      if (focusedAt !== -1) {
        const place = node.children[Math.min(focusedAt, node.children.length - 1)]
        ;(place.matches('button') ? place : place.querySelector('button')).focus({ preventScroll: true })
      }
    }

    pins.onChange(drawSoon)
    return { node, draw }
  }

  window.modeColumn = { createModeColumn, PLACES }
})()
