// What Line and Edge share, the small marks' slots and the cage corner joint (#1312).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine: one drag from the point `from` to the point `to(from)` with `tool` in `sub`, then the marks of `store`.
function drag ({ tool, sub, store, from, to }) {
  pu.mode_set(tool)
  pu.mode.pu_q[tool] = [sub, 3]
  pu.ondown_key = 'mousedown'
  const a = from === 'cell' ? pu.conflicts.xy_to_index(2, 2) : pu.point[pu.conflicts.xy_to_index(2, 2)].surround[0]
  const b = to === 'side' ? pu.point[a].adjacent[0] : to === 'diagonal' ? pu.point[a].adjacent_dia[0] : to === 'half' ? pu.point[a].edge_to_vertex[0] : pu.point[a].neighbor[0]
  for (const [mouse, num] of [['down_left', a], ['move', b], ['up', b]]) {
    pu.mouse_mode = mouse
    pu.mouse_click = 0
    pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
  }
  return { drawn: Object.entries(pu.pu_q[store]).map(([key, style]) => [key === pu.line_key(a, b), style]), ended: [pu.drawing, pu.last, pu.drawing_mode] }
}

describe('a Line or Edge drag', () => {
  const CASES = [
    ['Line, side', { tool: 'line', sub: '1', store: 'line', from: 'cell', to: 'side' }, 3],
    ['Line, diagonal', { tool: 'line', sub: '2', store: 'line', from: 'cell', to: 'diagonal' }, 3],
    ['Line, centre line', { tool: 'line', sub: '5', store: 'line', from: 'cell', to: 'neighbor' }, 3],
    ['Edge, side', { tool: 'lineE', sub: '1', store: 'lineE', from: 'corner', to: 'side' }, 3],
    ['Edge, diagonal', { tool: 'lineE', sub: '2', store: 'lineE', from: 'corner', to: 'diagonal' }, 3],
    ['Edge, erase a frame edge', { tool: 'lineE', sub: '5', store: 'deletelineE', from: 'corner', to: 'side' }, 1],
    ['Edge, half edge', { tool: 'lineE', sub: '6', store: 'lineE', from: 'corner', to: 'half' }, 3]
  ]
  for (const [name, args, style] of CASES) {
    it(`draws one segment and ends at the release: ${name}`, () => {
      assert.deepEqual(inEngine(loadEngine(), drag, args), { drawn: [[true, style]], ended: [false, -1, -1] })
    })
  }
})

describe('the small marks of a cell', () => {
  it('are the four Corner slots and then the four Side slots', () => {
    const [slots, cell, total] = inEngine(loadEngine(), () => [pu.smallMarkSlots(30), 30, pu.nx0 * pu.ny0])
    const corner = 4 * (cell + total)
    const side = 4 * (cell + 2 * total)
    assert.deepEqual(slots, [0, 1, 2, 3].map((i) => corner + i).concat([0, 1, 2, 3].map((i) => side + i)))
  })

  it('all go with one Delete, and one Undo brings them back', () => {
    const counts = inEngine(loadEngine(), () => {
      pu.mode_set('sudoku')
      const cell = pu.conflicts.xy_to_index(2, 2)
      for (const slot of pu.smallMarkSlots(cell)) pu.pu_q.numberS[slot] = ['1', 1]
      pu.selection = [cell]
      const count = () => Object.keys(pu.pu_q.numberS).length
      const before = count()
      pu.key_space(46)
      const cleared = count()
      pu.undo()
      return [before, cleared, count()]
    })
    assert.deepEqual(counts, [8, 0, 8])
  })
})

describe('a cage corner joint', () => {
  it('stands between two connected corners of side-by-side cells', () => {
    const [joint, one, two] = inEngine(loadEngine(), () => {
      const vertex = pu.point[pu.conflicts.xy_to_index(2, 2)].surround[0]
      const corners = Object.keys(pu.point).filter((k) => pu.point[k].type === 4 && pu.point[k].surround[0] === vertex)
      const [i1, i2] = corners.flatMap((a) => corners.map((b) => [a, b])).find(([a, b]) =>
        pu.point[a].neighbor[0] !== pu.point[b].neighbor[0] && pu.point[pu.point[a].neighbor[0]].y === pu.point[pu.point[b].neighbor[0]].y)
      return [pu.cageJoint(i1, i2, 0.17), pu.get_cage_coordinates(i1, 0.17), pu.get_cage_coordinates(i2, 0.17)]
    })
    assert.deepEqual(joint, [(one[0] + two[0]) / 2, one[1]])
  })

  it('stands where the two corners\' lines cross', () => {
    const joint = inEngine(loadEngine(), () => {
      const vertex = pu.point[pu.conflicts.xy_to_index(2, 2)].surround[0]
      const corners = Object.keys(pu.point).filter((k) => pu.point[k].type === 4 && pu.point[k].surround[0] === vertex)
      const [i1, i2] = corners.flatMap((a) => corners.map((b) => [a, b])).find(([a, b]) =>
        pu.point[a].neighbor[0] !== pu.point[b].neighbor[0] && pu.point[pu.point[a].neighbor[0]].y === pu.point[pu.point[b].neighbor[0]].y)
      // No square board has slanted lines, so the four corners are given places whose lines cross at (2, 2).
      pu.get_cage_coordinates = (id) => {
        if (id === i1) return [0, 0]
        if (id === i2) return [4, 0]
        return pu.point[id].neighbor[0] === pu.point[i1].neighbor[0] ? [1, 1] : [3, 1]
      }
      return pu.cageJoint(i1, i2, 0.17)
    })
    assert.deepEqual(joint, [2, 2])
  })
})
