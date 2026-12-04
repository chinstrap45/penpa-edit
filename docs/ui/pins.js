// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { chipLabel, nameParts, chipTooltip, toolKey, findTool, toolCall } = window.toolGuide
  const { createPinList, createWheel, pinPaint } = window.pinList
  const { el, iconButton, onDeskReady, readStored, fitToolName, chipStrip } = window.uiKit

  const STORAGE_PREFIX = 'chinstrap.pins:'
  const SHORTCUT_SLOT_BY_CODE = { KeyZ: 0, KeyX: 1, KeyC: 2, KeyV: 3 }
  const SHORTCUT_LABELS = Object.keys(SHORTCUT_SLOT_BY_CODE).map((code) => code.slice('Key'.length))
  const STEP_KEYS = ['Tab', 'Enter']
  const NUMBER_MODE = 'number'
  const NEUTRAL_COLOUR = 'var(--ui-neutral-colour)'
  const PIN_SHAPE = '<path d="M5.5 1.5h5l-.8 4.2 2.3 2.8H4l2.3-2.8z"/><path d="M8 8.5v6"/>'
  const UNPIN_ALL_ICON = `${PIN_SHAPE}<path d="M2 2l12 12"/>`
  // A circled minus, not a ×: a tool's name can end in one ("○ △ □ ×, black").
  const REMOVE_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" ' +
        'stroke-linecap="round"><circle cx="8" cy="8" r="6.5"/><path d="M5 8h6"/></svg>'

  const pinIcon = (filled, size = 14) => `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" stroke="currentColor" ` +
        `stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" fill="${filled ? 'currentColor' : 'none'}">${PIN_SHAPE}</svg>`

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

    const paintOf = (pin) => pinPaint(list.colourNumber(pin))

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
            state: engine.getSettings().shortcuts_enabled ? 'On' : 'Off: turn it on in Settings > Help'
          }
        ]
      : []))

    const slotKey = (slot) => (engine.getSettings().shortcuts_enabled ? SHORTCUT_LABELS[slot] : undefined)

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
    const drawChips = chipStrip(strip)
    fit.pinsCardHeightAtThreeRows = () => {
      const items = [...strip.children]
      const rows = new Set(items.map((item) => item.offsetTop)).size
      // A strip with no gap set reads `normal`, which is none.
      const rowHeight = Math.max(0, ...items.map((item) => item.offsetHeight)) + (parseFloat(getComputedStyle(strip).rowGap) || 0)
      return cards.pins.node.offsetHeight + Math.max(0, 3 - rows) * rowHeight
    }

    let chips = []
    // The hint is the one line that says how to pin; 0 for a closed card, whose head measures nothing.
    function widthForHint () {
      const { node, head } = cards.pins
      head.style.width = 'max-content'
      const width = head.getBoundingClientRect().width
      head.style.width = ''
      return width && Math.ceil(width) + node.offsetWidth - node.clientWidth
    }
    fit.pinsCardWidthUncut = () => {
      if (!chips.length) {
        return widthForHint()
      }
      // Under max-content columns each chip takes the width its whole name needs.
      strip.style.gridTemplateColumns = 'repeat(2, max-content)'
      chips.forEach((chip) => chip.fitName())
      const widest = Math.max(...chips.map((chip) => chip.node.getBoundingClientRect().width))
      const around = cards.pins.node.offsetWidth - strip.clientWidth
      strip.style.gridTemplateColumns = ''
      chips.forEach((chip) => chip.fitName())
      // A strip with no gap set reads `normal`, which is none.
      return Math.ceil(2 * widest + (parseFloat(getComputedStyle(strip).columnGap) || 0)) + around
    }

    const unpinAll = iconButton(UNPIN_ALL_ICON, 'Unpin all', () => {
      list.replace([], (undo) => offerUndo('Unpinned all.', 'Undo unpin all', undo))
    })
    unpinAll.node.classList.add('ui-unpin-all')
    // Assistive tech reads the words in the icon's place, and so does the tooltip, which has the line when it is cut.
    const PIN_BUTTON_WORDS = 'the pin button'
    const hintAround = (pinWords) => ['Click ', ...pinWords, ' beside a tool in Mode to pin it']
    const hintIcon = el('span', { class: 'ui-pins-hint-icon' })
    hintIcon.innerHTML = pinIcon(false, 12)
    const hint = el('p', { class: 'ui-pins-hint', title: hintAround([PIN_BUTTON_WORDS]).join('') },
      hintAround([hintIcon, el('span', { class: 'ui-sr-only' }, [PIN_BUTTON_WORDS])]))
    cards.pins.head.append(hint, unpinAll.node)

    // A picture of where the pins will go, one per shortcut key: nothing to click, and nothing for assistive tech.
    const emptySlot = (slot) => el('div', { class: 'ui-slot', 'aria-hidden': 'true' }, [el('span', { class: 'ui-chip-num' }, [slotKey(slot) ?? ''])])

    let dragged = null

    // The hold key works only in Sudoku, where `holdTools` lists it.
    function chipTitle (pin, slot, hidden) {
      const jumpKey = slotKey(slot)
      const holdKey = engine.holdTools().find((hold) => toolKey(hold.tool) === toolKey(pin))?.key
      const keys = [...(jumpKey ? [jumpKey] : []), ...(holdKey ? [`hold ${holdKey}`] : [])]
      const name = chipTooltip(toolOf(pin), hidden)
      return keys.length ? `${name} (${keys.join(', ')})` : name
    }

    function chip (pin, slot, current) {
      const label = chipLabel(toolOf(pin))
      const shortcut = slotKey(slot)
      const text = el('span', { class: 'ui-chip-label' })
      // The space is not drawn (flex items drop it); it keeps the chip's text readable as "Z Wall".
      const main = el('button', {
        type: 'button',
        class: 'ui-chip-main',
        'aria-pressed': String(current),
        'aria-label': [shortcut, label].filter(Boolean).join(' ')
      }, [el('span', { class: 'ui-chip-num' }, [shortcut ?? '']), ' ', text])
      const fitName = () => main.setAttribute('title', chipTitle(pin, slot, fitToolName(text, nameParts(toolOf(pin)))))
      const unpin = el('button', { type: 'button', class: 'ui-chip-unpin', 'aria-label': `Unpin ${label}`, title: `Unpin ${label}` })
      unpin.innerHTML = REMOVE_ICON
      const choose = () => {
        applyPin(() => list.at(list.indexOf(pin)))
        main.blur()
      }
      main.addEventListener('click', choose)
      unpin.addEventListener('click', () => {
        removePin(pin)
        unpin.blur()
      })
      const { colour, ink, ring } = paintOf(pin)
      const style = `--ui-pin-colour:${colour};--ui-pin-ink:${ink};--ui-pin-ring:${ring}`
      const node = el('div', { class: `ui-chip${current ? ' is-current' : ''}`, style, draggable: 'true' }, [main, unpin])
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
    window.uiKeys.describe('Tools', [{ keys: PIN_SHORTCUT, text: 'With a tool focused or highlighted in the Mode picker, pin or unpin it' }])

    let lastKey = null
    let drawn = ''

    // A tool that was just landed on, by a pin or by a pick that matches one, comes back with that pin's style; while it
    // stays current a style change is the pin's new one.
    function followTool () {
      // A tool a hold lends is no landing: it changes no pin.
      if (engine.getState().held) {
        return
      }
      const current = engine.getTool()
      const index = list.land(current)
      const landed = lastKey !== null && toolKey(current) !== lastKey
      lastKey = toolKey(current)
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

    // The Board card's frame and label wear the current pin's colours; with none, desk.css's neutral ones.
    function paintBoard (paint) {
      const { style } = cards.board.node
      style.setProperty('--ui-tool-colour', paint?.colour ?? NEUTRAL_COLOUR)
      style.setProperty('--ui-tool-ink', paint?.ink ?? '')
      style.setProperty('--ui-tool-ring', paint?.ring ?? '')
    }

    function render () {
      followTool()
      // Between two unpinned tools the signature holds, yet the Mode card's pin names the new one.
      modePin.sync()
      rowPins.forEach((toggle) => toggle.sync())
      const pins = list.snapshot()
      const index = list.indexOf(engine.getTool())
      const signature = JSON.stringify([pins, index, engine.getSettings().shortcuts_enabled])
      if (signature === drawn) {
        return
      }
      drawn = signature
      unpinAll.node.hidden = !list.length
      hint.hidden = list.length > 0
      chips = pins.map((pin, i) => chip(pin, i, i === index))
      drawChips(chips, ...SHORTCUT_LABELS.map((_, slot) => emptySlot(slot)))
      paintBoard(index >= 0 ? paintOf(pins[index]) : null)
      cards.board.showKeycapTab(index < 0 ? null : slotKey(index) ?? '')
    }

    // The pin buttons are drawn here; the pins themselves are `window.pinList.list`.
    window.pinBoard = { toggleButton: pinToggle, offerUndoWith: (show) => { offerUndo = show } }

    render()
    engine.on('change', render)
  })
})()
