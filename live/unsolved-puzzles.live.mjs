// The Paste page's Unsolved puzzles (#611): each solve progress save also keeps an index entry, and `solve.html` with no puzzle lists the
// puzzles this browser holds progress for and has not seen solved, newest first, to open with a click. Driven through the page's own controls.
/* global SolveProgress, UNSOLVED_INDEX_KEY, UNSOLVED_LIMIT, solvedMarkKey -- progress_autosave.js defines them in the page */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ANSWER_CELL, board, DIGIT_CELL, GIVEN_CELL, loadLink, openPastePage, openPenpa, openSolvePage, setTool, typedDigits, useBrowser, waitForDesk, withPage } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const TITLE = 'Number walk'
const AUTHOR = 'Test Setter'

// A solve link of the number board with a title and an author.
const titledLink = (title, author) => withPage(browser(), '', (page) => page.evaluate(({ given, answer, title, author }) => {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  pu.pu_q.number[pu.centerlist[given]] = [1, 1, '1']
  pu.pu_a.number[pu.centerlist[answer]] = [2, 2, '1']
  document.getElementById('saveinfotitle').value = title
  document.getElementById('saveinfoauthor').value = author
  const url = pu.maketext_solve_solution()
  return url.slice(url.indexOf('#'))
}, { given: GIVEN_CELL, answer: ANSWER_CELL, title, author }))

const saveNow = (page) => settleTo(() => page.evaluate(() => engine.saveProgress()), true)

async function openTitled (t, title = TITLE, author = AUTHOR) {
  const opened = await openSolvePage(browser(), await titledLink(title, author))
  t.after(() => opened.context.close())
  await setTool(opened.page, { mode: 'number', submode: '1' })
  return opened.page
}

async function typeDigit (page, cell, digit) {
  await clickCell(page, cell)
  await page.keyboard.press(digit)
  await settleTo(async () => (await typedDigits(page)).includes(digit), true, 'the digit is on the board')
}

// The Paste page's list has finished its first read: what is not listed by now is not coming.
const listRead = (page) => page.locator('.ui-unsolved[data-listed]').waitFor({ state: 'attached' })

// The same page with no puzzle in its link: the Paste page.
async function toPastePage (page) {
  await page.goto(page.url().split('#')[0])
  await page.getByRole('textbox', { name: 'Penpa+ link' }).waitFor()
  await listRead(page)
}

const rows = (page) => page.locator('.ui-unsolved-row')
const unsolvedHeading = (page) => page.getByRole('heading', { name: 'Unsolved puzzles' })
const rowNames = (page) => rows(page).locator('.ui-saved-title').allTextContents()
const index = (page) => page.evaluate(() => localforage.getItem(UNSOLVED_INDEX_KEY))
const progressKeys = (page) => page.evaluate(() => localforage.keys().then((keys) => keys.filter((key) => key.startsWith(SolveProgress.key('')))))
const deleteFirst = (page) => rows(page).first().getByRole('button', { name: /^Delete/ }).click()

describe('the Unsolved puzzles list on the Paste page', () => {
  it('shows a puzzle that was opened and changed, with its title, author, last change and thumbnail', async (t) => {
    const page = await openTitled(t)
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    await toPastePage(page)
    await rows(page).first().waitFor()
    assert.deepEqual(await rowNames(page), [TITLE])
    assert.match(await rows(page).first().locator('.ui-unsolved-author').textContent(), new RegExp(AUTHOR))
    assert.notEqual((await rows(page).first().locator('.ui-saved-time').textContent()).trim(), '', 'a last change is shown')
    assert.match(await rows(page).first().locator('img').getAttribute('src'), /^data:image\//)
  })

  it('shows the paste box alone when there is nothing to list', async (t) => {
    const { context, page } = await openPastePage(browser(), '')
    t.after(() => context.close())
    await listRead(page)
    assert.equal(await unsolvedHeading(page).count(), 0)
    assert.equal(await rows(page).count(), 0)
  })

  it('lists the newest first', async (t) => {
    const page = await openTitled(t, 'First one')
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    await loadLink(page, await titledLink('Second one', AUTHOR))
    await setTool(page, { mode: 'number', submode: '1' })
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    await toPastePage(page)
    assert.deepEqual(await rowNames(page), ['Second one', 'First one'])
  })

  it('opens a puzzle from the list with its marks, undo and redo as pasting its link does', async (t) => {
    const page = await openTitled(t)
    await typeDigit(page, DIGIT_CELL, '7')
    await typeDigit(page, DIGIT_CELL + 1, '8')
    await page.evaluate(() => engine.undo())
    const marks = (await board(page)).entered
    await saveNow(page)
    await toPastePage(page)
    await rows(page).first().click()
    await waitForDesk(page)
    assert.deepEqual((await board(page)).entered, marks)
    const history = await page.evaluate(() => ({ canUndo: engine.getState().canUndo, canRedo: engine.getState().canRedo }))
    assert.deepEqual(history, { canUndo: true, canRedo: true })
  })

  it('drops a puzzle once it is solved', async (t) => {
    const page = await openTitled(t)
    await saveNow(page)
    await typeDigit(page, ANSWER_CELL, '2')
    await page.getByRole('dialog', { name: 'Puzzle solved' }).waitFor()
    await saveNow(page)
    assert.deepEqual(await index(page), [], 'a save after the solve keeps no entry, so it takes no place of the 100')
    await toPastePage(page)
    assert.equal(await unsolvedHeading(page).count(), 0)
  })

  it('does not list a puzzle marked solved after its last save', async (t) => {
    const page = await openTitled(t)
    await saveNow(page)
    await toPastePage(page)
    // The Paste page saves nothing, so the entry is still in the index when the mark is planted.
    await page.evaluate(async () => localStorage.setItem(solvedMarkKey((await localforage.getItem(UNSOLVED_INDEX_KEY))[0].puzzleId), '1'))
    await page.reload()
    await listRead(page)
    assert.equal((await index(page)).length, 1)
    assert.equal(await unsolvedHeading(page).count(), 0)
  })

  it('drops a puzzle whose progress was cleared', async (t) => {
    const page = await openTitled(t)
    await saveNow(page)
    await page.evaluate(() => engine.clearSavedProgress())
    assert.deepEqual(await index(page), [], 'the entry leaves the index, not only the list')
    await toPastePage(page)
    assert.equal(await unsolvedHeading(page).count(), 0)
  })

  it('does not list a puzzle whose progress Penpa+\'s Clear all removed', async (t) => {
    const page = await openTitled(t)
    await saveNow(page)
    await toPastePage(page)
    await page.evaluate(() => PenpaProgress.clearAllPuzzles())
    await settleTo(async () => (await progressKeys(page)).length, 0, 'Clear all removed the progress')
    await page.reload()
    await listRead(page)
    assert.equal((await index(page)).length, 1, 'the index still holds it')
    assert.equal(await unsolvedHeading(page).count(), 0)
  })

  it('keeps 100: the 101st drops the oldest from the list, and that puzzle\'s link still restores its progress', async (t) => {
    const page = await openTitled(t, 'The oldest')
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    const marks = (await board(page)).entered
    const oldest = (await index(page))[0]
    await page.evaluate(async (oldest) => {
      const filler = Array.from({ length: UNSOLVED_LIMIT - 1 }, (_, i) => ({ hash: `penpa_filler${i}`, data: '#m=solve&p=x', title: `Filler ${i}`, author: '', changed: i + 1, puzzleId: `id${i}` }))
      await localforage.setItem(UNSOLVED_INDEX_KEY, [...filler, oldest])
    }, oldest)
    await loadLink(page, await titledLink('The newest', AUTHOR))
    await setTool(page, { mode: 'number', submode: '1' })
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    const kept = await index(page)
    assert.equal(kept.length, await page.evaluate(() => UNSOLVED_LIMIT))
    assert.equal(kept[0].title, 'The newest')
    assert.equal(kept.some((entry) => entry.hash === oldest.hash), false, 'the oldest left the index')
    await page.goto(page.url().split('#')[0] + oldest.data)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual((await board(page)).entered, marks, 'its link restores its progress')
  })

  it('deletes an entry with its progress, and Undo brings both back', async (t) => {
    const page = await openTitled(t)
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    const marks = (await board(page)).entered
    const penpaOwn = await page.evaluate(async () => {
      const hash = PenpaProgress.getHash(pu.url)
      await localforage.setItem(hash, 'penpa-own-entry')
      return hash
    })
    await toPastePage(page)
    await rows(page).first().waitFor()
    await deleteFirst(page)
    await settleTo(() => rows(page).count(), 0)
    assert.deepEqual(await progressKeys(page), [], 'the progress is gone')
    assert.equal(await page.evaluate((key) => localforage.getItem(key), penpaOwn), null, 'so is Penpa+\'s own entry')
    await page.getByRole('button', { name: `Undo delete of ${TITLE}` }).click()
    await settleTo(() => rows(page).count(), 1)
    assert.equal((await progressKeys(page)).length, 1, 'the progress is back')
    assert.equal(await page.evaluate((key) => localforage.getItem(key), penpaOwn), 'penpa-own-entry', 'and Penpa+\'s own entry')
    await page.reload()
    await rows(page).first().click()
    await waitForDesk(page)
    assert.deepEqual((await board(page)).entered, marks)
  })

  it('shows the paste box alone again once the Undo notice of the last delete has gone', async (t) => {
    const page = await openTitled(t)
    await saveNow(page)
    await toPastePage(page)
    await rows(page).first().waitFor()
    await deleteFirst(page)
    await page.getByRole('button', { name: /^Undo delete/ }).waitFor()
    // The notice goes by itself after a few seconds.
    await unsolvedHeading(page).waitFor({ state: 'hidden', timeout: 20000 })
  })

  it('reports a stored list that is damaged', async (t) => {
    const page = await openTitled(t)
    await saveNow(page)
    await toPastePage(page)
    await page.evaluate(() => localforage.setItem(UNSOLVED_INDEX_KEY, 'not a list'))
    await page.reload()
    await listRead(page)
    assert.match(await page.getByRole('alert').filter({ hasText: 'Could not read' }).textContent(), /damaged/)
  })

  it('never lists progress saved on index.html', async (t) => {
    const link = await titledLink(TITLE, AUTHOR)
    const { context, page } = await openPenpa(browser(), link)
    t.after(() => context.close())
    assert.equal(await page.evaluate(() => saveProgressNow()), true, 'the page saved its progress')
    assert.equal(await index(page), null)
  })
})
