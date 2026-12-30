// The page is served over one origin so the engine page and solve.html share the progress store.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { board, makeNumberSolveLink, openPenpa, shadeInPage, typeDigitInPage, useBrowser, waitForDesk } from './page.mjs'
import { duplicateLinkInPage } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { DIGIT_CELL, SHADED_CELL } from './boards.mjs'

const browser = useBrowser()

describe('the progress Penpa+\'s own entry keeps', () => {
  it('writes each edit, undo and redo to the progress store without the page being left', async () => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openPenpa(browser(), link, { served: true })
    // The duplicate link holds the timer's reading, so a running clock would make the stored text differ from the board's text.
    await page.evaluate(() => sw_timer.pause())
    const stored = () => page.evaluate(async () => (await localforage.getItem(PenpaProgress.getHash(pu.url))) ?? '')
    const expectStored = async (message) => {
      const want = await page.evaluate(duplicateLinkInPage)
      await settleTo(stored, want, message)
    }
    await page.evaluate(typeDigitInPage, { index: DIGIT_CELL, digit: '7' })
    await expectStored('the digit reached the store')
    await page.evaluate(shadeInPage, SHADED_CELL)
    await expectStored('the shading reached the store')
    await page.evaluate(() => pu.undo())
    await expectStored('the undo reached the store')
    await page.evaluate(() => pu.redo())
    await expectStored('the redo reached the store')
    await context.close()
  })

  it('shows an edit on solve.html when the page is left straight after it', async () => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openPenpa(browser(), link, { served: true })
    // Penpa+'s own save as the page unloads usually finishes first, so it is switched off: only the autosave can have stored the edit.
    await page.evaluate(() => { PenpaProgress.save = async () => {} })
    await page.evaluate(typeDigitInPage, { index: DIGIT_CELL, digit: '7' })
    await page.evaluate(shadeInPage, SHADED_CELL)
    const { number, surface } = (await board(page)).entered
    assert.equal(Object.keys(number).length, 1, 'a digit is on the engine page')
    assert.equal(Object.keys(surface).length, 1, 'a cell is shaded on the engine page')

    await page.goto(new URL(`/solve.html${link}`, page.url()).href)
    await waitForDesk(page)
    const shown = async () => {
      const { number: shownNumber, surface: shownSurface } = (await board(page)).entered
      return { number: shownNumber, surface: shownSurface }
    }
    await settleTo(shown, { number, surface }, 'solve.html shows what the engine page had')
    await context.close()
  })
})
