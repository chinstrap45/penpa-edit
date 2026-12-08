// `screenshotPixels` (page.mjs): a screenshot's pixels read in Node, addressed in CSS pixels.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { animationsDone, DESK_SIZE, makeNumberSolveLink, openSolvePage, screenshotPixels, useBrowser } from './page.mjs'

const browser = useBrowser()

// desk.css's light theme: `--ui-bar-plain` #2b2f38 and `--ui-desk-plain` #e7e4dc.
const BAR_FILL = [43, 47, 56, 255]
const DESK_GROUND = [231, 228, 220, 255]
// Clear of the bar's and the desk's contents.
const EDGE = 2
// Below the bar, clear of its shadow (`box-shadow: 0 1px 4px`, 5 px deep).
const BELOW_SHADOW = 8

async function openDesk (deviceScaleFactor) {
  const opened = await openSolvePage(browser(), await makeNumberSolveLink(browser()), { contextOptions: { ...DESK_SIZE, deviceScaleFactor } })
  await animationsDone(opened.page)
  const bar = await opened.page.locator('.ui-bar').boundingBox()
  return { ...opened, bar }
}

describe('a screenshot read in Node', () => {
  it('holds the top bar\'s fill in the light theme, at the size of the region shot', async () => {
    const { context, page, bar } = await openDesk(1)
    const shot = await screenshotPixels(page, { clip: bar })
    assert.deepEqual({ width: shot.width, height: shot.height }, { width: bar.width, height: bar.height })
    assert.deepEqual(shot.pixel(EDGE, EDGE), BAR_FILL)
    await context.close()
  })

  it('takes CSS pixels on a page at device scale 2', async () => {
    const { context, page, bar } = await openDesk(2)
    const shot = await screenshotPixels(page)
    assert.deepEqual({ width: shot.width, height: shot.height }, DESK_SIZE.viewport)
    assert.deepEqual(shot.pixel(EDGE, EDGE), BAR_FILL)
    // Read as a device pixel, this point would still be inside the bar.
    assert.deepEqual(shot.pixel(EDGE, bar.height + BELOW_SHADOW), DESK_GROUND)
    await context.close()
  })

  it('refuses a point outside the shot', async () => {
    const { context, page, bar } = await openDesk(1)
    const shot = await screenshotPixels(page, { clip: bar })
    for (const [x, y] of [[bar.width, 0], [0, bar.height], [-1, 0]]) {
      assert.throws(() => shot.pixel(x, y), /outside/, `(${x}, ${y})`)
    }
    await context.close()
  })
})
