// A tool pick on a puzzle whose layout was kept for another puzzle leaves that layout as it is (#494, the review's C1).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { useBrowser, openSolvePage, AKARI_SOLVE, LAYOUT_KEY } from './page.mjs'
import { pickInModeCard } from './replay.mjs'
import { settle } from './settle.mjs'

const browser = useBrowser()
const OTHER = JSON.stringify({ rules: { w: 333, h: 222, hw: 1, hh: 1, placed: 0 }, puzzle: 'another-puzzle' })

describe('a kept layout of another puzzle', () => {
  it('survives a tool pick', async () => {
    const { page, context } = await openSolvePage(browser(), AKARI_SOLVE, {
      setup: (ctx) => ctx.addInitScript(([key, value]) => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
      }, [LAYOUT_KEY, OTHER])
    })
    const read = () => page.evaluate((key) => localStorage.getItem(key), LAYOUT_KEY)
    assert.equal(await read(), OTHER, 'seeded before any action')
    const tools = await page.evaluate(() => engine.listTools())
    const current = await page.evaluate(() => engine.getTool())
    const other = tools.find((t) => t.mode !== current.mode)
    await pickInModeCard(page, other)
    const after = await settle(read, 'never')
    assert.equal(after, OTHER)
    await context.close()
  })
})
