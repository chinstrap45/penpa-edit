// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { toolKey, nameParts } = window.toolGuide

  // Ctrl+D goes to the browser too (isBrowserKey), so Penpa+'s own clone on it is dropped.
  const BROWSER_KEYS = ['F1', 'F2', 'F3', 'F5', 'F11', 'F12', 'PageDown', 'Home', 'Alt']
  // Penpa+'s Problem and Solution keys: the Setter page lets them through to it, the solve page keeps them from its setter-mode question.
  const LAYER_KEYS = ['F2', 'F3']
  const BROWSER_ALT_KEYS = ['ArrowLeft', 'ArrowRight']
  // The browser's tab switch, kept except where the Centre tool is in use: Ctrl lends it in Sudoku and Ctrl+digit then writes a mark.
  const BROWSER_CTRL_DIGIT = /^Digit[1-9]$/

  const TEXT_ENTRY = 'input, textarea, select, [contenteditable], wa-input, wa-select'
  const OPEN_MENU = 'wa-dropdown[open], wa-popover[open], wa-select[open]'
  // A popover's trigger sits outside it, a dropdown's inside.
  const OPEN_POPOVER_TRIGGER = '[aria-haspopup=dialog][aria-expanded=true]'
  const OPEN_DIALOG = 'wa-dialog[open]'
  // A tree takes its own arrows, Enter, Space, Home and End, so a key in it never goes to the board.
  const TOOL_TREE = '[role=tree]'
  const PLAIN_CONTROL = 'button, wa-button, .ui-card'
  // Penpa+ cancels Space's default, which would stop a focused button's press.
  const BUTTON = 'button, wa-button'
  const PRESS_KEYS = [' ', 'Enter']
  const BOARD = '.ui-card-board canvas'
  const HAND_BACK_BUTTON = '.ui-corner wa-button, .ui-head wa-button'
  const hasOpenMenu = (button) => button.closest('wa-dropdown')?.open || document.querySelector(`wa-popover[open][for="${button.id}"]`) !== null
  const DIALOG_CONTROL = 'a[href], wa-button, wa-input, wa-select, wa-switch, wa-checkbox, button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

  function elementsOf (path) {
    return path.filter((node) => node instanceof Element)
  }

  function isBrowserKey (e) {
    const ctrl = e.ctrlKey || e.metaKey
    return (BROWSER_KEYS.includes(e.key) && !(engine.isSetterPage && LAYER_KEYS.includes(e.key))) ||
            (e.altKey && BROWSER_ALT_KEYS.includes(e.key)) ||
            (ctrl && e.key.toLowerCase() === 'd') ||
            (ctrl && BROWSER_CTRL_DIGIT.test(e.code) && !centreToolInUse())
  }

  function centreToolInUse () {
    const centre = engine.holdTools().find(({ key }) => key === 'Ctrl')?.tool
    return centre !== undefined && toolKey(engine.getTool()) === toolKey(centre)
  }

  function boardHasFocus (path) {
    const nodes = elementsOf(path)
    // A dialog is open for the whole page, whatever the event's path holds: focus that fell out of it must not reach the board.
    if (document.querySelector(OPEN_DIALOG) || nodes.some((node) => node.matches(`${TEXT_ENTRY}, ${TOOL_TREE}, ${OPEN_MENU}, ${OPEN_POPOVER_TRIGGER}`))) {
      return false
    }
    return isBodyOrBoard(nodes) || nodes.some((node) => node.matches(PLAIN_CONTROL))
  }

  function isBodyOrBoard (nodes) {
    const origin = nodes[0]
    return !origin || origin === document.body || origin === document.documentElement || nodes.some((node) => node.matches(BOARD))
  }

  // Web Awesome closes an open menu or dialog on Escape itself, only the top-most one per press, so the UI only keeps
  // the press from Penpa+ while one is open.
  function popupIsOpen () {
    return document.querySelector(`${OPEN_MENU}, ${OPEN_DIALOG}`) !== null
  }

  function focusedElement () {
    let focused = document.activeElement
    while (focused?.shadowRoot?.activeElement) {
      focused = focused.shadowRoot.activeElement
    }
    return focused
  }

  // The board takes keys from the body, so blurring is returning focus.
  function focusBoard () {
    if (!document.querySelector(OPEN_DIALOG)) {
      focusedElement()?.blur()
    }
  }

  // Web Awesome hands focus back to what had it, in a timeout queued before it announces `wa-after-hide`; a timeout queued
  // from the announcement runs after that one.
  function focusBoardAfterWebAwesome () {
    setTimeout(focusBoard)
  }

  // A Tab with nowhere to go inside the dialog moves the focus to the body in Chromium and leaves it where it was in Firefox.
  function keepFocusIn (dialog, fromEnd, focusedAtKeydown) {
    if (dialog.contains(document.activeElement) && focusedElement() !== focusedAtKeydown) {
      return
    }
    const controls = [...dialog.querySelectorAll(DIALOG_CONTROL)].filter((control) => !control.disabled && control.getAttribute('tabindex') !== '-1' && control.checkVisibility());
    (fromEnd ? controls.at(-1) : controls[0])?.focus()
  }

  // A handler answers 'ui', 'browser' or nothing for a key the board would otherwise get; the first answer wins. Popups, focus
  // and browser keys are decided before any handler runs.
  const keyHandlers = []
  // A file that owns a key builds its sheet row from the same table its handler reads, so the row goes when the key does.
  const SHEET_GROUPS = ['Board', 'Tools', 'Page']
  const keyRows = []
  window.uiKeys = {
    add: (handler) => keyHandlers.push(handler),
    groups: SHEET_GROUPS,
    popupIsOpen,
    describe: (group, rows) => {
      if (!SHEET_GROUPS.includes(group)) {
        throw new RangeError(`uiKeys.describe: no shortcut group "${group}"`)
      }
      keyRows.push({ group, rows })
    },
    rowsOf: (group) => keyRows.filter((entry) => entry.group === group).flatMap(({ rows }) => (typeof rows === 'function' ? rows() : rows))
  }

  window.uiKeys.describe('Board', [
    { keys: 'Digits, letters', text: 'Enter a digit or letter in the selected cells with the current tool' },
    { keys: 'Arrow keys', text: 'Move the selection' },
    { keys: 'Ctrl+Arrow keys, Shift+Arrow keys', text: 'Add the next cell to the selection' },
    { keys: 'Ctrl+A', text: 'Select every cell' },
    { keys: 'Ctrl+C, Ctrl+X, Ctrl+V', text: 'Copy, cut or paste the selected cells' },
    { keys: 'Space', text: 'Clear what the current tool wrote in the selected cells' },
    { keys: 'Delete', text: 'Clear the selected cells' },
    { keys: 'Backspace', text: 'Clear the selected cells in Sudoku, elsewhere delete the last character' },
    { keys: 'Ctrl+Space', text: 'In Number and Shape, clear the cell at the cursor' },
    { keys: 'Shift+Space', text: 'In Number, write a blank character' },
    { keys: 'Shift+Delete', text: 'In Sudoku, clear the corner marks' },
    { keys: 'Ctrl+Delete', text: 'In Sudoku, clear the centre marks' },
    { keys: 'Alt+0, Alt+1, Alt+2', text: 'In Multicolour, add or remove a colour of the second row' },
    { keys: 'Escape', text: 'Close the open menu or dialog, else clear the selection' }
  ])
  window.uiKeys.describe('Tools', () => engine.holdTools().map(({ key, tool }) => ({
    keys: `${key} (hold)`, text: `${nameParts(tool).name} marks while held, in Sudoku`
  })))

  function answerOfHandlers (e) {
    for (const handler of keyHandlers) {
      const answer = handler(e)
      if (answer) {
        return answer
      }
    }
  }

  engine.ready.then(() => {
    engine.onKey((e) => {
      if (engine.getState().penpaDialogOpen) {
        return 'browser'
      }
      if (e.key === 'Escape' && popupIsOpen()) {
        return 'ui'
      }
      if (!boardHasFocus(e.composedPath()) || isBrowserKey(e)) {
        return 'browser'
      }
      if (e.key === 'Tab' && !isBodyOrBoard(elementsOf(e.composedPath()))) {
        return 'browser'
      }
      if (PRESS_KEYS.includes(e.key) && elementsOf(e.composedPath()).some((node) => node.matches(BUTTON))) {
        return 'browser'
      }
      return answerOfHandlers(e)
    })

    // The timeout runs after the browser has moved focus. With Ctrl, Alt or Meta, Tab is the browser's or the system's and moves none.
    document.addEventListener('keydown', (e) => {
      const dialog = document.querySelector(OPEN_DIALOG)
      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && dialog) {
        const focused = focusedElement()
        setTimeout(() => keepFocusIn(dialog, e.shiftKey, focused))
      }
    }, true)

    // A mouse click hands the keyboard back, so Enter does not click the button again; a key press (`detail` 0) keeps focus.
    document.addEventListener('click', (e) => {
      const button = elementsOf(e.composedPath()).find((node) => node.matches(HAND_BACK_BUTTON))
      // A menu the click opened takes the focus itself, but only while the focus has not moved.
      if (e.detail > 0 && button && !hasOpenMenu(button)) {
        focusBoardAfterWebAwesome()
      }
    })

    // Capture, because Penpa+ may stop a click's default before focus would move.
    document.addEventListener('mousedown', (e) => {
      if (elementsOf(e.composedPath()).some((node) => node.matches(BOARD))) {
        focusBoard()
      }
    }, true)
    // A dialog takes the keyboard, so a key held when it opens would never be seen let go.
    document.addEventListener('wa-show', (e) => {
      if (e.target.matches('wa-dialog')) {
        engine.releaseHolds()
      }
    })
    engine.on('change', () => {
      if (engine.getState().penpaDialogOpen) {
        engine.releaseHolds()
      }
    })
    // After an Escape, Web Awesome focuses a dropdown's trigger only once it has finished hiding, right after `wa-after-hide`, which
    // would take the focus from a press made meanwhile.
    let pressedSinceHide = false
    document.addEventListener('pointerdown', () => { pressedSinceHide = true }, true)
    document.addEventListener('wa-hide', () => { pressedSinceHide = false })
    document.addEventListener('wa-after-hide', (e) => {
      if (e.target.matches('wa-dialog')) {
        // A dialog opened from the board still holds the focus here, and a key pressed before the timeout below runs would be lost in it.
        // `focusBoard` does nothing yet: the dialog's `open` attribute goes only after this event.
        if (e.target.contains(document.activeElement)) {
          focusedElement().blur()
        }
        focusBoardAfterWebAwesome()
      }
      const focused = document.activeElement
      if (e.target.matches('wa-dropdown') && pressedSinceHide && !e.target.contains(focused)) {
        queueMicrotask(() => focused === document.body ? focusBoard() : focused.focus())
      }
    })
    document.addEventListener('wa-select', (e) => {
      const dropdown = e.target.closest('wa-dropdown')
      // The focus stays in a field or a dialog the choice has put it in, as a link to copy by hand is.
      dropdown?.addEventListener('wa-after-hide', () => setTimeout(() => {
        if (dropdown.contains(document.activeElement) || document.activeElement.matches(HAND_BACK_BUTTON)) {
          focusBoard()
        }
      }), { once: true })
    })
    // A select in a dialog leaves it to the dialog's own close rule.
    document.addEventListener('change', (e) => {
      const select = e.target.closest?.('wa-select')
      if (select && !select.closest('wa-dialog')) {
        focusBoardAfterWebAwesome()
      }
    })
  }, () => {})
})()
