// The Setter page's drawn layers count the symbols `make_solution` reads (#921); what it collects is checked in
// `test/engine-make-solution.test.mjs`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { useBrowser, withPage } from './page.mjs'

const browser = useBrowser()

// A Battleship+ piece past the four that count is not a drawn layer.
const drawnLayers = () => withPage(browser(), '', async (page) => {
  await page.evaluate(() => engine.ready)
  assert.deepEqual(await page.evaluate(() => {
    pu.pu_a.symbol[pu.centerlist[0]] = [5, 'battleship_B+', 2]
    return engine.getDrawnLayers()
  }), [])
}, { served: true, edit: true })

describe('make_solution', () => {
  it('counts as drawn only the symbols an answer reads', drawnLayers)
})
