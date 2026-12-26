// What the sudoku conflict checks flag on a board built in the engine: small and drawn boxes, consecutive pairs and margins.
// The checks a solve page's marks show are in `live/conflicts.live.mjs`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global create_newboard, pu */

// `boxes` is a box's [rows, columns], `regions` the region of each cell, row by row: either draws the lines between them.
// `space` is the blank margin outside the grid: rows above, rows below, columns on the left, columns on the right.
// Runs in the engine.
function checkInEngine ({ size, tag, givens, symbols = [], boxes, regions, space = [0, 0, 0, 0], boardCells = [], solverLine, solve }) {
  const [top, bottom, left, right] = space
  create_newboard('square', { size1: size + left + right, size2: size + top + bottom, space, sudoku: [0, 0, 0, 0] })
  pu.user_tags = [tag]
  const cell = (x, y) => pu.conflicts.xy_to_index(x, y)
  for (const [x, y, value] of givens) pu.pu_q.number[cell(x, y)] = [String(value), 1, '1']
  for (const [x1, y1, x2, y2, symbol] of symbols) {
    const pair = [cell(x1, y1), cell(x2, y2)].sort((a, b) => a - b).join(',')
    const edge = Object.keys(pu.point).find((k) => pu.point[k].neighbor.length === 2 && [...pu.point[k].neighbor].sort((a, b) => a - b).join(',') === pair)
    if (edge === undefined) throw new Error(`no edge between cells (${x1}, ${y1}) and (${x2}, ${y2})`)
    pu.pu_q.symbol[edge] = symbol
  }
  // A line is keyed by its two vertices; a vertex (vx, vy) counts from the grid's top left corner.
  const vertex = (vx, vy) => pu.nx0 * pu.ny0 + (vy + space[0] + 1) * pu.nx0 + vx + space[2] + 1
  const draw = (a, b) => { pu.pu_q.lineE[`${a},${b}`] = 2 }
  const regionOf = boxes ? (x, y) => `${Math.floor(y / boxes[0])},${Math.floor(x / boxes[1])}` : (x, y) => regions?.[y][x]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (y > 0 && regionOf(x, y) !== regionOf(x, y - 1)) draw(vertex(x, y), vertex(x + 1, y))
      if (x > 0 && regionOf(x, y) !== regionOf(x - 1, y)) draw(vertex(x, y), vertex(x, y + 1))
    }
  }
  if (solverLine) pu.pu_a.lineE[solverLine.map(([vx, vy]) => vertex(vx, vy)).join(',')] = 3
  if (boardCells.length) {
    // As Penpa+'s Box mode adds a margin cell to the board.
    pu.centerlist.push(...boardCells.map(([x, y]) => cell(x, y)))
    pu.make_frameline()
  }
  if (solve) {
    // The givens become the answer, which is also the author's solution: `check_solution` then solves unless a conflict stops it.
    for (const [x, y, value] of givens) pu.pu_a.number[cell(x, y)] = [String(value), 2, '1']
    pu.pu_q.number = {}
    pu.solution = JSON.stringify(pu.make_solution())
    pu.sol_flag = 0
    pu.check_solution()
    return pu.sol_flag
  }
  pu.conflicts.reset()
  pu.check_conflict('')
  return pu.conflict_cells.map((i) => pu.conflicts.index_to_xy(i)).sort((a, b) => a[1] - b[1] || a[0] - b[0])
}

describe('conflict checks', () => {
  const engine = loadEngine()
  const check = (args) => inEngine(engine, checkInEngine, args)

  describe('a classic sudoku smaller than 9x9', () => {
    it('flags two 1s in a row of a 6x6', () => {
      const cells = check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [4, 0, 1]] })
      assert.deepEqual(cells, [[0, 0], [4, 0]])
    })

    it('flags two 1s in one box of a 4x4 (2x2 boxes)', () => {
      const cells = check({ size: 4, tag: 'classic', givens: [[0, 0, 1], [1, 1, 1]] })
      assert.deepEqual(cells, [[0, 0], [1, 1]])
    })

    it('flags two 1s in one box of a 6x6 (2 rows by 3 columns)', () => {
      const cells = check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]] })
      assert.deepEqual(cells, [[0, 0], [2, 1]])
    })

    it('does not flag two 1s in different boxes of a 6x6', () => {
      // (2, 0) and (3, 1) touch diagonally across the 3-column box border, and share no row or column.
      const cells = check({ size: 6, tag: 'classic', givens: [[2, 0, 1], [3, 1, 1]] })
      assert.deepEqual(cells, [])
    })

    it('flags two 1s in one box of an 8x8 (2 rows by 4 columns)', () => {
      const cells = check({ size: 8, tag: 'classic', givens: [[0, 0, 1], [3, 1, 1]] })
      assert.deepEqual(cells, [[0, 0], [3, 1]])
    })
  })

  describe('a classic sudoku with its boxes drawn', () => {
    const solved = [[1, 2, 3, 4, 5, 6], [3, 4, 5, 6, 1, 2], [5, 6, 1, 2, 3, 4], [2, 1, 4, 3, 6, 5], [4, 3, 6, 5, 2, 1], [6, 5, 2, 1, 4, 3]]
    const fill = solved.flatMap((row, y) => row.map((value, x) => [x, y, value]))

    it('reads the drawn 3x2 boxes of a correct 6x6, not the 2x3 default', () => {
      assert.deepEqual(check({ size: 6, tag: 'classic', givens: fill, boxes: [3, 2] }), [])
    })

    it('reaches solved on a correct 6x6 with drawn 3x2 boxes', () => {
      assert.equal(check({ size: 6, tag: 'classic', givens: fill, boxes: [3, 2], solve: true }), 1)
    })

    it('flags two equal digits in one drawn 3x2 box', () => {
      const cells = check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2] })
      assert.deepEqual(cells, [[0, 0], [1, 2]])
    })

    it('does not flag two digits that share only a default 2x3 box', () => {
      const cells = check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [3, 2] })
      assert.deepEqual(cells, [])
    })

    it('keeps the size default while the lines are partly drawn', () => {
      // Horizontal lines every 2 rows cut the 9x9 into bands of 18 cells: no box yet, so the 3x3 default applies across them.
      const cells = check({ size: 9, tag: 'classic', givens: [[0, 0, 1], [2, 2, 1]], boxes: [2, 9] })
      assert.deepEqual(cells, [[0, 0], [2, 2]])
    })

    it('flags two equal digits in one drawn 2x3 box of a 6x6', () => {
      const cells = check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [2, 3] })
      assert.deepEqual(cells, [[0, 0], [2, 1]])
    })

    it('flags two equal digits in one drawn 3x3 box of a 9x9', () => {
      const cells = check({ size: 9, tag: 'classic', givens: [[0, 0, 1], [2, 2, 1]], boxes: [3, 3] })
      assert.deepEqual(cells, [[0, 0], [2, 2]])
    })
  })

  describe('consecutive pairs', () => {
    // A valid 4x4 sudoku. Its cells (0, 0) and (0, 1) hold 1 and 3, which are not consecutive.
    const solved = [[1, 2, 3, 4], [3, 4, 1, 2], [2, 1, 4, 3], [4, 3, 2, 1]]
      .flatMap((row, y) => row.map((value, x) => [x, y, value]))

    it('does not read an inequality sign as a bar', () => {
      const cells = check({ size: 4, tag: 'consecutivepairs', givens: solved, symbols: [[0, 0, 0, 1, [5, 'inequality', 2]]] })
      assert.deepEqual(cells, [])
    })

    it('still flags a circle between two cells that are not consecutive', () => {
      const cells = check({ size: 4, tag: 'consecutivepairs', givens: solved, symbols: [[0, 0, 0, 1, [12, 'circle_SS', 2]]] })
      assert.deepEqual(cells, [[0, 0], [0, 1]])
    })
  })

  describe('a margin the setter built', () => {
    const IRREGULAR = ['AAAB', 'ACBB', 'CCBD', 'CDDD']
    const MARGINS = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [2, 1, 1, 2]]
    for (const space of MARGINS) {
      const at = `with ${space.join(', ')} blank lines above, below, left and right`
      it(`reads the drawn 3x2 boxes of a 6x6 ${at}`, () => {
        assert.deepEqual(check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2], space }), [[0, 0], [1, 2]])
        assert.deepEqual(check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [3, 2], space }), [])
      })

      it(`reads the irregular regions of a 4x4 ${at}`, () => {
        // (3, 0) and (2, 2) are both in region B; (1, 2) and (2, 3) are in C and D.
        assert.deepEqual(check({ size: 4, tag: 'irregular', givens: [[3, 0, 1], [2, 2, 1]], regions: IRREGULAR, space }), [[3, 0], [2, 2]])
        assert.deepEqual(check({ size: 4, tag: 'irregular', givens: [[1, 2, 1], [2, 3, 1]], regions: IRREGULAR, space }), [])
      })
    }

    it('keeps the drawn boxes apart when margin cells are part of the board', () => {
      const row = [0, 1, 2, 3, 4, 5].map((x) => [x, -1])
      assert.deepEqual(check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2], space: [1, 0, 0, 0], boardCells: row }), [[0, 0], [1, 2]])
      assert.deepEqual(check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [3, 2], space: [1, 0, 0, 0], boardCells: row }), [])
    })

    for (const [name, solverLine] of Object.entries({ above: [[0, -2], [1, -2]], below: [[0, 8], [1, 8]], left: [[-2, 0], [-2, 1]], right: [[8, 0], [8, 1]] })) {
      it(`leaves out a line the solver draws in the margin ${name}`, () => {
        assert.deepEqual(check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2], space: [2, 2, 2, 2], solverLine }), [[0, 0], [1, 2]])
      })
    }
  })
})
