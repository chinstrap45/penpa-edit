import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { FIRST_SIX } from '../live/pin-colour-values.mjs'
import { loadScripts, plain } from './ui-sandbox.mjs'

const read = (path) => readFileSync(new URL(`../docs/ui/${path}`, import.meta.url), 'utf8')
const { createPinList, createWheel, pinPaint } = loadScripts(['ui/tool-guide.js', 'ui/pin-list.js']).sandbox.pinList

const tool = (mode, submode = null, style = null) => ({ mode, submode, style })
const A = tool('line', '1')
const B = tool('line', '2')
const C = tool('sudoku', '1', 9)
const D = tool('surface')
const TOOLS = [A, B, C, D]
const keys = (list) => list.snapshot().map((p) => `${p.mode}/${p.submode ?? ''}`)
const newList = (pinned, saved = null) => createPinList({ tools: TOOLS, saved: saved ?? { pins: pinned, colours: {} }, seed: () => [A, B] })

const oklchOf = (css) => css.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/).slice(1).map(Number)
const MANY = 200

describe('colours', () => {
  it('draws the first six numbers as blue, plum, gold, leaf green, dusty rose and terracotta, each with its letter', () => {
    assert.deepEqual(FIRST_SIX.map((_, n) => [pinPaint(n).colour, pinPaint(n).ink]), FIRST_SIX)
  })

  it('draws numbers 6 to 11 as teal, khaki, periwinkle, emerald, tan and orchid, and steps on from 12', () => {
    assert.deepEqual([6, 7, 8, 9, 10, 11, 12, 13].map((n) => pinPaint(n).colour), [
      'oklch(0.54 0.093 211.65)', 'oklch(0.65 0.07 91.33)', 'oklch(0.65 0.13 286.01)', 'oklch(0.54 0.112 165.69)',
      'oklch(0.65 0.07 45.37)', 'oklch(0.65 0.13 331.97)', 'oklch(0.65 0.13 240.05)', 'oklch(0.54 0.127 119.73)'])
  })

  it('gives every number its own colour, none stronger than chroma 0.13 and none between rose and terracotta, where red is', () => {
    const colours = Array.from({ length: MANY }, (_, n) => pinPaint(n).colour)
    assert.equal(new Set(colours).size, MANY)
    assert.deepEqual(colours.filter((c) => oklchOf(c)[1] > 0.13), [])
    assert.deepEqual(colours.filter((c) => { const hue = oklchOf(c)[2]; return hue > 0 && hue < 45 }), [])
  })

  it('darkens only the ring of a colour too light for one, keeping its hue and what chroma sRGB then holds', () => {
    const [blue, gold, rose] = [0, 2, 4].map(pinPaint)
    assert.equal(blue.ring, blue.colour)
    assert.deepEqual([gold.ring, rose.ring], ['oklch(0.6 0.123 82)', 'oklch(0.6 0.11 0)'])
  })

  it('gives each pin its own number', () => {
    const list = newList([A, B, C])
    assert.deepEqual([A, B, C].map(list.colourNumber), [0, 1, 2])
  })

  it('keeps a tool\'s number through an unpin, and gives a new tool the next unused one', () => {
    const list = newList([A, B])
    list.remove(A)
    list.toggle(C)
    assert.equal(list.colourNumber(C), 2)
    list.toggle(A)
    assert.equal(list.colourNumber(A), 0)
  })

  it('gives a second pin that wears an already-worn number a new one', () => {
    const list = newList([], { pins: [A, B], colours: { 'line/1': 0, 'line/2': 0 } })
    assert.deepEqual([A, B].map(list.colourNumber), [0, 1])
  })

  it('drops a colour number that is not a whole number from zero', () => {
    const list = newList([], { pins: [A], colours: { 'line/1': -2, 'sudoku/1': 'x' } })
    assert.equal(list.colourNumber(A), 0)
  })

  for (const colours of [null, 'red', { 'line/1': 1.5, 'line/2': 'x', 'sudoku/1': -1 }]) {
    it(`gives each pin a number of its own whatever a stored value holds: ${JSON.stringify(colours)}`, () => {
      const list = newList([], { pins: [A, B, C], colours })
      assert.deepEqual([A, B, C].map(list.colourNumber), [0, 1, 2])
    })
  }

  it('gives every one of many pins its own colour', () => {
    const tools = Array.from({ length: MANY }, (_, i) => tool('symbol', `s${i}`))
    const list = createPinList({ tools, saved: null, seed: () => tools })
    assert.equal(new Set(tools.map((t) => pinPaint(list.colourNumber(t)).colour)).size, MANY)
  })
})

describe('loading', () => {
  it('leaves out a pin of a tool the link lacks and drops an older save\'s id', () => {
    const list = newList([], { pins: [{ ...A, id: 4 }, tool('wall')], colours: {} })
    assert.deepEqual(plain(list.snapshot()), [A])
  })

  it('starts from the seed on a first visit, and reseed puts it back', () => {
    const list = createPinList({ tools: TOOLS, saved: null, seed: () => [A, B] })
    assert.deepEqual(keys(list), ['line/1', 'line/2'])
    list.replace([C])
    list.reseed()
    assert.deepEqual(keys(list), ['line/1', 'line/2'])
  })

  it('reseeds from the seed as it is now, not as it was at the start', () => {
    let seed = [A, B]
    const list = createPinList({ tools: TOOLS, saved: null, seed: () => seed })
    seed = [C, D]
    list.reseed()
    assert.deepEqual(keys(list), ['sudoku/1', 'surface/'])
  })

  it('round-trips through state()', () => {
    const list = newList([A, B, C])
    list.remove(B)
    const again = createPinList({ tools: TOOLS, saved: JSON.parse(JSON.stringify(list.state())), seed: () => [] })
    assert.deepEqual(plain(again.snapshot()), plain(list.snapshot()))
    assert.deepEqual(plain(again.state().colours), plain(list.state().colours))
  })
})

describe('undo', () => {
  it('puts a removed pin back where it was', () => {
    const list = newList([A, B, C])
    let undo
    list.remove(B, (u) => { undo = u })
    assert.deepEqual(keys(list), ['line/1', 'sudoku/1'])
    undo()
    assert.deepEqual(keys(list), ['line/1', 'line/2', 'sudoku/1'])
  })

  it('does nothing when the tool was pinned again meanwhile', () => {
    const list = newList([A, B, C])
    let undo
    list.remove(B, (u) => { undo = u })
    list.toggle(B)
    undo()
    assert.deepEqual(keys(list), ['line/1', 'sudoku/1', 'line/2'])
  })

  it('takes back a replace, and offers nothing for the undo itself', () => {
    const list = newList([A, B])
    let offers = 0
    let undo
    list.replace([], (u) => { offers += 1; undo = u })
    assert.deepEqual(keys(list), [])
    undo()
    assert.deepEqual(keys(list), ['line/1', 'line/2'])
    assert.equal(offers, 1)
  })

  it('offers nothing for a tool that was not pinned', () => {
    const list = newList([A])
    let offers = 0
    list.remove(B, () => { offers += 1 })
    assert.equal(offers, 0)
  })
})

describe('stepping', () => {
  it('cycles through the pins and wraps both ways', () => {
    const list = newList([A, B, C])
    assert.equal(list.stepFrom(1, C).mode, 'line')
    assert.equal(list.stepFrom(1, A).submode, '2')
    assert.equal(list.stepFrom(-1, A).mode, 'sudoku')
  })

  it('from an unpinned tool with no cursor starts at the first pin forward and the last back', () => {
    const list = newList([A, B, C])
    assert.equal(list.stepFrom(1, D).submode, '1')
    assert.equal(list.stepFrom(-1, D).mode, 'sudoku')
  })

  it('from an unpinned tool goes on from the last pin the solver was on', () => {
    const list = newList([A, B, C])
    list.land(B)
    assert.equal(list.stepFrom(1, D).mode, 'sudoku')
    assert.equal(list.stepFrom(-1, D).submode, '1')
  })

  it('keeps the cursor on its pin through a move', () => {
    const list = newList([A, B, C])
    list.land(B)
    list.move(C, A, true)
    assert.deepEqual(keys(list), ['sudoku/1', 'line/1', 'line/2'])
    assert.equal(list.stepFrom(1, D).mode, 'sudoku')
  })

  it('steps nowhere with no pins', () => {
    assert.equal(newList([]).stepFrom(1, A), null)
  })

  it('moves a pin after its target', () => {
    const list = newList([A, B, C])
    list.move(A, C, false)
    assert.deepEqual(keys(list), ['line/2', 'sudoku/1', 'line/1'])
  })
})

describe('the tool a puzzle opens on', () => {
  // What `startOnPin` leaves in use, as `mode/submode`, or null when it picks nothing.
  function openedOn (pinned, { checked = [], openedOnProgress = false } = {}) {
    let inUse = null
    const engine = {
      openedOnProgress,
      getCheckedLayers: () => checked,
      setTool: ({ mode, submode }) => { inUse = `${mode}/${submode ?? ''}` }
    }
    const { pinList } = loadScripts(['ui/tool-guide.js', 'ui/pin-list.js'], { engine }).sandbox
    const list = pinList.createPinList({ tools: TOOLS, saved: { pins: pinned, colours: {} }, seed: () => [] })
    pinList.startOnPin(list)
    assert.deepEqual(keys(list), pinned.map((p) => `${p.mode}/${p.submode ?? ''}`), 'the pins keep their order')
    return inUse
  }

  it('is the first pin that draws a checked layer, though another is pinned before it', () => {
    assert.equal(openedOn([D, C], { checked: ['number'] }), 'sudoku/1')
    assert.equal(openedOn([A, D, C], { checked: ['number'] }), 'sudoku/1')
  })

  it('is the earlier of two pins that draw checked layers, whatever order the layers come in', () => {
    assert.equal(openedOn([A, C, D], { checked: ['surface', 'number'] }), 'sudoku/1')
    assert.equal(openedOn([A, D, C], { checked: ['number', 'surface'] }), 'surface/')
  })

  it('is the first pin with no answer check, or with no pin that draws a checked layer', () => {
    assert.equal(openedOn([D, C]), 'surface/')
    assert.equal(openedOn([D, A], { checked: ['number'] }), 'surface/')
  })

  it('is left alone with progress kept, or with nothing pinned', () => {
    assert.equal(openedOn([D, C], { checked: ['number'], openedOnProgress: true }), null)
    assert.equal(openedOn([], { checked: ['number'] }), null)
  })
})

describe('style', () => {
  it('remembers a tool\'s last style without calling the listeners', () => {
    const list = newList([A])
    let calls = 0
    list.onChange(() => { calls += 1 })
    list.setStyle(A, 7)
    assert.equal(list.at(0).style, 7)
    assert.equal(calls, 0)
  })

  it('calls the listeners once per change', () => {
    const list = newList([A])
    let calls = 0
    list.onChange(() => { calls += 1 })
    list.toggle(B)
    list.remove(B)
    assert.equal(calls, 2)
  })
})

describe('the wheel', () => {
  const event = (deltaY, timeStamp, deltaMode = 0) => ({ deltaY, deltaMode, timeStamp })

  it('steps once per notch, in the notch\'s direction, whether it is 100 or 120', () => {
    const wheel = createWheel()
    assert.deepEqual([wheel.steps(event(100, 0)), wheel.steps(event(120, 10)), wheel.steps(event(-100, 20))], [1, 1, -1])
  })

  it('drops what a notch carried: the trackpad sum before it does not count towards the next step', () => {
    const wheel = createWheel()
    assert.deepEqual([60, 120, 60].map((d, i) => wheel.steps(event(d, i * 10))), [0, 1, 0])
  })

  it('counts five notches of 120 as five steps, carrying nothing over', () => {
    const wheel = createWheel()
    assert.deepEqual(Array.from({ length: 5 }, (_, i) => wheel.steps(event(120, i * 10))), [1, 1, 1, 1, 1])
  })

  it('counts one event of 3 lines as a notch', () => {
    assert.equal(createWheel().steps(event(3, 0, 1)), 1)
  })

  it('makes one step of 100 px of small deltas and none of 60', () => {
    const wheel = createWheel()
    const steps = Array.from({ length: 10 }, (_, i) => wheel.steps(event(10, i * 10)))
    assert.deepEqual(steps, [0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  })

  it('starts a new sum when the direction changes', () => {
    const wheel = createWheel()
    assert.deepEqual([60, -50, -50].map((d, i) => wheel.steps(event(d, i * 10))), [0, 0, -1])
  })

  it('never caps a run of notches', () => {
    const wheel = createWheel()
    const total = Array.from({ length: 8 }, (_, i) => wheel.steps(event(100, i * 10))).reduce((a, b) => a + b)
    assert.equal(total, 8)
  })

  it('adds trackpad deltas up to a step and carries the remainder', () => {
    const wheel = createWheel()
    const steps = [30, 30, 30, 30, 30].map((d, i) => wheel.steps(event(d, i * 10)))
    assert.deepEqual(steps, [0, 0, 0, 1, 0])
  })

  it('caps one trackpad swipe, and a pause starts a new one', () => {
    const wheel = createWheel()
    let total = 0
    for (let i = 0; i < 20; i++) total += wheel.steps(event(50, i * 10))
    assert.equal(total, 3)
    assert.equal(wheel.steps(event(50, 1000)) + wheel.steps(event(50, 1010)), 1)
  })

  it('drops a leftover that came a pause earlier, and one of the other direction', () => {
    const wheel = createWheel()
    assert.equal(wheel.steps(event(90, 0)), 0)
    assert.equal(wheel.steps(event(90, 1000)), 0)
    assert.equal(wheel.steps(event(-60, 1010)) + wheel.steps(event(-60, 1020)), -1)
  })

  it('reads lines as 40 pixels and pages as a step', () => {
    const wheel = createWheel()
    assert.deepEqual([1, 1, 1].map((d, i) => wheel.steps(event(d, i * 10, 1))), [0, 0, 1])
    assert.equal(createWheel().steps(event(1, 0, 2)), 1)
  })
})

describe('the UI files', () => {
  it('reach window.pinBoard outside pins.js only for its pin button and to hand in the Undo line', () => {
    const dir = new URL('../docs/ui/', import.meta.url)
    const uses = readdirSync(dir).filter((name) => name.endsWith('.js') && name !== 'pins.js')
      .flatMap((name) => [...read(name).matchAll(/pinBoard\.?(\w*)/g)].map((m) => `${name}: ${m[1]}`))
    assert.deepEqual(uses.sort(), ['pin-presets.js: offerUndoWith', 'recent.js: toggleButton'])
  })
})

describe('a change over what another tab stored', () => {
  // A list whose storage another tab writes: `other(pins)` puts its pins there, and every change here saves over them.
  function shared (pinned) {
    let stored = { pins: pinned, colours: {} }
    const list = createPinList({ tools: TOOLS, saved: stored, seed: () => [], load: () => stored })
    list.onChange(() => { stored = list.state() })
    return { list, other: (pins) => { stored = { pins, colours: {} } } }
  }

  it('restyles its own pin and keeps the other\'s', () => {
    const { list, other } = shared([A, C])
    other([A, C, D])
    list.setStyle(C, 2)
    assert.deepEqual(plain(list.snapshot()), [A, tool('sudoku', '1', 2), D])
  })

  it('takes back an unpin and keeps the other\'s', () => {
    const { list, other } = shared([A, B])
    let undo
    list.remove(A, (takeBack) => { undo = takeBack })
    other([B, D])
    undo()
    assert.deepEqual(keys(list), ['line/1', 'line/2', 'surface/'])
  })

  it('takes back a replaced set and keeps a pin the other added since, not one it replaced', () => {
    const { list, other } = shared([A, B])
    let undo
    list.replace([C], (takeBack) => { undo = takeBack })
    other([C, D])
    undo()
    assert.deepEqual(keys(list), ['line/1', 'line/2', 'surface/'])
  })
})
