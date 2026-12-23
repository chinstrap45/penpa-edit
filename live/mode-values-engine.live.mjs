// The Engine API calls that pick a mode's sub-mode and style, on solve.html: every tool `listTools` lists is switched
// to, and each of `MODE_PLANTS` (`live/plants.mjs`) with a scenario here turns it red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MODE_PLANTS, plantSetup } from './plants.mjs'
import { newBoardSolveLink, openPenpa, takePageErrors, useBrowser } from './page.mjs'

const browser = useBrowser()

const SCENARIOS = {
  async everyTool (page) {
    const missed = await page.evaluate(() => engine.listTools().flatMap(({ mode, submode, styles }) =>
      (styles.length ? styles.map((s) => s.style) : [null]).flatMap((style) => {
        engine.setTool({ mode, submode, style })
        const got = engine.getTool()
        return got.mode === mode && got.submode === submode && got.style === style ? [] : [{ asked: [mode, submode, style], got }]
      })))
    assert.deepEqual(missed, [])
  },

  async swatch (page) {
    const seen = await page.evaluate(() => {
      engine.setTool({ mode: 'multicolor', submode: null })
      engine.colourSelection(3)
      return { tool: engine.getTool(), pressed: document.getElementById('st_surface3').checked }
    })
    assert.deepEqual(seen, { tool: { mode: 'multicolor', submode: null, style: 3 }, pressed: true })
  }
}

async function run (t, name, plant) {
  const setup = plant && await plantSetup(plant)
  const { context, page } = await openPenpa(browser(), await newBoardSolveLink(browser()), { served: true, solve: true, setup })
  t.after(() => context.close())
  await page.evaluate(() => engine.ready)
  await SCENARIOS[name](page)
}

describe('setTool and colourSelection reach every tool', () => {
  for (const name of Object.keys(SCENARIOS)) {
    it(name, (t) => run(t, name))
  }
})

describe('a planted change to their calls', () => {
  for (const plant of MODE_PLANTS.filter((p) => p.scenario in SCENARIOS)) {
    it(`${plant.id} turns ${plant.scenario} red`, async (t) => {
      await assert.rejects(run(t, plant.scenario, plant), assert.AssertionError)
      takePageErrors()
    })
  }
})
