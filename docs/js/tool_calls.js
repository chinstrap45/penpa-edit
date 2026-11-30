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
  // A grid class that defines a hooked method itself (`key_arrow` differs by grid) shadows the one on Puzzle, so it is hooked too.
  // test/puzzle-calls.test.mjs checks each class in docs/js/class_*.js that does so is named here.
  const OWN_METHOD_CLASSES = ['Puzzle_hex', 'Puzzle_pyramid', 'Puzzle_square', 'Puzzle_tri', 'Puzzle_truncated_square',
    'Puzzle_tetrakis_square', 'Puzzle_penrose_P3']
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

  const prototypes = [Puzzle.prototype]
  for (const className of OWN_METHOD_CLASSES) {
    // eslint-disable-next-line no-new-func -- reads a global class by name; a class declaration is no property of `window`
    const found = new Function(`return typeof ${className} === 'undefined' ? null : ${className}`)()
    if (found) {
      prototypes.push(found.prototype)
    } else if (typeof document !== 'undefined') {
      // Every grid class loads before this file, so a page that lacks one has a misspelt or renamed name here, and that grid's own
      // method would reach no subscriber. The Node test's stand-in Puzzle has no page and no grid classes.
      console.error(`PuzzleCalls: no grid class ${className}; its own hooked methods are not hooked`)
    }
  }

  function hookMethod (prototype, name, kind) {
    const original = prototype[name]
    prototype[name] = function (...args) {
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

  for (const [name, kind] of Object.entries(PUZZLE_CALL_KINDS)) {
    for (const prototype of prototypes) {
      if (Object.hasOwn(prototype, name)) {
        hookMethod(prototype, name, kind)
      }
    }
  }

  return {
    subscribe (subscriber) {
      subscribers.add(subscriber)
    }
  }
})()
