// A press of the Composite shade-and-dot tool on a cell shaded in another colour.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine: clicks or drags from a cell shaded 4 to an empty one, with a drawing mode left from an earlier stroke.
const pressOtherColour = (left) => inEngine(loadEngine(), (left) => {
  pu.mode.qa = 'pu_a'
  pu.mode_set('combi')
  pu.subcombimode('blpo')
  const [shaded, beside] = [pu.centerlist[12], pu.centerlist[13]]
  pu.set_surface(shaded, 4)
  pu.drawing_mode = left
  pu.mouse_mode = 'down_left'
  pu.mouse_combi(0, 0, shaded)
  pu.mouse_mode = 'move'
  pu.mouse_combi(0, 0, beside)
  return [shaded, beside].map((cell) => [pu.pu_a.surface[cell] ?? null, pu.pu_a.symbol[cell] ?? null])
}, left)

describe('the shade-and-dot tool on a cell shaded in another colour', () => {
  for (const left of [0, 1, 2]) {
    it(`leaves the cell and the drag that follows alone, after drawing mode ${left}`, () => {
      assert.deepEqual(pressOtherColour(left), [[4, null], [null, null]])
    })
  }
})

describe('the shade-and-dot tool', () => {
  it('steps a cell through shaded, dot and empty', () => {
    const got = inEngine(loadEngine(), () => {
      pu.mode.qa = 'pu_a'
      pu.mode_set('combi')
      pu.subcombimode('blpo')
      const cell = pu.centerlist[12]
      return [1, 2, 3].map(() => {
        pu.mouse_mode = 'down_left'
        pu.mouse_combi(0, 0, cell)
        return [pu.pu_a.surface[cell] ?? null, pu.pu_a.symbol[cell]?.slice(0, 2) ?? null]
      })
    })
    assert.deepEqual(got, [[1, null], [null, [8, 'ox_B']], [null, null]])
  })
})
