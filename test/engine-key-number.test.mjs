// The keys of `key_number` that no recording presses, one group per tool (#1068): what they leave on the board.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine: chooses the tool on `layer`, selects the cells `at` (board coordinates), places the `before` entries
// (`[feature, place, value]`, a place being `[x, y]` or, for a corner or side mark, `[x, y, slot]` with slots 0-3 the
// corners and 4-7 the sides), presses `keys`, and reads every number, mark, shape and colour of the layer by its place.
function press ({ mode, sub, style = 1, layer = 'pu_q', at = [[2, 2]], before = [], keys, forceNoShortcut, size }) {
  pu.mode.qa = layer
  pu.mode[layer].edit_mode = mode
  pu.mode[layer][mode] = [sub, style]
  if (size !== undefined) pu.sudoku_centre_size = size
  const cell = ([x, y]) => pu.conflicts.xy_to_index(x, y)
  const cells = pu.nx0 * pu.ny0
  const index = ([x, y, slot]) => slot === undefined ? cell([x, y]) : 4 * (cell([x, y]) + (slot < 4 ? 1 : 2) * cells) + slot % 4
  pu.selection = at.map(cell)
  pu.cursol = pu.selection[0]
  pu.cursolS = 4 * (pu.cursol + cells)
  for (const [on, feature, place, value] of before) pu[on][feature][index(place)] = value
  for (const key of keys) pu.key_number(key, forceNoShortcut)
  const places = new Map()
  for (let x = 0; x < 10; x++) {
    for (let y = 0; y < 10; y++) {
      places.set(String(cell([x, y])), `${x},${y}`)
      for (let slot = 0; slot < 8; slot++) places.set(String(index([x, y, slot])), `${x},${y}/${slot}`)
    }
  }
  const left = {}
  for (const feature of ['number', 'numberS', 'symbol', 'surface']) {
    for (const [k, value] of Object.entries(pu[layer][feature])) left[`${feature} ${places.get(k) ?? k}`] = value
  }
  return left
}

const left = (given) => inEngine(loadEngine(), press, given)
const typed = (text) => [...text]
const sameOnBoard = (cases) => {
  for (const [name, given, expected] of cases) it(name, () => assert.deepEqual(left(given), expected))
}

describe('a text of several digits', () => {
  for (const [name, sub] of [['Normal', '1'], ['Arrow', '2']]) {
    it(`replaces the digit a cell holds in ${name}`, () => {
      const left = inEngine(loadEngine(), press, { mode: 'number', sub, keys: ['5', '12'] })
      assert.equal(left['number 2,2'][0], '12')
    })
  }
})

describe('the Number tool\'s keys', () => {
  const number = (sub, keys, more) => ({ mode: 'number', sub, keys: typed(keys), ...more })
  sameOnBoard([
    ['takes a letter, then 0 over it', number('1', 'a0'), { 'number 2,2': ['0', 1, '1'] }],
    ['takes 0 as a second digit', number('1', '10'), { 'number 2,2': ['10', 1, '1'] }],
    ['starts again after two digits', number('1', '105'), { 'number 2,2': ['5', 1, '1'] }],
    ['clears the corner and side marks in the answer', number('1', 'b', { layer: 'pu_a', before: [['pu_a', 'numberS', [2, 2, 1], ['3', 1]], ['pu_a', 'numberS', [2, 2, 6], ['4', 1]]] }),
      { 'number 2,2': ['b', 1, '1'] }],
    ['keeps an arrow\'s direction', number('2', '0', { before: [['pu_q', 'number', [2, 2], ['3_1', 1, '2']]] }), { 'number 2,2': ['30_1', 1, '2'] }],
    ['puts a letter on an arrow', number('2', 'z', { before: [['pu_q', 'number', [2, 2], ['3_1', 1, '2']]] }), { 'number 2,2': ['z_1', 1, '2'] }],
    ['appends to a corner mark', number('3', 'a0.'), { 'numberS 2,2/0': ['a0.', 1] }],
    ['appends to a side mark', number('9', 'ab'), { 'numberS 2,2/0': ['ab', 1] }],
    ['holds four Tapa values, a full stop as a space', number('4', '0.ab9'), { 'number 2,2': ['0 ab', 1, '4'] }],
    ['overwrites an arrow from Tapa', number('4', 'a', { before: [['pu_q', 'number', [2, 2], ['3_1', 1, '2']]] }), { 'number 2,2': ['a', 1, '4'] }],
    ['stops Small at ten characters', number('5', 'abcdefghijk'), { 'number 2,2': ['abcdefghij', 1, '5'] }],
    ['stops Medium at ten characters', number('6', 'abcdefghijk'), { 'number 2,2': ['abcdefghij', 1, '6'] }],
    ['stops Big at ten characters', number('10', 'abcdefghijk'), { 'number 2,2': ['abcdefghij', 1, '10'] }],
    ['takes more than ten characters in Long', number('8', 'abcdefghijk'), { 'number 2,2': ['abcdefghijk', 1, '8'] }],
    ['starts Long again over an arrow', number('8', 'a', { before: [['pu_q', 'number', [2, 2], ['3_1', 1, '2']]] }), { 'number 2,2': ['a', 1, '8'] }],
    ['switches candidates on and off, ignoring 0 and a letter', number('7', '130a3'), { 'number 2,2': [[1, 0, 0, 0, 0, 0, 0, 0, 0], 1, '7'] }],
    ['adds to the Killer sum in the top left corner', number('11', 'ab'), { 'numberS 2,2/0': [' ab', 1] }]
  ])
})

describe('the Shape tool\'s keys', () => {
  const shape = (sub, keys, more) => ({ mode: 'symbol', sub, keys: typed(keys), ...more })
  sameOnBoard([
    ['takes 0 as a variant', shape('circle_L', '0'), { 'symbol 2,2': [0, 'circle_L', 1] }],
    ['ignores a letter', shape('circle_L', 'a'), {}],
    ['removes the same shape pressed again', shape('circle_L', '00'), {}],
    ['switches parts on and off in an on-off shape', shape('cross', '121'), { 'symbol 2,2': [[0, 1, 0, 0], 'cross', 1] }]
  ])
})

describe('the Sudoku tool\'s keys', () => {
  const sudoku = (sub, keys, more) => ({ mode: 'sudoku', sub, keys: typed(keys), layer: 'pu_a', ...more })
  const oneCandidate = ['pu_q', 'number', [2, 2], [[0, 0, 0, 0, 1, 0, 0, 0, 0], 1, '7']]
  const twoCandidates = ['pu_q', 'number', [2, 2], [[0, 1, 0, 0, 1, 0, 0, 0, 0], 1, '7']]
  const mark = (slot, digit, style = 1) => ['pu_a', 'numberS', [2, 2, slot], [digit, style]]
  const size = { large: 2, small: 3, auto: 1 }
  sameOnBoard([
    ['writes a letter and 0', sudoku('1', 'q0'), { 'number 2,2': ['0', 1, '1'] }],
    ['leaves z and a punctuation mark to the shortcuts', sudoku('1', 'z!'), {}],
    ['writes z from the panel', sudoku('1', 'z', { forceNoShortcut: true }), { 'number 2,2': ['z', 1, '1'] }],
    ['leaves a cell the puzzle gives one candidate', sudoku('1', '3', { before: [oneCandidate] }), {}],
    ['writes over a cell the puzzle gives two candidates', sudoku('1', '3', { before: [twoCandidates] }), { 'number 2,2': ['3', 1, '1'] }],
    ['clears the corner and side marks under a digit', sudoku('1', '3', { before: [mark(0, '1'), mark(5, '2')] }), { 'number 2,2': ['3', 1, '1'] }],

    ['writes corner marks top left first, then the sides', sudoku('2', 'abdef'), {
      'numberS 2,2/0': ['a', 1], 'numberS 2,2/1': ['b', 1], 'numberS 2,2/2': ['d', 1], 'numberS 2,2/3': ['e', 1], 'numberS 2,2/4': ['f', 1]
    }],
    ['holds eight corner marks', sudoku('2', '123456789'), Object.fromEntries([...'12345678'].map((d, slot) => [`numberS 2,2/${slot}`, [d, 1]]))],
    ['closes the gap a removed corner mark leaves, in the chosen style', sudoku('2', '1', { style: 2, before: [mark(0, '1'), mark(1, '2'), mark(2, '3')] }),
      { 'numberS 2,2/0': ['2', 2], 'numberS 2,2/1': ['3', 2] }],
    ['adds a corner mark without restyling the others', sudoku('2', '3', { style: 2, before: [mark(0, '1')] }),
      { 'numberS 2,2/0': ['1', 1], 'numberS 2,2/1': ['3', 2] }],
    ['moves an old save\'s marks to the top left, keeping what stays put', sudoku('2', '3', { style: 2, before: [mark(1, '1'), mark(2, '2')] }),
      { 'numberS 2,2/0': ['1', 2], 'numberS 2,2/1': ['2', 2], 'numberS 2,2/2': ['3', 2] }],
    ['leaves the marks of a cell that already has the digit, when another lacks it', sudoku('2', '3', { style: 2, at: [[2, 2], [3, 2]], before: [mark(0, '3')] }),
      { 'numberS 2,2/0': ['3', 1], 'numberS 3,2/0': ['3', 2] }],
    ['adds beside a two-digit mark', sudoku('2', '3', { before: [mark(0, '15')] }), { 'numberS 2,2/0': ['15', 1], 'numberS 2,2/2': ['3', 1] }],
    ['leaves the marks of a cell the puzzle gives one candidate, when others are selected', sudoku('2', '3', { at: [[2, 2], [3, 2]], before: [oneCandidate] }),
      { 'numberS 3,2/0': ['3', 1] }],
    ['leaves a cell the answer gives one candidate', sudoku('2', '3', { before: [['pu_a', 'number', [2, 2], oneCandidate[3]]] }),
      { 'number 2,2': oneCandidate[3] }],

    ['writes centre letters in order', sudoku('3', 'ba'), { 'number 2,2': ['ab', 1, '6'] }],
    ['starts centre marks from the puzzle\'s candidates', sudoku('3', '3', { before: [twoCandidates] }), { 'number 2,2': ['235', 1, '6'] }],
    ['starts centre marks from the answer\'s candidates', sudoku('3', '2', { before: [['pu_a', 'number', [2, 2], twoCandidates[3]]] }), { 'number 2,2': ['5', 1, '6'] }],
    ['leaves a centre cell the puzzle gives one candidate', sudoku('3', '3', { before: [oneCandidate] }), {}],
    ['leaves a centre cell the answer gives one candidate', sudoku('3', '3', { before: [['pu_a', 'number', [2, 2], oneCandidate[3]]] }), { 'number 2,2': oneCandidate[3] }],
    ['shrinks six centre marks on Auto', sudoku('3', '123456', { size: size.auto }), { 'number 2,2': ['123456', 1, '5'] }],
    ['keeps centre marks large on Large', sudoku('3', '123456', { size: size.large }), { 'number 2,2': ['123456', 1, '6'] }],
    ['writes centre marks small on Small', sudoku('3', '1', { size: size.small }), { 'number 2,2': ['1', 1, '5'] }]
  ])
})

describe('the Multicolor tool\'s keys', () => {
  const colour = (keys, more) => ({ mode: 'multicolor', sub: '', keys, at: [[2, 2], [3, 2]], ...more })
  sameOnBoard([
    ['takes 0 as colour 10', colour(['0']), { 'surface 2,2': 10, 'surface 3,2': 10 }],
    ['takes colours up to 12', colour([2, 5, 6, 7, 11, 12], { at: [[2, 2]] }), { 'surface 2,2': [2, 5, 6, 7, 11, 12] }],
    ['ignores a letter and 13', colour(['a', 13]), {}],
    ['adds to the cells that lack the colour, then removes it from all', colour([2], { before: [['pu_q', 'surface', [2, 2], 2]] }), { 'surface 2,2': 2, 'surface 3,2': 2 }],
    ['removes a colour every selected cell has', colour([2, 2]), {}]
  ])
})
