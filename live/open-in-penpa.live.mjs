import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { answerLeaving, board, UPSTREAM_PAGE, PENPA_MARK, makeNumberSolveLink, openSolvePage, setTool, shadeInPage, useBrowser, waitForDesk, chooseAction } from './page.mjs'
import { readPenpaLink } from './penpa-link.mjs'
import { clickCell } from './replay.mjs'
import { refuseWritesInPage } from './setter-page.mjs'
import { settleTo } from './settle.mjs'
import { DIGIT_CELL, MARK_CELL, SHADED_CELL } from './boards.mjs'

const browser = useBrowser()

const penpaLink = readPenpaLink()

const entered = async (page) => (await board(page)).entered
const open = (page) => chooseAction(page, 'Open in Penpa+')

async function openWithEntries () {
  const link = await makeNumberSolveLink(browser())
  const opened = await openSolvePage(browser(), link, { served: true })
  const { page } = opened
  await setTool(page, { mode: 'number', submode: '1' })
  await clickCell(page, DIGIT_CELL)
  await page.keyboard.press('7')
  await setTool(page, { mode: 'sudoku', submode: '2' })
  await clickCell(page, MARK_CELL)
  await page.keyboard.press('3')
  await page.evaluate(shadeInPage, SHADED_CELL)
  const made = await entered(page)
  assert.equal(Object.keys(made.number).length, 1, 'a digit is on the solve page')
  assert.equal(Object.keys(made.numberS).length, 1, 'a corner mark is on the solve page')
  assert.equal(Object.keys(made.surface).length, 1, 'a cell is shaded on the solve page')
  return { ...opened, made, link }
}

describe('the Penpa+ action', () => {
  it('opens upstream\'s site with the puzzle, the solver\'s entries and the mark, and the way back keeps the solve page\'s own', async () => {
    const { context, page, made } = await openWithEntries()
    await open(page)
    // Back needs the new page attached: pressed at the commit, while Chromium is still swapping pages, `goBack` can fail with "Not attached to an active page".
    await page.waitForURL(UPSTREAM_PAGE)
    const data = new URL(page.url()).hash
    assert.equal(data.endsWith(`&${PENPA_MARK}`), true, 'the link carries the mark')
    assert.equal(penpaLink.param(data, 'l'), 'solvedup', 'the link is a progress link')

    await page.goBack()
    await waitForDesk(page)
    await settleTo(() => entered(page), made, 'the solve page shows what it had')
    await context.close()
  })

  it('asks first when the progress is not being saved, and opens upstream\'s site only on "Open anyway"', async () => {
    const { context, page } = await openWithEntries()
    await page.evaluate(() => engine.setSetting('local_storage', false))
    await open(page)
    const dialog = page.getByRole('dialog', { name: 'Progress is not being saved' })
    await dialog.waitFor()
    assert.match(await page.locator('wa-dialog[label="Progress is not being saved"]').textContent(), /is not kept on this page\. Open anyway takes it with you to Penpa\+\./)
    assert.equal(new URL(page.url()).pathname, '/solve.html', 'the page stays on the solve page')
    await page.getByRole('button', { name: 'Stay here', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).pathname, '/solve.html', 'Stay here stays')

    await open(page)
    await page.getByRole('button', { name: 'Open anyway', exact: true }).click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    await context.close()
  })

  it('asks the same question when the save fails because the storage is full', async (t) => {
    const { context, page } = await openWithEntries()
    t.after(() => context.close())
    await page.evaluate(refuseWritesInPage)
    await open(page)
    await page.getByRole('dialog', { name: 'Progress is not being saved' }).waitFor()
    await page.getByRole('button', { name: 'Open anyway', exact: true }).click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
  })

  it('asks once, not in the browser\'s words too, when the page is allowed no storage', async (t) => {
    const { context, page } = await openWithEntries()
    t.after(() => context.close())
    const asked = answerLeaving(page, { leave: true })
    await page.evaluate(() => { PenpaProgress._localStorageAvailable = false })
    await page.evaluate(shadeInPage, SHADED_CELL + 1)
    await open(page)
    await page.getByRole('button', { name: 'Open anyway', exact: true }).click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    assert.deepEqual(asked, [])
  })
})
