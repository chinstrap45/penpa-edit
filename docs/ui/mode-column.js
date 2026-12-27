// The first pins beside the keypad, in one column or two, and the tool in use where it is none of them. A tap picks one, a tap on the
// one in use opens or closes its choices in the keypad, and a hold shows its full name and Unpin, or Pin.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, undoBar } = window.uiKit
  const { findTool, toolKey, toolCall, toolRef, chipTooltip, placeTool } = window.toolGuide
  const { createFollower } = window.pinList
  const { inkOn, styleSample } = window.stylePictures

  const PLACES = 8
  const PLACES_IN_ONE_COLUMN = 4
  const HOLD_MS = 400
  // A finger that has moved further is no longer holding.
  const HOLD_SLACK_PX = 8
  const ARROW = '<svg class="ph-arrow" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>'

  function createModeColumn (tools, pins, keypad) {
    const node = el('div', { class: 'ph-modes', role: 'group', 'aria-label': 'Pinned modes' })
    const follow = createFollower(pins)
    // Its Undo stands in the place of the pin just removed until the offer ends, so no other pin moves meanwhile.
    const offer = undoBar(() => draw())
    let removed = null
    let drawn = ''

    const nameOf = (pin) => placeTool(findTool(tools, pin)).plainName
    const fullNameOf = (pin) => chipTooltip(findTool(tools, pin), true)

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
      window.phoneSheet.open(fullNameOf(pin), [button])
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
            act()
          }, HOLD_MS)
        }
      })
      button.addEventListener('pointermove', (e) => {
        if (start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > HOLD_SLACK_PX) {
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
        bar.style.background = style.swatch
        bar.style.color = inkOn(style.swatch)
      }
      return bar
    }

    function modeButton (pin, isCurrent) {
      const behind = isCurrent ? keypad.choicesBehind() : null
      const button = el('button', { type: 'button', class: 'ph-mode', 'aria-pressed': String(isCurrent) }, [el('span', { class: 'ph-mode-name' }, [nameOf(pin)])])
      button.style.setProperty('--ph-longest-word', Math.max(...nameOf(pin).split(' ').map((word) => word.length)))
      if (behind) {
        const isOpen = keypad.isChoosing()
        button.setAttribute('aria-expanded', String(isOpen))
        button.setAttribute('aria-label', `${nameOf(pin)}, tap for ${isOpen ? 'the keys' : behind}`)
        button.append(strip(findTool(tools, pin), isOpen))
      }
      button.addEventListener('click', () => pick(pin))
      onHold(button, () => openHeld(pin))
      return button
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
      const shown = places.slice(0, PLACES)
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
    }

    pins.onChange(draw)
    return { node, draw }
  }

  window.modeColumn = { createModeColumn, PLACES }
})()
