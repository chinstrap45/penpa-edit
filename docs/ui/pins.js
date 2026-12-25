// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { chipLabel, nameParts, chipTooltip, toolKey, findTool, toolCall } = window.toolGuide
  const { createPinList, createWheel, pinPaint, DARK_LETTER } = window.pinList
  const { el, iconButton, onDeskReady, readStored, toolNameNodes, clamp } = window.uiKit

  const STORAGE_PREFIX = 'chinstrap.pins:'
  // The pins last saved on any page, which a puzzle with no pins of its own starts from (#848). Its name does not start with
  // STORAGE_PREFIX, so a read of "the puzzle's pins" never finds it.
  const LAST_KEY = 'chinstrap.pins-last'
  // The Setter page's one pin set: the givens a setter draws change the puzzle's id, so the id cannot name it (#848).
  const SETTER_KEY = STORAGE_PREFIX + 'setter'
  const SHORTCUT_SLOT_BY_CODE = { KeyZ: 0, KeyX: 1, KeyC: 2, KeyV: 3, KeyB: 4, KeyN: 5 }
  const SHORTCUT_LABELS = Object.keys(SHORTCUT_SLOT_BY_CODE).map((code) => code.slice('Key'.length))
  const STEP_KEYS = ['Tab', 'Enter']
  const NUMBER_MODE = 'number'
  const NEUTRAL_COLOUR = 'var(--ui-neutral-colour)'
  const PIN_SHAPE = '<path d="M5.5 1.5h5l-.8 4.2 2.3 2.8H4l2.3-2.8z"/><path d="M8 8.5v6"/>'
  const UNPIN_ALL_ICON = `${PIN_SHAPE}<path d="M2 2l12 12"/>`
  // A circled minus, not a ×: a tool's name can end in one ("○ △ □ ×, black").
  const REMOVE_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" ' +
        'stroke-linecap="round"><circle cx="8" cy="8" r="6.5"/><path d="M5 8h6"/></svg>'

  // The tool cue (#957): its full height and the least share of it, its clearance from the grid's ink and its whole life.
  const CUE_PX = 34
  const CUE_MIN_SCALE = 0.75
  const CUE_GAP_PX = 3
  const CUE_LIFE_MS = 950

  // The size grows with the text scale like the text beside the icon (#745), so the style names the size once and the attributes
  // are what shows before the stylesheet applies.
  const pinIcon = (filled, size = 14) => `<svg width="${size}" height="${size}" style="width: calc(${size}px * var(--ui-text-scale)); height: calc(${size}px * var(--ui-text-scale))" viewBox="0 0 16 16" aria-hidden="true" stroke="currentColor" ` +
        `stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" fill="${filled ? 'currentColor' : 'none'}">${PIN_SHAPE}</svg>`

  // Where a long word of a pinned name may break, drawn as a hyphen at the line's end (Chris, 2026-12-06, #716): a soft hyphen, so
  // only a chip's label carries it, never the tool catalog's names. A CamelCase word breaks at each case change; any other word
  // that is wider than a chip's label breaks where this table says.
  const SOFT_HYPHEN = '\u00AD'
  const BREAK_POINTS = { battleship: 'Battle|ship', minesweeper: 'Mine|sweeper' }
  const breakable = (name) => name.split(' ').map((word) => {
    const [, letters, trailing] = /^(.*?)([^A-Za-z]*)$/.exec(word)
    const marked = BREAK_POINTS[letters.toLowerCase()]?.replace('|', SOFT_HYPHEN) ?? letters.replace(/([a-z])(?=[A-Z])/g, `$1${SOFT_HYPHEN}`)
    return marked + trailing
  }).join(' ')

  // Penpa+ tells Caps Lock by the letter's case against Shift, so a keyboard with it on is read the same here.
  function capsLockIsOn (e) {
    const isLetter = e.key.length === 1 && e.key.toLowerCase() !== e.key.toUpperCase()
    return e.getModifierState('CapsLock') || (isLetter && (e.key === e.key.toUpperCase()) !== e.shiftKey)
  }

  onDeskReady(({ cards, fit, relayout }) => {
    const tools = engine.listTools()
    const storageKey = engine.isSetterPage ? SETTER_KEY : STORAGE_PREFIX + engine.getOriginalPuzzleId()
    const toolOf = (pin) => findTool(tools, pin)

    const isSavedState = (saved) => Array.isArray(saved?.pins) && saved.pins.every((p) => typeof p.mode === 'string')
    const readPins = (key) => readStored(key, isSavedState, null, 'pins')
    // The Setter page's set is its own: it neither starts from the solve page's last pins nor leaves its pins there.
    const savedState = () => readPins(storageKey) ?? (engine.isSetterPage ? null : readPins(LAST_KEY))

    const list = createPinList({ tools, saved: savedState(), seed: () => engine.tabSet() })
    window.pinList.list = list
    // Set by the preset row (`window.pinBoard.offerUndoWith`), which owns the Undo line.
    let offerUndo = null

    const paintOf = (pin) => pinPaint(list.colourNumber(pin))

    function save () {
      const state = JSON.stringify(list.state())
      localStorage.setItem(storageKey, state)
      if (!engine.isSetterPage) {
        localStorage.setItem(LAST_KEY, state)
      }
    }
    save()

    // Registered first, so a listener another file adds finds the strip drawn.
    list.onChange(() => {
      save()
      render()
      // A narrow desk's column keeps the width its pins' names need.
      relayout()
    })

    // With one pin there is nothing to cycle, so Tab is the browser's and moves the focus.
    const stepKeys = () => STEP_KEYS.filter((key) => key !== 'Tab' || list.length > 1)

    window.uiKeys.describe('Tools', () => (list.length
      ? [
          { keys: stepKeys().join(', '), text: 'Next pinned tool' },
          { keys: stepKeys().map((key) => `Shift+${key}`).join(', '), text: 'Previous pinned tool' },
          { keys: 'Wheel anywhere without a scroll bar', text: 'Down steps forward through the pins, up goes back' },
          {
            keys: SHORTCUT_LABELS.join(' '),
            text: `Jump to pinned tool 1 to ${SHORTCUT_LABELS.length}, except in Number mode`,
            state: engine.getSettings().shortcuts_enabled ? 'On' : 'Off: turn it on in Settings > Keyboard'
          }
        ]
      : []))

    let cue = null
    let cueKey = null
    let cueTimer = null

    function dismissCue () {
      clearTimeout(cueTimer)
      cue?.remove()
      cue = cueKey = null
    }

    // Names `pin`'s tool in the white margin above the grid, never over the grid's ink or the card's title bar; with no room
    // under the title bar, as on a board scrolled past its card's top, there is no cue.
    function showCue (pin) {
      dismissCue()
      const { node: card, body } = cards.board
      const box = body.firstElementChild
      const view = body.getBoundingClientRect()
      const area = engine.getGridArea()
      const ink = engine.getGridInkTop()
      // The light theme's white runs on up the card. The dark theme's, and the white under a coordinate gutter, is the canvas.
      const dark = card.closest('.ui-dark') !== null
      const gutter = parseFloat(getComputedStyle(box).paddingTop)
      const whiteTop = dark || gutter ? Math.max(view.top, box.getBoundingClientRect().top + gutter) : view.top
      const margin = ink - whiteTop
      const scale = clamp((margin - 2 * CUE_GAP_PX) / CUE_PX, CUE_MIN_SCALE, 1)
      const height = CUE_PX * scale
      let top = Math.floor(Math.min(whiteTop + (margin - height) / 2, ink - CUE_GAP_PX - height))
      // A cue too tall for the margin under the column labels goes above them, where there is room.
      const labels = [...body.querySelectorAll('.ui-grid-coordinate[data-axis="column"][data-side="start"]')].map((label) => label.getBoundingClientRect())
      if (labels.some((label) => top < label.bottom)) {
        const above = Math.floor(Math.min(...labels.map((label) => label.top)) - CUE_GAP_PX - height)
        top = above >= view.top ? above : top
      }
      if (top < view.top) {
        return
      }
      // Opaque: 30% of the pin over the margin's own colour, so it reads the same where the card's dark edge lies behind it.
      const brightness = dark ? window.boardView.getBrightness() : 100
      const style = {
        '--ui-pin-colour': paintOf(pin).colour,
        '--ui-cue-ink': DARK_LETTER,
        '--ui-cue-ground': `color-mix(in srgb, white ${brightness}%, black)`,
        '--ui-cue-scale': scale,
        '--ui-cue-height': `${height}px`,
        '--ui-cue-life': `${CUE_LIFE_MS}ms`,
        top: `${top}px`
      }
      cue = el('div', { class: 'ui-cue', 'aria-hidden': 'true', style: Object.entries(style).map((entry) => entry.join(':')).join(';') },
        toolNameNodes(nameParts(toolOf(pin))))
      cueKey = toolKey(pin)
      card.append(cue)
      // Centred on the part of the grid the card shows, and kept inside the card.
      const half = cue.offsetWidth / 2
      const middle = (Math.max(area.left, view.left) + Math.min(area.right, view.right)) / 2
      cue.style.left = `${clamp(middle, view.left + half, view.right - half)}px`
      cueTimer = setTimeout(dismissCue, CUE_LIFE_MS)
    }

    const slotKey = (slot) => (engine.getSettings().shortcuts_enabled ? SHORTCUT_LABELS[slot] : undefined)

    const setPinTool = (pin) => engine.setTool(toolCall(pin))

    // The engine's `change` comes a frame after the style button, so the style of the tool being left is taken now, and only
    // then is the pin read: `pick()` gives the list's copy as it stands after that.
    function applyPin (pick) {
      followTool()
      const pin = pick()
      setPinTool(pin)
      // Here as well as on landing, so a change to the tool in hand shows its cue again.
      showCue(pin)
    }

    // A hold lends the tool it shows; the step starts from the tool before it.
    function step (delta) {
      engine.releaseHolds()
      applyPin(() => list.stepFrom(delta, engine.getTool()))
    }

    // Enter steps the pins as Tab does, and Penpa+ never sees it, since Penpa+ would step its own Tab set; on a focused button keys.js
    // gives Enter to the button before this runs. With no pins neither key is ours, so the browser keeps them.
    window.uiKeys.add((e) => {
      if (e.type !== 'keydown' || e.ctrlKey || e.metaKey || e.altKey) {
        return
      }
      if (STEP_KEYS.includes(e.key)) {
        if (!list.length || !stepKeys().includes(e.key)) {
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

    // The wheel anywhere on the page: down steps forward through the pins and up goes back, and the page does not scroll under it. Where the pointer is over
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
    // 0 with nothing pinned, and for a closed card, whose strip measures nothing: the column's least width is the desk's.
    fit.pinsCardWidthUncut = () => {
      if (!chips.length) {
        return 0
      }
      // Under max-content columns each chip takes the width that wraps nothing of its name.
      strip.style.gridTemplateColumns = 'repeat(2, max-content)'
      const widest = Math.max(...chips.map((chip) => chip.getBoundingClientRect().width))
      const around = cards.pins.node.offsetWidth - strip.clientWidth
      strip.style.gridTemplateColumns = ''
      // A strip with no gap set reads `normal`, which is none.
      return Math.ceil(2 * widest + gapPx(getComputedStyle(strip).columnGap)) + around
    }

    const unpinAll = iconButton(UNPIN_ALL_ICON, 'Unpin all', () => {
      list.replace([], (undo) => offerUndo('Unpinned all.', 'Undo unpin all', undo, { untilPinned: true }))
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

    // A picture of where the next pin will go, with the shortcut key it will take: nothing to click, and nothing for assistive tech.
    const nextSlot = (slot) => el('div', { class: 'ui-slot', 'aria-hidden': 'true' },
      [el('span', { class: 'ui-chip-num' }, [slotKey(slot) ?? '']), el('span', { class: 'ui-slot-text' }, ['Next pin goes here'])])

    let dragged = null

    // The drop line: a `.ui-drop-line` as the desk's card drop uses, in the strip only while a chip is dragged over a place it can land. It
    // is taken out of the strip, not hidden, so the card-move line stays the only `.ui-drop-line` on the page at rest.
    const dropLine = el('div', { class: 'ui-drop-line is-pin', 'aria-hidden': 'true' })
    const hideDropLine = () => dropLine.remove()

    // The line goes when the pointer is over no chip: a gap, the Next pin slot, or off the strip, where a release drops nothing. A chip's own
    // handler, which runs first, has placed the line for a pointer over a chip. `dragenter` and `dragover` both come, as for a chip.
    const overNoChip = (e) => {
      if (dragged && !e.target.closest?.('.ui-chip')) {
        hideDropLine()
      }
    }
    strip.addEventListener('dragenter', overNoChip)
    strip.addEventListener('dragover', overNoChip)
    // Off the strip the browser sends only `dragleave`, and it bubbles from every chip, so only a pointer no longer over the strip counts
    // (a browser may leave `relatedTarget` empty).
    strip.addEventListener('dragleave', (e) => {
      const { left, right, top, bottom } = strip.getBoundingClientRect()
      if (e.clientX <= left || e.clientX >= right || e.clientY <= top || e.clientY >= bottom) {
        hideDropLine()
      }
    })

    // A grid gap reads `normal` where none is set, which is none.
    const gapPx = (value) => parseFloat(value) || 0
    // Half the line's 4px thickness (`.ui-drop-line` in desk.css): the least a vertical line's centre stands from the strip's edge.
    const LINE_HALF_PX = 2

    // Which side of `node` a drop at `e` lands on: the one rule the drop and the line both read. A chip that has its row to itself has
    // its neighbours above and below, else beside it.
    function dropSide (node, e) {
      const { left, top, width, height } = node.getBoundingClientRect()
      const alone = width > strip.clientWidth / 2
      return { alone, before: alone ? e.clientY < top + height / 2 : e.clientX < left + width / 2 }
    }

    // Whether `list.move(dragged, target, before)` would change nothing: the chip dropped on itself, or into the gap it already stands in.
    function movesNothing (target, before) {
      const from = list.indexOf(dragged)
      const into = list.indexOf(target) + (before ? 0 : 1)
      return from === list.indexOf(target) || into === from || into === from + 1
    }

    // Draws the line in the gap on `side` of `node`, in the strip's own coordinates; the gap is the strip's, and a line at the strip's edge is kept inside it.
    function showDropLine (node, { alone, before }) {
      const frame = strip.getBoundingClientRect()
      const box = node.getBoundingClientRect()
      const style = getComputedStyle(strip)
      const x = (value) => value - frame.left - strip.clientLeft + strip.scrollLeft
      const y = (value) => value - frame.top - strip.clientTop + strip.scrollTop
      dropLine.classList.toggle('is-vertical', !alone)
      if (alone) {
        const gap = gapPx(style.rowGap)
        const at = before ? box.top - gap / 2 : box.bottom + gap / 2
        Object.assign(dropLine.style, { left: `${x(box.left)}px`, top: `${y(at)}px`, width: `${box.width}px`, height: '' })
      } else {
        const gap = gapPx(style.columnGap)
        const at = Math.min(Math.max(before ? box.left - gap / 2 : box.right + gap / 2, frame.left + strip.clientLeft + LINE_HALF_PX), frame.right - strip.clientLeft - LINE_HALF_PX)
        Object.assign(dropLine.style, { left: `${x(at)}px`, top: `${y(box.top)}px`, height: `${box.height}px`, width: '' })
      }
      strip.append(dropLine)
    }

    // The hold key works only in Sudoku, where `holdTools` lists it.
    function chipTitle (pin, slot) {
      const jumpKey = slotKey(slot)
      const holdKey = engine.holdTools().find((hold) => toolKey(hold.tool) === toolKey(pin))?.key
      const keys = [...(jumpKey ? [jumpKey] : []), ...(holdKey ? [`hold ${holdKey}`] : [])]
      const name = chipTooltip(toolOf(pin), false)
      return keys.length ? `${name} (${keys.join(', ')})` : name
    }

    function chip (pin, slot, current) {
      const label = chipLabel(toolOf(pin))
      const shortcut = slotKey(slot)
      const parts = nameParts(toolOf(pin))
      const text = el('span', { class: 'ui-chip-label' }, toolNameNodes({ ...parts, name: breakable(parts.name) }))
      // The space is not drawn (flex items drop it); it keeps the chip's text readable as "Z Wall".
      const main = el('button', {
        type: 'button',
        class: 'ui-chip-main',
        'aria-pressed': String(current),
        'aria-label': [shortcut, label].filter(Boolean).join(' ')
      }, [el('span', { class: 'ui-chip-num' }, [shortcut ?? '']), ' ', text])
      main.setAttribute('title', chipTitle(pin, slot))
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
        hideDropLine()
        if (main.contains(document.elementFromPoint(e.clientX, e.clientY))) {
          choose()
        }
      })
      // A browser sends `dragenter` when the pointer crosses into a child of the chip and `dragover` only while it stays in one, so
      // both place the line.
      const over = (e) => {
        if (dragged) {
          e.preventDefault()
          const side = dropSide(node, e)
          if (movesNothing(pin, side.before)) {
            hideDropLine()
          } else {
            showDropLine(node, side)
          }
        }
      }
      node.addEventListener('dragenter', over)
      node.addEventListener('dragover', over)
      node.addEventListener('drop', (e) => {
        if (dragged) {
          e.preventDefault()
          hideDropLine()
          list.move(dragged, pin, dropSide(node, e).before)
        }
      })
      return node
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
      // A cue never outlives the tool it names, a held tool's change included.
      if (cue && toolKey(engine.getTool()) !== cueKey) {
        dismissCue()
      }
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
      if (landed && cueKey !== lastKey) {
        showCue(pin)
      }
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
      strip.replaceChildren(...chips, ...(chips.length < SHORTCUT_LABELS.length ? [nextSlot(chips.length)] : []))
      paintBoard(index >= 0 ? paintOf(pins[index]) : null)
      cards.board.showKeycapTab(index < 0 ? null : slotKey(index) ?? '')
    }

    // The pin buttons are drawn here; the pins themselves are `window.pinList.list`.
    window.pinBoard = { toggleButton: pinToggle, offerUndoWith: (show) => { offerUndo = show } }

    render()
    engine.on('change', render)
  })
})()
