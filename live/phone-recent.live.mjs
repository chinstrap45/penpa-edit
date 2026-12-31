// The phone page's Recent puzzles, in the menu and on the page with no puzzle. Live, since only a browser keeps the progress behind
// the list, opens another address and lays the rows out.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterChange, answerLeaving, PENPA_ORIGIN, PHONE_HEIGHTS, setTool, shadedCellIndices, shadeInPage, typedDigits, useBrowser } from './page.mjs'
import { boardLinkOf } from './board-coordinates.mjs'
import { assertReads, boardLink, FINGER_PX, key, openMenu, openPhone, phoneLink, pressBack, shade, sheet, sheetCount, tapCell, touchOf, waitForBar } from './phone-page.mjs'
import { refuseWritesInPage } from './setter-page.mjs'
import { settleTo } from './settle.mjs'
import { inFirefoxRun } from './firefox.mjs'
import { inWebKitRun } from './webkit.mjs'
import { titledNumberLink } from './boards.mjs'

/* global engine, keepThumbnailNow, localforage, SolveProgress, SOLVED_INDEX_KEY, UNSOLVED_INDEX_KEY */

const browser = useBrowser()

const RECENT = 'Recent puzzles'
const LONG = 'A title a good deal longer than the row of a phone that it stands in'
const recent = (page) => sheet(page, RECENT)
const rows = (page) => page.locator('.ui-puzzle-open')
// Its opening button alone: the Delete one's name holds the title too.
const rowOf = (page, title) => page.locator('button.ui-puzzle-open', { hasText: title })
const titles = (page) => page.locator('.ui-puzzle-title').allInnerTexts()
const titleNow = (page) => page.evaluate(() => engine.getInfo().title)
const made = (fields) => phoneLink(browser(), { rules: '', ...fields })

async function openRecent (page) {
  await openMenu(page)
  await sheet(page, 'Menu').getByRole('button', { name: RECENT, exact: true }).tap()
  await recent(page).waitFor()
}

async function goToAddress (page, link) {
  await page.goto('about:blank')
  await page.goto(`${PENPA_ORIGIN}/phone.html${link}`)
}

// Another puzzle in the same browser, as a tapped link opens it.
async function goTo (page, link) {
  await goToAddress(page, link)
  await page.evaluate(() => window.phoneReady)
}

const keep = (page) => page.evaluate(async () => {
  await engine.saveProgress()
  await keepThumbnailNow()
})

async function shadeAndKeep (page, row, column) {
  await shade(page)
  await tapCell(page, row, column)
  await settleTo(async () => (await shadedCellIndices(page)).length, 1)
  await keep(page)
}

async function tapAndLoad (page, target) {
  await Promise.all([page.waitForEvent('load'), target.tap()])
  await page.evaluate(() => window.phoneReady)
}

// `First`, 6x6 with a cell shaded, one solved, then `last`, which is left open.
async function openThree (t, last = 'Last') {
  const page = await openPhone(t, browser(), await made({ title: 'First', author: 'A Tester' }))
  await shadeAndKeep(page, 1, 2)
  await goTo(page, await titledNumberLink(browser(), 'Solved one', ''))
  await setTool(page, { mode: 'number', submode: '1' })
  await tapCell(page, 0, 1)
  await key(page, '2').tap()
  await sheet(page, 'Puzzle solved').waitFor()
  await keep(page)
  await goTo(page, await made({ title: last, size: 10, rows: 14 }))
  await shadeAndKeep(page, 3, 3)
  return page
}

describe('Recent puzzles in the menu', () => {
  it('has each puzzle with progress, the newest first, with its size, its time and a mark on a solved one, in room and in both themes', async (t) => {
    const page = await openThree(t, LONG)
    await openRecent(page)
    await settleTo(() => titles(page), [LONG, 'Solved one', 'First'])
    const details = await page.locator('.ui-puzzle-details').allInnerTexts()
    // No line ends inside a part.
    assert.match(details[0], /^Open\u00a0now · 10\u00a0×\u00a014 · \d\d:\d\d\u00a0so\u00a0far$/)
    assert.match(details[1], /^4\u00a0×\u00a04 · Solved\u00a0in\u00a0\d:\d\d$/)
    assert.match(details[2], /^6\u00a0×\u00a06 · \d\d:\d\d\u00a0so\u00a0far$/)
    assert.deepEqual(await page.locator('.ui-puzzle-author').allInnerTexts(), ['A Tester', '', 'A Tester'])
    assert.deepEqual(await rows(page).evaluateAll((nodes) => nodes.map((node) => [node.querySelectorAll('.ui-puzzle-thumb .ph-row-icon').length, node.getAttribute('aria-current')])), [[0, 'true'], [1, null], [0, null]], 'a check on the solved one alone')
    await settleTo(() => page.locator('.ui-puzzle-thumb img').count(), 2, 'a picture of each unsolved board')
    for (const height of PHONE_HEIGHTS) {
      await page.setViewportSize({ width: 412, height })
      await waitForBar(page, height)
      const boxes = await rows(page).evaluateAll((nodes) => nodes.map((node) => { const { left, right, height } = node.getBoundingClientRect(); return { left, right, height, wide: node.scrollWidth > node.clientWidth } }))
      assert.deepEqual(boxes.filter((box) => box.left < 0 || box.right > 412 || box.height < FINGER_PX || box.wide), [], `412x${height}`)
      const pictures = await page.locator('.ui-puzzle-thumb').evaluateAll((nodes) => nodes.filter((node) => node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth).length)
      assert.equal(pictures, 0, 'no picture is larger than its box')
    }
    await assertReads(page, page.locator('.ui-puzzle-title, .ui-puzzle-author:not(:empty), .ui-puzzle-details, .ui-puzzle-time'))
  })

  it('opens a puzzle with its progress, a solved one too, and the open one\'s row goes back to the board', async (t) => {
    const page = await openThree(t)
    await openRecent(page)
    await page.evaluate(() => { window.hasStayed = true })
    await rowOf(page, 'Last').tap()
    await settleTo(() => sheetCount(page), 0)
    assert.deepEqual([await titleNow(page), await page.evaluate(() => window.hasStayed)], ['Last', true], 'the page is not loaded again')
    await openRecent(page)
    await tapAndLoad(page, rowOf(page, 'First'))
    assert.equal(await titleNow(page), 'First')
    assert.deepEqual(await shadedCellIndices(page), [8])
    await openRecent(page)
    await tapAndLoad(page, rowOf(page, 'Solved one'))
    assert.deepEqual([await titleNow(page), await typedDigits(page)], ['Solved one', ['2']])
    // Started again, it is unsolved again, and in the list once.
    await openMenu(page)
    await sheet(page, 'Menu').getByRole('button', { name: 'Restart', exact: true }).tap()
    await sheet(page, 'Restart the puzzle?').getByRole('button', { name: 'Restart puzzle' }).tap()
    await settleTo(() => typedDigits(page), [])
    await keep(page)
    await openRecent(page)
    await settleTo(async () => (await titles(page)).filter((title) => title === 'Solved one').length, 1)
    assert.match(await rowOf(page, 'Solved one').locator('.ui-puzzle-details').innerText(), /\sso\sfar$/)
  })

  it('has a grid with no columns and rows by its type and side, and opens a puzzle at the address it was opened on', async (t) => {
    const hexagon = `?${(await boardLinkOf(browser(), { columns: 4, rows: 4, gridtype: 'hex' })).slice(1)}`
    const page = await openPhone(t, browser(), hexagon)
    await shade(page)
    await page.locator('#canvas').tap()
    await settleTo(async () => (await shadedCellIndices(page)).length, 1)
    await keep(page)
    await goTo(page, await made({ title: 'Last' }))
    await openRecent(page)
    assert.match(await rowOf(page, 'Hexagon').locator('.ui-puzzle-details').innerText(), /^Hexagon,\u00a0side\u00a04 · \d\d:\d\d\u00a0so\u00a0far$/)
    await tapAndLoad(page, rowOf(page, 'Hexagon'))
    assert.equal(await page.evaluate(() => location.search + location.hash), hexagon)
    assert.equal((await shadedCellIndices(page)).length, 1)
  })

  it('keeps the other rows and the focus when a puzzle in it goes or changes', async (t) => {
    const page = await openThree(t)
    await openRecent(page)
    await settleTo(() => titles(page), ['Last', 'Solved one', 'First'])
    await rowOf(page, 'First').focus()
    await page.evaluate(async () => {
      window.rowsBefore = [...document.querySelectorAll('.ui-puzzle-row')]
      await localforage.setItem(SOLVED_INDEX_KEY, [])
      const [last, ...others] = await localforage.getItem(UNSOLVED_INDEX_KEY)
      await localforage.setItem(UNSOLVED_INDEX_KEY, [{ ...last, title: 'Renamed' }, ...others])
      await document.querySelector('ph-recent').read()
    })
    assert.deepEqual(await titles(page), ['Renamed', 'First'])
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.ui-puzzle-row')].map((row) => window.rowsBefore.indexOf(row))), [-1, 2], 'the changed row is new, the other stays')
    assert.equal(await page.evaluate(() => document.activeElement === window.rowsBefore[2].querySelector('button')), true)
  })

  it('asks first when the open puzzle is not being saved', async (t) => {
    const page = await openPhone(t, browser(), await made({ title: 'First' }))
    await shadeAndKeep(page, 1, 2)
    await goTo(page, await made({ title: 'Last' }))
    await page.evaluate(() => engine.setSetting('local_storage', false))
    await openRecent(page)
    await rowOf(page, 'First').tap()
    const question = sheet(page, 'Progress is not being saved')
    await question.getByRole('button', { name: 'Stay here' }).tap()
    await settleTo(() => recent(page).isVisible(), true)
    assert.equal(await titleNow(page), 'Last')
    await rowOf(page, 'First').tap()
    await tapAndLoad(page, question.getByRole('button', { name: 'Open anyway' }))
    assert.equal(await titleNow(page), 'First')
  })

  it('asks once, not in the browser\'s words too, when the last change could not be saved', async (t) => {
    const page = await openPhone(t, browser(), await made({ title: 'First' }))
    await shadeAndKeep(page, 1, 2)
    await goTo(page, await made({ title: 'Last' }))
    const asked = answerLeaving(page, { leave: true })
    await page.evaluate(refuseWritesInPage)
    await page.evaluate(shadeInPage, 3)
    await openRecent(page)
    await rowOf(page, 'First').tap()
    await tapAndLoad(page, sheet(page, 'Progress is not being saved').getByRole('button', { name: 'Open anyway' }))
    assert.equal(await titleNow(page), 'First')
    assert.deepEqual(asked, [])
  })

  it('says what it is for while empty, and says so when the list cannot be read', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }))
    await page.evaluate(() => engine.clearSavedProgress())
    await openRecent(page)
    await recent(page).getByText('Puzzles you start are listed here.').waitFor()
    await pressBack(page)
    await page.evaluate(() => localforage.setItem(UNSOLVED_INDEX_KEY, 'not a list'))
    await sheet(page, 'Menu').getByRole('button', { name: RECENT, exact: true }).tap()
    await recent(page).getByRole('alert').getByText('The recent puzzles could not be read.').waitFor()
    assert.equal(await rows(page).count(), 0)
  })
})

// A finger draws the page up until `isDone`. A wheel does it in WebKit, whose made touches scroll nothing, and in Firefox,
// which has no `touchOf`.
async function scrollDown (page, from, to, isDone) {
  const touch = inWebKitRun() || inFirefoxRun() ? null : await touchOf(page)
  await page.mouse.move(from.x, from.y)
  for (let tries = 0; tries < 10 && !await isDone(); tries++) {
    if (!touch) {
      await page.mouse.wheel(0, from.y - to.y)
    } else {
      await touch('touchStart', from)
      for (let part = 1; part <= 8; part++) await touch('touchMove', { x: from.x, y: from.y + (to.y - from.y) * part / 8 })
      await touch('touchEnd')
    }
    await afterChange(page)
  }
  await settleTo(isDone, true, 'the last row is over the bar')
}

describe('deleting a recent puzzle', () => {
  const remove = (page, title) => page.getByRole('button', { name: `Delete ${title}`, exact: true })
  const undo = (page, title) => page.getByRole('button', { name: `Undo delete of ${title}` })
  const listed = (page) => page.evaluate(async () => (await engine.unsolvedPuzzles.recent()).map(({ title }) => title))

  it('takes it, and its progress, and puts both back with Undo, a solved one too; the open one has no Delete', async (t) => {
    const page = await openThree(t)
    await openRecent(page)
    await settleTo(() => titles(page), ['Last', 'Solved one', 'First'])
    assert.equal(await remove(page, 'Last').count(), 0)
    for (const title of ['First', 'Solved one']) {
      const { height, width } = await remove(page, title).boundingBox()
      assert.ok(Math.min(height, width) >= FINGER_PX, `${width}x${height}`)
      await remove(page, title).tap()
      await settleTo(async () => (await titles(page)).includes(title), false)
      await recent(page).getByText(`Deleted “${title}”.`).waitFor()
      assert.equal((await listed(page)).includes(title), false)
      await undo(page, title).tap()
      await settleTo(() => titles(page), ['Last', 'Solved one', 'First'])
    }
    await tapAndLoad(page, rowOf(page, 'First'))
    assert.deepEqual(await shadedCellIndices(page), [8])
  })

  it('leaves no entry of a solved puzzle behind', async (t) => {
    const page = await openThree(t)
    await openRecent(page)
    await remove(page, 'Solved one').tap()
    await settleTo(async () => (await titles(page)).includes('Solved one'), false)
    assert.deepEqual(await page.evaluate(async () => (await localforage.getItem(SOLVED_INDEX_KEY)).map(({ title }) => title)), [])
  })

  it('leaves Undo on the page with no puzzle when the last one goes', async (t) => {
    const page = await openPhone(t, browser(), await made({ title: 'First' }))
    await shadeAndKeep(page, 1, 2)
    await page.evaluate(() => localStorage.removeItem(window.solvePage.LAST_PUZZLE_KEY))
    await goToAddress(page, '')
    await page.locator('.ph-recent[data-listed]').waitFor({ state: 'attached' })
    await remove(page, 'First').tap()
    await settleTo(() => rows(page).count(), 0)
    await undo(page, 'First').tap()
    await settleTo(() => titles(page), ['First'])
  })

  it('says so when it cannot be deleted', async (t) => {
    const page = await openThree(t)
    await openRecent(page)
    await settleTo(() => titles(page), ['Last', 'Solved one', 'First'])
    await page.evaluate(() => { localforage.setItem = () => Promise.reject(new Error('stubbed')) })
    await remove(page, 'First').tap()
    await recent(page).getByRole('alert').getByText('Could not delete “First”.').waitFor()
    assert.deepEqual(await titles(page), ['Last', 'Solved one', 'First'])
  })
})

describe('Recent puzzles with no puzzle open', () => {
  it('are under the box for a link, scroll to the last and open, and are not there while there are none', async (t) => {
    const page = await openPhone(t, browser(), await made({ title: 'First' }))
    const openBare = async () => {
      await page.evaluate(() => localStorage.removeItem(window.solvePage.LAST_PUZZLE_KEY))
      await goToAddress(page, '')
      await page.getByRole('heading', { name: 'No puzzle here yet' }).waitFor()
    }
    const listed = page.getByRole('region', { name: RECENT })
    await page.evaluate(() => engine.clearSavedProgress())
    await openBare()
    await page.locator('.ph-recent[data-listed]').waitFor({ state: 'attached' })
    assert.equal(await listed.isVisible(), false)

    await goTo(page, await made({ title: 'First' }))
    await shadeAndKeep(page, 1, 2)
    // Rows enough to leave the screen, the real one last.
    await page.evaluate(async (long) => {
      const [first] = await localforage.getItem(UNSOLVED_INDEX_KEY)
      const progress = await localforage.getItem(SolveProgress.key(first.hash))
      const others = Array.from({ length: 14 }, (_, i) => ({ ...first, hash: `penpa_made_up_${i}`, title: `${long} ${i}`, changed: first.changed + 100 - i }))
      for (const { hash } of others) await localforage.setItem(SolveProgress.key(hash), progress)
      await localforage.setItem(UNSOLVED_INDEX_KEY, [...others, first])
    }, LONG)
    await openBare()
    await settleTo(() => rows(page).count(), 15)
    assert.equal(await page.getByRole('textbox', { name: 'Puzzle link' }).isVisible(), true)
    await assertReads(page, listed.locator('.ph-sheet-heading, .ui-puzzle-row:first-child :is(.ui-puzzle-title, .ui-puzzle-author, .ui-puzzle-details, .ui-puzzle-time)'))
    for (const height of PHONE_HEIGHTS) {
      await page.setViewportSize({ width: 412, height })
      await afterChange(page)
      const wide = await page.locator('.ph-board, .ph-board *').evaluateAll((nodes) => nodes.filter((node) => node.getBoundingClientRect().right > 412).map((node) => node.className))
      assert.deepEqual(wide, [], `412x${height}: nothing is wider than the page`)
      assert.deepEqual(await rows(page).evaluateAll((nodes, least) => nodes.filter((node) => node.getBoundingClientRect().height < least).length, FINGER_PX), 0, `412x${height}`)
    }
    const last = rowOf(page, 'First')
    // With no puzzle there is no bar: the list runs to the screen's end.
    const foot = page.viewportSize().height
    const end = async () => { const { y, height } = await last.boundingBox(); return y + height }
    const listEnd = await end()
    assert.ok(listEnd > foot, `the list is longer than the page: it ends at ${listEnd}, the screen at ${foot}`)
    await scrollDown(page, { x: 200, y: foot - 40 }, { x: 200, y: 60 }, async () => await end() <= foot)
    await tapAndLoad(page, last)
    assert.deepEqual([await titleNow(page), await shadedCellIndices(page)], ['First', [8]])
  })
})
