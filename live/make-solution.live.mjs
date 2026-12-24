// What `make_solution` collects for each answer check, One answer and Several answers (#921), against
// `make-solution.expected.json`, and that the Setter page's drawn layers count the same symbols. Each of `SOLUTION_PLANTS`
// (`live/plants.mjs`) turns one red.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { useBrowser } from './page.mjs'
import { SOLUTION_PLANTS, withPlanted } from './plants.mjs'

const browser = useBrowser()
const EXPECTED = new URL('./make-solution.expected.json', import.meta.url)

// Runs in the page: a board with every mark the answer reads, in and out of each range, then what `make_solution` returns
// with nothing ticked, every One answer box alone, all of them, every Several answers box alone and all of them. The
// line, edge and surface readers answer with the flags they were given, since those flags are what differs by kind.
function solutionsInPage ({ tags, version }) {
  document.getElementById('nb_size1').value = 8
  document.getElementById('nb_size2').value = 8
  create_newboard()
  if (version) pu.version = version
  pu.get_surface_solution = (exact) => [`surface ${exact}`, String(pu.centerlist[0])]
  pu.get_line_solution = (ignore, exact) => [`line ${ignore} ${exact}`]
  pu.get_edge_solution = (ignore, exact) => [`edge ${ignore} ${exact}`]
  $('#genre_tags_opt').val(tags).trigger('change')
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

const solutionsOf = (plant, given) => withPlanted(browser(), plant, '', (page) => page.evaluate(solutionsInPage, given))

// The genre tags change which numbers count, and a link written before 2.26.21 does not ignore the given edges on its own.
const CASES = {
  'no tag': { tags: [] },
  'every tag': { tags: ['alphabet', 'non-alphanumeric', 'tightfit'] },
  'non-alphanumeric': { tags: ['non-alphanumeric'] },
  'an old link': { tags: [], version: [2, 26, 20] }
}

async function matches (plant) {
  const expected = JSON.parse(await readFile(EXPECTED, 'utf8'))
  for (const [name, given] of Object.entries(CASES)) {
    assert.deepEqual(await solutionsOf(plant, given), expected[name], name)
  }
}

// A Battleship+ piece past the four that count is not a drawn layer.
const drawnLayers = (plant) => withPlanted(browser(), plant, '', async (page) => {
  await page.evaluate(() => engine.ready)
  assert.deepEqual(await page.evaluate(() => {
    pu.pu_a.symbol[pu.centerlist[0]] = [5, 'battleship_B+', 2]
    return engine.getDrawnLayers()
  }), [])
}, { edit: true })

describe('make_solution', () => {
  it('collects each answer check\'s marks', () => matches(null))
  it('counts as drawn only the symbols an answer reads', () => drawnLayers(null))

  for (const plant of SOLUTION_PLANTS) {
    it(`fails with ${plant.id} planted`, async () => {
      await assert.rejects((plant.drawn ? drawnLayers : matches)(plant), assert.AssertionError)
    })
  }
})
