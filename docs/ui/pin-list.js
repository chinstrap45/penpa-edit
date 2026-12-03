// The Pin model, a pin's colours and the wheel accumulator, with no DOM and no engine: test/pin-list.test.mjs loads this file in Node.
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

  const WHITE_LETTER = 'oklch(1 0 0)'
  // #14171c.
  const DARK_LETTER = 'oklch(0.2037 0.011 260.67)'
  // Each colour is an OKLCH lightness, chroma and hue in degrees, and each softness a lightness and chroma. Numbers 0 to 11,
  // two rows each: blue, plum, gold, leaf green, dusty rose, terracotta (Chris, 2026-12-02), then teal, khaki, periwinkle,
  // emerald, tan, orchid (the order Chris chose, 2026-12-03).
  const LISTED_PIN_COLOURS = [
    [0.55, 0.13, 255], [0.53, 0.13, 320], [0.64, 0.13, 82], [0.53, 0.13, 140], [0.65, 0.11, 0], [0.54, 0.13, 45],
    [0.54, 0.093, 211.65], [0.65, 0.07, 91.33], [0.65, 0.13, 286.01], [0.54, 0.112, 165.69], [0.65, 0.07, 45.37], [0.65, 0.13, 331.97]
  ]
  // Numbers past the list step the golden ratio round the arc from terracotta on to rose, so none is red and each lands in a
  // wide gap left, and take these softnesses in turn. The steps are counted from number 6: 6 to 11 as listed are the first six
  // of them, reordered. How the start was picked: research/pin-colours-612.md.
  const GENERATED_SOFTNESSES = [[0.65, 0.13], [0.54, 0.13], [0.65, 0.07]]
  const FIRST_STEPPED_NUMBER = 6
  const ARC_FROM_DEG = 45
  const ARC_SPAN_DEG = 315
  const ARC_START_TURN = 0.911
  const GOLDEN_TURN = (Math.sqrt(5) - 1) / 2
  // White is 4.5:1 on a colour up to lightness 0.55 and the dark letter from 0.64; between them neither is sure to be.
  const DARK_LETTER_ABOVE_L = 0.6
  // The light theme's ring: at this lightness or under, any hue is 3:1 against its chip's tint and the Board card's header.
  const LIGHT_RING_MAX_L = 0.6
  const CHROMA_SEARCH_STEPS = 20

  // Whether sRGB holds the OKLCH colour, by Björn Ottosson's OKLab matrices.
  function isInSrgb (lightness, chroma, hue) {
    const a = chroma * Math.cos(hue * Math.PI / 180)
    const b = chroma * Math.sin(hue * Math.PI / 180)
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
    ].every((channel) => channel >= 0 && channel <= 1)
  }

  // The colour in CSS, its chroma lowered, where need be, to what sRGB holds at that lightness and hue.
  function oklchInSrgb (lightness, chroma, hue) {
    let fits = chroma
    if (!isInSrgb(lightness, chroma, hue)) {
      let [low, high] = [0, chroma]
      for (let i = 0; i < CHROMA_SEARCH_STEPS; i++) {
        const mid = (low + high) / 2;
        [low, high] = isInSrgb(lightness, mid, hue) ? [mid, high] : [low, mid]
      }
      fits = Math.floor(low * 1000) / 1000
    }
    return `oklch(${lightness} ${fits} ${hue})`
  }

  function generatedColour (index) {
    const turn = (ARC_START_TURN + index * GOLDEN_TURN) % 1
    return [...GENERATED_SOFTNESSES[index % GENERATED_SOFTNESSES.length], Number((ARC_FROM_DEG + ARC_SPAN_DEG * turn).toFixed(2))]
  }

  // What colour number `n` draws: the pin's colour, the letter on its keycap tab, its ring in the light theme, and the shadow
  // under its flashed name ('' for desk.css's own, which only a white name wants).
  function pinPaint (n) {
    const [lightness, chroma, hue] = LISTED_PIN_COLOURS[n] ?? generatedColour(n - FIRST_STEPPED_NUMBER)
    const darkLetter = lightness > DARK_LETTER_ABOVE_L
    return {
      colour: oklchInSrgb(lightness, chroma, hue),
      ink: darkLetter ? DARK_LETTER : WHITE_LETTER,
      ring: oklchInSrgb(Math.min(lightness, LIGHT_RING_MAX_L), chroma, hue),
      flashShadow: darkLetter ? 'transparent' : ''
    }
  }

  // The pinned tools in order, each with a colour number. `tools` is every tool the link offers; `saved` is `{ pins, colours }` as
  // `state()` gave it, or null on a first visit, which starts from `seed()`. `seed` is called again on each reseed, since the
  // Tab set names the sub-mode Penpa+ now remembers for Shape, Special and Composite. A pin of a tool the link lacks is left out. An
  // `offerUndo(undo)` passed to a change is called with the function that takes the change back.
  function createPinList ({ tools, saved, seed }) {
    const isOffered = (tool) => Boolean(findTool(tools, tool))
    const listeners = []
    // The last pin the solver was on, for stepping from a tool that is not one.
    let cursor = -1
    let pins = (saved ? saved.pins : seed()).filter(isOffered).map(toolRef)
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
      reseed: (offerUndo) => replace(seed(), offerUndo),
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

  window.pinList = { createPinList, createWheel, pinPaint, list: null }
})()
