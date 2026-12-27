import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

const click = (version) => inEngine(loadEngine(), (version) => {
  pu.mode_set('symbol')
  pu.subsymbolmode('circle_L')
  if (version) Puzzle.chosenVersions.set('circle_L', version)
  const cell = pu.centerlist[12]
  pu.mouse_mode = 'down_left'
  pu.mouse_symbol(0, 0, cell)
  return pu[pu.mode.qa].symbol[cell]?.slice(0, 2) ?? null
}, version)

describe('a Shape click in the engine alone', () => {
  it('places the first version', () => {
    assert.deepEqual(click(0), [1, 'circle_L'])
  })

  it('places the chosen version', () => {
    assert.deepEqual(click(3), [3, 'circle_L'])
  })
})
