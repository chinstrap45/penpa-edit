import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global create_newboard, pu, Puzzle */

const EXPECTED = JSON.parse(readFileSync(new URL('./make-solution.expected.json', import.meta.url), 'utf8'))

// The line, edge and surface readers are stubbed to answer with the flags they were given: the flags are what differs by kind.
function solutionsInEngine ({ tags, version }) {
  create_newboard('square', { size1: 8, size2: 8, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
  if (version) pu.version = version
  pu.get_surface_solution = (exact) => [`surface ${exact}`, String(pu.centerlist[0])]
  pu.get_line_solution = (ignore, exact) => [`line ${ignore} ${exact}`]
  pu.get_edge_solution = (ignore, exact) => [`edge ${ignore} ${exact}`]
  pu.user_tags = tags
  pu.redraw()
  const cell = (i) => pu.centerlist[i]
  pu.pu_a.wall[`${cell(1)},${cell(2)}`] = 3
  pu.pu_a.wall[`${cell(3)},${cell(4)}`] = 2
  const numbers = [['7', 2, '1'], ['b', 8, '5'], ['?', 9, '6'], ['Q', 10, '10'], ['5', 1, '1'], ['4', 2, '2'],
    [[0, 0, 1, 0, 0, 0, 0, 0, 0, 0], 2, '7'], [[1, 0, 1, 0, 0, 0, 0, 0, 0, 0], 2, '7'], [[0, 1, 0, 0, 0, 0, 0, 0, 0, 0], 3, '7'], ['8', 2, '1']]
  numbers.forEach((number, i) => { pu.pu_a.number[cell(10 + i)] = number })
  pu.pu_q.number[cell(19)] = ['8', 1, '1']
  pu.pu_a.numberS[cell(20)] = ['3', 2]
  pu.pu_a.numberS[cell(21)] = ['x', 1]
  const symbols = [
    [2, 'square_LL'], [1, 'square_LL'], [1, 'circle_M'], [2, 'circle_M'], [3, 'circle_M'], [4, 'tri'], [5, 'tri'],
    [8, 'arrow_S'], [9, 'arrow_S'], [6, 'battleship_B'], [7, 'battleship_B'], [4, 'battleship_B+'], [5, 'battleship_B+'],
    [3, 'star'], [4, 'star'], [2, 'tents'], [1, 'tents'], [2, 'math'], [3, 'math_G'], [1, 'math'],
    [3, 'sun_moon'], [4, 'sun_moon'], [5, 'sun_moon'], [1, 'sun_moon'], [1, 'square_M']
  ]
  symbols.forEach(([value, name], i) => { pu.pu_a.symbol[cell(30 + i)] = [value, name, 2] })
  // A shaded cell that also has a square: One answer lists the cell once.
  pu.pu_a.symbol[cell(0)] = [2, 'square_LL', 2]
  const and = Puzzle.ANSWER_CHECK_BOXES.filter((id) => !id.startsWith('sol_or_'))
  const or = Puzzle.ANSWER_CHECK_BOXES.filter((id) => id.startsWith('sol_or_'))
  const sets = { nothing: [], 'all And': and, 'all Or': or }
  for (const id of [...and, ...or]) sets[id] = [id]
  return Object.fromEntries(Object.entries(sets).map(([name, ticked]) => {
    pu.answer_check = new Set(ticked)
    return [name, pu.make_solution()]
  }))
}

// The genre tags change which numbers count, and a link written before 2.26.21 does not ignore the given edges on its own.
const CASES = {
  'no tag': { tags: [] },
  'every tag': { tags: ['alphabet', 'non-alphanumeric', 'tightfit'] },
  'non-alphanumeric': { tags: ['non-alphanumeric'] },
  'an old link': { tags: [], version: [2, 26, 20] }
}

function matches () {
  for (const [name, given] of Object.entries(CASES)) {
    const engine = loadEngine()
    assert.deepEqual(inEngine(engine, solutionsInEngine, given), EXPECTED[name], name)
  }
}

describe('make_solution', () => {
  it('collects each answer check\'s marks', matches)
})

// What the Answer check card says about each mode, asked of `check_solution`. `answer` and `solve` are marks on the
// Solution layer, `given` on the Problem layer: `[layer, list, cells, value]`, the cells by their place in `centerlist`.
function verdictInEngine ({ ticked, given = [], answer, solve }) {
  create_newboard('square', { size1: 8, size2: 8, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
  pu.redraw()
  const put = ([layer, list, cells, value]) => { pu[layer][list][cells.map((i) => pu.centerlist[i]).join(',')] = value }
  const empty = () => Object.fromEntries(['surface', 'number', 'numberS', 'symbol', 'line', 'lineE', 'wall'].map((list) => [list, {}]))
  given.forEach((mark) => put(['pu_q', ...mark]))
  Object.assign(pu.pu_a, empty())
  answer.forEach((mark) => put(['pu_a', ...mark]))
  pu.answer_check = new Set(ticked)
  const made = pu.make_solution()
  pu.solution = pu.multisolution ? made : JSON.stringify(made)
  Object.assign(pu.pu_a, empty())
  solve.forEach((mark) => put(['pu_a', ...mark]))
  pu.sol_flag = 0
  return pu.check_solution().solved
}

describe('the answer check, as the Answer check card says it', () => {
  const solved = (given) => inEngine(loadEngine(), verdictInEngine, given)
  const number = ['number', [1], ['7', 2, '1']]
  const shade = ['surface', [2], 1]
  const arrow = (value) => ['symbol', [3], [value, 'arrow_S', 2]]
  const sign = (value) => ['symbol', [4], [value, 'math', 2]]
  const line = (style) => ['line', [1, 2], style]

  it('passes a solve matching any one ticked layer with Several answers, and takes them all with One answer', () => {
    const answer = [number, shade]
    assert.equal(solved({ ticked: ['sol_or_number', 'sol_or_surface'], answer, solve: [shade] }), true)
    assert.equal(solved({ ticked: ['sol_or_number', 'sol_or_surface'], answer, solve: [number] }), true)
    assert.equal(solved({ ticked: ['sol_number', 'sol_surface'], answer, solve: [shade] }), false)
  })

  it('counts a symbol\'s variant with One answer only, and a maths sign\'s with both', () => {
    assert.equal(solved({ ticked: ['sol_arrow'], answer: [arrow(1)], solve: [arrow(2)] }), false)
    assert.equal(solved({ ticked: ['sol_or_arrow'], answer: [arrow(1)], solve: [arrow(2)] }), true)
    assert.equal(solved({ ticked: ['sol_math'], answer: [sign(2)], solve: [sign(3)] }), false)
    assert.equal(solved({ ticked: ['sol_or_math'], answer: [sign(2)], solve: [sign(3)] }), false)
  })

  it('skips a ticked layer with nothing in it with Several answers, and wants it empty with One answer', () => {
    assert.equal(solved({ ticked: ['sol_or_number', 'sol_or_wall'], answer: [number], solve: [] }), false)
    assert.equal(solved({ ticked: ['sol_number', 'sol_wall'], answer: [number], solve: [number, ['wall', [5, 6], 3]] }), false)
  })

  it('ignores a given line with Several answers, and Match exact line styles only adds a way to pass', () => {
    const other = ['line', [9, 10], 3]
    const marks = { given: [line(2)], answer: [line(3), other], solve: [other] }
    assert.equal(solved({ ...marks, ticked: ['sol_or_loopline'] }), true)
    assert.equal(solved({ ...marks, ticked: ['sol_or_loopline_exact'] }), false)
    assert.equal(solved({ ...marks, ticked: ['sol_or_loopline', 'sol_or_loopline_exact'] }), true, 'as the card ticks them')
  })
})
