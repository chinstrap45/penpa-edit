// The phone page (docs/phone.html). Its layout is in the page's own HTML (live/phone-frame.html); this file puts the puzzle in it.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, PAUSE_KEY } = window.uiKit
  const { hasRules, show: showRules } = window.rulesCard
  const { openPins } = window.pinList
  const { toolTreeSudokuFirst, toolCall } = window.toolGuide
  const { createToolsPage } = window.toolsPage
  const { createKeypad } = window.keypad
  const { createModeColumn } = window.modeColumn
  const { boardTouch, boardView, cellPicking, phoneLink, phoneMenu, phoneNumbers, phoneRecent, phoneSheet, phoneSolved, phoneTry, vibration } = window
  const { LitElement, html, nothing } = window.lit

  const { LAST_PUZZLE_KEY } = window.solvePage
  const BOARD_MARGIN_PX = 6
  // At a phone's cell size a full-size grid point is as heavy as a mark.
  const POINT_SCALE = 0.65
  const BOARD_FACE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11"/></svg>Board'
  // Per puzzle, as progress_autosave.js keeps a solved mark.
  const rulesSeenKey = () => `chinstrap-phone-rules-seen-v1-${engine.getOriginalPuzzleId()}`

  const part = (name) => document.querySelector(`.ph-${name}`)
  const place = (name) => document.querySelector(`.ph-bar [data-place="${name}"]`)

  class PhoneRules extends LitElement {
    createRenderRoot () { return this }

    render () {
      const { author, rules } = engine.getInfo()
      const text = el('div', { class: 'ph-rules' })
      if (hasRules(rules)) {
        showRules(text, rules)
      } else {
        text.append('This puzzle came with no rules.')
      }
      return [author ? html`<p class="ph-author">by ${author}</p>` : nothing, text]
    }
  }
  customElements.define('ph-rules', PhoneRules)

  const openRules = () => phoneSheet.open(engine.getInfo().title || 'Rules', [el('ph-rules')])

  // What takes the board's place with no puzzle on it, with the box for a link.
  class PhoneMessage extends LitElement {
    static properties = { heading: {}, text: {}, recent: { attribute: false }, offersLast: { type: Boolean } }

    constructor () {
      super()
      this.recent = nothing
      this.form = phoneLink.createForm()
    }

    createRenderRoot () { return this }

    render () {
      const last = this.offersLast
        ? html`<button type="button" class="ph-text" @click=${() => location.assign(location.pathname)}>Open your last puzzle</button>`
        : nothing
      return [
        html`<div class="ph-message" role="alert"><h1>${this.heading}</h1><p>${this.text}</p></div>`,
        html`<div class="ph-message-link">${this.form}${last}</div>`,
        this.recent
      ]
    }
  }
  customElements.define('ph-message', PhoneMessage)

  function openRulesOnce () {
    if (hasRules(engine.getInfo().rules) && localStorage.getItem(rulesSeenKey()) === null) {
      // Best effort, as the last puzzle's address is: with storage full the rules show at each opening.
      try {
        localStorage.setItem(rulesSeenKey(), '1')
      } catch (error) {
        console.warn('the rules could not be marked as seen:', error)
      }
      openRules()
    }
  }

  let tryPlace = null
  const isOnTools = () => part('page').classList.contains('is-on-tools')
  // A change of the board would then go unseen.
  const isBoardHidden = () => isOnTools() || engine.getTimer().covered

  function renderBar () {
    const { canUndo, canRedo } = engine.getState()
    const isOff = { undo: !canUndo || isBoardHidden(), redo: !canRedo || isBoardHidden() }
    // A button that is switched off loses the focus, so the other one gets it.
    for (const [name, other] of [['undo', 'redo'], ['redo', 'undo']]) {
      const hadFocus = place(name) === document.activeElement
      place(name).disabled = isOff[name]
      if (hadFocus && isOff[name] && !isOff[other]) {
        place(other).disabled = false
        place(other).focus({ preventScroll: true })
      }
    }
  }

  // The board gives the note its room, so the keys keep theirs.
  function fitNote () {
    const height = ['note', 'error'].reduce((sum, name) => sum + (part(name)?.offsetHeight ?? 0), 0)
    part('page').style.setProperty('--ph-note', `${height}px`)
    // The note takes room the strip of a Try may have.
    tryPlace?.render()
  }

  // Under the page's note, which `tell` puts first, and given its room as that is.
  window.errorNotice.mount((node) => {
    node.classList.add('ph-error')
    part('keys').prepend(node)
    part('note')?.after(node)
    // In the next frame: a size changed inside a ResizeObserver's own callback is reported as a page error.
    new ResizeObserver(() => requestAnimationFrame(fitNote)).observe(node)
  })

  const KEEP_OPEN = 'Keep the page open until you finish.'
  const told = new Set()
  // Each once, in one note over the keys. What to do about them stands last.
  function tell (text) {
    if (told.has(text)) {
      return
    }
    told.add(text)
    let note = part('note')
    if (note === null) {
      note = el('p', { class: 'ph-note', role: 'alert', 'aria-atomic': 'false' })
      part('keys').prepend(note)
      new ResizeObserver(fitNote).observe(note)
    }
    const line = el('span', {}, [`${text} `])
    if (told.has(KEEP_OPEN) && text !== KEEP_OPEN) {
      note.lastElementChild.before(line)
    } else {
      note.append(line)
    }
    fitNote()
  }

  function sayNotSaved (what) {
    tell(`${what} being saved in this browser.`)
    tell(KEEP_OPEN)
  }

  function mountTools (tools, pins) {
    const spot = place('tools')
    const toolsFace = spot.innerHTML
    const page = createToolsPage(toolTreeSudokuFirst(tools), pins, ({ mode, submode }) => {
      engine.setTool({ mode, submode })
      showBoard()
    })
    let releaseBack = null

    function show (isTools) {
      part('page').classList.toggle('is-on-tools', isTools)
      spot.innerHTML = isTools ? BOARD_FACE : toolsFace
      renderBar()
      tryPlace.render()
    }

    function showBoard () {
      releaseBack?.()
      releaseBack = null
      page.close()
      show(false)
    }

    function showTools () {
      engine.stopPicking()
      releaseBack = window.phoneBack.watch(showBoard)
      page.open()
      show(true)
    }

    part('bar').before(page.node)
    spot.addEventListener('click', () => {
      if (isOnTools()) {
        showBoard()
      } else {
        showTools()
      }
    })
    spot.disabled = false
    return {
      openPresets () {
        showTools()
        page.showPresets()
      }
    }
  }

  function mountKeys (tools, pins, onAdd) {
    const keypad = createKeypad(tools, () => modes.requestUpdate(), cellPicking.countDigit)
    const modes = createModeColumn(tools, pins, keypad, onAdd)
    const play = el('div', { class: 'ph-play' }, [keypad, modes])
    part('keys').append(play)
    // On the page in this turn, for what measures and focuses the keys.
    keypad.performUpdate()
    modes.performUpdate()
    cellPicking.mount(play)
  }

  function mountTouch (board, shownCells) {
    const fit = el('button', { type: 'button', class: 'ph-fit' }, ['Fit'])
    const showFit = () => { fit.hidden = boardView.zoomedCellPx() === null }
    fit.addEventListener('click', () => {
      boardView.fitBoard()
      showFit()
    })
    showFit()
    // Add or remove rows and columns fits the board again.
    engine.on('change', showFit)
    board.after(fit)
    boardTouch.mount(board, (from) => {
      const moveTo = boardView.pinchFrom(from)
      return (now) => {
        moveTo(now)
        showFit()
      }
    }, shownCells, () => vibration.tick('hold'))
  }

  // Over the board and the keys while the solver's own pause is on.
  function mountPause () {
    const resume = el('button', { type: 'button', class: 'ph-resume' }, ['Resume'])
    resume.addEventListener('click', () => engine.startTimer())
    const cover = el('section', { class: 'ph-paused', 'aria-label': 'Paused' }, [el('h2', {}, ['Paused']), resume])
    part('bar').before(cover)
    function draw () {
      const { covered } = engine.getTimer()
      cover.hidden = !covered
      part('page').classList.toggle('is-paused', covered)
    }
    engine.on('timer', draw)
    draw()
  }

  // Penpa+ cancels what the browser does with these: moves the focus, and presses the control that has it.
  const isForControl = ({ key, target }) => key === 'Tab' || ([' ', 'Enter'].includes(key) && Boolean(target.closest?.('button, input, .ph-pad')))

  function restart () {
    // The history is empty then, so a Try begun with nothing entered would still be on.
    tryPlace.clear()
    engine.restart()
  }

  // Best effort: without it a page with no link opens the puzzle before this one.
  function rememberPuzzle () {
    try {
      localStorage.setItem(LAST_PUZZLE_KEY, location.search + location.hash)
    } catch (error) {
      console.warn('this puzzle could not be kept as the last one:', error)
    }
  }

  // A held finger opens no menu; a text box keeps its own, to paste with, and so do the rules, to copy from.
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest?.('.ph-page, .ph-sheet') && !e.target.closest('input, textarea, .ph-rules')) {
      e.preventDefault()
    }
  })

  function build () {
    // With a script missing the page's failure message is up, and the rules would open over it.
    if (window.solvePage.hasFailed()) {
      return new Promise(() => {})
    }
    rememberPuzzle()
    const board = part('board')
    const stage = part('stage')
    const numbers = phoneNumbers.mount(board, stage, BOARD_MARGIN_PX)
    boardView.mount(board, part('keys'), stage, numbers.show)
    engine.setPointScale(POINT_SCALE)
    engine.setMarginKept(BOARD_MARGIN_PX)
    boardView.watch(null, stage)
    mountTouch(board, numbers.shownCells)
    const tools = engine.listTools()
    const pins = openPins({ onSaveFailed: () => sayNotSaved('Your pinned tools are not') })
    tryPlace = phoneTry.mount(part('page'), part('keys'), place('try'), isBoardHidden)
    phoneSolved.mount(place('try'))
    // Before the keys are drawn, so the tool its link was saved with is no tool the solver used.
    if (!engine.openedOnProgress && pins.length > 0) {
      engine.setTool(toolCall(pins.at(0)))
    }
    mountPause()
    const { openPresets } = mountTools(tools, pins)
    mountKeys(tools, pins, openPresets)
    place('undo').addEventListener('click', () => engine.undo())
    place('redo').addEventListener('click', () => engine.redo())
    place('menu').addEventListener('click', phoneMenu.create({ openRules, restart }))
    place('menu').disabled = false
    engine.on('change', renderBar)
    engine.on('timer', renderBar)
    renderBar()
    vibration.watchTaps(board)
    if (engine.progressUnread) {
      tell(window.puzzleActions.PROGRESS_UNREAD)
    }
    engine.on('saveFailed', () => sayNotSaved('Your progress is not'))
    // Under a sheet, the Tools page or the pause a key is the browser's: Penpa+ would edit the board behind it. A paused board takes
    // F4 alone, which Penpa+ resumes on.
    engine.onKey((e) => phoneSheet.isOpen() || isOnTools() || isForControl(e) || (engine.getTimer().covered && e.key !== PAUSE_KEY)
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
    const sayNoPuzzle = () => showMessage({ heading: 'No puzzle here yet', text: 'Paste a puzzle link to solve it on this page.', recent: phoneRecent.section() })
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
