// Spec #723's closing check: one setter's whole path through the Setter page, end to end. An edit link opened on index.html and on
// solve.html lands on edit.html; givens go on the Problem layer and the answer on the Solution layer; the Answer check card ticks the drawn
// layer; Share's Test solve opens solve.html with the answer check, unsolved until the answer is entered; edit.html with no link brings the
// puzzle back, and Saved puzzles lists it by its title.
// Blind to: phones and tablets; a real desktop browser (this is headless Chromium over file://); the redirect userscript; and the
// links opening on upstream's site. The spec's other stories are each held by their slice's own edit-*.live.mjs file.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { barButton, openPenpa, linkFromNewBoard, setTool, toggleInCardsMenu, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { newBoardInPage } from './edit-share.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'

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

describe('spec #723: a setter sets, shares, test-solves and gets back a puzzle on edit.html', () => {
  let opened
  let page
  let link
  let docs
  before(async () => {
    link = await linkFromNewBoard(browser(), newBoardInPage)
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    docs = page.url().slice(0, page.url().lastIndexOf('/') + 1)
  })
  after(async () => { await opened?.context.close() })

  // `page.goto` to a link that differs only in its `#` would not reload, so the page leaves first.
  async function open (address) {
    await page.goto('about:blank')
    await page.goto(address)
    await page.waitForURL(/edit\.html/)
    await waitForDesk(page)
  }

  for (const start of ['index.html', 'solve.html']) {
    it(`opens the edit link on edit.html from ${start}`, async () => {
      await open(docs + start + link)
      assert.equal(pageName(page), 'edit.html')
      assert.deepEqual(await page.evaluate(() => [pu.nx, pu.ny]), [4, 4])
    })
  }

  it('takes a given on the Problem layer and the answer on the Solution layer', async () => {
    await page.getByRole('radio', { name: 'Problem', exact: true }).click()
    await typeDigit(page, GIVEN_CELL, '5')
    await page.getByRole('radio', { name: 'Solution', exact: true }).click()
    await typeDigit(page, ANSWER_CELL, '2')
    await settleTo(() => page.evaluate(() => engine.getDrawnLayers()), ['number'])
    await page.getByRole('radio', { name: 'Problem', exact: true }).click()
  })

  it('ticks the drawn layer in the Answer check card', async () => {
    await toggleInCardsMenu(page, 'Answer check')
    await settleTo(() => page.evaluate(() => engine.getAnswerCheck().ticked.slice()), ['sol_number'])
  })

  it('test-solves from Share on solve.html, unsolved until the answer is entered', async () => {
    await barButton(page, 'Share').click()
    await shareDialog(page).locator('wa-input[label="Title"] input').fill(TITLE)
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
    await page.goto('about:blank')
    await page.goto(docs + 'edit.html')
    await waitForDesk(page)
    assert.equal(await page.evaluate(() => engine.getInfo().title), TITLE)
    await barButton(page, 'Saved puzzles').click()
    await settleTo(() => page.locator('.ui-saved-row').first().textContent().then((text) => text.includes(TITLE)), true)
  })
})
