// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

  const CUT_SLACK_PX = 0.01
  // What two boxes' edges may differ by and still count as level.
  const BOX_SLACK_PX = 0.5
  // Pauses the clock and, on a paused board, the one key that resumes it.
  const PAUSE_KEY = window.engine?.PAUSE_KEY
  // The dialog's heading and the menu item that opens it.
  const CHANGE_SIZE_TITLE = 'Add or remove rows and columns'
  const NOTICE_VISIBLE_MS = 8000
  // Each names its Setter page menu item and the dialog it opens.
  const SAVE_IMAGE_TITLE = 'Save image'
  const SUDOKU_TEXT_TITLE = 'Sudoku text'

  function el (tag, attrs = {}, children = []) {
    const node = document.createElement(tag)
    Object.entries(attrs).filter(([, value]) => value !== undefined).forEach(([name, value]) => node.setAttribute(name, value))
    node.append(...children)
    return node
  }

  const toolNameNodes = ({ mode, name }) => (mode ? [el('span', { class: 'ui-mode' }, [mode]), ` ${name}`] : [name])

  // Measured with a range, in fractions of a pixel, which `scrollWidth` rounds away.
  function isCut (node) {
    const range = document.createRange()
    range.selectNodeContents(node)
    return range.getBoundingClientRect().width > node.getBoundingClientRect().width + CUT_SLACK_PX
  }

  // Returns whether the label now shows less than the full name.
  function fitToolName (label, parts) {
    label.replaceChildren(...toolNameNodes(parts))
    if (parts.short && isCut(label)) {
      label.replaceChildren(parts.short)
      return true
    }
    return isCut(label)
  }

  // Names are fitted as drawn and again whenever the strip changes size, in the next frame: a fit that changes the size inside the
  // observer's own callback is reported as a page error.
  function chipStrip (strip) {
    let chips = []
    const fit = () => chips.forEach((chip) => chip.fitName())
    new ResizeObserver(() => requestAnimationFrame(fit)).observe(strip)
    return (next, ...empty) => {
      chips = next
      strip.replaceChildren(...(chips.length ? chips.map((chip) => chip.node) : empty))
      fit()
    }
  }

  let tooltipCount = 0
  // An opening dialog or menu focuses its first control, and a closing one hands the focus back to what opened it and may leave the pointer
  // on it: no tooltip for any of them.
  const FOCUS_MOVE_QUIET_MS = 600
  let focusMovedAt = -Infinity
  const noteFocusMove = (e) => {
    if (e.target.matches('wa-dialog, wa-dropdown, wa-popover')) {
      focusMovedAt = performance.now()
    }
  }
  // Both hide events: a dialog announces its close before its animation and hands the focus back after it.
  ;['wa-show', 'wa-hide', 'wa-after-hide'].forEach((type) => document.addEventListener(type, noteFocusMove))

  // Firefox makes the `<dialog>` inside a Web Awesome dialog or popover a Tab stop of its own; Chromium does not.
  document.addEventListener('wa-show', (e) => {
    if (e.target.matches('wa-dialog, wa-popover')) {
      e.target.dialog.tabIndex = -1
    }
  })

  // Web Awesome finds the node by id, so the tooltip lives in the body and the node stays the one element its callers append.
  function addTooltip (node, text) {
    node.id ||= `ui-tooltip-target-${++tooltipCount}`
    const tooltip = el('wa-tooltip', { for: node.id, 'without-arrow': '' }, [text])
    tooltip.addEventListener('wa-show', (e) => {
      if (performance.now() - focusMovedAt < FOCUS_MOVE_QUIET_MS) {
        e.preventDefault()
      }
    })
    engine.ignoreChangesIn(tooltip)
    document.body.append(tooltip)
    return tooltip
  }

  // The "+" is drawn at no size: it keeps the tooltip's text, which assistive tech reads, naming the shortcut as written.
  function keycaps (shortcut) {
    return shortcut.split('+').flatMap((key, i) => {
      const cap = el('kbd', {}, [key])
      return i ? [el('span', { class: 'ui-key-join' }, ['+']), cap] : [cap]
    })
  }

  const svgIcon = (icon) => icon.startsWith('<svg')
    ? icon
    : '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" ' +
      `stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`

  // `icon` is 16x16 SVG markup drawn in currentColor, or a whole `<svg>` used as it is. `show(icon, label)` does nothing when that icon is already shown, even with
  // a new label.
  function iconButton (icon, label, onClick, shortcut = null) {
    const node = el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's', class: 'ui-icon-button' })
    const text = el('span', { class: 'ui-sr-only' })
    node.append(text)
    node.addEventListener('click', onClick)
    const tooltip = addTooltip(node, '')
    let shown = null
    function show (nextIcon, nextLabel) {
      if (nextIcon === shown) {
        return
      }
      shown = nextIcon
      node.querySelector('svg')?.remove()
      node.insertAdjacentHTML('afterbegin', svgIcon(nextIcon))
      text.textContent = nextLabel
      tooltip.replaceChildren(nextLabel, ...(shortcut ? [' ', ...keycaps(shortcut)] : []))
    }
    show(icon, label)
    return { node, show, tooltip }
  }

  // aria-pressed belongs on the button inside the Web Awesome host, which is the control assistive tech reads. Returns that button.
  async function showPressed (node, on) {
    await customElements.whenDefined('wa-button')
    await node.updateComplete
    const button = node.shadowRoot.querySelector('button')
    button.setAttribute('aria-pressed', String(on))
    return button
  }

  // A menu of actions, each `{ label, run, icon }`. `items` holds the menu items in the same order.
  function actionMenu (trigger, actions, attrs = {}) {
    trigger.setAttribute('slot', 'trigger')
    const items = actions.map(({ label, icon }) => {
      const item = el('wa-dropdown-item', { value: label }, [label])
      if (icon) {
        const slot = el('span', { slot: 'icon', class: 'ui-item-icon' })
        slot.innerHTML = svgIcon(icon)
        item.prepend(slot)
      }
      return item
    })
    const node = el('wa-dropdown', attrs, [trigger, ...items])
    node.addEventListener('wa-select', (e) => actions[items.indexOf(e.detail.item)].run())
    return { node, items }
  }

  // Moves the focus `step` controls on from the one the key was pressed on, round the ends, and returns the one it moved to.
  // Does nothing, and returns undefined, for a key with no step.
  function stepFocus (e, controls, step) {
    const from = controls.indexOf(e.composedPath().find((node) => controls.includes(node)))
    if (from === -1 || step === undefined) {
      return
    }
    e.preventDefault()
    e.stopPropagation()
    const next = controls[(from + step + controls.length) % controls.length]
    next.focus()
    return next
  }

  // What a Web Awesome popover leaves to its page. `holder` contains it and its `trigger`; `first` takes the focus as it opens. `onClosed`
  // runs once it has closed.
  function managePopover (popover, { name, holder, trigger, first, onClosed = () => {} }) {
    popover.addEventListener('wa-show', (e) => {
      if (e.target === popover) {
        // The popover has no way to name its dialog.
        popover.dialog.ariaLabel = name
        // Set any earlier, the browser would focus it as the page loads, which a framed page logs as an error.
        first.autofocus = true
      }
    })
    popover.addEventListener('wa-after-hide', (e) => {
      if (e.target !== popover) {
        return
      }
      if (popover.open) {
        // Opened again while it was hiding. The end of Web Awesome 3.16's hide took down what that open put up, on these two parts of its
        // own, so they are put back as its open sets them.
        popover.popup.active = true
        popover.dialog.setAttribute('open', '')
      } else {
        onClosed()
      }
    })
    // A focus moved outside closes it, not a blur to the page, which the release of a button or a slider is.
    holder.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !trigger.contains(e.relatedTarget) && !popover.contains(e.relatedTarget)) {
        popover.open = false
      }
    })
    // Web Awesome waits for a click, which a right press or a drag never makes.
    document.addEventListener('pointerdown', (e) => {
      if (!holder.contains(e.target)) {
        popover.open = false
      }
    }, true)
  }

  function dialog ({ label, className, children, buttons = [] }) {
    return el('wa-dialog', { label, class: className }, [...children,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close']), ...buttons])
  }

  // The form's submit (Enter, where the browser submits implicitly) and a button's click, through `run`, both run `submit`. A call
  // does nothing while one is on, since Enter ignores a disabled button, or after one resolved true: the page is then about to
  // reload. `say(message)` shows a message under the fields; `say(null)` hides it.
  function formDialog ({ label, className, fields, buttons, submit }) {
    const problem = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' })
    const form = el('form', { class: 'ui-form-fields' }, [...fields, problem])
    let running = false
    async function run () {
      if (running) return
      running = true
      let leaving = false
      try {
        leaving = await submit() === true
      } finally {
        running = leaving
      }
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      run()
    })
    const say = (message) => {
      problem.textContent = message ?? ''
      problem.hidden = message === null
    }
    return { dialog: dialog({ label, className, children: [form], buttons }), say, run }
  }

  // Never rejects: resolves `{ text, message, failed }`.
  async function copyLink (name, read) {
    let text
    try {
      text = read()
    } catch (err) {
      console.warn(`making the ${name} link:`, err)
      return { text: '', message: `Could not make the ${name} link.`, failed: true }
    }
    try {
      await navigator.clipboard.writeText(text)
      return { text, message: `Copied the ${name} link.`, failed: false }
    } catch (err) {
      console.warn(`copying the ${name} link:`, err)
      return { text, message: `This browser did not let the page copy the ${name} link. Copy it from here:`, failed: true }
    }
  }

  // A link the browser would not copy, in a row with `beside`, to copy by hand. The field is selected once it is on the page.
  function copyByHand (link, ...beside) {
    const field = el('input', { type: 'text', readonly: '', class: 'ui-copy-field', 'aria-label': 'Link to copy', value: link })
    // A mouse click on a header or corner button hands the keyboard back to the board in a timeout, asked for after a refused copy can
    // already have answered, so this waits two.
    setTimeout(() => setTimeout(() => {
      field.focus()
      field.select()
    }))
    return el('div', { class: 'ui-copy-row' }, [field, ...beside])
  }

  // How long a download may still be reading a file's address.
  const REVOKE_AFTER_MS = 60 * 1000

  function downloadFile (blob, name) {
    const url = URL.createObjectURL(blob)
    el('a', { href: url, download: name }).click()
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
  }

  // A red problem line floating under the Board card's header, until dismissed.
  function floatingNotice () {
    const text = el('span')
    const dismiss = el('wa-button', { appearance: 'plain', size: 's' }, ['Dismiss'])
    const node = el('div', { class: 'ui-form-problem ui-saved-notice', role: 'alert', hidden: '' }, [text, dismiss])
    dismiss.addEventListener('click', () => { node.hidden = true })
    function show (message) {
      text.textContent = message
      node.hidden = false
    }
    return { node, show }
  }

  // The one stack floating notices share, so none covers another.
  const noticeStack = (root) => root.querySelector(':scope > .ui-notices') ?? root.appendChild(el('div', { class: 'ui-notices' }))

  const SECONDS_PER_MINUTE = 60
  const SECONDS_PER_HOUR = 3600
  const twoDigits = (n) => String(n).padStart(2, '0')

  function clockText (seconds) {
    const whole = Math.floor(seconds)
    const hours = Math.floor(whole / SECONDS_PER_HOUR)
    const minutes = twoDigits(Math.floor(whole / SECONDS_PER_MINUTE) % SECONDS_PER_MINUTE)
    const rest = twoDigits(whole % SECONDS_PER_MINUTE)
    return hours ? `${hours}:${minutes}:${rest}` : `${minutes}:${rest}`
  }

  const solvedText = (seconds) => `Solved in ${clockText(seconds).replace(/^0(?=\d)/, '')}`

  const dateText = (changed) => new Date(changed).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

  const MINUTE_MS = 60 * 1000
  const HOUR_MS = 60 * MINUTE_MS
  const DAY_MS = 24 * HOUR_MS
  const RELATIVE_LIMIT_MS = 7 * DAY_MS
  const SINCE_STEPS = [['day', DAY_MS], ['hour', HOUR_MS], ['minute', MINUTE_MS]]

  const startOfDay = (time) => new Date(time).setHours(0, 0, 0, 0)

  function changedText (changed, now) {
    const age = now - changed
    // A time in the future is a clock set back, not a change still to come.
    if (age < MINUTE_MS) {
      return 'just now'
    }
    if (age < RELATIVE_LIMIT_MS) {
      const [unit, size] = SINCE_STEPS.find(([, size]) => age >= size)
      // "yesterday" names a date, so days are the calendar's. Rounded, since a day the clocks change on is not 24 hours.
      const count = unit === 'day' ? Math.round((startOfDay(now) - startOfDay(changed)) / DAY_MS) : Math.floor(age / size)
      return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-count, unit)
    }
    return dateText(changed)
  }

  // One kept puzzle in a `ui-puzzle-list`: its thumbnail, title, last change and, where given, its author, with any `details` under it. `onOpen` opens
  // it, and a Delete button is there if there is an `onDelete`.
  // `thumbnail` resolves to an image source or null; a `mark`, a node, takes its place. `onDelete` resolves false when nothing was deleted,
  // which gives the button back. `deleteButton(label)` makes the Delete button on a page without Web Awesome, `label` its hidden name.
  function puzzleRow ({ title, author, details, changed, mark, thumbnail, onOpen, onDelete, deleteButton }) {
    const name = title || Identity.untitled
    const thumb = el('span', { class: 'ui-puzzle-thumb' }, mark ? [mark] : [])
    if (!mark) {
      thumbnail().then((src) => {
        if (src) thumb.append(el('img', { src, alt: '' }))
        else thumb.title = 'No thumbnail yet'
      }, (err) => {
        console.warn('a puzzle thumbnail could not be read:', err)
        thumb.title = 'The thumbnail could not be read'
      })
    }
    const heading = el('span', { class: 'ui-puzzle-title' }, [name])
    const open = el('button', { type: 'button', class: 'ui-puzzle-open' }, [
      thumb,
      author === undefined
        ? heading
        : el('span', { class: 'ui-puzzle-text' }, [heading, el('span', { class: 'ui-puzzle-author' }, [author]), ...(details ? [el('span', { class: 'ui-puzzle-details' }, [details])] : [])]),
      el('span', { class: 'ui-puzzle-time', title: dateText(changed) }, [changedText(changed, Date.now())])
    ])
    open.addEventListener('click', onOpen)
    if (!onDelete) {
      return el('li', { class: 'ui-puzzle-row' }, [open])
    }
    // The name is in the button's content: a label on the host does not reach the button inside it.
    const label = el('span', { class: 'ui-sr-only' }, [`Delete ${name}`])
    const remove = deleteButton?.(label) ?? el('wa-button', { appearance: 'plain', variant: 'danger', size: 's' }, ['Delete', el('span', { class: 'ui-sr-only' }, [` ${name}`])])
    remove.addEventListener('click', async () => {
      // A second click would delete what the first already took, and its Undo would put nothing back.
      remove.disabled = true
      if (!(await onDelete(name))) {
        remove.disabled = false
      }
    })
    return el('li', { class: 'ui-puzzle-row' }, [open, remove])
  }

  // A line with an Undo button that goes by itself after a while, empty until `show`. `undo()` presses the button while there is one,
  // and returns whether there was. `onChange` hears the line appear and go.
  function undoBar (onChange = () => {}) {
    const node = el('div', { class: 'ui-undo-bar', role: 'status' })
    let timer = null
    let button = null
    function clear () {
      clearTimeout(timer)
      button = null
      node.replaceChildren()
      onChange()
    }
    function show (message, label, action) {
      clearTimeout(timer)
      button = el('button', { type: 'button', class: 'ui-undo-btn', 'aria-label': label }, ['Undo'])
      // The press keeps the focus where it is: taking it from a field would close its list, and the line with it, before the click.
      button.addEventListener('mousedown', (e) => e.preventDefault())
      // Cleared first, so a line the action shows stays.
      button.addEventListener('click', () => {
        clear()
        action()
      })
      node.replaceChildren(el('span', {}, [message]), button)
      timer = setTimeout(clear, NOTICE_VISIBLE_MS)
      onChange()
    }
    function undo () {
      if (button === null) {
        return false
      }
      button.click()
      return true
    }
    return { node, show, clear, undo, isShown: () => button !== null }
  }

  // A dialog asked for across a reload. It is read and cleared as the page loads, so it is asked for once.
  const AFTER_RELOAD_KEY = 'chinstrap-open-after-reload'
  const DIALOG = { newGrid: 'new-grid', savedPuzzles: 'saved-puzzles' }
  const dialogAsked = sessionStorage.getItem(AFTER_RELOAD_KEY)
  sessionStorage.removeItem(AFTER_RELOAD_KEY)
  const openAfterReload = (dialog) => sessionStorage.setItem(AFTER_RELOAD_KEY, dialog)

  function textButton (text, tooltip, onClick) {
    const node = el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's' }, [text])
    node.addEventListener('click', onClick)
    addTooltip(node, tooltip)
    return { node }
  }

  // A desk that never got built is reported once, where `deskReady` is made.
  function onDeskReady (build) {
    return window.deskReady.then(build, () => {})
  }

  // Both buttons close it. The caller adds the node to the page and opens it with `.open = true`.
  function confirmDialog ({ label, text, cancel, confirm, onConfirm }) {
    const dialog = el('wa-dialog', { label }, [text,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, [cancel]),
      el('wa-button', { slot: 'footer', variant: 'danger', 'data-dialog': 'close' }, [confirm])])
    dialog.lastElementChild.addEventListener('click', onConfirm)
    return dialog
  }

  // Asks before the open puzzle is left with a change that `reason` kept from being saved.
  // The question before a puzzle with an unsaved change is left, for each page's own dialog.
  const unsavedQuestion = (reason) => ({
    label: 'This puzzle has an unsaved change',
    text: `Its last change could not be saved: ${reason}. Going ahead loses that change.`,
    cancel: 'Stay here'
  })

  function askToLoseUnsaved (root, { reason, confirm, onConfirm }) {
    const { label, text: words, cancel } = unsavedQuestion(reason)
    const text = el('p', {}, [words])
    const dialog = confirmDialog({ label, text, cancel, confirm, onConfirm })
    dialog.addEventListener('wa-after-hide', (e) => { if (e.target === dialog) dialog.remove() })
    root.append(dialog)
    dialog.open = true
  }

  function setDark (root, dark) {
    document.documentElement.classList.toggle('wa-dark', dark)
    root.classList.toggle('ui-dark', dark)
  }

  // WCAG's relative luminance of an opaque CSS colour, in any syntax. It is read off a painted pixel, since a canvas reads an
  // oklch() `fillStyle` back as written.
  const colourReader = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  function luminance (colour) {
    colourReader.clearRect(0, 0, 1, 1)
    colourReader.fillStyle = colour
    colourReader.fillRect(0, 0, 1, 1)
    const [r, g, b] = [...colourReader.getImageData(0, 0, 1, 1).data].slice(0, 3).map((byte) => {
      const s = byte / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }

  // The padding box, in viewport coordinates.
  function visibleBox (node) {
    const box = node.getBoundingClientRect()
    const left = box.left + node.clientLeft
    const top = box.top + node.clientTop
    return { left, top, right: left + node.clientWidth, bottom: top + node.clientHeight }
  }

  function accept (value, isValid, fallback, where, what) {
    if (!isValid(value)) {
      console.warn(`${where} does not hold ${what} in the form this page saves. Nothing is read from it, and the next write replaces it.`)
      return fallback
    }
    return value
  }

  // The JSON stored under `key`; `fallback` for none and, with a console warning, for one that is unreadable or that `isValid` refuses.
  function readStored (key, isValid, fallback, what) {
    const raw = localStorage.getItem(key)
    if (raw === null) {
      return fallback
    }
    let stored
    try {
      stored = JSON.parse(raw)
    } catch (e) {
      console.warn(`${key} is unreadable (${e.message}): it should hold ${what}. Nothing is read from it, and the next write replaces it.`)
      return fallback
    }
    return accept(stored, isValid, fallback, key, what)
  }

  // `fallback` when the setting is left out or refused, as `readStored` refuses.
  function readSetting (name, isValid, fallback, what) {
    const value = settingsStore.get(name)
    return value === undefined ? fallback : accept(value, isValid, fallback, `The setting ${name}`, what)
  }

  // A made-up 6x6 sudoku with an answer check.
  const SAMPLE_PUZZLE = '#m=solve&p=tVRtT9swEP7eXxFZ2ies0cRx2kbiQ1teJASMrjAGVVW5bUoDTszyAl0q+O07O+6L28I0pCmKdfdc/Pju4ufSfCwec+zBQ+q4im14HM9Tr+266q3q5yrMeOBbXRY98cBKy53NPJuKxLcwvuRsFFi2lQnLs0QMdhhbwXOQ/LYS8fLFaVsjwfMotlg8tkSe8TAOxtZQzL7ib8fHeMJ4GuDT24fW4WPz5aj5c5/eEXJ9Mdl7OOxcP4xvftidarifVC94PT6/PGzxvZPi7nzafA6OAu8yFaMpD9iYFXc3pzMeH9fvpxO7fTpt1ycsrqa/6leN51bn4KDS0/X0Kz1kI4wceG3Uf0NlRehNwY1+ZV589+fFwO/1X3FxvTLrK7Prz2G98OfIIcjvEeie5AJSF1y6dImMeitXRt2l6zpG1JVRe+XWDCrqmK5rnEs9Y6/nGFFPRp2lW3NNlxpp1Ly1vVClrWq9VesVlI8LotZDtVbVStV6pr45gq7YNlQpe+EAiwM20TZRV6u05TWj2qZge9r2wK4tvoeaiKNtSFk2VNnE5CRU29Ah4mkbaiI1zQ88VPNQ4KGahxIzB6p5KPBQzUOBh0oeKO5GldhWq6tWT5Vek/eiUuk5jpJS+dDP2/KSdtW9tC5EEjEOl7WbJxOQGoIbilLBB2npD4IZG2XIL4W0HjGwOI+GQYL8LMk1woV4kmLcQbAIGWB4H4sk2BmSYDC+f49KhnZQDUUylimtBV4Y52Ypv3KWmJtHYTLiJpQloeGzBEaPgUQsmxrAkGUw1tJp+GQyBfFGLzNmpsge2cZp0aodrxU0Q+oFCTmYymnS8IsmLk58Y+zgogPj5NxfTB85U3oIwZ/HKMp5FsLQFHCwxkBbarvTlwJbmjcqLq12CdrVvpxLpd2Xsu2hsl+DsxK59HvFFUYyg5baLU0UiecA6QylPxLRMJTAWpswgYBOd3ECCKD5mTrIqg6yrIPsrsP573U0+q/lj6v+0/D/3HD86xSZaX2L5AOJr4Kb8ELoJvqB2Neiu/B3dL0W3cS3RCyT3dYxoDukDOimmgHaFjSAW5oG7B1ZS9ZNZcusNsUtj9rStzxqXeJwFTlL03AEo/gP&a=Rc7BCUAxCAPQXXrO5avRYUr3X6M1Hj4UHmqU7n3wv2WGb2EZEU0im4I93AYq4gk2BX+EaxacKrVOH6gZS8fStZ4xFXUlS8mywdWsesn+17k='

  // Drawn in a 16 x 16 box.
  const PIN_PATH = '<path d="M5.5 1.5h5l-.8 4.2 2.3 2.8H4l2.3-2.8z"/><path d="M8 8.5v6"/>'
  // A circled minus, not a ×: a tool's name can hold one ("○ △ □ ×, black").
  const UNPIN_PATH = '<circle cx="8" cy="8" r="6.5"/><path d="M5 8h6"/>'
  const STAR_PATH = '<path d="M8 1.8l1.9 4 4.3.6-3.1 3 .8 4.3L8 11.6l-3.9 2.1.8-4.3-3.1-3 4.3-.6z"/>'
  const TRASH_PATH = '<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.5 6.5v4.5M9.5 6.5v4.5"/>'
  const CROSS_PATH = '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>'
  const icon16 = (path) => `<svg viewBox="0 0 16 16" aria-hidden="true">${path}</svg>`

  window.uiKit = { downloadFile, PIN_PATH, UNPIN_PATH, SAMPLE_PUZZLE, STAR_PATH, TRASH_PATH, CROSS_PATH, icon16, clockText, solvedText, BOX_SLACK_PX, isCut, NOTICE_VISIBLE_MS, PAUSE_KEY, CHANGE_SIZE_TITLE, SAVE_IMAGE_TITLE, SUDOKU_TEXT_TITLE, copyLink, copyByHand, floatingNotice, noticeStack, DIALOG, dialogAsked, openAfterReload, askToLoseUnsaved, unsavedQuestion, clamp, el, addTooltip, iconButton, textButton, actionMenu, showPressed, stepFocus, managePopover, dialog, formDialog, onDeskReady, confirmDialog, changedText, puzzleRow, undoBar, setDark, luminance, visibleBox, readStored, readSetting, toolNameNodes, fitToolName, chipStrip }
})()
