// caneff: the one list of the Puzzle calls that change the tool, and the one hook on the Puzzle calls that change what a page shows.
// The bridge's change notice, the progress autosave and the recorder subscribe to the hook; none of them patches `Puzzle`'s own
// methods for it. It lives here and not in engine_bridge.js because index.html runs the autosave and the recorder without the bridge.
// `subsymbolmode` and `subcombimode` keep the Shape or Composite tool where other modes keep their sub-mode.
// eslint-disable-next-line no-unused-vars -- a global the page's scripts read
const TOOL_CALLS = ['mode_set', 'submode_check', 'stylemode_check', 'subsymbolmode', 'subcombimode', 'set_orientation']

// The hooked calls by kind. `edit` is the log write every edit makes; `undo` holds redo too; `restart` clears the log without calling
// `record`; `press` is the solver's pointer and key input; `redraw` is only for a subscriber that asks for replay.
const PUZZLE_CALL_KINDS = Object.freeze({
  record: 'edit',
  undo: 'undo',
  redo: 'undo',
  reset_board: 'restart',
  mouseevent: 'press',
  dblmouseevent: 'press',
  key_number: 'press',
  key_space: 'press',
  key_shiftspace: 'press',
  key_backspace: 'press',
  key_arrow: 'press',
  redraw: 'redraw',
  ...Object.fromEntries(TOOL_CALLS.map((name) => [name, 'tool']))
})

// A subscriber is `{ before, after, replay }`: `before(call)` runs ahead of an outermost call and `after(call)` once it has ended, even by a
// throw. A call is `{ kind, name, args, puzzle, kinds }`, `kinds` being every kind of call made inside it too, its own included, so a press
// that wrote an edit says so. A call the engine makes from inside another is part of the outermost one and is never reported alone, and
// Penpa+'s own replay (`undo(true)`, `redo(true)`, or any call while `puzzle.replay` is on) is reported only to a subscriber with `replay: true`.
// MVP gap: patches Puzzle's methods until the engine API reports changes.
// eslint-disable-next-line no-unused-vars -- a global the page's scripts read
const PuzzleCalls = (function () {
  const subscribers = new Set()
  let current = null

  function notify (phase, call) {
    for (const subscriber of subscribers) {
      if (subscriber[phase] && (!call.replay || subscriber.replay)) {
        try {
          subscriber[phase](call)
        } catch (err) {
          console.error(`PuzzleCalls: a subscriber's ${phase} failed on ${call.name}:`, err)
        }
      }
    }
  }

  for (const [name, kind] of Object.entries(PUZZLE_CALL_KINDS)) {
    const original = Puzzle.prototype[name]
    Puzzle.prototype[name] = function (...args) {
      if (current) {
        current.kinds.add(kind)
        return original.apply(this, args)
      }
      const replay = Boolean(this.replay || (kind === 'undo' && args[0]))
      const call = current = { kind, name, args, puzzle: this, replay, kinds: new Set([kind]) }
      notify('before', call)
      try {
        return original.apply(this, args)
      } finally {
        current = null
        notify('after', call)
      }
    }
  }

  return {
    subscribe (subscriber) {
      subscribers.add(subscriber)
    }
  }
})()
