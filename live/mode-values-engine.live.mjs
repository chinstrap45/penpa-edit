import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'
import { newBoardSolveLink } from './boards.mjs'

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
      return engine.getTool()
    })
    assert.deepEqual(seen, { mode: 'multicolor', submode: null, style: 3 })
  }
}

async function run (t, name) {
  const { context, page } = await openPenpa(browser(), await newBoardSolveLink(browser()), { served: true, solve: true })
  t.after(() => context.close())
  await page.evaluate(() => engine.ready)
  await SCENARIOS[name](page)
}

describe('setTool and colourSelection reach every tool', () => {
  for (const name of Object.keys(SCENARIOS)) {
    it(name, (t) => run(t, name))
  }
})
