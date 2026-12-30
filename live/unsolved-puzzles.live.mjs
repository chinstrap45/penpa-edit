/* global SolveProgress, UNSOLVED_INDEX_KEY, KEPT_LIMIT, UNSOLVED_THUMB_KEY, boardThumbnail, keepThumbnailNow, solvedMarkKey -- progress_autosave.js and kept_list.js define them in the page */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { answerLeaving, ANSWER_CELL, board, fullDateInPage, loadLink, openPastePage, openPenpa, openSolvePage, progressHash, setTool, typedDigits, useBrowser, waitForDesk, shadeInPage, storedSolveProgress, setPageHidden } from './page.mjs'
import { clickCell, duplicateLinkInPage } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { countThumbnailsInPage, holdClock, slowReadsInPage, thumbnailsMade as made, thumbnailPause as pause } from './saving.mjs'
import { DIGIT_CELL, titledNumberLink } from './boards.mjs'

const browser = useBrowser()

const TITLE = 'Number walk'
const AUTHOR = 'Test Setter'

const titledLink = (title, author) => titledNumberLink(browser(), title, author)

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
  await page.goto(page.url().split(/[?#]/)[0])
  await page.getByRole('textbox', { name: 'Puzzle link' }).waitFor()
  await listRead(page)
}

const rows = (page) => page.locator('.ui-unsolved .ui-puzzle-row')
const unsolvedHeading = (page) => page.getByRole('heading', { name: 'Unsolved puzzles' })
const rowNames = (page) => rows(page).locator('.ui-puzzle-title').allTextContents()
const index = (page) => page.evaluate(() => localforage.getItem(UNSOLVED_INDEX_KEY))
const progressKeys = (page) => page.evaluate(() => localforage.keys().then((keys) => keys.filter((key) => key.startsWith(SolveProgress.key('')))))
const deleteFirst = (page) => rows(page).first().getByRole('button', { name: /^Delete/ }).click()

describe('the Unsolved puzzles list on the Paste page', () => {
  it('shows a puzzle that was opened and changed, with its title, author, last change and thumbnail', async (t) => {
    const page = await openTitled(t)
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    // The thumbnail is stored before the page leaves.
    await page.evaluate(() => keepThumbnailNow())
    await toPastePage(page)
    await rows(page).first().waitFor()
    assert.deepEqual(await rowNames(page), [TITLE])
    assert.match(await rows(page).first().locator('.ui-puzzle-author').textContent(), new RegExp(AUTHOR))
    const time = rows(page).first().locator('.ui-puzzle-time')
    assert.equal(await time.textContent(), 'just now')
    const [{ changed }] = await index(page)
    assert.equal(await time.getAttribute('title'), await page.evaluate(fullDateInPage, changed))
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

  it('keeps its own address when the solver stays at the browser\'s leave prompt over a row', async (t) => {
    const opened = await openSolvePage(browser(), await titledLink(TITLE, AUTHOR))
    t.after(() => opened.context.close())
    const { page } = opened
    await setTool(page, { mode: 'number', submode: '1' })
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    await toPastePage(page)
    const asked = answerLeaving(page, { leave: false })
    await page.evaluate(() => { UserSettings.reload_button = 1 })
    const address = page.url()
    await rows(page).first().click()
    await settleTo(() => asked, ['beforeunload'], 'the browser asked')
    assert.equal(page.url(), address)
  })

  it('opens a puzzle that came from a link with a `?` query', async (t) => {
    const link = await titledLink(TITLE, AUTHOR)
    const { context, page } = await openSolvePage(browser(), `?${link.slice(1)}`)
    t.after(() => context.close())
    await setTool(page, { mode: 'number', submode: '1' })
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    await toPastePage(page)
    await rows(page).first().click()
    await waitForDesk(page)
    await settleTo(() => typedDigits(page), ['7'])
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
    await loadLink(page, await titledLink('The newest', AUTHOR))
    const storeFiller = () => page.evaluate(async (oldest) => {
      const filler = Array.from({ length: KEPT_LIMIT - 1 }, (_, i) => ({ hash: `penpa_filler${i}`, data: '#m=solve&p=x', title: `Filler ${i}`, author: '', changed: i + 1, puzzleId: `id${i}` }))
      await localforage.setItem(UNSOLVED_INDEX_KEY, [...filler, oldest])
    }, oldest)
    await setTool(page, { mode: 'number', submode: '1' })
    await typeDigit(page, DIGIT_CELL, '7')
    // The filler goes in after the reload, not before: leaving the oldest puzzle saves it as the newest entry, whenever that
    // write lands. A save of this page's own can still be running as it is stored, and writes its short list back over it: so
    // store again until a save leaves the list full.
    const limit = await page.evaluate(() => KEPT_LIMIT)
    await settleTo(async () => {
      await storeFiller()
      await saveNow(page)
      return (await index(page)).length
    }, limit, undefined, { patient: true })
    const kept = await index(page)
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
    const penpaOwn = await progressHash(page)
    await page.evaluate((hash) => localforage.setItem(hash, 'penpa-own-entry'), penpaOwn)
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

  it('never lists progress saved on the engine page', async (t) => {
    const link = await titledLink(TITLE, AUTHOR)
    const { context, page } = await openPenpa(browser(), link)
    t.after(() => context.close())
    assert.equal(await page.evaluate(() => saveProgressNow()), true, 'the page saved its progress')
    assert.equal(await index(page), null)
  })
})

describe('a solve\'s thumbnail', () => {
  const storedThumb = async (page) => page.evaluate((hash) => localforage.getItem(UNSOLVED_THUMB_KEY(hash)), await progressHash(page))
  const undoSteps = async (page) => (await storedSolveProgress(page))?.history.pu_a.command_undo.length

  async function openHeld (t) {
    const page = await openTitled(t)
    await saveNow(page)
    await holdClock(page)
    await page.evaluate(countThumbnailsInPage)
    return page
  }

  it('is made once for a run of edits, after they stop, while each edit is saved', async (t) => {
    const page = await openHeld(t)
    for (const [edit, cell] of [DIGIT_CELL, DIGIT_CELL + 1, DIGIT_CELL + 2].entries()) {
      await page.evaluate(shadeInPage, cell)
      await page.clock.runFor(await pause(page) / 2)
      await settleTo(() => undoSteps(page), edit + 1, `edit ${edit + 1} is saved`)
    }
    assert.equal(await made(page), 0, 'none while the edits go on')
    await page.clock.runFor(await pause(page))
    assert.equal(await made(page), 1)
  })

  it('is current after leaving the page right after an edit', async (t) => {
    const page = await openHeld(t)
    const before = await storedThumb(page)
    await page.evaluate(shadeInPage, DIGIT_CELL)
    const want = await page.evaluate(() => boardThumbnail())
    assert.notEqual(want, before, 'the edit shows in a thumbnail')
    // The page's leave event, fired by hand: whether a write begun as a page really goes away lands is the browser's to say.
    await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')))
    await settleTo(() => storedThumb(page), want)
  })

  it('is current after hiding the page right after an edit', async (t) => {
    const page = await openHeld(t)
    await page.evaluate(shadeInPage, DIGIT_CELL)
    const want = await page.evaluate(() => boardThumbnail())
    assert.notEqual(await storedThumb(page), want, 'the edit shows in a thumbnail')
    await setPageHidden(page, true)
    await settleTo(() => storedThumb(page), want)
  })

  it('is not made for a puzzle seen solved as the page is left', async (t) => {
    const page = await openHeld(t)
    await typeDigit(page, ANSWER_CELL, '2')
    await settleTo(() => page.evaluate(() => localStorage.getItem(solvedMarkKey(engine.getOriginalPuzzleId())) !== null), true, 'the puzzle is seen solved')
    await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')))
    assert.equal(await made(page), 0)
  })

  it('is not stored for a puzzle whose progress was cleared while it waited', async (t) => {
    const page = await openHeld(t)
    await page.evaluate(shadeInPage, DIGIT_CELL)
    await page.clock.runFor(1)
    await page.evaluate(() => engine.clearSavedProgress())
    await page.clock.runFor(await pause(page))
    assert.equal(await made(page), 0)
    assert.equal(await storedThumb(page), null)
  })
})

describe('storage that refuses writes as the page opens', () => {
  // Before the page's scripts, so the page's own write test meets it too.
  const refuseWritesInPage = () => {
    IDBObjectStore.prototype.put = function () { throw new DOMException('the storage is full', 'QuotaExceededError') }
  }

  it('still opens saved progress and lists the puzzle', async (t) => {
    const page = await openTitled(t)
    await typeDigit(page, DIGIT_CELL, '7')
    await saveNow(page)
    const marks = (await board(page)).entered
    await page.addInitScript(refuseWritesInPage)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual((await board(page)).entered, marks)
    await toPastePage(page)
    assert.deepEqual(await rowNames(page), [TITLE])
  })

  it('still opens progress that only Penpa+\'s own entry holds', async (t) => {
    const page = await openTitled(t)
    await typeDigit(page, DIGIT_CELL, '7')
    const marks = (await board(page)).entered
    const link = await page.evaluate(duplicateLinkInPage)
    await page.evaluate(async ([hash, text]) => {
      // Saving off, so leaving the page does not store ours again.
      UserSettings.save_current_puzzle = false
      await SolveProgress.remove(hash)
      await localforage.setItem(hash, text)
    }, [await progressHash(page), link])
    await page.addInitScript(refuseWritesInPage)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual((await board(page)).entered, marks)
  })

  it('opens the puzzle and says so when the progress cannot be read either', async (t) => {
    const page = await openTitled(t)
    await page.addInitScript(refuseWritesInPage)
    await page.addInitScript(() => { IDBObjectStore.prototype.get = function () { throw new DOMException('unreadable', 'UnknownError') } })
    await page.reload()
    await waitForDesk(page)
    await page.getByRole('alert').filter({ hasText: 'could not be read' }).waitFor()
  })
})

describe('two tabs writing the list at once', () => {
  it('lists every puzzle', async (t) => {
    const first = await openTitled(t, 'First one')
    await saveNow(first)
    const second = await first.context().newPage()
    await second.goto(first.url().split('#')[0] + await titledLink('Second one', AUTHOR))
    await waitForDesk(second)
    await saveNow(second)
    const tabs = [first, second]
    await Promise.all(tabs.map((page) => page.evaluate(slowReadsInPage, 'chinstrap-unsolved-v1')))
    const hashes = await Promise.all(tabs.map(async (page) => [page, await progressHash(page)]))
    for (let round = 0; round < 5; round++) {
      await first.evaluate(() => localforage.removeItem(UNSOLVED_INDEX_KEY))
      await Promise.all(hashes.map(([page, hash]) => page.evaluate((own) => UnsolvedPuzzles.keep(own), hash)))
      assert.equal((await index(first)).length, 2, `round ${round}`)
    }
  })
})
