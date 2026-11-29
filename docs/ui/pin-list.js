// The Pin model and the wheel accumulator, with no DOM and no engine: test/pin-list.test.mjs loads this file in Node. pins.js renders it.
(function () {
  'use strict'

  const { toolKey, findTool, toolRef } = window.toolGuide

  // One wheel step per this much deltaY (Chris, 2026-11-23): a Chrome wheel notch sends about 100 (120 on some mice), a trackpad
  // a stream of small deltas, so one large event is a step and small ones add up. Chrome's documented sizes, not measured here: tune against a trackpad.
  const WHEEL_STEP_DELTA = 100
  // Deltas that came a pause apart are not one swipe, so a leftover from the last one does not count towards the next.
  const WHEEL_SWIPE_GAP_MS = 300
  // `WheelEvent.deltaMode` of 1 counts lines and 2 pages; a line is about this many pixels.
  const WHEEL_LINE_PX = 40
  const WHEEL_DELTA_MODE_LINE = 1
  const WHEEL_DELTA_MODE_PAGE = 2
  // One swipe of small deltas moves at most this many steps, so a flick and its momentum do not run through every pin. A notch
  // is never capped: a solver spinning the wheel wants every step.
  const WHEEL_MAX_SWIPE_STEPS = 3

  // Turns wheel events into pin steps: `steps(event)` is the signed number of steps one event adds (down is positive).
  function createWheel () {
    let sum = 0
    let at = -Infinity
    let swipeSteps = 0
    return {
      steps ({ deltaY, deltaMode, timeStamp }) {
        const unit = deltaMode === WHEEL_DELTA_MODE_LINE ? WHEEL_LINE_PX : deltaMode === WHEEL_DELTA_MODE_PAGE ? WHEEL_STEP_DELTA : 1
        const delta = deltaY * unit
        const pause = timeStamp - at > WHEEL_SWIPE_GAP_MS
        if (pause) {
          swipeSteps = 0
        }
        if (pause || Math.sign(delta) !== Math.sign(sum)) {
          sum = 0
        }
        at = timeStamp
        if (Math.abs(delta) >= WHEEL_STEP_DELTA) {
          // A notch is a step even when it is 120 and not 100, so its extra is dropped, not carried.
          sum = 0
          return Math.sign(delta)
        }
        sum += delta
        let steps = 0
        while (Math.abs(sum) >= WHEEL_STEP_DELTA) {
          const direction = Math.sign(sum)
          sum -= direction * WHEEL_STEP_DELTA
          if (swipeSteps < WHEEL_MAX_SWIPE_STEPS) {
            swipeSteps += 1
            steps += direction
          }
        }
        return steps
      }
    }
  }

  // The pinned tools in order, each with a colour number. `tools` is every tool the link offers; `saved` is `{ pins, colours }` as
  // `state()` gave it, or null on a first visit, which starts from `seed`. A pin of a tool the link lacks is left out. An
  // `offerUndo(undo)` passed to a change is called with the function that takes the change back.
  function createPinList ({ tools, saved, seed }) {
    const isOffered = (tool) => Boolean(findTool(tools, tool))
    const listeners = []
    // The last pin the solver was on, for stepping from a tool that is not one.
    let cursor = -1
    // An older save gave each pin an `id`; `toolRef` keeps only the tool and its style, so the next save drops it.
    let pins = (saved ? saved.pins : seed).filter(isOffered).map(toolRef)
    // A colour number is kept after its tool is unpinned, so pinning it again finds its own.
    const colours = Object.fromEntries(Object.entries(saved?.colours ?? {}).filter(([, n]) => Number.isInteger(n) && n >= 0))

    const indexOf = (tool) => pins.findIndex((p) => toolKey(p) === toolKey(tool))

    // Gives each pin its tool's colour number, and a tool with none, or one a pin already wears, the next number nobody has had, so
    // no two pins share a colour.
    function assignColours () {
      const worn = new Set()
      pins.forEach((pin) => {
        const key = toolKey(pin)
        if (colours[key] === undefined || worn.has(colours[key])) {
          colours[key] = Math.max(-1, ...Object.values(colours)) + 1
        }
        worn.add(colours[key])
      })
    }
    assignColours()

    function changed () {
      assignColours()
      listeners.forEach((listener) => listener())
    }

    function replace (entries, offerUndo) {
      const earlier = list.snapshot()
      pins = entries.filter(isOffered).map(toolRef)
      changed()
      offerUndo?.(() => replace(earlier))
    }

    function remove (tool, offerUndo) {
      const index = indexOf(tool)
      if (index < 0) {
        return
      }
      const [removed] = pins.splice(index, 1)
      changed()
      // Undo skips a tool that was pinned again meanwhile.
      offerUndo?.(() => {
        if (indexOf(removed) < 0) {
          pins.splice(Math.min(index, pins.length), 0, removed)
          changed()
        }
      })
    }

    const list = {
      get length () {
        return pins.length
      },
      // Copies, so a caller's edit is not a change of the list.
      snapshot: () => pins.map(toolRef),
      at: (index) => toolRef(pins[index]),
      indexOf,
      has: (tool) => indexOf(tool) >= 0,
      // Each change calls the listeners once, after the colours are assigned.
      onChange: (listener) => listeners.push(listener),
      // What a save holds, and `createPinList` takes back as `saved`.
      state: () => ({ pins: list.snapshot(), colours: { ...colours } }),
      colourNumber: (tool) => colours[toolKey(tool)],
      replace,
      // The pins the link's Tab set seeds, as on the puzzle's first visit.
      reseed: (offerUndo) => replace(seed, offerUndo),
      remove,
      toggle (tool, offerUndo) {
        if (indexOf(tool) >= 0) {
          remove(tool, offerUndo)
          return
        }
        pins.push(toolRef(tool))
        changed()
      },
      // Puts `tool`'s pin before or after `target`'s, and keeps the cursor on the pin it was on.
      move (tool, target, before) {
        if (toolKey(tool) === toolKey(target) || indexOf(tool) < 0 || indexOf(target) < 0) {
          return
        }
        const cursorPin = pins[cursor]
        const [moved] = pins.splice(indexOf(tool), 1)
        pins.splice(indexOf(target) + (before ? 0 : 1), 0, moved)
        cursor = pins.indexOf(cursorPin)
        changed()
      },
      // The style a pin remembers is the last one used on its tool; this changes no pin's place, so the listeners are not called.
      setStyle (tool, style) {
        pins[indexOf(tool)].style = style
      },
      // The solver is on `tool`: the cursor follows it when it is pinned. Returns its index, -1 if it is not.
      land (tool) {
        const index = indexOf(tool)
        if (index >= 0) {
          cursor = index
        }
        return index
      },
      // The pin Tab (`delta` 1) or Shift+Tab (-1) goes to from `tool`, or from the cursor when `tool` is not pinned; null with no pins.
      stepFrom (delta, tool) {
        if (!pins.length) {
          return null
        }
        const here = indexOf(tool)
        const from = here >= 0 ? here : Math.min(cursor, pins.length - 1)
        if (from < 0) {
          return list.at(delta > 0 ? 0 : pins.length - 1)
        }
        return list.at((from + delta + pins.length) % pins.length)
      }
    }
    return list
  }

  window.pinList = { createPinList, createWheel, list: null }
})()
