// Served over one origin so the two pages share storage. Each page keeps its own progress. The timer is not checked: it is a running clock.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { board, DIGIT_CELL, goToIndexPage, makeNumberSolveLink, MARK_CELL, SHADED_CELL, openPenpa, openSolvePage, setTool, shadeInPage, typeDigitInPage, useBrowser, waitForDesk, SITE_NAME } from './page.mjs'
import { readPenpaLink } from './penpa-link.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const PENPA_CELL = 15
const UPSTREAM_PAGE = /^https:\/\/swaroopg92\.github\.io\/penpa-edit\//
const penpaLink = readPenpaLink()

const entered = async (page) => (await board(page)).entered
const open = (page) => page.getByRole('button', { name: 'Penpa+', exact: true })
const backButton = (page) => page.getByRole('button', { name: `Back to ${SITE_NAME}`, exact: true })
const waitForPenpa = (page) => page.waitForFunction(() => typeof pu !== 'undefined' && !document.querySelector('section[aria-label="Board"]'))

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

describe('the Penpa+ button', () => {
  it('opens upstream\'s site with the puzzle, the solver\'s entries and the mark, and the way back keeps the solve page\'s own', async () => {
    const { context, page, made, link } = await openWithEntries()
    await open(page).click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    const data = new URL(page.url()).hash
    assert.equal(penpaLink.param(data, 'ui'), 'penpa', 'the link carries the mark')
    assert.equal(penpaLink.param(data, 'l'), 'solvedup', 'the link is a progress link')
    assert.notEqual(data, link + '&ui=penpa', 'the link holds more than the solve page\'s own, the entries')

    await page.goBack()
    await waitForDesk(page)
    await settleTo(() => entered(page), made, 'the solve page shows what it had')
    await context.close()
  })

  it('asks first when the progress is not being saved, and opens upstream\'s site only on "Open anyway"', async () => {
    const { context, page } = await openWithEntries()
    await page.evaluate(() => engine.setSetting('local_storage', false))
    await open(page).click()
    const dialog = page.getByRole('dialog', { name: 'Progress is not being saved' })
    await dialog.waitFor()
    assert.equal(new URL(page.url()).pathname, '/solve.html', 'the page stays on the solve page')
    await page.getByRole('button', { name: 'Stay here', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).pathname, '/solve.html', 'Stay here stays')

    await open(page).click()
    await page.getByRole('button', { name: 'Open anyway', exact: true }).click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    await context.close()
  })
})

describe(`the Back to ${SITE_NAME} button on index.html`, () => {
  it('opens solve.html with every entry made on index.html, for a puzzle the solve page has no progress of', async () => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openPenpa(browser(), link, { served: true })
    await page.evaluate(typeDigitInPage, { index: PENPA_CELL, digit: '5' })
    const madeThere = await entered(page)
    await backButton(page).click()
    await waitForDesk(page)
    assert.equal(new URL(page.url()).pathname, '/solve.html', 'the page is the solve page')
    assert.equal(new URL(page.url()).hash, link, 'the address is the link, without the Penpa+ button\'s mark (#376)')
    await settleTo(() => entered(page), madeThere, 'the solve page shows what index.html had')
    await context.close()
  })

  it('is on a Clone of a solve, and opens solve.html with its entries', async () => {
    const { context, page } = await openWithEntries()
    await goToIndexPage(page)
    await waitForPenpa(page)
    await page.evaluate(typeDigitInPage, { index: PENPA_CELL, digit: '5' })
    const madeThere = await entered(page)
    // Clone's link, as Penpa+'s Clone button makes it in solve mode; its address is the fork's, so only its `#` is kept.
    const hash = await page.evaluate(() => { const link = pu.maketext_duplicate() + '&l=solvedup'; return link.slice(link.indexOf('#')) })
    assert.equal(new URLSearchParams(hash.slice(1)).get('m'), 'edit', 'a Clone link is in edit mode')
    // A fresh load: from index.html's own `#` link, a `#` change alone would keep the page and its button.
    const cloneLink = new URL('/index.html' + hash, page.url()).href
    await page.goto('about:blank')
    await page.goto(cloneLink)
    await waitForPenpa(page)
    await backButton(page).click()
    await waitForDesk(page)
    await settleTo(() => entered(page), madeThere, 'the solve page shows what the Clone had')
    await context.close()
  })

  it('is not on index.html in edit mode', async () => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    assert.equal(await page.locator('#top_button #savetext').count(), 1, 'Penpa+\'s top row is on the page')
    assert.equal(await backButton(page).count(), 0, 'no Back button')
    await context.close()
  })

  it('names the site in its tooltip, and warns that entries made here may not show there', async () => {
    const { context, page } = await openPenpa(browser(), await makeNumberSolveLink(browser()), { served: true })
    assert.equal(await backButton(page).getAttribute('title'), `Open this puzzle on the ${SITE_NAME} solve page. If you have solved it there before, the solve page shows that solve, not what you entered here. What you entered here stays on this page.`)
    await context.close()
  })

  it('asks first when the progress is not being saved, and opens solve.html only on "Open anyway"', async () => {
    const { context, page } = await openWithEntries()
    await goToIndexPage(page)
    await waitForPenpa(page)
    await page.evaluate(() => { UserSettings.save_current_puzzle = false })
    await backButton(page).click()
    const dialog = page.getByRole('dialog', { name: 'Progress is not being saved' })
    await dialog.waitFor()
    assert.equal((await dialog.textContent()).includes(`so the ${SITE_NAME} solve page would open the puzzle`), true, 'the popup names the site')
    await page.getByRole('button', { name: 'Stay here', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).pathname, '/index.html', 'Stay here stays')

    await backButton(page).click()
    await page.getByRole('button', { name: 'Open anyway', exact: true }).click()
    await waitForDesk(page)
    assert.equal(new URL(page.url()).pathname, '/solve.html', 'Open anyway opens the solve page')
    await context.close()
  })
})
