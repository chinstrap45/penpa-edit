// The Composite shade-and-dot tool's presses.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine. The cell beside the pressed one is shaded 3, which each of drawing modes 0, 1 and 2 would change.
function press ({ surface, button, left, times, drag }) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('combi')
  pu.subcombimode('blpo')
  const [cell, beside] = [pu.centerlist[12], pu.centerlist[13]]
  if (surface) pu.set_surface(cell, surface)
  pu.set_surface(beside, 3)
  if (left !== undefined) pu.drawing_mode = left
  const read = (at) => [pu.pu_a.surface[at] ?? null, pu.pu_a.symbol[at]?.slice(0, 2) ?? null]
  const pressed = Array.from({ length: times }, () => {
    pu.mouse_mode = button
    pu.mouse_combi(0, 0, cell)
    return read(cell)
  })
  if (drag) {
    pu.mouse_mode = 'move'
    pu.mouse_combi(0, 0, beside)
  }
  return { pressed, beside: read(beside) }
}

describe('the shade-and-dot tool on a cell shaded in another colour', () => {
  for (const button of ['down_left', 'down_right']) {
    for (const left of [0, 1, 2]) {
      it(`leaves the cell and the drag alone on ${button}, after drawing mode ${left}`, () => {
        const got = inEngine(loadEngine(), press, { surface: 4, button, left, times: 1, drag: true })
        assert.deepEqual(got, { pressed: [[4, null]], beside: [3, null] })
      })
    }
  }
})

describe('the shade-and-dot tool', () => {
  it('steps a cell through shaded, dot and empty', () => {
    const got = inEngine(loadEngine(), press, { button: 'down_left', times: 3 })
    assert.deepEqual(got.pressed, [[1, null], [null, [8, 'ox_B']], [null, null]])
  })
})
