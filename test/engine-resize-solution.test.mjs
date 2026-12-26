// The stored answer after a resize must equal what `pu.make_solution()` gives for the same marks, or a correct solve is
// never accepted.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global create_newboard, pu, newBoard */

const GRID_SIZE = 8
// A genre that reads edges off shading (`surface_2_edge_types`), so the edge answer is derived from the surface.
const EDGE_GENRE = 'pentominous'

const RESIZES = [['resize_top', 1], ['resize_top', -1], ['resize_bottom', 1], ['resize_bottom', -1],
  ['resize_left', 1], ['resize_left', -1], ['resize_right', 1], ['resize_right', -1]]

// Symbol answers, each given its own cell so no mark overwrites another. Cells stay in columns and rows 1 to 6, so
// no resize by -1 removes one.
const SYMBOLS = {
  square: [2, 'square_LL', 2],
  circle: [1, 'circle_M', 2],
  tri: [1, 'tri', 2],
  arrow: [1, 'arrow_S', 2],
  math: [2, 'math', 2],
  battleship: [1, 'battleship_B', 2],
  tent: [2, 'tents', 2],
  star: [2, 'star', 2],
  akari: [3, 'sun_moon', 2],
  mine: [4, 'sun_moon', 2]
}

// Shipped to the page as source, since functions do not cross into page.evaluate.
const MARKS_SOURCE = `{
  surface: (a, cell) => { a.surface[cell(1, 1)] = 3 },
  surface_exact: (a, cell) => { a.surface[cell(1, 1)] = 3; a.surface[cell(2, 1)] = [3, 4] },
  number: (a, cell) => { a.number[cell(1, 2)] = ['7', 2, '1'] },
  loopline_exact: (a, cell) => { a.line[cell(1, 3) + ',' + cell(2, 3)] = 3 },
  loopline: (a, cell) => { a.line[cell(1, 3) + ',' + cell(2, 3)] = 3 },
  loopedge_exact: (a, cell, edge) => { a.lineE[edge(5, 2)] = 3; a.surface[cell(5, 2)] = 1; a.surface[cell(6, 2)] = 3 },
  loopedge: (a, cell, edge) => { a.lineE[edge(5, 2)] = 3; a.surface[cell(5, 2)] = 1; a.surface[cell(6, 2)] = 3 },
  wall: (a, cell) => { a.wall[cell(1, 4) + ',' + cell(2, 4)] = 3 },
  ${Object.entries(SYMBOLS).map(([name, symbol], i) =>
    `${name}: (a, cell) => { a.symbol[cell(${1 + (i % 6)}, ${5 + Math.floor(i / 6)})] = ${JSON.stringify(symbol)} }`).join(',\n  ')}
}`
const OR_OPTIONS = ['surface', 'surface_exact', 'number', 'loopline_exact', 'loopline', 'loopedge_exact', 'loopedge', 'wall', ...Object.keys(SYMBOLS)]
const SINGLE_OPTIONS = ['surface', 'number', 'loopline', 'loopedge', 'wall', ...Object.keys(SYMBOLS)]

function defineHelpers ({ gridSize }) {
  globalThis.newBoard = (tag) => {
    create_newboard('square', { size1: gridSize, size2: gridSize, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
    pu.user_tags = [tag]
    pu.redraw()
    pu.answer_check.clear()
  }
}

function resizeInEngine ({ tag, names, marksSource, boxes, resize: [method, sign] }) {
  newBoard(tag)
  const cell = (x, y) => pu.conflicts.xy_to_index(x, y)
  const edge = (x, y) => `${pu.point[cell(x, y)].surround[1]},${pu.point[cell(x, y)].surround[2]}`
  // eslint-disable-next-line no-new-func -- reads the marks from the page's own script text
  const marks = new Function('return ' + marksSource)()
  for (const id of boxes) pu.answer_check.add(id)
  const absent = []
  let last = JSON.stringify(pu.make_solution())
  for (const name of names) {
    marks[name](pu.pu_a, cell, edge)
    const now = JSON.stringify(pu.make_solution())
    if (now === last) absent.push(name)
    last = now
  }
  const first = pu.make_solution()
  pu.solution = pu.multisolution ? first : JSON.stringify(first)
  pu[method](sign)
  const made = pu.make_solution()
  return { absent, stored: pu.solution, made: pu.multisolution ? made : JSON.stringify(made) }
}

function edgesAfterResizeInEngine ({ tag, resize: [method, sign] }) {
  newBoard(tag)
  pu.answer_check.add('sol_loopedge')
  pu.make_solution()
  pu[method](sign)
  const cell = (x, y) => pu.conflicts.xy_to_index(x, y)
  const lastX = pu.nx - 1
  const lastY = pu.ny - 1
  pu.pu_a.surface[cell(lastX - 1, 3)] = 1
  pu.pu_a.surface[cell(lastX, 3)] = 3
  pu.pu_a.surface[cell(3, lastY - 1)] = 1
  pu.pu_a.surface[cell(3, lastY)] = 3
  return pu.make_solution()[2]
}

describe('the answer after a resize', () => {
  let engine
  before(() => {
    engine = loadEngine()
    inEngine(engine, defineHelpers, { gridSize: GRID_SIZE })
  })
  const run = (args) => inEngine(engine, resizeInEngine, { tag: EDGE_GENRE, marksSource: MARKS_SOURCE, ...args })

  for (const [method, sign] of RESIZES) {
    describe(`${method}(${sign})`, () => {
      it('keeps a single answer valid', () => {
        const r = run({ names: SINGLE_OPTIONS, boxes: SINGLE_OPTIONS.map((n) => `sol_${n}`), resize: [method, sign] })
        assert.deepEqual(r.absent, [], 'the answer holds each planted mark')
        assert.deepEqual(r.made, r.stored)
      })
      it('keeps a single exact-surface answer valid', () => {
        const r = run({ names: ['surface_exact'], boxes: ['sol_surface_exact'], resize: [method, sign] })
        assert.deepEqual(r.absent, [], 'the answer holds each planted mark')
        assert.deepEqual(r.made, r.stored)
      })
      for (const name of OR_OPTIONS) {
        it(`keeps the OR option ${name} valid`, () => {
          const r = run({ names: [name], boxes: [`sol_or_${name}`], resize: [method, sign] })
          assert.deepEqual(r.absent, [], `the answer holds the planted ${name} mark`)
          assert.deepEqual(r.made, r.stored)
        })
      }
    })
  }

  // Shading the far end of the resized board needs the edge answer to measure the board's bounds again, not keep its first read.
  for (const [method, sign] of RESIZES.filter(([, sign]) => sign === 1)) {
    it(`${method}(${sign}) counts the edges at the far end of the resized board`, () => {
      const edges = inEngine(engine, edgesAfterResizeInEngine, { tag: EDGE_GENRE, resize: [method, sign] })
      assert.equal(edges.length, 2)
    })
  }
})
