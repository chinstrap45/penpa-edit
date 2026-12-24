// What the live harness saves every live file: `boardLinkOf` builds each distinct board once, and `openSolvePage` of a
// served page shows no first-visit welcome to wait out. A live file that lost either would still pass, only slower.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardLinkOf } from '../live/board-coordinates.mjs'
import { openSolvePage, useBrowser } from '../live/page.mjs'

const browser = useBrowser()

describe('the live harness', () => {
  it('builds each distinct board link once per file', async () => {
    let pages = 0
    const counting = { newContext: (...args) => { pages += 1; return browser().newContext(...args) } }
    const six = await boardLinkOf(counting, { columns: 6, rows: 6 })
    assert.equal(await boardLinkOf(counting, { columns: 6, rows: 6 }), six)
    assert.equal(pages, 1, 'the same board again loads no page')
    assert.notEqual(await boardLinkOf(counting, { columns: 7, rows: 6 }), six)
    assert.equal(pages, 2)
  })

  it('opens a served solve page with the welcome already seen, unless the welcome is asked for', async () => {
    const link = await boardLinkOf(browser(), { columns: 6, rows: 6 })
    const shown = async (options) => {
      const setup = (context) => context.addInitScript(() => {
        new window.MutationObserver(() => { if (document.querySelector('.ui-welcome')) window.welcomeShown = true })
          .observe(document, { childList: true, subtree: true })
      })
      const { context, page } = await openSolvePage(browser(), link, { served: true, setup, ...options })
      const welcomed = await page.evaluate(() => window.welcomeShown === true)
      await context.close()
      return welcomed
    }
    assert.equal(await shown(), false)
    assert.equal(await shown({ welcome: true }), true)
  })
})
