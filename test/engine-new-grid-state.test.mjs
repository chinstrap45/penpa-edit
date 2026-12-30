// The New grid state on Puzzle: each grid type's size, white space and grid lines come back from a link.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine, openLink } from './engine-node.mjs'

// A solve clone is the clone a solve page writes, marked `solvedup`.
const LINK_KINDS = { edit: 'maketext', solve: 'maketext_solve_solution', clone: 'maketext_duplicate', contest: 'maketext_compsolve', replay: 'maketext_replay' }
const ROUND_TRIP_KINDS = [...Object.keys(LINK_KINDS), 'solve clone']

/* global UserSettings, create_newboard, encrypt_data, pu */

// Each: [type, New grid form, grid line choices, what the puzzle then holds].
const GRIDS = {
  'a Square grid with white space and dashed lines': ['square', { size1: 7, size2: 5, space: [1, 0, 2, 0] }, [['grid', '2'], ['out', '2']], { nx: 7, ny: 5, space: [1, 0, 2, 0], grid: ['2', '2', '2'] }],
  'a 6x6 Sudoku with outside clues and both diagonals': ['sudoku', { sudoku: [1, 1, 0, 1], sudoku_size: 6 }, [['lat', '1']], { nx: 8, ny: 8, space: [1, 1, 1, 1], sudoku: [1, 1, 0, 1] }],
  'an 8x8 Sudoku': ['sudoku', { sudoku: [0, 0, 0, 0], sudoku_size: 8 }, [], { nx: 8, ny: 8 }],
  'a 4x4 Sudoku with top and left clues': ['sudoku', { sudoku: [0, 0, 1, 0], sudoku_size: 4 }, [], { nx: 5, ny: 5, space: [1, 0, 1, 0], sudoku: [0, 0, 1, 0] }],
  'a Kakuro grid': ['kakuro', { size1: 6, size2: 8, space: [0, 0, 0, 0] }, [], { nx: 6, ny: 8, space: [0, 0, 0, 0] }],
  'a Hexagon grid with white space': ['hex', { size1: 5, space: [1] }, [], { nx: 5, space: [1] }],
  'a Triangle grid with a border and cut corners': ['tri', { size1: 7, space: [1, 2] }, [], { nx: 7, space: [1] }],
  'a Pyramid grid with a border': ['pyramid', { size1: 7, space: [1] }, [], { nx: 7, space: [1] }],
  'a Penrose grid': ['penrose_P3', { size1: 5, size2: 7, rotational: 2, variation: 0.35 }, [], { nx: 5, ny: 7, sudoku: [2, 0.35, 0, 0] }]
}

function makeGrid ([type, form, lines]) {
  UserSettings.gridtype = type
  create_newboard(type, { space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0], ...form })
  for (const [part, value] of lines) pu.mode_grid(part, value)
}

// A Triangle reads its cut corners into its cells and keeps only the border.
const stateOf = () => ({
  gridtype: pu.gridtype,
  nx: pu.nx,
  ny: pu.ny,
  space: pu.gridtype === 'tri' ? pu.space.slice(0, 1) : pu.space,
  sudoku: pu.sudoku,
  grid: pu.mode.grid,
  cells: pu.centerlist.length
})

const stateIn = (engine) => inEngine(engine, stateOf)

function writeLink ({ method, solving }) {
  if (solving) pu.mmode = 'solve'
  const url = pu[method]()
  pu.mmode = 'edit'
  return url.slice(url.indexOf('#'))
}

async function roundTrip (grid, kind) {
  const solving = kind === 'solve clone'
  const engine = loadEngine()
  inEngine(engine, makeGrid, GRIDS[grid])
  const state = stateIn(engine)
  const expected = GRIDS[grid][3]
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, state[key]])), expected, `${grid}, made`)
  const link = inEngine(engine, writeLink, { method: LINK_KINDS[solving ? 'clone' : kind], solving })
  assert.deepEqual(stateIn(await openLink(solving ? link + '&l=solvedup' : link)), state, `${grid}, ${kind}`)
}

describe('the New grid state on Puzzle', () => {
  for (const grid of Object.keys(GRIDS)) {
    it(`${grid} round trip`, async () => {
      for (const kind of ROUND_TRIP_KINDS) await roundTrip(grid, kind)
    })
  }

  it('a redrawn board keeps its white space', () => {
    const engine = loadEngine()
    inEngine(engine, makeGrid, GRIDS['a Square grid with white space and dashed lines'])
    assert.deepEqual(inEngine(engine, () => {
      pu.reset_frame()
      return pu.space
    }), [1, 0, 2, 0])
  })

  // Penpa+'s first link format: size, cell size, the white space, then the grid line, point and frame choices.
  it('a first-format link loads its white space and grid lines', async () => {
    const link = inEngine(loadEngine(), () =>
      '#p=' + encrypt_data(['7,5,38,1,0,2,0,nb_grid2,nb_lat1,nb_out2', JSON.stringify(Array(30).fill([])), JSON.stringify(Array(30).fill([]))].join('\n')))
    assert.deepEqual(inEngine(await openLink(link), () => [pu.nx, pu.ny, pu.space, pu.mode.grid]), [7, 5, [1, 0, 2, 0], ['2', '1', '2']])
  })
})
