import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global create_newboard, pu */

// One of each kind of mark on the Solution layer: `counted` are those no ticked box compares, `compared` those one does.
function board () {
  create_newboard('square', { size1: 8, size2: 8, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
  pu.redraw()
  const c = (i) => pu.centerlist[i]
  const marks = { counted: [], compared: [], given: [] }
  const put = (kind, layer, key, value) => {
    pu.pu_a[layer][key] = value
    marks[kind].push([layer, String(key)])
  }
  put('compared', 'surface', c(0), 1)
  put('counted', 'surface', c(1), 2)
  put('compared', 'number', c(2), ['2', 2, '1'])
  put('counted', 'number', c(3), ['2', 1, '1'])
  put('counted', 'numberS', c(4), ['3', 2])
  put('compared', 'line', `${c(5)},${c(6)}`, 3)
  put('counted', 'line', `${c(7)},${c(8)}`, 2)
  put('counted', 'line', String(c(9)), 98)
  const corner = (i, n) => pu.point[c(i)].surround[n]
  put('compared', 'lineE', `${corner(10, 0)},${corner(10, 1)}`, 30)
  put('counted', 'lineE', `${corner(11, 0)},${corner(11, 1)}`, 2)
  put('counted', 'lineE', String(corner(12, 0)), 98)
  put('compared', 'wall', `${c(13)},${c(14)}`, 3)
  put('counted', 'wall', `${c(15)},${c(16)}`, 2)
  put('compared', 'symbol', c(17), [1, 'circle_M', 2])
  put('counted', 'symbol', c(18), [3, 'circle_M', 2])
  put('compared', 'symbol', c(19), [2, 'square_LL', 2])
  put('counted', 'symbol', c(20), [1, 'square_LL', 2])
  put('compared', 'symbol', c(21), [3, 'sun_moon', 2])
  put('counted', 'symbol', c(22), [1, 'sun_moon', 2])
  // Givens the collectors leave out.
  pu.pu_q.number[c(30)] = ['8', 1, '1']
  put('given', 'number', c(30), ['8', 1, '1'])
  pu.pu_q.surface[c(31)] = 1
  put('given', 'surface', c(31), 2)
  pu.pu_q.line[`${c(32)},${c(33)}`] = 2
  put('given', 'line', `${c(32)},${c(33)}`, 2)
  pu.pu_q.lineE[`${corner(34, 0)},${corner(34, 1)}`] = 2
  put('given', 'lineE', `${corner(34, 0)},${corner(34, 1)}`, 2)
  return marks
}

const AND = ['sol_surface', 'sol_number', 'sol_loopline', 'sol_ignoreloopline', 'sol_loopedge', 'sol_ignoreborder', 'sol_wall', 'sol_circle', 'sol_square', 'sol_akari']
const sorted = (marks) => marks.map(([layer, key]) => `${layer} ${key}`).sort()

function unchecked (ticked) {
  const engine = loadEngine()
  const marks = inEngine(engine, board)
  return {
    marks,
    unchecked: inEngine(engine, (ticked) => {
      pu.answer_check = new Set(ticked)
      return pu.unchecked_marks()
    }, ticked)
  }
}

describe('the marks the answer check skips', () => {
  it('are those of a ticked layer it does not compare, a given aside', () => {
    const { marks, unchecked: got } = unchecked(AND)
    assert.deepEqual(sorted(got), sorted(marks.counted))
  })

  it('are none with no answer check set', () => {
    assert.deepEqual(unchecked([]).unchecked, [])
  })

  it('leave out the marks of an unticked layer', () => {
    const { marks, unchecked: got } = unchecked(['sol_number'])
    assert.deepEqual(sorted(got), sorted(marks.counted.filter(([layer]) => layer.startsWith('number'))))
  })

  it('leave out a mark a ticked exact option covers', () => {
    assert.deepEqual(unchecked(['sol_surface', 'sol_surface_exact']).unchecked, [])
  })

  it('are counted the same way with Several answers, where one box of a layer is enough', () => {
    const { marks, unchecked: got } = unchecked(['sol_or_surface', 'sol_or_number'])
    assert.deepEqual(sorted(got), sorted(marks.counted.filter(([layer]) => layer === 'surface' || layer.startsWith('number'))))
    assert.deepEqual(unchecked(['sol_or_surface', 'sol_or_surface_exact']).unchecked, [])
  })

  it('leave out a line and an edge under their exact options', () => {
    const { marks, unchecked: got } = unchecked(['sol_loopline', 'sol_loopline_exact', 'sol_loopedge', 'sol_loopedge_exact'])
    // Exact styles read a key of two points only, so an × on one point stays.
    assert.deepEqual(sorted(got), sorted(marks.counted.filter(([store, key]) => store.startsWith('line') && !key.includes(','))))
  })

  it('count the marks of a layer whose only ticked box is an ignore rule', () => {
    for (const [box, store] of [['sol_ignoreloopline', 'line'], ['sol_ignoreborder', 'lineE']]) {
      const { marks, unchecked: got } = unchecked([box])
      assert.deepEqual(sorted(got), sorted(marks.counted.filter(([layer]) => layer === store)), box)
    }
  })

  const onBoard = (run, given) => {
    const engine = loadEngine()
    inEngine(engine, () => {
      create_newboard('square', { size1: 6, size2: 6, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
      pu.redraw()
    })
    return inEngine(engine, run, given)
  }

  it('leave out a corner note the tight fit tag compares', () => {
    const got = onBoard(() => {
      pu.user_tags = ['tightfit']
      pu.pu_a.numberS[pu.centerlist[0]] = ['3', 2]
      pu.answer_check = new Set(['sol_number'])
      return pu.unchecked_marks()
    })
    assert.deepEqual(got, [])
  })

  it('tell a mine from a lightbulb by its value', () => {
    const got = onBoard((box) => {
      pu.pu_a.symbol[pu.centerlist[0]] = [3, 'sun_moon', 2]
      pu.pu_a.symbol[pu.centerlist[1]] = [4, 'sun_moon', 2]
      pu.answer_check = new Set([box])
      return pu.unchecked_marks()
    }, 'sol_akari')
    assert.deepEqual(got, [])
  })

  it('leave out a cell whose candidates were all taken off', () => {
    const got = onBoard(() => {
      pu.pu_a.number[pu.centerlist[0]] = [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 2, '7']
      pu.pu_a.number[pu.centerlist[1]] = [[1, 1, 0, 0, 0, 0, 0, 0, 0, 0], 2, '7']
      pu.answer_check = new Set(['sol_number'])
      return { unchecked: pu.unchecked_marks(), second: String(pu.centerlist[1]) }
    })
    assert.deepEqual(got.unchecked, [['number', got.second]])
  })

  it('leave out shading whose borders the Edges check reads under a region tag', () => {
    const got = onBoard(() => {
      pu.user_tags = ['fillomino']
      const [across, beside, below] = [pu.centerlist[0], pu.centerlist[1], pu.centerlist[6]]
      pu.pu_a.surface[across] = 1
      pu.pu_a.surface[beside] = 2
      pu.pu_a.surface[below] = 5
      pu.answer_check = new Set(['sol_surface', 'sol_loopedge'])
      return pu.unchecked_marks()
    })
    assert.deepEqual(got, [])
  })

  it('can be taken off a right solve, while a compared one cannot, with One answer', () => {
    const engine = loadEngine()
    const marks = inEngine(engine, board)
    const wrong = inEngine(engine, ({ marks, ticked }) => {
      pu.answer_check = new Set(ticked)
      const answer = JSON.stringify(pu.make_solution())
      const solvesWithout = ([layer, key]) => {
        const value = pu.pu_a[layer][key]
        delete pu.pu_a[layer][key]
        const solves = JSON.stringify(pu.make_solution()) === answer
        pu.pu_a[layer][key] = value
        return solves
      }
      return {
        counted: marks.counted.filter((mark) => !solvesWithout(mark)),
        compared: marks.compared.filter(solvesWithout)
      }
    }, { marks, ticked: AND })
    assert.deepEqual(wrong, { counted: [], compared: [] })
  })
})
