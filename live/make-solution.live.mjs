// The Setter page's drawn layers count the symbols `make_solution` reads (#921); what it collects is checked in
// `test/engine-make-solution.test.mjs`. The drawn-layers plant of `SOLUTION_PLANTS` (`live/plants.mjs`) turns it red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { useBrowser } from './page.mjs'
import { SOLUTION_PLANTS, withPlanted } from './plants.mjs'

const browser = useBrowser()

// A Battleship+ piece past the four that count is not a drawn layer.
const drawnLayers = (plant) => withPlanted(browser(), plant, '', async (page) => {
  await page.evaluate(() => engine.ready)
  assert.deepEqual(await page.evaluate(() => {
    pu.pu_a.symbol[pu.centerlist[0]] = [5, 'battleship_B+', 2]
    return engine.getDrawnLayers()
  }), [])
}, { edit: true })

describe('make_solution', () => {
  it('counts as drawn only the symbols an answer reads', () => drawnLayers(null))

  for (const plant of SOLUTION_PLANTS.filter((plant) => plant.drawn)) {
    it(`fails with ${plant.id} planted`, async () => {
      await assert.rejects(drawnLayers(plant), assert.AssertionError)
    })
  }
})
