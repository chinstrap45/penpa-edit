// The pins, their order, colours and storage. Draws nothing and needs no desk; only `openPins` and `createFollower` read `engine` or `uiKit`.
(function () {
  'use strict'

  const { toolKey, findTool, toolRef, toolCall, toolOfKey } = window.toolGuide

  const STORAGE_PREFIX = 'chinstrap.pins:'
  // The solve page's last saved pins, which a puzzle with none of its own starts from. Its name does not start with STORAGE_PREFIX, so a
  // read of a puzzle's pins never finds it.
  const LAST_KEY = 'chinstrap.pins-last'
  // The Setter page's one pin set: the givens a setter draws change the puzzle's id, so the id cannot name it.
  const SETTER_KEY = STORAGE_PREFIX + 'setter'

  // For each layer an answer check compares, the tools that draw its marks, the first being the one pinned for it. Tools for
  // candidates are left out. Square XL draws the mark a check takes only in its second Version, which a pin cannot hold.
  const ANSWER_TOOLS = {
    surface: ['surface/', 'combi/blpo', 'combi/yajilin', 'multicolor/'],
    number: ['sudoku/1', 'number/1', 'number/10', 'combi/numfl', 'combi/alfl'],
    loopline: ['line/1', 'combi/pen', 'combi/penarrow', 'combi/linex', 'combi/lineox', 'combi/linedir', 'combi/yajilin', 'combi/hashi', 'combi/rassisillai', 'line/2', 'line/3', 'line/5'],
    loopedge: ['lineE/1', 'combi/edgex', 'combi/edgexoi', 'combi/edgesub', 'lineE/2', 'lineE/3', 'lineE/6'],
    wall: ['wall/'],
    square: ['symbol/square_LL'],
    circle: ['combi/blwh', 'symbol/circle_M'],
    tri: ['combi/shaka', 'symbol/tri'],
    arrow: ['combi/arrowS', 'symbol/arrow_S'],
    math: ['combi/magnets'],
    battleship: ['combi/battleship', 'symbol/battleship_B', 'symbol/battleship_B+'],
    tent: ['combi/tents'],
    star: ['combi/star', 'symbol/star'],
    akari: ['combi/akari'],
    mine: ['combi/mines', 'combi/doublemines']
  }

  // One wheel step per this much deltaY (Chris, 2026-11-23): a Chrome wheel notch sends about 100 (120 on some mice), a trackpad a stream
  // of small deltas. Chrome's documented sizes, not measured here.
  const WHEEL_STEP_DELTA = 100
  // Deltas that came a pause apart are not one swipe, so a leftover from the last one does not count towards the next.
  const WHEEL_SWIPE_GAP_MS = 300
  const WHEEL_LINE_PX = 40
  const WHEEL_DELTA_MODE_LINE = 1
  const WHEEL_DELTA_MODE_PAGE = 2
  // One swipe of small deltas moves at most this many steps, so a flick and its momentum do not run through every pin. A notch
  // is never capped: a solver spinning the wheel wants every step.
  const WHEEL_MAX_SWIPE_STEPS = 3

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
  const DARK_LETTER = 'oklch(0.2037 0.011 260.67)'
  // OKLCH lightness, chroma, hue. Numbers 0 to 11: blue, plum, gold, leaf green, dusty rose, terracotta (Chris, 2026-12-02), then teal,
  // khaki, periwinkle, emerald, tan, orchid (the order Chris chose, 2026-12-03).
  const LISTED_PIN_COLOURS = [
    [0.55, 0.13, 255], [0.53, 0.13, 320], [0.64, 0.13, 82], [0.53, 0.13, 140], [0.65, 0.11, 0], [0.54, 0.13, 45],
    [0.54, 0.093, 211.65], [0.65, 0.07, 91.33], [0.65, 0.13, 286.01], [0.54, 0.112, 165.69], [0.65, 0.07, 45.37], [0.65, 0.13, 331.97]
  ]
  // Numbers past the list step the golden ratio round the arc from terracotta to rose, so none is red, taking these softnesses in turn.
  // Steps are counted from number 6: 6 to 11 as listed are the first six, reordered. How the start was picked: research/pin-colours-612.md.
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

  // Björn Ottosson's OKLab matrices.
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

  function pinPaint (n) {
    const [lightness, chroma, hue] = LISTED_PIN_COLOURS[n] ?? generatedColour(n - FIRST_STEPPED_NUMBER)
    return {
      colour: oklchInSrgb(lightness, chroma, hue),
      ink: lightness > DARK_LETTER_ABOVE_L ? DARK_LETTER : WHITE_LETTER,
      ring: oklchInSrgb(Math.min(lightness, LIGHT_RING_MAX_L), chroma, hue)
    }
  }

  // `saved` is `{ pins, colours }` as `state()` gave it, or null on a first visit, which starts from `seed()`. `seed` is called again on
  // each reseed, since the Tab set names the sub-mode Penpa+ now remembers for Shape, Special and Composite. An `offerUndo(undo)` passed
  // to a change is called with the function that takes the change back. `load()` gives the stored `{ pins, colours }`, which another tab may
  // have changed, or null to keep this list's own; every change starts from it. `save(state)` runs on every change, before the listeners.
  function createPinList ({ tools, saved, seed, load = () => null, save = () => {}, styleless = () => false }) {
    const isOffered = (tool) => Boolean(findTool(tools, tool))
    const listeners = []
    // The last pin the solver was on, for stepping from a tool that is not one.
    let cursor = -1
    let pins = (saved ? saved.pins : seed()).filter(isOffered).map(toolRef)
    // A colour number is kept after its tool is unpinned, so pinning it again finds its own.
    const usable = (stored) => Object.fromEntries(Object.entries(stored ?? {}).filter(([, n]) => Number.isInteger(n) && n >= 0))
    const colours = usable(saved?.colours)

    const indexOf = (tool) => pins.findIndex((p) => toolKey(p) === toolKey(tool))
    // A pin as given out: a `styleless` tool's carries no style, so picking it leaves the tool's own.
    const given = (pin) => (styleless(pin) ? { ...toolRef(pin), style: null } : toolRef(pin))

    // A tool with no colour, or one a pin already wears, takes the next number nobody has had, so no two pins share a colour.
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
      save(list.state())
      listeners.forEach((listener) => listener())
    }

    function sync () {
      const stored = load()
      if (!stored) {
        return
      }
      const cursorPin = pins[cursor]
      pins = stored.pins.filter(isOffered).map(toolRef)
      Object.assign(colours, usable(stored.colours))
      cursor = cursorPin ? indexOf(cursorPin) : -1
    }

    function replace (entries, offerUndo) {
      sync()
      const earlier = list.snapshot()
      pins = entries.filter(isOffered).map(toolRef)
      const placed = list.snapshot()
      changed()
      offerUndo?.(() => {
        sync()
        // A pin another tab has added since stays, after the ones put back.
        const own = new Set([...earlier, ...placed].map(toolKey))
        earlier.push(...pins.filter((pin) => !own.has(toolKey(pin))))
        replace(earlier)
      })
    }

    function remove (tool, offerUndo) {
      if (indexOf(tool) < 0) {
        return
      }
      sync()
      const index = indexOf(tool)
      if (index < 0) {
        // Another tab removed it: the strip is drawn without it.
        changed()
        return
      }
      const [removed] = pins.splice(index, 1)
      changed()
      offerUndo?.(() => {
        sync()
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
      at: (index) => given(pins[index]),
      indexOf,
      has: (tool) => indexOf(tool) >= 0,
      onChange: (listener) => listeners.push(listener),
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
        sync()
        // Another tab may have pinned it, and a click on "Pin" leaves it pinned.
        if (indexOf(tool) < 0) {
          pins.push(toolRef(tool))
        }
        changed()
      },
      move (tool, target, before) {
        if (toolKey(tool) === toolKey(target) || indexOf(tool) < 0 || indexOf(target) < 0) {
          return
        }
        sync()
        if (indexOf(tool) < 0 || indexOf(target) < 0) {
          changed()
          return
        }
        const cursorPin = pins[cursor]
        const [moved] = pins.splice(indexOf(tool), 1)
        pins.splice(indexOf(target) + (before ? 0 : 1), 0, moved)
        cursor = pins.indexOf(cursorPin)
        changed()
      },
      // The listeners are not called: the caller draws the strip after.
      setStyle (tool, style) {
        sync()
        const index = indexOf(tool)
        if (index >= 0 && !styleless(tool)) {
          pins[index].style = style
        }
        save(list.state())
      },
      land (tool) {
        const index = indexOf(tool)
        if (index >= 0) {
          cursor = index
        }
        return index
      },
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

  // A tool for each layer the puzzle's answer check compares that none of `pins` draws.
  function answerTools (pins) {
    const pinned = new Set(pins.map(toolKey))
    const missing = engine.getCheckedLayers().map((layer) => ANSWER_TOOLS[layer])
      .filter((keys) => !keys.some((key) => pinned.has(key)))
      .flatMap((keys) => keys.slice(0, 1))
    return [...new Set(missing)].map(toolOfKey)
  }

  // The page's pins as this browser saved them, kept saved from here on. A puzzle is given the tools its answer check needs once, in
  // front, so one the solver unpins stays unpinned; `added` names them, and they are no part of the last pins, or each puzzle would leave
  // the next one more. One that a preset brings is the solver's own from then on. With no answer check there is no `added`, so the same
  // puzzle sent again with one is given its tools. `onSaveFailed(error)` is called the first time a save is refused. A first visit starts
  // from `firstPins` where given, and from the Tab set otherwise. `styleless(tool)` names the tools whose pins keep no style.
  function openPins ({ onSaveFailed = () => {}, firstPins = null, styleless } = {}) {
    const { readStored } = window.uiKit
    const storageKey = engine.isSetterPage ? SETTER_KEY : STORAGE_PREFIX + engine.getOriginalPuzzleId()
    const isSavedState = (saved) => Array.isArray(saved?.pins) && saved.pins.every((p) => typeof p.mode === 'string')
    const readPins = (key) => readStored(key, isSavedState, null, 'pins')
    // The Setter page's set is its own: it neither starts from the solve page's last pins nor leaves its pins there.
    const own = readPins(storageKey)
    const saved = own ?? (engine.isSetterPage ? null : readPins(LAST_KEY))
    const pinned = saved?.pins ?? firstPins ?? engine.tabSet()
    const given = engine.isSetterPage || own?.added ? [] : answerTools(pinned)
    let added = own?.added ?? (engine.isSetterPage || !engine.getCheckedLayers().length ? undefined : given.map(toolKey))
    // Once a write is refused, what is stored is behind this page's pins, which then stand alone until one is taken.
    let unsaved = false
    let failureTold = false
    const load = () => (unsaved ? null : readPins(storageKey))
    function save (state) {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ ...state, added }))
        if (!engine.isSetterPage) {
          localStorage.setItem(LAST_KEY, JSON.stringify({ ...state, pins: state.pins.filter((pin) => !added?.includes(toolKey(pin))) }))
        }
        unsaved = false
      } catch (err) {
        console.warn('pins could not be saved:', err)
        unsaved = true
        if (!failureTold) {
          failureTold = true
          onSaveFailed(err)
        }
      }
    }
    const seed = () => {
      const tabSet = engine.tabSet()
      if (engine.isSetterPage) {
        return tabSet
      }
      const needed = answerTools(tabSet)
      added &&= needed.map(toolKey)
      return [...needed, ...tabSet]
    }
    const list = createPinList({ tools: engine.listTools(), saved: { ...saved, pins: [...given, ...pinned] }, seed, load, save, styleless })
    const { replace } = list
    list.replace = (entries, offerUndo) => {
      const brought = new Set(entries.map(toolKey))
      added = added?.filter((key) => !brought.has(key))
      replace(entries, offerUndo)
    }
    save(list.state())
    window.pinList.list = list
    return list
  }

  // Returns a function to run on each change, and before a pin is picked. A tool that was just landed on, by a pin or by a pick that
  // matches one, comes back with that pin's style; while it stays current a style change is the pin's new one. It returns the pin just
  // landed on, null for none.
  function createFollower (list) {
    let lastKey = null
    return () => {
      if (engine.getState().held) {
        return null
      }
      const current = engine.getTool()
      const index = list.land(current)
      const landed = lastKey !== null && toolKey(current) !== lastKey
      lastKey = toolKey(current)
      if (index < 0) {
        return null
      }
      const pin = list.at(index)
      if (landed && pin.style !== null && pin.style !== current.style) {
        engine.setTool(toolCall(pin))
      } else if (pin.style !== current.style) {
        list.setStyle(current, current.style)
      }
      return landed ? pin : null
    }
  }

  // On a tool that draws no checked layer, a digit typed into a sudoku just opened would do nothing (Chris, 2026-12-31).
  function startOnPin (pins) {
    if (!engine.openedOnProgress && pins.length > 0) {
      const answerKeys = engine.getCheckedLayers().flatMap((layer) => ANSWER_TOOLS[layer])
      const answerPin = pins.snapshot().find((pin) => answerKeys.includes(toolKey(pin)))
      engine.setTool(toolCall(answerPin ?? pins.at(0)))
    }
  }

  window.pinList = { openPins, startOnPin, createFollower, createPinList, createWheel, pinPaint, DARK_LETTER, list: null }
})()
