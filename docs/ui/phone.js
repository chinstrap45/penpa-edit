// The phone page (docs/phone.html). Its layout is in the page's own HTML (live/phone-frame.html); this file puts the puzzle in it.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { hasRules } = window.rulesCard
  const { openPins } = window.pinList
  const { cellPicking, phoneBar, phoneBoard, phoneMenu, phoneNotes, phoneRecentPuzzles, phoneScreens, phoneSheet, phoneSolved, phoneTry, vibration } = window
  const { part, place, isOnTools, isForControl, mountTools, mountKeys } = phoneBoard
  const { sayNotSaved, tell } = phoneNotes

  const { LAST_PUZZLE_KEY } = window.solvePage
  // Per puzzle, as progress_autosave.js keeps a solved mark.
  const rulesSeenKey = () => `chinstrap-phone-rules-seen-v1-${engine.getOriginalPuzzleId()}`

  function openRulesOnce () {
    if (hasRules(engine.getInfo().rules) && localStorage.getItem(rulesSeenKey()) === null) {
      // Best effort, as the last puzzle's address is: with storage full the rules show at each opening.
      try {
        localStorage.setItem(rulesSeenKey(), '1')
      } catch (error) {
        console.warn('the rules could not be marked as seen:', error)
      }
      phoneScreens.openRules()
    }
  }

  let bar = null
  let trial = null
  // A change of the board would then go unseen.
  const isBoardHidden = () => isOnTools() || engine.getTimer().covered

  // Best effort: without it a page with no link opens the puzzle before this one.
  function rememberPuzzle () {
    try {
      localStorage.setItem(LAST_PUZZLE_KEY, location.search + location.hash)
    } catch (error) {
      console.warn('this puzzle could not be kept as the last one:', error)
    }
  }

  function build () {
    // With a script missing the page's failure message is up, and the rules would open over it.
    if (window.solvePage.hasFailed()) {
      return new Promise(() => {})
    }
    rememberPuzzle()
    const board = phoneBoard.mountBoard()
    const tools = engine.listTools()
    const pins = openPins({ onSaveFailed: (error) => sayNotSaved('Your pinned tools are', error) })
    trial = phoneTry.mount(part('page'), part('keys'), place('try'), isBoardHidden)
    // The note takes room the strip of a Try may have.
    phoneNotes.watchRoom(() => window.updateNow(trial))
    phoneSolved.mount(place('try'))
    // Before the keys are drawn, so the tool its link was saved with is no tool the solver used.
    window.pinList.startOnPin(pins)
    phoneScreens.mountPause(part('bar'))
    const { toggle, openPresets } = mountTools(tools, pins, (isTools) => {
      bar.isOnTools = isTools
      window.updateNow(bar)
      window.updateNow(trial)
    })
    bar = phoneBar.mount(part('bar'), isBoardHidden, {
      undo: () => engine.undo(),
      redo: () => engine.redo(),
      tools: toggle,
      menu: phoneMenu.create({ openRules: phoneScreens.openRules, restart: () => window.puzzleActions.restart(trial) })
    })
    mountKeys(tools, pins, openPresets)
    vibration.watchTaps(board)
    if (engine.progressUnread) {
      tell(window.puzzleActions.PROGRESS_UNREAD)
    }
    window.puzzleActions.onSaveFailed((text) => {
      tell(text)
      tell(window.puzzleActions.KEEP_OPEN)
    })
    settingsStore.onRefused(() => {
      tell(window.puzzleActions.SETTINGS_NOT_SAVED)
      phoneSheet.keepSaying(window.puzzleActions.SETTINGS_NOT_SAVED)
    })
    // Under a sheet or the Tools page a key is the browser's: Penpa+ would edit the board behind it.
    engine.onKey((e) => phoneSheet.isOpen() || isOnTools() || isForControl(e)
      ? 'browser'
      : cellPicking.onKey(e))
    openRulesOnce()
  }

  // On the page at once: the page's head looks for the message.
  function showMessage (fields) {
    const message = el('ph-message')
    Object.assign(message, fields)
    part('board').replaceChildren(message)
    message.performUpdate()
  }

  if (!engine.hasPuzzle) {
    const sayNoPuzzle = () => showMessage({ heading: 'No puzzle here yet', text: 'Paste a puzzle link to solve it on this page.', isFront: true, recent: phoneRecentPuzzles.section() })
    // A script from the browser cache can run before the body is parsed.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', sayNoPuzzle)
    } else {
      sayNoPuzzle()
    }
  }

  function showBrokenLink () {
    const last = localStorage.getItem(LAST_PUZZLE_KEY)
    showMessage({ heading: "This link didn't open", text: engine.damagedLinkMessage, offersLast: last !== null && last !== location.search + location.hash })
  }

  // On `ready` itself: the page's head looks for the message right after it rejects.
  engine.ready.catch(showBrokenLink)
  // Back to a puzzle whose address differs in its `#` data alone loads nothing by itself.
  window.addEventListener('hashchange', () => location.reload())
  // Resolves once the puzzle is on the page.
  window.phoneReady = engine.ready.then(build)
  // Thrown again, so it shows as a page error; a failed load has its message above.
  window.phoneReady.catch((error) => engine.ready.then(() => {
    window.solvePage.showFailure()
    throw error
  }, () => {}))
})()
