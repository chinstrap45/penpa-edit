// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { chipLabel, nameParts, chipTooltip, toolKey, findTool, toolCall } = window.toolGuide
  const { createPinList, createWheel } = window.pinList
  const { el, iconButton, luminance, onDeskReady, readStored, visibleBox, toolNameNodes, fitToolName, onResize } = window.uiKit

  const STORAGE_PREFIX = 'chinstrap.pins:'
  const SHORTCUT_SLOT_BY_CODE = { KeyZ: 0, KeyX: 1, KeyC: 2, KeyV: 3 }
  const SHORTCUT_LABELS = Object.keys(SHORTCUT_SLOT_BY_CODE).map((code) => code.slice('Key'.length))
  const STEP_KEYS = ['Tab', 'Enter']
  const NUMBER_MODE = 'number'
  const EMPTY_NOTE_TEXT = 'Nothing pinned. Use the pin button beside the Mode picker, on a row of its list, or on a Recent chip, to pin a tool.'
  // Colour number `n` is the golden angle times `n` around the hue wheel, so each new colour lands in the widest gap left and no
  // count of pins runs out. Every hue is lit to one luminance: white on 0.16 is 5:1, past WCAG's 4.5:1 for a chip's tab and the
  // Board label, while as light as that allows, so hues are told apart at chip size.
  const GOLDEN_ANGLE_DEG = 137.508
  const PIN_HUE_OFFSET_DEG = 220
  const PIN_SATURATION_PERCENT = 80
  const PIN_LUMINANCE = 0.16
  const LIGHTNESS_STEPS = 20
  const NEUTRAL_COLOUR = 'var(--ui-neutral-colour)'
  const PIN_SHAPE = '<path d="M5.5 1.5h5l-.8 4.2 2.3 2.8H4l2.3-2.8z"/><path d="M8 8.5v6"/>'
  const UNPIN_ALL_ICON = `${PIN_SHAPE}<path d="M2 2l12 12"/>`
  // A circled minus, not a ×: a tool's name can end in one ("○ △ □ ×, black").
  const REMOVE_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" ' +
        'stroke-linecap="round"><circle cx="8" cy="8" r="6.5"/><path d="M5 8h6"/></svg>'

  function pinColourOfHue (h) {
    const hsl = (lightness) => `hsl(${h} ${PIN_SATURATION_PERCENT}% ${lightness}%)`
    let [dark, light] = [0, 100]
    for (let i = 0; i < LIGHTNESS_STEPS; i++) {
      const mid = (dark + light) / 2;
      [dark, light] = luminance(hsl(mid)) < PIN_LUMINANCE ? [mid, light] : [dark, mid]
    }
    return hsl(Math.floor(dark * 10) / 10)
  }

  // Penpa+ tells Caps Lock by the letter's case against Shift, so a keyboard with it on is read the same here.
  function capsLockIsOn (e) {
    const isLetter = e.key.length === 1 && e.key.toLowerCase() !== e.key.toUpperCase()
    return e.getModifierState('CapsLock') || (isLetter && (e.key === e.key.toUpperCase()) !== e.shiftKey)
  }

  onDeskReady(({ cards, fit }) => {
    const tools = engine.listTools()
    const storageKey = STORAGE_PREFIX + engine.getOriginalPuzzleId()
    const toolOf = (pin) => findTool(tools, pin)

    const isSavedState = (saved) => Array.isArray(saved?.pins) && saved.pins.every((p) => typeof p.mode === 'string')
    const savedState = () => readStored(storageKey, isSavedState, null, 'pins')

    const list = createPinList({ tools, saved: savedState(), seed: () => engine.tabSet() })
    window.pinList.list = list
    // Set by the preset row (`window.pinBoard.offerUndoWith`), which owns the Undo line.
    let offerUndo = null

    const pinColour = (pin) => pinColourOfHue((PIN_HUE_OFFSET_DEG + list.colourNumber(pin) * GOLDEN_ANGLE_DEG) % 360)

    function save () {
      localStorage.setItem(storageKey, JSON.stringify(list.state()))
    }
    save()

    // Registered first, so a listener another file adds finds the strip drawn.
    list.onChange(() => {
      save()
      render()
    })

    window.uiKeys.describe('Tools', () => (list.length
      ? [
          { keys: STEP_KEYS.join(', '), text: 'Next pinned tool' },
          { keys: STEP_KEYS.map((key) => `Shift+${key}`).join(', '), text: 'Previous pinned tool' },
          { keys: 'Wheel anywhere without a scroll bar', text: 'Down steps the pins like Tab, up like Shift+Tab' },
          {
            keys: SHORTCUT_LABELS.join(' '),
            text: `Jump to pinned tool 1 to ${SHORTCUT_LABELS.length}, except in Number mode`,
            state: engine.getSettings().shortcuts_enabled ? 'On' : 'Off: turn it on in Settings > Keys'
          }
        ]
      : []))

    const setPinTool = (pin) => engine.setTool(toolCall(pin))

    // The engine's `change` comes a frame after the style button, so the style of the tool being left is taken now, and only
    // then is the pin read: `pick()` gives the list's copy as it stands after that.
    function applyPin (pick) {
      followTool()
      setPinTool(pick())
    }

    // A hold lends the tool it shows; the step starts from the tool before it.
    function step (delta) {
      engine.releaseHolds()
      applyPin(() => list.stepFrom(delta, engine.getTool()))
    }

    // Enter does what Tab does, and Penpa+ never sees it, since Penpa+ would step its own Tab set; on a focused button keys.js
    // gives Enter to the button before this runs. With no pins neither key is ours, so the browser keeps them.
    window.uiKeys.add((e) => {
      if (e.type !== 'keydown' || e.ctrlKey || e.metaKey || e.altKey) {
        return
      }
      if (STEP_KEYS.includes(e.key)) {
        if (!list.length) {
          return 'browser'
        }
        e.preventDefault()
        step(e.shiftKey ? -1 : 1)
        return 'ui'
      }
      const slot = SHORTCUT_SLOT_BY_CODE[e.code]
      if (slot !== undefined && engine.getTool().mode !== NUMBER_MODE && !capsLockIsOn(e) && engine.getSettings().shortcuts_enabled) {
        e.preventDefault()
        if (slot < list.length) {
          // As for Tab: a held Shift lends its tool no longer once the solver jumps away from it.
          engine.releaseHolds()
          applyPin(() => list.at(slot))
        }
        return 'ui'
      }
    })

    // The wheel anywhere on the page: down is Tab and up is Shift+Tab, and the page does not scroll under it. Where the pointer is over
    // an element that can scroll, or inside one, the wheel is the page's, so the Rules card, a long list and a board zoomed past its
    // card keep scrolling, and keep doing so at the end of their scroll. The body is `overflow: hidden`, so the page itself never scrolls.
    const wheel = createWheel()
    const canScroll = (node) => {
      const { overflowX, overflowY } = getComputedStyle(node)
      const allows = (overflow) => overflow === 'auto' || overflow === 'scroll'
      return (allows(overflowY) && node.scrollHeight > node.clientHeight) || (allows(overflowX) && node.scrollWidth > node.clientWidth)
    }
    document.addEventListener('wheel', (e) => {
      const overScroller = e.composedPath().some((node) => node instanceof Element && canScroll(node))
      if (!list.length || e.ctrlKey || e.deltaY === 0 || window.uiKeys.popupIsOpen() || overScroller) {
        return
      }
      e.preventDefault()
      const steps = wheel.steps(e)
      for (let i = 0; i < Math.abs(steps); i++) {
        step(Math.sign(steps))
      }
    }, { passive: false })

    const strip = el('div', { class: 'ui-pins' })
    cards.pins.body.replaceChildren(strip)
    let chips = []
    const fitChips = () => chips.forEach((each) => each.fitName())
    onResize(strip, fitChips)
    // The strip's rows are told apart by their tops; with no pin, its one row is the empty note.
    fit.pinsCardHeightAtThreeRows = () => {
      const items = [...strip.children]
      const rows = new Set(items.map((item) => item.offsetTop)).size
      // A strip with no gap set reads `normal`, which is none.
      const rowHeight = Math.max(0, ...items.map((item) => item.offsetHeight)) + (parseFloat(getComputedStyle(strip).rowGap) || 0)
      return cards.pins.node.offsetHeight + Math.max(0, 3 - rows) * rowHeight
    }

    const unpinAll = iconButton(UNPIN_ALL_ICON, 'Unpin all', () => {
      list.replace([], (undo) => offerUndo('Unpinned all.', 'Undo unpin all', undo))
    })
    unpinAll.node.classList.add('ui-unpin-all')
    cards.pins.head.append(unpinAll.node)

    let dragged = null

    // The hold key works only in Sudoku, where `holdTools` lists it.
    function chipTitle (pin, slot, hidden) {
      const jumpKey = engine.getSettings().shortcuts_enabled ? SHORTCUT_LABELS[slot] : undefined
      const holdKey = engine.holdTools().find((hold) => toolKey(hold.tool) === toolKey(pin))?.key
      const keys = [...(jumpKey ? [jumpKey] : []), ...(holdKey ? [`hold ${holdKey}`] : [])]
      const name = chipTooltip(toolOf(pin), hidden)
      return keys.length ? `${name} (${keys.join(', ')})` : name
    }

    function chip (pin, slot, current) {
      const label = chipLabel(toolOf(pin))
      const shortcut = SHORTCUT_LABELS[slot]
      const text = el('span', { class: 'ui-chip-label' })
      // The space is not drawn (flex items drop it); it keeps the chip's text readable as "Z Wall".
      const main = el('button', {
        type: 'button',
        class: 'ui-chip-main',
        'aria-pressed': String(current),
        'aria-label': [shortcut, label].filter(Boolean).join(' ')
      }, [el('span', { class: 'ui-chip-num' }, [shortcut ?? '']), ' ', text])
      let hidden = false
      const refreshTitle = () => main.setAttribute('title', chipTitle(pin, slot, hidden))
      const fitName = () => {
        hidden = fitToolName(text, nameParts(toolOf(pin)))
        refreshTitle()
      }
      const unpin = el('button', { type: 'button', class: 'ui-chip-unpin', 'aria-label': `Unpin ${label}`, title: `Unpin ${label}` })
      unpin.innerHTML = REMOVE_ICON
      const choose = () => {
        applyPin(() => list.at(list.indexOf(pin)))
        main.blur()
      }
      main.addEventListener('click', choose)
      // Turning shortcuts on or off changes no chip and fires no engine `change`, so the title is read again as the chip is reached.
      main.addEventListener('pointerenter', refreshTitle)
      main.addEventListener('focus', refreshTitle)
      unpin.addEventListener('click', () => {
        removePin(pin)
        unpin.blur()
      })
      const node = el('div', { class: `ui-chip${current ? ' is-current' : ''}`, style: `--ui-pin-colour:${pinColour(pin)}`, draggable: 'true' }, [main, unpin])
      node.addEventListener('dragstart', (e) => {
        dragged = pin
        e.dataTransfer.effectAllowed = 'move'
        // Firefox starts no drag without some data.
        e.dataTransfer.setData('text/plain', label)
      })
      // A press that moved a few pixels before the release starts a drag, and a drag suppresses `click`: one that ends on
      // the chip's own button is the solver's click. A reorder redraws the strip and detaches this button, which no point is over.
      node.addEventListener('dragend', (e) => {
        dragged = null
        if (main.contains(document.elementFromPoint(e.clientX, e.clientY))) {
          choose()
        }
      })
      node.addEventListener('dragover', (e) => {
        if (dragged) {
          e.preventDefault()
        }
      })
      node.addEventListener('drop', (e) => {
        if (dragged) {
          e.preventDefault()
          const { left, width } = node.getBoundingClientRect()
          list.move(dragged, pin, e.clientX < left + width / 2)
        }
      })
      return { node, fitName }
    }

    const unpinUndoOffer = (tool) => {
      const label = chipLabel(toolOf(tool))
      return (undo) => offerUndo(`Unpinned ${label}.`, `Undo unpin of ${label}`, undo)
    }
    const removePin = (tool) => list.remove(tool, unpinUndoOffer(tool))
    const togglePin = (tool) => list.toggle(tool, unpinUndoOffer(tool))

    const pinIcon = (filled) => '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" stroke="currentColor" stroke-width="1.5" ' +
            `stroke-linejoin="round" stroke-linecap="round" fill="${filled ? 'currentColor' : 'none'}">${PIN_SHAPE}</svg>`

    // A pin icon button for whatever tool `toolNow()` returns: pressed while that tool is pinned, hidden for a tool the link
    // does not list. `sync()` redraws it, and only touches the DOM when what it shows changed: `change` fires on every write
    // Penpa+ makes to its page, the timer's tick and a board redraw included, and most leave the pin as it was. A `shortcut`
    // names its key in the label, where the tool's name would be.
    function pinToggle (toolNow, shortcut = null) {
      const button = el('button', { type: 'button', class: 'ui-pin-toggle' })
      let drawn = ''
      function sync () {
        const tool = toolNow()
        const known = toolOf(tool)
        const pinned = list.has(tool)
        const now = `${known ? chipLabel(known) : ''}/${pinned}`
        if (now === drawn) {
          return
        }
        drawn = now
        button.hidden = !known
        button.setAttribute('aria-pressed', String(pinned))
        const verb = pinned ? 'Unpin' : 'Pin'
        const label = shortcut ? `${verb} (${shortcut})` : `${verb} ${known ? chipLabel(known) : ''}`.trim()
        button.setAttribute('aria-label', label)
        button.setAttribute('title', label)
        button.innerHTML = pinIcon(pinned)
      }
      button.addEventListener('click', () => {
        togglePin(toolNow())
        button.blur()
      })
      sync()
      return { node: button, sync }
    }

    const modePin = pinToggle(() => engine.getTool())
    cards.mode.body.querySelector('.ui-picker-row').append(modePin.node)

    const { PIN_SHORTCUT, PIN_SLOT } = window.modeTree
    const rowPins = [...cards.mode.body.querySelectorAll(`.ui-trow[data-mode] .${PIN_SLOT}`)].map((slot) => {
      const { mode, submode } = slot.parentElement.dataset
      const toggle = pinToggle(() => ({ mode, submode: submode || null }), PIN_SHORTCUT)
      toggle.node.setAttribute('tabindex', '-1')
      slot.append(toggle.node)
      return toggle
    })
    window.uiKeys.describe('Tools', [{ keys: PIN_SHORTCUT, text: 'With a tool focused in the Mode picker, pin or unpin it' }])

    const flash = el('div', { class: 'ui-flash', 'aria-hidden': 'true' })
    cards.board.node.append(flash)

    // The flash sits at the top of the grid's visible part, centred: the board canvas's box cut to what the body shows, so a
    // zoomed or scrolled board keeps it in view. The canvas, not the board's wrapper, which also holds the coordinate bands.
    const FLASH_INSET_PX = 6
    function placeFlash () {
      const card = cards.board.node.getBoundingClientRect()
      const view = visibleBox(cards.board.body)
      const canvas = [...cards.board.body.querySelectorAll('canvas')].find((c) => c.offsetWidth > 0).getBoundingClientRect()
      const left = Math.max(view.left, canvas.left)
      const right = Math.min(view.right, canvas.right)
      const top = Math.max(view.top, canvas.top)
      // A board scrolled out of the body's view leaves no overlap: the flash then sits on the body's own top edge.
      const box = left < right && top < view.bottom ? { left, right, top } : view
      flash.style.left = `${(box.left + box.right) / 2 - card.left}px`
      flash.style.top = `${box.top - card.top + FLASH_INSET_PX}px`
    }

    const FLASH_KEYFRAMES = [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.55 }, { opacity: 0, offset: 1 }]
    const FLASH_MS = 800

    // Each call starts the fade again; the name fades out on its own.
    function flashTool (tool, colour) {
      flash.replaceChildren(...toolNameNodes(nameParts(tool)))
      flash.style.setProperty('--ui-flash-colour', colour)
      placeFlash()
      flash.getAnimations().forEach((animation) => animation.cancel())
      flash.animate(FLASH_KEYFRAMES, { duration: FLASH_MS, easing: 'ease-out' })
    }

    let lastKey = null
    let drawn = ''

    // A tool that was just landed on, by a pin or by a pick that matches one, comes back with that pin's style; while it
    // stays current a style change is the pin's new one.
    function followTool () {
      // A tool a hold lends is no landing: it flashes nothing and changes no pin.
      if (engine.getState().held) {
        return
      }
      const current = engine.getTool()
      const index = list.land(current)
      const landed = lastKey !== null && toolKey(current) !== lastKey
      lastKey = toolKey(current)
      const tool = findTool(tools, current)
      if (landed && tool) {
        flashTool(tool, index >= 0 ? pinColour(current) : NEUTRAL_COLOUR)
      }
      if (index < 0) {
        return
      }
      const pin = list.at(index)
      // Straight to the engine: `applyPin` would first take the style just landed with as the pin's own.
      if (landed && pin.style !== null && pin.style !== current.style) {
        setPinTool(pin)
      } else if (pin.style !== current.style) {
        list.setStyle(current, current.style)
        save()
      }
    }

    function render () {
      followTool()
      // Between two unpinned tools the signature holds, yet the Mode card's pin names the new one.
      modePin.sync()
      rowPins.forEach((toggle) => toggle.sync())
      const pins = list.snapshot()
      const index = list.indexOf(engine.getTool())
      const signature = JSON.stringify([pins, index])
      if (signature === drawn) {
        return
      }
      drawn = signature
      unpinAll.node.disabled = !list.length
      chips = pins.map((pin, i) => chip(pin, i, i === index))
      strip.replaceChildren(...(chips.length ? chips.map((each) => each.node) : [el('p', { class: 'ui-pins-empty' }, [EMPTY_NOTE_TEXT])]))
      fitChips()
      cards.board.node.style.setProperty('--ui-tool-colour', index >= 0 ? pinColour(pins[index]) : NEUTRAL_COLOUR)
      // The Board label's tab, drawn only for a pinned tool; blank for a pin past the shortcut keys.
      cards.board.toolTab.hidden = index < 0
      cards.board.toolTab.textContent = SHORTCUT_LABELS[index] ?? ''
    }

    // The pin buttons are drawn here; the pins themselves are `window.pinList.list`.
    window.pinBoard = { toggleButton: pinToggle, offerUndoWith: (show) => { offerUndo = show } }

    render()
    engine.on('change', render)
  })
})()
