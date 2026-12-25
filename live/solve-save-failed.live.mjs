// A solve page whose progress cannot be saved says so in the Setter page's red notice, once per kind of failure, with Dismiss.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { barButton, DIGIT_CELL, MARK_CELL, openNumberBoard, SHADED_CELL, typeDigitInPage, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

// Every write of a solve's progress rejects with a DOMException named `name`, and counts itself.
const failWritesInPage = (name) => {
  window.failedWrites = 0
  localforage.setItem = () => {
    window.failedWrites++
    return Promise.reject(new DOMException('stubbed', name))
  }
}

async function typeAndWaitForWrite (page, cell, digit) {
  const before = await page.evaluate(() => window.failedWrites)
  await page.evaluate(typeDigitInPage, { index: cell, digit })
  await settleTo(() => page.evaluate((n) => window.failedWrites > n, before), true, 'the write was tried')
}

async function open (t, name) {
  const { context, page } = await openNumberBoard(browser())
  t.after(() => context.close())
  await page.evaluate(failWritesInPage, name)
  return page
}

const notice = (page) => page.getByRole('alert').filter({ hasText: 'Your progress is not being saved' })

describe('a failed solve-page autosave', () => {
  it('is told once, and Dismiss clears it for good', async (t) => {
    const page = await open(t, 'QuotaExceededError')
    await typeAndWaitForWrite(page, DIGIT_CELL, '1')
    await notice(page).waitFor()
    assert.equal(await notice(page).locator('span').textContent(),
      'Your progress is not being saved: this browser\'s storage for the page is full. Delete some Unsolved puzzles, or keep the page open until you finish.')
    assert.equal(await page.locator('.ui-form-problem.ui-saved-notice:visible').count(), 1, 'the problem line\'s band, floating')
    await notice(page).getByRole('button', { name: 'Dismiss' }).click()
    await notice(page).waitFor({ state: 'hidden' })
    await typeAndWaitForWrite(page, MARK_CELL, '2')
    assert.equal(await notice(page).isVisible(), false, 'the same kind is not told again')

    await page.evaluate(failWritesInPage, 'InvalidStateError')
    await typeAndWaitForWrite(page, SHADED_CELL, '3')
    await notice(page).waitFor()
    assert.equal(await notice(page).locator('span').textContent(), 'Your progress is not being saved in this browser. Keep the page open until you finish.')
  })

  it('is told when the page was allowed no storage from the start', async (t) => {
    const { context, page } = await openNumberBoard(browser())
    t.after(() => context.close())
    await page.evaluate(() => { PenpaProgress._localStorageAvailable = false })
    await page.evaluate(typeDigitInPage, { index: DIGIT_CELL, digit: '1' })
    await notice(page).waitFor()
  })

  it('is drawn under a refused copy\'s notice, whose Close stays reachable', async (t) => {
    const page = await open(t, 'QuotaExceededError')
    await typeAndWaitForWrite(page, DIGIT_CELL, '1')
    await notice(page).waitFor()
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await barButton(page, 'Copy replay link').click()
    // Playwright's click fails when another element would take it.
    await page.locator('.ui-copy-notice').getByRole('button', { name: 'Close' }).click({ timeout: 5000 })
    await page.locator('.ui-copy-notice').waitFor({ state: 'hidden' })
  })
})
