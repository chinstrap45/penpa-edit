// What a press of the Line and the Star and Mines methods leaves on the board, and what undo takes back.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine: presses `method` once per mark and once more, then undoes every press.
function pressAndUndo ({ method, presses }) {
  pu.mode.qa = 'pu_a'
  const cell = pu.conflicts.xy_to_index(2, 2)
  const beside = pu.point[cell].neighbor[0] // a dot on the cell's edge
  const corner = pu.point[pu.conflicts.xy_to_index(6, 6)].surround[0]
  const at = (k) => pu.pu_a.symbol[k] ? JSON.parse(JSON.stringify(pu.pu_a.symbol[k])) : null
  pu.pu_a.symbol[beside] = [8, 'ox_B', 1]
  pu.set_value('number', corner, ['1', 2, '1']) // an earlier step, which undoing the presses leaves
  const pressed = []
  for (let i = 0; i < presses; i++) {
    pu[method](cell)
    pressed.push([at(cell), at(beside)])
  }
  const undone = []
  for (let i = 0; i < presses; i++) {
    pu.undo()
    undone.push([at(cell), at(beside)])
  }
  const corners = [0, 1].map(() => {
    pu[method](corner)
    return at(corner)
  })
  return { pressed, undone, earlier: at(beside) && Boolean(pu.pu_a.number[corner]), corners }
}

const dot = [0, 'star', 2]
const sun = [4, 'sun_moon', 2]
const moon = [5, 'sun_moon', 2]
const star = [2, 'star', 2]
const circle = [12, 'circle_SS', 2]
const neighbour = [8, 'ox_B', 1]

describe('the Star and Mines presses', () => {
  for (const [method, marks, keepsNeighbour, onCorners] of [
    ['re_combi_star', [star, dot], true, true],
    ['re_combi_star_reduced', [star], false, false],
    ['re_combi_mines', [sun, dot], false, true],
    ['re_combi_mines_reduced', [sun], false, false],
    ['re_combi_doublemines', [sun, moon, dot], false, true],
    ['re_combi_doublemines_reduced', [sun, moon], false, false]
  ]) {
    it(`${method} steps through its marks and then clears, one undo per press`, () => {
      const got = inEngine(loadEngine(), pressAndUndo, { method, presses: marks.length + 1 })
      const beside = keepsNeighbour ? neighbour : null
      const states = [...marks, null]
      assert.deepEqual(got.pressed, states.map((mark) => [mark, beside]))
      assert.deepEqual(got.undone, [...[null, ...marks].reverse().slice(0, -1).map((mark) => [mark, beside]), [null, neighbour]])
      assert.equal(got.earlier, true)
      assert.deepEqual(got.corners, onCorners ? [circle, null] : [null, null])
    })
  }
})

// Runs in the engine: one press and drag over empty segments, then one that starts on a drawn segment.
function drawThenErase () {
  pu.mode.qa = 'pu_a'
  const at = (x) => pu.conflicts.xy_to_index(x, 2)
  const [first, second, third] = [1, 2, 3].map((x) => `${at(x)},${at(x + 1)}`)
  const drag = (keys, group) => {
    pu.drawing_mode = 100
    for (const key of keys) pu.re_line('line', key, 3, group)
    return { board: [first, second, third].map((k) => pu.pu_a.line[k] ?? null), steps: pu.pu_a.command_undo.__a.length, mode: pu.drawing_mode }
  }
  return [drag([first, first, second]), drag([second, third, first]), drag([third], 5)]
}

describe('a Line drag', () => {
  it('keeps to drawing or erasing as its first segment did, and a grouped segment leaves the drag alone', () => {
    assert.deepEqual(inEngine(loadEngine(), drawThenErase), [
      { board: [3, 3, null], steps: 2, mode: 3 },
      { board: [null, null, null], steps: 4, mode: 0 },
      { board: [null, null, 3], steps: 5, mode: 100 }
    ])
  })
})
