// One setter's whole path through the Setter page, end to end (spec #723's closing check). An edit link opened on index.html and on
// solve.html lands on edit.html; givens go on the Problem layer and the answer on the Solution layer; the Answer check card, on the desk,
// ticks the drawn layer; Share's Test solve opens solve.html with the answer check, unsolved until the answer is entered; edit.html with no link brings the
// puzzle back, and Saved puzzles lists it by its title.
// Blind to: phones and tablets; a real desktop browser (this is headless Chromium over file://); the redirect userscript; and the
// links opening on upstream's site. The spec's other stories are each held by their slice's own edit-*.live.mjs file.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { barButton, openPenpa, setTool, useBrowser, waitForDesk, waInput, DESK_SIZE, chooseSetterItem } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'
import { editLinkOfNewBoard, numbersByLayerInPage, reopen, shadingInPage } from './setter-page.mjs'

const browser = useBrowser()

const GIVEN_CELL = 7
const ANSWER_CELL = 8
const TITLE = 'Closing check'

const pageName = (page) => new URL(page.url()).pathname.split('/').pop()
const shareDialog = (page) => page.locator('wa-dialog.ui-share')

async function typeDigit (page, cell, digit) {
  await setTool(page, { mode: 'number', submode: '1' })
  await clickCell(page, cell)
  await page.keyboard.press(digit)
}

describe('a setter sets, shares, test-solves and gets back a puzzle on edit.html', () => {
  let opened
  let page
  let link
  let docs
  before(async () => {
    link = await editLinkOfNewBoard(browser(), { columns: 4 })
    opened = await openPenpa(browser(), link, { edit: true, served: true, forward: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    docs = page.url().slice(0, page.url().lastIndexOf('/') + 1)
  })
  after(async () => { await opened?.context.close() })

  for (const start of ['index.html', 'solve.html']) {
    it(`opens the edit link on edit.html from ${start}`, async () => {
      await reopen(page, docs + start + link)
      assert.equal(pageName(page), 'edit.html')
      const { nx, ny } = await page.evaluate(shadingInPage)
      assert.deepEqual([nx, ny], [4, 4])
    })
  }

  it('takes a given on the Problem layer and the answer on the Solution layer', async () => {
    await page.getByRole('radio', { name: 'Problem', exact: true }).click()
    await typeDigit(page, GIVEN_CELL, '5')
    await page.getByRole('radio', { name: 'Solution', exact: true }).click()
    await typeDigit(page, ANSWER_CELL, '2')
    await settleTo(() => page.evaluate(numbersByLayerInPage), { problem: [[GIVEN_CELL, '5']], solution: [[ANSWER_CELL, '2']] })
    await page.getByRole('radio', { name: 'Problem', exact: true }).click()
  })

  it('ticks the drawn layer in the Answer check card on the desk', async () => {
    assert.equal(await page.getByRole('region', { name: 'Answer check' }).isVisible(), true)
    await settleTo(() => page.evaluate(() => engine.getAnswerCheck().ticked.slice()), ['sol_number'])
  })

  it('test-solves from Share on solve.html, unsolved until the answer is entered', async () => {
    await barButton(page, 'Share').click()
    await waInput(shareDialog(page), 'Title').fill(TITLE)
    const tab = opened.context.waitForEvent('page')
    await shareDialog(page).getByRole('button', { name: 'Test solve' }).click()
    const solve = await tab
    await solve.waitForFunction(() => typeof pu !== 'undefined')
    assert.equal(pageName(solve), 'solve.html')
    await waitForDesk(solve)
    assert.equal(await solve.evaluate(() => engine.getInfo().title), TITLE)
    assert.equal(await settle(() => solve.evaluate(() => engine.getState().solved), false), false, 'not solved before the answer')
    await typeDigit(solve, ANSWER_CELL, '2')
    assert.equal(await settle(() => solve.evaluate(() => engine.getState().solved), true), true, 'solved by the answer')
    await solve.close()
    await page.keyboard.press('Escape')
  })

  it('brings the puzzle back on edit.html with no link, listed by its title in Saved puzzles', async () => {
    await reopen(page, docs + 'edit.html')
    assert.equal(await page.evaluate(() => engine.getInfo().title), TITLE)
    await chooseSetterItem(page, 'Saved puzzles')
    await settleTo(() => page.locator('.ui-puzzle-row').first().textContent().then((text) => text.includes(TITLE)), true)
  })
})
