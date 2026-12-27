// The phone page (docs/phone.html). Its layout is in the page's own HTML (live/phone-frame.html); this file puts the puzzle in it.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { hasRules, show: showRules } = window.rulesCard
  const { openPins } = window.pinList
  const { toolTreeSudokuFirst } = window.toolGuide
  const { createToolsPage } = window.toolsPage
  const { createKeypad } = window.keypad
  const { createModeColumn } = window.modeColumn
  const { boardTouch, boardView, cellPicking, phoneNumbers, phoneSheet, phoneSolved, phoneTry, vibration } = window

  const BOARD_MARGIN_PX = 6
  const BOARD_FACE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11"/></svg>Board'
  const THEMES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]
  // Per puzzle, as progress_autosave.js keeps a solved mark.
  const rulesSeenKey = () => `chinstrap-phone-rules-seen-v1-${engine.getOriginalPuzzleId()}`

  const part = (name) => document.querySelector(`.ph-${name}`)
  const place = (name) => document.querySelector(`.ph-bar [data-place="${name}"]`)

  function openRules () {
    const { title, author, rules } = engine.getInfo()
    const text = el('div', { class: 'ph-rules' })
    if (hasRules(rules)) {
      showRules(text, rules)
    } else {
      text.append('This puzzle came with no rules.')
    }
    phoneSheet.open(title || 'Rules', [...(author ? [el('p', { class: 'ph-author' }, [`by ${author}`])] : []), text])
  }

  function openRulesOnce () {
    if (hasRules(engine.getInfo().rules) && localStorage.getItem(rulesSeenKey()) === null) {
      localStorage.setItem(rulesSeenKey(), '1')
      openRules()
    }
  }

  function choiceRow (label, choices, chosen, choose) {
    const inputs = choices.map(([value, name]) => {
      const input = el('input', { type: 'radio', name: label, value })
      input.checked = value === chosen
      input.addEventListener('change', () => choose(value))
      return el('label', { class: 'ph-choice' }, [input, name])
    })
    return el('fieldset', { class: 'ph-row', 'aria-label': label }, [el('span', { class: 'ph-row-name' }, [label]), el('div', { class: 'ph-choices' }, inputs)])
  }

  function pickTheme (theme) {
    engine.setTheme(theme)
    document.documentElement.classList.toggle('boot-dark', engine.getShownTheme() === 'dark')
  }

  function numbersRow () {
    const input = el('input', { type: 'checkbox', role: 'switch' })
    input.checked = boardView.isWanted('coordinates')
    input.addEventListener('change', () => boardView.setWanted('coordinates', input.checked))
    return el('label', { class: 'ph-row' }, [el('span', { class: 'ph-row-name' }, ['Row and column numbers']), input])
  }

  function openMenu () {
    const rules = el('button', { type: 'button', class: 'ph-row' }, ['Rules'])
    rules.addEventListener('click', openRules)
    phoneSheet.open('Menu', [
      rules,
      choiceRow('Theme', THEMES, engine.getThemeChoice(), pickTheme),
      ...(vibration.isOffered ? [choiceRow('Vibration', vibration.CHOICES, vibration.choice(), vibration.choose)] : []),
      numbersRow()
    ])
  }

  let tryPlace = null
  const isOnTools = () => part('page').classList.contains('is-on-tools')
  // A change of the board would then go unseen.
  const isBoardHidden = () => isOnTools() || engine.getTimer().covered

  function renderBar () {
    const { canUndo, canRedo } = engine.getState()
    place('undo').disabled = !canUndo || isBoardHidden()
    place('redo').disabled = !canRedo || isBoardHidden()
  }

  function sayNotSaved (what) {
    if (part('note') === null) {
      part('keys').prepend(el('p', { class: 'ph-note', role: 'alert' }, [`${what} being saved in this browser. Keep the page open until you finish.`]))
      // The note takes room the strip of a Try may have.
      tryPlace?.render()
    }
  }

  function mountTools (tools, pins) {
    const spot = place('tools')
    const faces = { tools: spot.innerHTML, board: BOARD_FACE, done: cellPicking.DONE_FACE }
    let shown = 'tools'
    const page = createToolsPage(toolTreeSudokuFirst(tools), pins, ({ mode, submode }) => {
      engine.setTool({ mode, submode })
      showBoard()
    })
    // Android's Back. Not every browser has one.
    let back = null

    function show (isTools) {
      part('page').classList.toggle('is-on-tools', isTools)
      renderSpot()
      renderBar()
      tryPlace.render()
    }

    function renderSpot () {
      const face = engine.isPicking() ? 'done' : isOnTools() ? 'board' : 'tools'
      if (face !== shown) {
        shown = face
        spot.innerHTML = faces[face]
      }
    }

    function showBoard () {
      back?.destroy()
      back = null
      page.close()
      show(false)
    }

    function showTools () {
      if (window.CloseWatcher) {
        back = new window.CloseWatcher()
        back.addEventListener('close', showBoard)
      }
      page.open()
      show(true)
    }

    part('bar').before(page.node)
    spot.addEventListener('click', () => {
      if (engine.isPicking()) {
        engine.stopPicking()
      } else if (isOnTools()) {
        showBoard()
      } else {
        showTools()
      }
    })
    engine.on('change', renderSpot)
    spot.disabled = false
  }

  function mountKeys (tools, pins) {
    const keypad = createKeypad(tools, () => modes.draw())
    const modes = createModeColumn(tools, pins, keypad)
    part('keys').append(el('div', { class: 'ph-play' }, [keypad.node, modes.node]))
    engine.on('change', () => {
      keypad.draw()
      modes.draw()
    })
    keypad.draw()
    modes.draw()
  }

  function mountTouch (board, shownCells) {
    const fit = el('button', { type: 'button', class: 'ph-fit' }, ['Fit'])
    const showFit = () => { fit.hidden = boardView.zoomedCellPx() === null }
    fit.addEventListener('click', () => {
      boardView.fitBoard()
      showFit()
    })
    showFit()
    board.after(fit)
    boardTouch.mount(board, (from) => {
      const moveTo = boardView.pinchFrom(from)
      return (now) => {
        moveTo(now)
        showFit()
      }
    }, shownCells, () => vibration.tick('hold'))
  }

  function build () {
    // With a script missing the page's failure message is up, and the rules would open over it.
    if (window.solvePage.hasFailed()) {
      return new Promise(() => {})
    }
    const board = part('board')
    const stage = part('stage')
    const numbers = phoneNumbers.mount(board, stage, BOARD_MARGIN_PX)
    boardView.mount(board, part('keys'), stage, numbers.show)
    engine.setMarginKept(BOARD_MARGIN_PX)
    boardView.watch(null, stage)
    mountTouch(board, numbers.shownCells)
    const tools = engine.listTools()
    const pins = openPins({ onSaveFailed: () => sayNotSaved('Your pinned modes are not') })
    tryPlace = phoneTry.mount(part('page'), part('keys'), place('try'), isBoardHidden)
    phoneSolved.mount(place('try'))
    mountKeys(tools, pins)
    mountTools(tools, pins)
    place('undo').addEventListener('click', () => engine.undo())
    place('redo').addEventListener('click', () => engine.redo())
    place('menu').addEventListener('click', openMenu)
    place('menu').disabled = false
    engine.on('change', renderBar)
    engine.on('timer', renderBar)
    renderBar()
    cellPicking.mount(part('keys'))
    vibration.watchTaps(board)
    engine.on('saveFailed', () => sayNotSaved('Your progress is not'))
    // Under a sheet or the Tools page a key is the browser's: Penpa+ would edit the board behind it.
    engine.onKey((e) => phoneSheet.isOpen() || isOnTools() ? 'browser' : cellPicking.onKey(e))
    openRulesOnce()
  }

  function showMessage (heading, text) {
    part('board').replaceChildren(el('div', { class: 'ph-message', role: 'alert' }, [el('h1', {}, [heading]), el('p', {}, [text])]))
  }

  if (!engine.hasPuzzle) {
    const sayNoPuzzle = () => showMessage('No puzzle here yet', "Open a puzzle's solve link to solve it on this page.")
    // A script from the browser cache can run before the body is parsed.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', sayNoPuzzle)
    } else {
      sayNoPuzzle()
    }
  }
  // On `ready` itself: the page's head looks for the message right after it rejects.
  engine.ready.catch(() => showMessage("This link didn't open", 'Part of it is missing or damaged. Copy the whole link again and open it.'))
  // Resolves once the puzzle is on the page.
  window.phoneReady = engine.ready.then(build)
  // Thrown again, so it shows as a page error; a failed load has its message above.
  window.phoneReady.catch((error) => engine.ready.then(() => {
    window.solvePage.showFailure()
    throw error
  }, () => {}))
})()
