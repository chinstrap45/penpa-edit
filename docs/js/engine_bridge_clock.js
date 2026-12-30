// The Bridge's topic file for the solved state, the clock, Holds and the key gate.
/* global engineParts, pageClock */
(function () {
  'use strict'

  const { engine, addToEngine, bootState, boardCanvas } = engineParts

  // ---- The solved state. Penpa+'s solve pauses the clock, which Pause and Resume would restart, so once latched
  // `sw_timer.start` does nothing until `restart()`. The UI hears once (`solved`, the first solve only); a puzzle that opens
  // already solved (a reload) is latched at the end of boot, with no event.
  // Set while the clock waits for a hidden page to be shown.
  let startOnShow = false
  // Set during boot when Penpa+ starts the clock at a time already spent: saved progress, or a link that carries a time.
  let clockResumed = false
  // Counting tenths, as Penpa+'s own start does.
  const startClock = () => sw_timer.start({ precision: 'secondTenths' })
  function waitForShowIfHidden () {
    if (document.hidden && sw_timer.isRunning()) {
      sw_timer.pause()
      startOnShow = true
    }
  }
  const coverShows = () => pu.is_covered()
  const solvedHandlers = new Set()

  // Kept per puzzle, so a reload of a board that was solved and then undone still opens with the clock stopped.
  const solvedKey = () => solvedMarkKey(engine.getOriginalPuzzleId())

  function latchSolved () {
    pageClock.solved = true
    localStorage.setItem(solvedKey(), '1')
    wakeTimerHandlers()
  }

  function unlatchSolved () {
    pageClock.solved = false
    localStorage.removeItem(solvedKey())
    wakeTimerHandlers()
  }

  // The UI hears of a solve 20 ms later, as it did from Penpa+'s popup: a dialog opened at once would be open over the board
  // for the rest of a replay, whose paused clock never reaches the timer.
  Puzzle.prototype.solved_notice = function (verdict) {
    if (bootState.done) {
      const announce = !pageClock.solved
      latchSolved()
      if (announce) {
        const detail = { title: verdict.title, message: textOfHtml(verdict.message) }
        setTimeout(() => solvedHandlers.forEach((handler) => handler(detail)), 20)
      }
    } else {
      bootState.solvedWhileBooting = true
    }
  }

  const textOfHtml = (html) => (html ? new DOMParser().parseFromString(html, 'text/html').body.textContent.trim() : '')

  // A page that loads hidden gets no visibilitychange before it is first shown, so main.js's listener never pauses its clock:
  // the bridge pauses it at the end of boot and starts it on the first show.
  document.addEventListener('visibilitychange', () => {
    if (startOnShow && !document.hidden) {
      startOnShow = false
      if (!pageClock.solved && !coverShows()) {
        startClock()
      }
    }
  })

  function holdClockWhenSolved () {
    const penpaStart = sw_timer.start
    sw_timer.start = function (options) {
      if (!bootState.done && Object.values(options?.startValues ?? {}).some((value) => value > 0)) {
        clockResumed = true
      }
      return pageClock.solved ? undefined : penpaStart.apply(this, arguments)
    }
  }

  // ---- Holds: in Sudoku mode Penpa+ lends Corner to a held Shift and Centre to a held Ctrl or Cmd, and gives the sub-mode
  // back on key-up. It keeps no record the bridge can read, and a key-up that never comes (the window lost focus) leaves its
  // counters stuck so the next hold does nothing. So the bridge keeps its own: each key it saw start a hold, with the tool before it.
  const HOLD_SUBMODES = { Shift: '2', Control: '3', Meta: '3' }
  const HOLD_KEYS = Object.keys(HOLD_SUBMODES)
  const holds = new Map()
  // Keys whose hold was ended early: their real key-up, and the auto-repeats of the key still down, never reach Penpa+.
  const releasedKeys = new Set()

  // Penpa+'s own condition for starting a hold (main_keys.js onKeyDown): the first press, in Sudoku mode, with no other modifier.
  function startsHold (e) {
    const otherModifier = e.key === 'Shift' ? e.ctrlKey || e.metaKey || e.altKey : e.shiftKey || e.altKey
    return HOLD_KEYS.includes(e.key) && !e.repeat && !otherModifier && pu.mode[pu.mode.qa].edit_mode === 'sudoku'
  }

  // The tool a key lends, from `listTools()`; none on a grid without it (hex has no Corner), which then gets no hold from the
  // key: Penpa+ would put itself on a tool `listTools()` does not list.
  function heldTool (key) {
    return engineParts.toolCatalog().find((t) => t.mode === 'sudoku' && t.submode === HOLD_SUBMODES[key])
  }

  function endHolds () {
    for (const key of [...holds.keys()]) {
      holds.delete(key)
      releasedKeys.add(key)
      releaseSudokuHold(key)
    }
  }
  window.addEventListener('blur', endHolds)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      endHolds()
    }
  })

  // What the UI asks for a key before Penpa+'s handler (main_keys.js onKeyDown, onKeyUp) gets it. Nothing stops propagation, so other
  // listeners (Web Awesome's) see every key.
  let keyHandler = null
  const PAUSE_KEY = 'F4'
  // A board under the pause cover takes no key but F4, which resumes it wherever the focus is (Penpa+ ignores a key typed in a
  // text field, so the clock is started here). Neither the UI's handler nor Penpa+'s gets a key while the cover is up.
  function takenByPause (e) {
    if (document.body.classList.contains('engine-no-puzzle') || !coverShows()) {
      return false
    }
    if (e.key === PAUSE_KEY && e.type === 'keydown' && !e.repeat) {
      engine.startTimer()
    }
    return true
  }
  // A hold ends on its key's key-up wherever focus is: the UI may answer for that key-up, and Penpa+ ignores one aimed
  // at a text field.
  function endsHold (e) {
    return e.type === 'keyup' && holds.has(e.key)
  }
  // Runs Penpa+'s handler for a key the gate let through, keeping the holds' record.
  function passToPenpa (penpaListener, self, e) {
    if (e.type === 'keyup') {
      holds.delete(e.key)
    }
    if (!HOLD_KEYS.includes(e.key)) {
      return penpaListener.call(self, e)
    }
    if (releasedKeys.has(e.key)) {
      if (e.type === 'keydown' && !e.repeat) {
        releasedKeys.delete(e.key)
      } else {
        return
      }
    }
    if (e.type === 'keydown' && startsHold(e)) {
      if (!heldTool(e.key)) {
        releasedKeys.add(e.key)
        return
      }
      holds.set(e.key, engine.getTool())
    }
    return penpaListener.call(self, e)
  }
  // main.js asks for one for keydown and one for keyup.
  const GATED_HANDLERS = 2
  let gatedHandlers = 0
  window.gateKeyHandler = (penpaListener) => {
    gatedHandlers++
    return gate(penpaListener)
  }
  const gate = (penpaListener) => function (e) {
    const caught = takenByPause(e) || (keyHandler !== null && keyHandler(e))
    if (endsHold(e)) {
      endHolds()
    } else if (!caught && !document.body.classList.contains('engine-no-puzzle')) {
      // With no puzzle there is no board for a key to act on, so the browser's own keys apply.
      return passToPenpa(penpaListener, this, e)
    }
  }

  // easytimer's events that change the clock's reading or whether it runs. `secondsUpdated` is Penpa+'s own once-a-second tick.
  const TIMER_EVENTS = ['secondsUpdated', 'started', 'paused', 'stopped', 'reset']
  const timerHandlers = new Set()
  function wakeTimerHandlers () {
    timerHandlers.forEach((handler) => handler())
  }

  const onSolved = (handler) => solvedHandlers.add(handler)

  function onTimer (handler) {
    boardCanvas()
    if (!timerHandlers.size) {
      TIMER_EVENTS.forEach((name) => sw_timer.addEventListener(name, wakeTimerHandlers))
    }
    timerHandlers.add(handler)
  }

  function isHeld () {
    const now = engine.getTool()
    return [...holds.values()].some((before) => before.mode !== now.mode || before.submode !== now.submode)
  }

  Object.assign(engineParts, {
    holds,
    endHolds,
    holdClockWhenSolved,
    isHeld,
    latchSolved,
    solvedKey,
    onSolved,
    onTimer,
    waitForShowIfHidden
  })

  addToEngine('clock', {
    // The key that pauses and resumes; a paused board takes no other.
    PAUSE_KEY,

    // Ends a held Shift or Ctrl: the tool before the hold comes back, and the key's real key-up then changes nothing.
    releaseHolds () {
      boardCanvas()
      endHolds()
    },

    // The tool each key lends while held in Sudoku, `tool` from `listTools()`. A grid without that tool gets no row, as it gets no hold.
    holdTools () {
      return [['Shift', 'Shift'], ['Ctrl', 'Control']].map(([label, key]) => ({ key: label, tool: heldTool(key) })).filter((row) => row.tool)
    },

    // Clears the solver's entries (never the givens) and the undo history; the clock restarts from zero, running, and a paused board is uncovered.
    restart () {
      boardCanvas()
      pu.stop_picking()
      pu.reset_board()
      pu.selection = []
      pu.redraw()
      unlatchSolved()
      sw_timer.reset()
      startSolveTimer()
    },

    // `covered` is true while the solver's own pause (the Pause button or F4) has Penpa+'s pause layer up; a solve also pauses the
    // clock, with no layer. `solved` is true from the first solve (or opening solved) until `restart()`: the clock then never runs.
    getTimer () {
      boardCanvas()
      return {
        seconds: sw_timer.getTotalTimeValues().secondTenths / 10,
        paused: sw_timer.isPaused(),
        solved: pageClock.solved,
        // Read from Penpa+'s pause layer, which pausing and starting show and hide.
        covered: coverShows()
      }
    },

    // Covers the board with Penpa+'s pause layer; does nothing while it is up or the puzzle is solved.
    pauseTimer () {
      boardCanvas()
      if (!pageClock.solved && !engine.getTimer().covered) {
        pageClock.solverPausing = true
        try {
          pauseSolveTimer()
        } finally {
          pageClock.solverPausing = false
        }
      }
    },

    // A solved puzzle's clock stays stopped, so the timer handlers are woken here: no `started` event does it.
    startTimer () {
      boardCanvas()
      startSolveTimer()
      wakeTimerHandlers()
    },

    // Holds a fresh clock at zero, stopped and uncovered; the returned function lets it run. A clock that resumed a time
    // already spent, is solved or is paused by the solver is left alone.
    holdClock () {
      boardCanvas()
      if (clockResumed || pageClock.solved || coverShows()) {
        return () => {}
      }
      // Penpa+ restarts the clock it paused for a hidden tab as the tab shows again.
      const stopAgain = () => sw_timer.stop()
      sw_timer.addEventListener('started', stopAgain)
      sw_timer.stop()
      return () => {
        sw_timer.removeEventListener('started', stopAgain)
        if (!coverShows()) {
          startClock()
          waitForShowIfHidden()
        }
      }
    },

    // The front door for keys. `handler(event)` runs before Penpa+'s handlers for every keydown and keyup the pause cover does not take, and answers
    // 'ui' or 'browser' (Penpa+ never sees the event, and the bridge does not touch its default) or nothing (Penpa+ gets it).
    onKey (handler) {
      if (typeof handler !== 'function') {
        throw new TypeError('engine.onKey: handler must be a function')
      }
      if (gatedHandlers !== GATED_HANDLERS) {
        throw new Error('engine.onKey: the gate missed main_keys.js\'s key handlers, so it would do nothing')
      }
      if (keyHandler) {
        throw new Error('engine.onKey: a key handler is already set')
      }
      keyHandler = (e) => {
        const answer = handler(e)
        if (answer !== undefined && answer !== 'ui' && answer !== 'browser') {
          throw new RangeError(`engine.onKey: the handler answered ${String(answer)}; it must answer 'ui', 'browser' or nothing`)
        }
        return answer !== undefined
      }
    }
  })
})()
