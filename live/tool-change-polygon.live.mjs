// A polygon left unfinished does not break the next tool change (#492): its click keeps `drawing` on until a closing click,
// and the Wall tool read that flag with no point behind `last`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newBoardSolveLink, openSolvePage, setTool, useBrowser } from './page.mjs'
import { pointPixel } from './replay.mjs'

const browser = useBrowser()

describe('switching tools in the middle of a polygon', () => {
  it('ends the polygon, so the Wall tool opens without a page error', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    try {
      await setTool(page, { mode: 'special', submode: 'polygon' })
      const corner = await pointPixel(page, await page.evaluate(() => pu.point.findIndex((p) => p.type === 1 && p.use === 1)))
      await page.mouse.click(corner.x, corner.y)
      assert.equal(await page.evaluate(() => pu.drawing), true, 'the polygon click starts a drawing')

      await setTool(page, { mode: 'wall', submode: null })

      assert.deepEqual(await page.evaluate(() => engine.getTool().mode), 'wall')
      assert.equal(await page.evaluate(() => pu.drawing), false)
    } finally {
      await context.close()
    }
  })
})
