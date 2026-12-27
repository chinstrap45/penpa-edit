// Erasing a mode's marks, or a layer's, is one undo step (#1083).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

const BOARD_FEATURES = ['surface', 'number', 'numberS', 'symbol', 'line', 'lineE', 'wall', 'cage', 'deletelineE']
const LISTS = ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe', 'polygon', 'killercages']

// Runs in the engine: puts one mark of every kind on `qa` (and one on the other layer), picks `tool` (none for the whole layer),
// erases, then undoes and redoes.
function eraseThenUndo ({ qa, tool, given, features, lists }) {
  pu.custom_colors_on = true
  pu.mode.qa = qa
  const other = qa === 'pu_q' ? 'pu_a' : 'pu_q'
  pu[qa].surface = { 30: 1 }
  pu[qa].number = { 31: ['1', 1, '1'], 32: ['2', 1, '5'], 33: ['3', 1, '6'] }
  pu[qa].numberS = { '34,0': ['4', 1] }
  pu[qa].symbol = { 35: [1, 'circle_L', 2] }
  pu[qa].line = { '30,31': 3, '30,42': 98 }
  pu[qa].lineE = { '1,2': 2, '2,3': 98 }
  pu[qa].wall = { '40,41': 3 }
  pu[qa].cage = { '5,6': 10 }
  pu[qa].killercages = [[30, 31]]
  for (const list of ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe']) pu[qa][list] = [[30, 31]]
  pu[qa].polygon = [[1, 2]]
  pu[`${qa}_col`].surface = { 30: '#111111' }
  pu[`${qa}_col`].line = { '30,31': '#222222' }
  pu[`${qa}_col`].thermo = ['#333333']
  pu.pu_q.deletelineE = { '7,8': 1, '8,9': 1 }
  pu[other].surface = { 50: 4 }
  if (tool) {
    const [mode, submode] = tool
    pu.mode_set(mode)
    if (submode !== null) pu.mode[qa][mode] = [submode, pu.mode[qa][mode][1]]
  }
  // What the board shows: an erased list item is left empty, and an undone colour that was none is null.
  const marksOf = (layer) => {
    const kept = {}
    for (const feature of features) kept[feature] = Object.keys(pu[layer][feature] ?? {}).sort()
    for (const list of lists) kept[list] = (pu[layer][list] ?? []).filter((item) => item.length)
    return kept
  }
  const colours = () => ['surface', 'line', 'thermo'].map((f) => Object.entries(pu[`${qa}_col`][f] ?? {}).filter(([, c]) => c))
  const state = () => ({ here: marksOf(qa), other: marksOf(other), colours: colours(), values: [pu[qa].number, pu[qa].line, pu[qa].lineE, pu.pu_q.deletelineE] })
  const before = state()
  const marks = tool ? pu.mode_marks(given) : pu.layer_marks(given)
  const replayBefore = pu.pu_a.command_replay.__a.length
  const erased = pu.erase_marks(marks)
  const replayed = pu.pu_a.command_replay.__a.length - replayBefore
  const after = state()
  const again = (tool ? pu.mode_marks(given) : pu.layer_marks(given)).length
  pu.undo()
  const undone = state()
  const historyLeft = pu[qa].command_undo.__a.length
  pu.redo()
  const redone = state()
  return { before, after, again, undone, redone, erased, historyLeft, replayed, marked: marks.length }
}

const run = (given) => inEngine(loadEngine(), eraseThenUndo, { qa: 'pu_a', given: null, features: BOARD_FEATURES, lists: LISTS, ...given })

// What a tool's erase takes from the marks above, by feature.
const TOOLS = [
  ['Surface', ['surface', null], { surface: [] }],
  ['Multicolor', ['multicolor', null], { surface: [] }],
  ['Line', ['line', '1'], { line: ['30,42'] }],
  ['Helper line', ['line', '4'], { line: ['30,31'] }],
  ['Edge line', ['lineE', '1'], { lineE: ['2,3'] }],
  ['Helper edge', ['lineE', '4'], { lineE: ['1,2'] }],
  ['Wall', ['wall', null], { wall: [] }],
  ['Number', ['number', '1'], { number: [] }],
  ['Quarter number', ['number', '3'], { numberS: [] }],
  ['Side number', ['number', '9'], { numberS: [] }],
  ['Sudoku', ['sudoku', '1'], { number: [] }],
  ['Sudoku corner', ['sudoku', '2'], { numberS: [] }],
  ['Sudoku centre', ['sudoku', '3'], { number: ['31'] }],
  ['Shape', ['symbol', null], { symbol: [] }],
  ['Cage', ['cage', '1'], { cage: [], killercages: [] }],
  ...['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe', 'polygon'].map((list) => [list, ['special', list], { [list]: [] }])
]

describe('erasing the tool\'s marks', () => {
  for (const [name, tool, taken] of TOOLS) {
    it(`${name} takes its marks and no other, in one undo step`, () => {
      const got = run({ tool })
      assert.equal(got.erased, true)
      assert.equal(got.again, 0, 'nothing is left to erase')
      assert.deepEqual(got.after.here, { ...got.before.here, ...taken })
      assert.deepEqual(got.after.other, got.before.other)
      assert.deepEqual([got.undone.here, got.undone.other, got.undone.colours, got.undone.values], [got.before.here, got.before.other, got.before.colours, got.before.values])
      assert.equal(got.historyLeft, 0)
      assert.deepEqual(got.redone, got.after)
    })
  }

  it('takes the colours of what it erases, and leaves the others', () => {
    const [surface, line, thermo] = run({ tool: ['surface', null] }).after.colours
    assert.deepEqual([surface.length, line.length, thermo.length], [0, 1, 1])
    assert.deepEqual(run({ tool: ['line', '1'] }).after.colours[1], [])
    assert.deepEqual(run({ tool: ['special', 'thermo'] }).after.colours[2], [])
  })

  it('takes nothing for Composite', () => {
    const got = run({ tool: ['combi', null] })
    assert.equal(got.erased, false)
    assert.deepEqual(got.after, got.before)
  })

  it('the Problem layer takes every erased edge, and the Solution layer none without the link\'s own', () => {
    assert.deepEqual(run({ qa: 'pu_q', tool: ['lineE', '5'] }).after.here.deletelineE, [])
    assert.equal(run({ tool: ['lineE', '5'] }).erased, false)
  })

  it('the Solution layer takes the erased edges the link did not come with', () => {
    const got = run({ tool: ['lineE', '5'], given: ['7,8'] })
    assert.deepEqual(got.after.other.deletelineE, ['7,8'])
    assert.deepEqual(got.undone.values, got.before.values)
    assert.deepEqual(got.redone, got.after)
  })
})

describe('erasing a layer', () => {
  const empty = Object.fromEntries([...BOARD_FEATURES, ...LISTS].map((f) => [f, []]))
  for (const qa of ['pu_q', 'pu_a']) {
    it(`empties ${qa} in one undo step and leaves the other layer`, () => {
      const got = run({ qa, given: qa === 'pu_a' ? ['7,8'] : null })
      const { deletelineE, ...here } = got.after.here
      const { deletelineE: left, ...expected } = empty
      assert.deepEqual(here, expected)
      // Erased edges live in the Problem layer's own store.
      assert.deepEqual(got.after[qa === 'pu_q' ? 'here' : 'other'].deletelineE, qa === 'pu_q' ? [] : ['7,8'])
      assert.deepEqual(got.after.other.surface, ['50'])
      assert.deepEqual([got.undone.here, got.undone.other, got.undone.colours, got.undone.values], [got.before.here, got.before.other, got.before.colours, got.before.values])
      assert.equal(got.historyLeft, 0)
      assert.deepEqual(got.redone, got.after)
    })
  }

  it('the Solution layer records each erased mark in its replay', () => {
    const { replayed, marked } = run({ qa: 'pu_a' })
    assert.ok(marked > 0)
    assert.equal(replayed, marked)
  })
})
