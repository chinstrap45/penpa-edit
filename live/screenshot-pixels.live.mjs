import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { animationsDone, DESK_SIZE, makeNumberSolveLink, openSolvePage, screenshotPixels, useBrowser } from './page.mjs'

const browser = useBrowser()

// desk.css's light theme: `--ui-bar-plain` #2b2f38 and `--ui-desk-plain` #e7e4dc.
const BAR_FILL = [43, 47, 56, 255]
const DESK_GROUND = [231, 228, 220, 255]
// Into the corner from its middle left, clear of its round ends and its buttons, and as far over it.
const EDGE = 2

async function openDesk (deviceScaleFactor) {
  const opened = await openSolvePage(browser(), await makeNumberSolveLink(browser()), { contextOptions: { ...DESK_SIZE, deviceScaleFactor } })
  await animationsDone(opened.page)
  const bar = await opened.page.locator('.ui-corner-right').boundingBox()
  return { ...opened, bar }
}

describe('a screenshot read in Node', () => {
  it('holds the corner\'s fill in the light theme, at the size of the region shot', async () => {
    const { context, page, bar } = await openDesk(1)
    const shot = await screenshotPixels(page, { clip: bar })
    assert.deepEqual({ width: shot.width, height: shot.height }, { width: bar.width, height: bar.height })
    assert.deepEqual(shot.pixel(EDGE, Math.round(bar.height / 2)), BAR_FILL)
    await context.close()
  })

  it('takes CSS pixels on a page at device scale 2', async () => {
    const { context, page, bar } = await openDesk(2)
    const shot = await screenshotPixels(page)
    assert.deepEqual({ width: shot.width, height: shot.height }, DESK_SIZE.viewport)
    const middle = Math.round(bar.y + bar.height / 2)
    assert.deepEqual(shot.pixel(Math.round(bar.x) + EDGE, middle), BAR_FILL)
    assert.deepEqual(shot.pixel(Math.round(bar.x) - EDGE, middle), DESK_GROUND)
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
