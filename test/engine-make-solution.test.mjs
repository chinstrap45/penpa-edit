// What `make_solution` collects for each answer check, One answer and Several answers (#921), against
// `make-solution.expected.json`. Each of `SOLUTION_PLANTS` (`live/plants.mjs`) but the drawn-layers one, which needs the
// Setter page (`live/make-solution.live.mjs`), turns it red.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { plantIn, SOLUTION_PLANTS } from '../live/plants.mjs'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global create_newboard, pu, Puzzle */

const EXPECTED = JSON.parse(readFileSync(new URL('./make-solution.expected.json', import.meta.url), 'utf8'))

// Runs in the page: a board with every mark the answer reads, in and out of each range, then what `make_solution` returns
// with nothing ticked, every One answer box alone, all of them, every Several answers box alone and all of them. The
// line, edge and surface readers answer with the flags they were given, since those flags are what differs by kind.
function solutionsInPage ({ tags, version }) {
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

function matches (plant) {
  for (const [name, given] of Object.entries(CASES)) {
    const engine = loadEngine({ plant: plant && { file: plant.file, source: (text) => plantIn(text, plant) } })
    assert.deepEqual(inEngine(engine, solutionsInPage, given), EXPECTED[name], name)
  }
}

describe('make_solution', () => {
  it('collects each answer check\'s marks', () => matches(null))

  for (const plant of SOLUTION_PLANTS.filter((plant) => !plant.drawn)) {
    it(`fails with ${plant.id} planted`, () => {
      assert.throws(() => matches(plant), assert.AssertionError)
    })
  }
})
