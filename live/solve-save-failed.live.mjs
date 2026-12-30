// A solve page whose progress cannot be saved says so in the Setter page's red notice, once per kind of failure, with Dismiss.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LAPTOP, placeUnderHeader, typeDigitInPage, useBrowser, chooseAction } from './page.mjs'
import { settleTo } from './settle.mjs'
import { DIGIT_CELL, MARK_CELL, SHADED_CELL, openNumberBoard } from './boards.mjs'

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

async function open (t, name, options) {
  const { context, page } = await openNumberBoard(browser(), options)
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

  const refuseCopy = async (page) => {
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await chooseAction(page, 'Copy replay link')
    await page.locator('.ui-copy-notice').waitFor()
  }

  it('sits just under the header, centred, when it is the only notice', async (t) => {
    const page = await open(t, 'QuotaExceededError', { contextOptions: { viewport: LAPTOP } })
    await typeAndWaitForWrite(page, DIGIT_CELL, '1')
    await notice(page).waitFor()
    assert.deepEqual(await placeUnderHeader(page.locator('.ui-saved-notice')), { gap: 0, offCentre: 0 })
    await notice(page).getByRole('button', { name: 'Dismiss' }).click()
    await refuseCopy(page)
    assert.deepEqual(await placeUnderHeader(page.locator('.ui-copy-notice')), { gap: 4, offCentre: 0 })
  })

  it('is stacked with a refused copy\'s notice, each whole and its button reachable', async (t) => {
    const page = await open(t, 'QuotaExceededError', { contextOptions: { viewport: LAPTOP } })
    await typeAndWaitForWrite(page, DIGIT_CELL, '1')
    await notice(page).waitFor()
    await refuseCopy(page)
    const saved = await page.locator('.ui-saved-notice').boundingBox()
    const copy = await page.locator('.ui-copy-notice').boundingBox()
    assert.ok(saved.y + saved.height <= copy.y, `the save warning (${saved.y} + ${saved.height}) ends above the copy notice (${copy.y})`)
    const beside = { x: copy.x - 10, y: copy.y + copy.height / 2 }
    assert.ok(saved.x < beside.x, 'the point is under the wider notice\'s span')
    assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('.ui-notices'), beside), null,
      'the page beside the narrower notice takes its own clicks')
    // Playwright's click fails when another element would take it.
    await notice(page).getByRole('button', { name: 'Dismiss' }).click({ timeout: 5000 })
    await notice(page).waitFor({ state: 'hidden' })
    await page.locator('.ui-copy-notice').getByRole('button', { name: 'Close' }).click({ timeout: 5000 })
    await page.locator('.ui-copy-notice').waitFor({ state: 'hidden' })
  })
})
