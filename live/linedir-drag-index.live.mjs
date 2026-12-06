// Line + direction marks (combi/linedir) on index.html, which has no engine bridge, so the tool, undo and the answer check
// are Penpa+'s own calls; the right-drag cases are live/linedir-drag.mjs's. Also: a touch drag still draws a plain line.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'
import { expectedStroke, linedirDragCases, marks, squareAnswerLink, STROKE } from './linedir-drag.mjs'

const browser = useBrowser()

const useLinedir = (page) => page.evaluate(() => { pu.mode_set('combi'); pu.subcombimode('linedir') })

linedirDragCases('index.html', browser, {
  open: (query) => openPenpa(browser(), query),
  useLinedir,
  undo: (page) => page.evaluate(() => pu.undo()),
  solved: (page) => page.evaluate(() => pu.sol_flag === 1)
})

// Touch input's code path: zwegner's change was reverted for breaking mobile (swaroopg92/penpa-edit#184), so a touch drag
// must still draw a plain line. The user agent only makes Penpa+ take its touch path (ondown_key); nothing here checks
// the page at a phone's size.
describe('Line + direction marks under a touch drag on index.html', () => {
  const TOUCH_PATH = {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
    hasTouch: true
  }

  it('draws a plain line, no arrowheads', async (t) => {
    const { context, page } = await openPenpa(browser(), await squareAnswerLink(browser()), { contextOptions: TOUCH_PATH })
    t.after(() => context.close())
    await useLinedir(page)
    assert.equal(await page.evaluate(() => window.ondown_key), 'touchstart', 'the page takes its touch path')
    const cdp = await context.newCDPSession(page)
    const points = []
    for (const cell of STROKE) points.push(await cellPixel(page, cell))
    const touch = (type, { x, y }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    await touch('touchStart', points[0])
    for (let i = 1; i < points.length; i++) {
      for (let s = 1; s <= 8; s++) {
        const [p, q] = [points[i - 1], points[i]]
        await touch('touchMove', { x: p.x + (q.x - p.x) * s / 8, y: p.y + (q.y - p.y) * s / 8 })
      }
    }
    await touch('touchEnd', points.at(-1))
    assert.deepEqual(await marks(page), await expectedStroke(page, STROKE))
  })
})
