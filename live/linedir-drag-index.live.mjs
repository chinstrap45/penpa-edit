// Line + direction marks (combi/linedir) on index.html, which has no engine bridge, so the tool, undo and the answer check
// are Penpa+'s own calls; the right-drag cases are live/linedir-drag.mjs's. Also: a touch drag still draws a plain line.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'
import { angledLink, expectedStroke, linedirAngledCases, linedirDragCases, marks, squareAnswerLink, STROKE, strokeInPage } from './linedir-drag.mjs'

const browser = useBrowser()

const useLinedir = (page) => page.evaluate(() => { pu.mode_set('combi'); pu.subcombimode('linedir') })

linedirDragCases('index.html', browser, {
  open: (query) => openPenpa(browser(), query),
  useLinedir,
  useLinex: (page) => page.evaluate(() => { pu.mode_set('combi'); pu.subcombimode('linex') }),
  undo: (page) => page.evaluate(() => pu.undo()),
  solved: (page) => page.evaluate(() => pu.sol_flag === 1)
})

linedirAngledCases('index.html', browser, {
  open: (query) => openPenpa(browser(), query),
  offered: (page) => page.evaluate(() => !document.getElementById('li_linedir').classList.contains('is_hidden') && !document.getElementById('combisub_linedir').parentElement.classList.contains('is_hidden')),
  useLinedir,
  undo: (page) => page.evaluate(() => pu.undo())
})

// Touch input's code path: zwegner's change was reverted for breaking mobile (swaroopg92/penpa-edit#184), so a touch drag
// must still draw a plain line. The user agent only makes Penpa+ take its touch path (ondown_key); nothing here checks
// the page at a phone's size.
describe('Line + direction marks under a touch drag on index.html', () => {
  const TOUCH_PATH = {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
    hasTouch: true
  }

  // A touch drag through `cells` (indexes into the centre list, or a function of the page that gives them) on the board at `query`; the page after it.
  // `fromEdge` starts the touch on the edge the first two cells share, in place of the first cell's centre.
  async function touchDrag (t, query, cellsOf, { fromEdge } = {}) {
    const { context, page } = await openPenpa(browser(), query, { contextOptions: TOUCH_PATH })
    t.after(() => context.close())
    await useLinedir(page)
    assert.equal(await page.evaluate(() => window.ondown_key), 'touchstart', 'the page takes its touch path')
    const cdp = await context.newCDPSession(page)
    const points = []
    const cells = typeof cellsOf === 'function' ? (await page.evaluate(cellsOf)).cells : cellsOf
    for (const cell of cells) points.push(await cellPixel(page, cell))
    t.cells = cells
    if (fromEdge) points[0] = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
    const touch = (type, { x, y }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    await touch('touchStart', points[0])
    for (let i = 1; i < points.length; i++) {
      for (let s = 1; s <= 8; s++) {
        const [p, q] = [points[i - 1], points[i]]
        await touch('touchMove', { x: p.x + (q.x - p.x) * s / 8, y: p.y + (q.y - p.y) * s / 8 })
      }
    }
    await touch('touchEnd', points.at(-1))
    return page
  }

  it('draws a plain line, no arrowheads', async (t) => {
    const page = await touchDrag(t, await squareAnswerLink(browser()), STROKE)
    assert.deepEqual(await marks(page), await expectedStroke(page, STROKE))
  })

  it('puts only an × on the edge it starts on', async (t) => {
    const page = await touchDrag(t, await squareAnswerLink(browser()), STROKE, { fromEdge: true })
    const edge = await page.evaluate(([a, b]) => pu.point[pu.centerlist[a]].neighbor.find((e) => pu.point[e].neighbor.includes(pu.centerlist[b])), STROKE)
    assert.deepEqual(await marks(page), { line: { [edge]: 98 }, symbol: {} })
  })

  for (const gridtype of ['hex', 'tri']) {
    it(`draws a plain line, no arrowheads, on a ${gridtype} grid`, async (t) => {
      const page = await touchDrag(t, await angledLink(browser(), gridtype), strokeInPage)
      assert.deepEqual(await marks(page), await expectedStroke(page, t.cells))
    })
  }
})
