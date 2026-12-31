/* global HISTORY_CHUNK_PREFIX, SAVED_INDEX_KEY, SAVED_PUZZLE_KEY, SAVED_THUMB_KEY, SAVED_LIMIT, boardThumbnail -- the page defines them */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { answerLeaving, fullDateInPage, placeUnderHeader, openPenpa, setTool, useBrowser, waitForDesk, DESK_SIZE, chooseSetterItem, shadeInPage, setPageHidden } from './page.mjs'
import { cellPixel, clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, numbersByLayerInPage, refuseWritesInPage, reopen, savedDataOf, savedIndexOf as indexOf, savedThumbOf, widenBoardInPage } from './setter-page.mjs'
import { countThumbnailsInPage, countWrittenEntriesInPage, entriesPerEdit, historyStacksInPage, holdClock, holdWritesInPage, reloadAndStay, reloadUnasked, slowReadsInPage, thumbnailsMade as made, thumbnailPause as pause } from './saving.mjs'
import { shadeManyInPage } from './boards.mjs'

const browser = useBrowser()

const editLink = () => editLinkOfNewBoard(browser(), { columns: 6 })
const notice = (page) => page.getByRole('alert').textContent()
// The same empty cell is selected first, so the last typed cell's selection mark does not tell a reloaded board from the one before.
async function boardPicture (page) {
  await setTool(page, { mode: 'number', submode: '1' })
  await clickCell(page, 0)
  return page.evaluate(() => document.getElementById('canvas').toDataURL())
}
const historyLength = (page) => page.evaluate(() => engine.getState().historyLength)

async function typeGivens (page, count) {
  await setTool(page, { mode: 'number', submode: '1' })
  for (let cell = 0; cell < count; cell++) {
    await clickCell(page, 7 + cell)
    await page.keyboard.press(String(cell + 1))
  }
  await settleTo(() => historyLength(page), count)
}

const NO_HISTORY = { canUndo: false, canRedo: false }
const historyOn = (page) => page.evaluate(() => {
  const { canUndo, canRedo } = engine.getState()
  return { canUndo, canRedo }
})
const numbersOf = (page) => page.evaluate(numbersByLayerInPage)

async function walk (page, action) {
  const states = []
  while (await page.evaluate((name) => engine[name](), action)) {
    states.push(await numbersOf(page))
  }
  return states
}

// Types one digit into several cells at once, which Penpa+ records as one undo group.
async function typeInCells (page, [first, last], digit) {
  await setTool(page, { mode: 'number', submode: '1' })
  const from = await cellPixel(page, first)
  const to = await cellPixel(page, last)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.press(digit)
}

async function reopenWithEntry (page, base, damage) {
  await page.evaluate(() => engine.savedPuzzles.whenWritten())
  const [{ id }] = await indexOf(page)
  const stored = damage(await savedDataOf(page, id))
  await page.evaluate(([puzzleId, value]) => localforage.setItem(SAVED_PUZZLE_KEY(puzzleId), value), [id, stored])
  await reopen(page, base)
}

const rows = (page) => page.locator('.ui-puzzle-row')
const thumbBox = (page, row) => rows(page).nth(row).locator('.ui-puzzle-thumb')

const thumbOfFirstRow = (page) => rows(page).first().locator('.ui-puzzle-thumb img').evaluate(async (img) => {
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const context = canvas.getContext('2d')
  context.drawImage(img, 0, 0)
  const pixels = new Uint32Array(context.getImageData(0, 0, canvas.width, canvas.height).data.buffer)
  return {
    // Layout sizes, which the dialog's opening animation does not scale.
    shown: Math.max(img.offsetWidth, img.offsetHeight),
    stored: Math.max(img.naturalWidth, img.naturalHeight),
    type: img.src.slice(0, img.src.indexOf(';')),
    colours: new Set(pixels).size
  }
})

describe('the Setter page\'s Saved puzzles', () => {
  let opened
  let page
  let base
  async function openEditPage (link) {
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    base = page.url().split('#')[0]
  }
  afterEach(async () => { await opened?.context.close() })

  for (const [deviceScaleFactor, stored] of [[1, 96], [3, 192]]) {
    it(`shows the kept board as a 48px thumbnail, ${stored}px stored at ${deviceScaleFactor} device px per px`, async () => {
      opened = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: { ...DESK_SIZE, deviceScaleFactor } })
      page = opened.page
      await waitForDesk(page)
      await typeGivens(page, 1)
      await page.evaluate(() => engine.savedPuzzles.whenWritten())
      await chooseSetterItem(page, 'Saved puzzles')
      await settleTo(() => rows(page).first().locator('.ui-puzzle-thumb img').count(), 1)
      const { colours, ...thumb } = await thumbOfFirstRow(page)
      assert.deepEqual(thumb, { shown: 48, stored, type: 'data:image/webp' })
      assert.ok(colours > 1, 'the thumbnail is not one colour')
    })
  }

  it('shows an empty box of the same size for a puzzle with no thumbnail', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await reopen(page, base + await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 2)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const [, older] = await indexOf(page)
    await page.evaluate((id) => localforage.removeItem(SAVED_THUMB_KEY(id)), older.id)
    await chooseSetterItem(page, 'Saved puzzles')
    await settleTo(() => page.locator('.ui-puzzle-thumb img').count(), 1)
    await settleTo(() => thumbBox(page, 1).getAttribute('title'), 'No thumbnail yet')
    assert.equal(await thumbBox(page, 1).locator('img').count(), 0)
    const sizeOf = (locator) => locator.evaluate((node) => [node.offsetWidth, node.offsetHeight])
    assert.deepEqual(await sizeOf(thumbBox(page, 1)), await sizeOf(thumbBox(page, 0)))
    assert.deepEqual(await sizeOf(rows(page).nth(1)), await sizeOf(rows(page).nth(0)))
  })

  it('says how long ago a puzzle changed, with the date and time on hover', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await chooseSetterItem(page, 'Saved puzzles')
    const time = rows(page).first().locator('.ui-puzzle-time')
    assert.equal(await time.textContent(), 'just now')
    const [{ changed }] = await indexOf(page)
    assert.equal(await time.getAttribute('title'), await page.evaluate(fullDateInPage, changed))
  })

  it('keeps and lists a puzzle whose thumbnail cannot be written, and drops its old thumbnail', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const [{ id, changed }] = await indexOf(page)
    const before = await savedDataOf(page, id)
    assert.notEqual(await savedThumbOf(page, id), null, 'it had a thumbnail')
    await page.evaluate((thumbKey) => {
      const setItem = localforage.setItem.bind(localforage)
      localforage.setItem = (key, value) => key === thumbKey ? Promise.reject(new Error('the disk is full')) : setItem(key, value)
    }, await page.evaluate((puzzleId) => SAVED_THUMB_KEY(puzzleId), id))
    await clickCell(page, 9)
    await page.keyboard.press('3')
    await settleTo(() => historyLength(page), 2)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    assert.notEqual((await savedDataOf(page, id)).link, before.link, 'the change was kept')
    assert.ok((await indexOf(page))[0].changed > changed, 'and the list took it')
    assert.equal(await savedThumbOf(page, id), null)
    assert.equal(await page.getByRole('alert').isVisible(), false, 'nothing to tell: the puzzle is kept')
    await chooseSetterItem(page, 'Saved puzzles')
    await settleTo(() => rows(page).count(), 1)
    await settleTo(() => thumbBox(page, 0).getAttribute('title'), 'No thumbnail yet')
    assert.equal(await thumbBox(page, 0).locator('img').count(), 0)
  })

  it('shows an empty box, and says why on it, for a stored thumbnail that is not an image', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const [{ id }] = await indexOf(page)
    await page.evaluate((puzzleId) => localforage.setItem(SAVED_THUMB_KEY(puzzleId), { damaged: true }), id)
    await chooseSetterItem(page, 'Saved puzzles')
    await settleTo(() => thumbBox(page, 0).getAttribute('title'), 'The thumbnail could not be read')
    assert.equal(await thumbBox(page, 0).locator('img').count(), 0)
  })

  it('brings an edited puzzle back as it was when the page reopens with no link', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 2)
    const before = await boardPicture(page)
    // Leaving cuts off a save still under way, and its change with it.
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await reopen(page, base)
    assert.equal(await boardPicture(page), before)
    assert.equal(new URL(page.url()).hash, '', 'the link left the address, since the saved copy is what a reload opens')
  })

  it('walks the same undo and redo states after a reload as before it (#789)', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 3)
    await page.evaluate(() => engine.undo())
    const walkBoth = async () => {
      const redone = await walk(page, 'redo')
      const undone = await walk(page, 'undo')
      await page.evaluate(() => { engine.redo(); engine.redo() })
      await page.evaluate(() => engine.savedPuzzles.whenWritten())
      return { redone, undone }
    }
    const before = await walkBoth()
    assert.deepEqual([before.redone.length, before.undone.length], [1, 3], 'the walk covers every state')
    const [{ id }] = await indexOf(page)
    const { history } = await savedDataOf(page, id)
    const depths = Object.entries(history).map(([layer, stacks]) => [layer, stacks.command_undo.length, stacks.command_redo.length])
    assert.deepEqual(depths, [['pu_q', 2, 1], ['pu_a', 0, 0], ['pu_q_col', 2, 1], ['pu_a_col', 0, 0]], 'every layer\'s stacks are stored')

    await reopen(page, base)
    await page.evaluate(() => engine.savedPuzzles.keep())
    assert.deepEqual((await savedDataOf(page, id)).history, history, 'every stored stack came back')
    assert.deepEqual(await walkBoth(), before)
  })

  it('keeps the history of both layers across a reload', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await page.evaluate(() => engine.setLayer('solution'))
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, 9)
    await page.keyboard.press('3')
    await settleTo(() => historyLength(page), 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const before = await numbersOf(page)
    assert.deepEqual([before.problem.length, before.solution.length], [1, 1])

    await reopen(page, base)
    for (const layer of ['solution', 'problem']) {
      await page.evaluate((name) => engine.setLayer(name), layer)
      assert.equal(await page.evaluate(() => engine.undo()), true, `the ${layer} edit undoes`)
    }
    assert.deepEqual(await numbersOf(page), { problem: [], solution: [] })
  })

  it('undoes a group made after a reload without taking one made before it', async () => {
    await openEditPage(await editLink())
    await typeInCells(page, [7, 8], '1')
    await settleTo(async () => (await numbersOf(page)).problem.length, 2)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const before = await numbersOf(page)

    await reopen(page, base)
    await typeInCells(page, [13, 14], '2')
    await settleTo(async () => (await numbersOf(page)).problem.length, 4)
    await page.evaluate(() => engine.undo())
    assert.deepEqual(await numbersOf(page), before)
  })

  it('opens an entry stored as a plain link, with its board and no history', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    const before = await numbersOf(page)
    await reopenWithEntry(page, base, (entry) => entry.link)
    assert.deepEqual(await numbersOf(page), before)
    assert.deepEqual(await historyOn(page), NO_HISTORY)
    assert.equal(await page.getByRole('alert').isVisible(), false, 'nothing to tell: it never had a history')
  })

  it('opens the board with no history, and says so, when the stored history is damaged', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 2)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    const before = await numbersOf(page)
    // Only the last stack read is damaged, so the ones before it must not be put back either.
    await reopenWithEntry(page, base, ({ link, history }) => ({ link, history: { ...history, pu_a_col: { command_undo: [], command_redo: [null] } } }))
    assert.deepEqual(await numbersOf(page), before)
    assert.deepEqual(await historyOn(page), NO_HISTORY)
    await settleTo(() => notice(page), 'Could not restore the undo history: pu_a_col.command_redo is not a list of entriesDismiss')
  })

  it('says so when an entry that is not a plain link holds no history', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    const before = await numbersOf(page)
    await reopenWithEntry(page, base, ({ link }) => ({ link }))
    assert.deepEqual(await numbersOf(page), before)
    assert.deepEqual(await historyOn(page), NO_HISTORY)
    await settleTo(() => notice(page), 'Could not restore the undo history: pu_q.command_undo is not a list of entriesDismiss')
  })

  it('leaves the undo and redo history out of the edit link the page hands out', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 2)
    await page.evaluate(() => engine.undo())
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await reopen(page, base)
    assert.deepEqual(await historyOn(page), { canUndo: true, canRedo: true }, 'the page holds a history to leave out')
    const link = await page.evaluate(() => engine.getLinks().edit)
    await reopen(page, base + link.slice(link.indexOf('#')))
    assert.equal((await numbersOf(page)).problem.length, 1)
    assert.deepEqual(await historyOn(page), NO_HISTORY)
  })

  it('lists two puzzles opened in turn, newest first, and opens and deletes each', async () => {
    const linkA = await editLink()
    await openEditPage(linkA)
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    const pictureA = await boardPicture(page)
    // Its thumbnail is stored before the page leaves.
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await reopen(page, base + await editLink())
    await typeGivens(page, 2)
    await settleTo(async () => (await indexOf(page))?.length, 2)

    await chooseSetterItem(page, 'Saved puzzles')
    await settleTo(() => rows(page).count(), 2)
    assert.deepEqual(await page.locator('.ui-puzzle-title').allTextContents(), ['Untitled puzzle', 'Untitled puzzle'])
    const stored = await indexOf(page)
    assert.ok(stored[0].changed >= stored[1].changed, 'the newest is first')

    await rows(page).nth(1).locator('.ui-puzzle-open').click()
    await page.waitForEvent('load')
    await waitForDesk(page)
    assert.equal(await boardPicture(page), pictureA, 'the older puzzle, with its one given, is open')

    await chooseSetterItem(page, 'Saved puzzles')
    await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
    await settleTo(() => rows(page).count(), 1)
    const left = await indexOf(page)
    assert.deepEqual(left.map((entry) => entry.id), [stored[1].id], 'the newest is gone and the older stays')
    assert.equal(await savedDataOf(page, stored[0].id), null, 'its data is gone too')
    assert.equal(await savedThumbOf(page, stored[0].id), null, 'and its thumbnail')
    assert.notEqual(await savedThumbOf(page, stored[1].id), null, 'the other\'s stays')
  })

  it('offers to undo a delete, which puts the puzzle back in its place with its data and thumbnail', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await reopen(page, base + await editLink())
    await typeGivens(page, 2)
    await settleTo(async () => (await indexOf(page))?.length, 2)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const [open, older] = await indexOf(page)
    const held = [await savedDataOf(page, older.id), await savedThumbOf(page, older.id)]
    const empty = page.getByText('Nothing is saved yet.')
    const undoLine = page.locator('wa-dialog[label="Saved puzzles"] .ui-undo-bar')

    await chooseSetterItem(page, 'Saved puzzles')
    await rows(page).nth(1).getByRole('button', { name: 'Delete Untitled puzzle' }).click()
    await settleTo(() => rows(page).count(), 1)
    assert.match(await undoLine.textContent(), /^Deleted “Untitled puzzle”\./)
    await page.getByRole('button', { name: 'Undo delete of Untitled puzzle' }).click()
    await settleTo(() => rows(page).count(), 2)
    assert.deepEqual(await indexOf(page), [open, older])
    assert.deepEqual([await savedDataOf(page, older.id), await savedThumbOf(page, older.id)], held)
    assert.equal(await undoLine.textContent(), '')

    // The open puzzle too: undone before its next change, it is the open one again.
    await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
    await settleTo(() => rows(page).count(), 1)
    await page.getByRole('button', { name: /^Undo delete/ }).click()
    await settleTo(() => rows(page).count(), 2)
    assert.equal(await page.evaluate(() => engine.savedPuzzles.currentId()), open.id)
    const locks = () => page.evaluate(async () => (await navigator.locks.query()).held.map((lock) => lock.name))
    await settleTo(async () => (await locks()).join(), `${await page.evaluate(() => SAVED_INDEX_KEY)}:${open.id}`, 'and locked against a second tab')

    for (const left of [1, 0]) {
      await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
      await settleTo(() => rows(page).count(), left)
    }
    assert.equal(await empty.isVisible(), false, 'the Undo line stands alone')
    // The line goes by itself after a few seconds.
    await empty.waitFor({ timeout: 20000 })
    assert.equal(await undoLine.textContent(), '')
    assert.equal(await savedDataOf(page, older.id), null, 'and the puzzle stays deleted')
  })

  it('keeps a change made after deleting the open puzzle when the delete is undone', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const [deleted] = await indexOf(page)
    await chooseSetterItem(page, 'Saved puzzles')
    await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
    await settleTo(() => rows(page).count(), 0)
    await page.keyboard.press('Escape')
    await page.getByRole('dialog', { name: 'Saved puzzles' }).waitFor({ state: 'hidden' })
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, 8)
    await page.keyboard.press('2')
    await settleTo(() => historyLength(page), 2)
    await settleTo(async () => (await indexOf(page)).length, 1)
    await chooseSetterItem(page, 'Saved puzzles')
    await page.getByRole('button', { name: /^Undo delete/ }).click()
    await settleTo(() => rows(page).count(), 2)
    const fresh = await page.evaluate(() => engine.savedPuzzles.currentId())
    assert.notEqual(fresh, deleted.id, 'the changed puzzle stays a puzzle of its own')
    assert.deepEqual((await indexOf(page)).map((entry) => entry.id).sort(), [deleted.id, fresh].sort())
  })

  it('takes no second press on Delete while the first is under way', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await chooseSetterItem(page, 'Saved puzzles')
    await page.evaluate(() => {
      const removeItem = localforage.removeItem.bind(localforage)
      window.release = Promise.withResolvers()
      localforage.removeItem = async (key) => { await window.release.promise; return removeItem(key) }
    })
    const remove = rows(page).first().locator('wa-button')
    await remove.click()
    await settleTo(() => remove.evaluate((button) => button.disabled), true)
    await page.evaluate(() => window.release.resolve())
    await settleTo(() => rows(page).count(), 0)
  })

  it('drops the oldest for the 101st and names it', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const limit = await page.evaluate(() => SAVED_LIMIT)
    assert.equal(limit, 100, 'the limit the spec names')
    await page.evaluate(async () => {
      const kept = await localforage.getItem(SAVED_INDEX_KEY)
      const older = Array.from({ length: SAVED_LIMIT - 1 }, (_, i) => ({ id: `old-${i}`, title: `Old ${i}`, changed: i + 1 }))
      await Promise.all(older.map((entry) => localforage.setItem(SAVED_PUZZLE_KEY(entry.id), 'm=edit')))
      await localforage.setItem(SAVED_THUMB_KEY('old-0'), 'data:image/png;base64,')
      await localforage.setItem(`${HISTORY_CHUNK_PREFIX}${SAVED_PUZZLE_KEY('old-0')}:block`, [])
      await localforage.setItem(SAVED_INDEX_KEY, [...kept, ...older.reverse()])
    })
    await reopen(page, base + await editLink())
    await settleTo(() => notice(page), 'Saved puzzles keeps 100 puzzles at most: “Old 0” was dropped to make room.Dismiss')
    const stored = await indexOf(page)
    assert.equal(stored.length, limit)
    assert.ok(!stored.some((entry) => entry.id === 'old-0'))
    assert.equal(await savedDataOf(page, 'old-0'), null, 'its data is gone too')
    await settleTo(() => savedThumbOf(page, 'old-0'), null)
    await settleTo(() => page.evaluate(() => localforage.keys().then((keys) => keys.filter((key) => key.includes(SAVED_PUZZLE_KEY('old-0'))))), [])
  })

  it('shows a message when a write fails', async () => {
    await openEditPage(await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => {
      localforage.setItem = () => Promise.reject(new Error('the disk is full'))
    })
    await typeGivens(page, 1)
    await settleTo(() => notice(page), 'Could not save this puzzle: the disk is fullDismiss')
  })

  it('keeps saving after one save fails', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const id = await page.evaluate(() => engine.savedPuzzles.currentId())
    await page.evaluate(() => {
      const setItem = localforage.setItem
      localforage.setItem = () => {
        localforage.setItem = setItem
        return Promise.reject(new Error('the disk is full'))
      }
    })
    await clickCell(page, 9)
    await page.keyboard.press('3')
    await settleTo(() => notice(page), 'Could not save this puzzle: the disk is fullDismiss')
    await clickCell(page, 10)
    await page.keyboard.press('4')
    await settleTo(async () => (await savedDataOf(page, id)).history.pu_q.command_undo.length, 3)
    await reopen(page, base)
    assert.deepEqual(await numbersOf(page), { problem: [[7, '1'], [9, '3'], [10, '4']], solution: [] })
  })

  it('says a delete the storage refuses failed, and offers no Undo', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.evaluate(refuseWritesInPage)
    await chooseSetterItem(page, 'Saved puzzles')
    await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
    await settleTo(() => notice(page), 'Could not delete this puzzle: the storage is fullDismiss')
    assert.equal(await page.getByRole('button', { name: /^Undo delete/ }).count(), 0)
    assert.equal(await rows(page).count(), 1, 'the puzzle is still listed')
  })

  for (const [layout, closeSideCards] of [['at the default layout', false], ['with the Board card widest', true]]) {
    it(`shows the message above the cards ${layout}, where its Dismiss can be clicked (#784)`, async () => {
      await openEditPage(await editLink())
      await settleTo(async () => (await indexOf(page))?.length, 1)
      if (closeSideCards) {
        const closeButtons = page.locator('.ui-column .ui-close:visible')
        assert.ok(await closeButtons.count() > 0, 'there are side cards to close')
        while (await closeButtons.count()) await closeButtons.first().click()
      }
      await page.evaluate(() => {
        localforage.setItem = () => Promise.reject(new Error('the disk is full'))
      })
      await typeGivens(page, 1)
      await page.getByRole('alert').waitFor()
      const dismiss = page.getByRole('alert').getByRole('button', { name: 'Dismiss' })
      const centreOf = async (locator) => {
        const { x, y, width, height } = await locator.boundingBox()
        return { x: x + width / 2, y: y + height / 2 }
      }
      const inNotice = (point) => page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('.ui-saved-notice') !== null, point)
      assert.deepEqual(await placeUnderHeader(page.getByRole('alert')), { gap: 0, offCentre: 0 }, 'just under the header, centred')
      assert.equal(await inNotice(await centreOf(page.getByRole('alert'))), true, 'the notice is on top at its centre')
      const button = await centreOf(dismiss)
      assert.equal(await inNotice(button), true, 'and at its Dismiss button')
      await page.mouse.click(button.x, button.y)
      await settleTo(() => page.getByRole('alert').isVisible(), false)
    })
  }

  it('never reads or writes a key of a solve\'s progress once the page is up', async () => {
    await openEditPage(await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => {
      window.touchedKeys = []
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = localforage[method].bind(localforage)
        localforage[method] = (key, ...rest) => { window.touchedKeys.push(key); return original(key, ...rest) }
      }
    })
    await typeGivens(page, 2)
    await settleTo(async () => (await indexOf(page))[0].changed > 0, true)
    await chooseSetterItem(page, 'Saved puzzles')
    await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
    await settleTo(() => rows(page).count(), 0)
    const touched = await page.evaluate(() => window.touchedKeys)
    assert.ok(touched.length > 0, 'the page did use the storage')
    const [indexKey, historyPrefix] = await page.evaluate(() => [SAVED_INDEX_KEY, HISTORY_CHUNK_PREFIX])
    assert.deepEqual(touched.filter((key) => !key.startsWith(indexKey) && !key.startsWith(historyPrefix + indexKey)), [])
  })

  it('says so when the newest puzzle\'s data is gone, and opens a blank grid', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const [entry] = await indexOf(page)
    await page.evaluate((id) => localforage.removeItem(SAVED_PUZZLE_KEY(id)), entry.id)
    await reopen(page, base)
    await settleTo(() => notice(page), '“Untitled puzzle” could not be opened: its saved data is missing.Dismiss')
    assert.notEqual(await page.evaluate(() => engine.savedPuzzles.currentId()), entry.id, 'a new puzzle, not the lost one')
  })

  it('says so when the list cannot be read, and starts a new one with the open puzzle', async () => {
    await openEditPage(await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => localforage.setItem(SAVED_INDEX_KEY, 'not a list'))
    await reopen(page, base + await editLink())
    await settleTo(() => notice(page), 'The list of Saved puzzles could not be read, so a new list starts with this puzzle.Dismiss')
    await settleTo(async () => (await indexOf(page))?.length, 1)
  })

  it('waits for a change still being kept before it opens another puzzle from the list', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const first = (await indexOf(page))[0].id
    await reopen(page, base + await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 2)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const second = (await indexOf(page))[0].id
    const before = await savedDataOf(page, second)
    await page.evaluate(holdWritesInPage)
    await typeGivens(page, 1)
    await chooseSetterItem(page, 'Saved puzzles')
    const opening = page.waitForEvent('load')
    await rows(page).nth(1).locator('.ui-puzzle-open').click()
    // A page that did not wait has already left, so there is nothing left to release.
    await page.evaluate(() => window.letWrites()).catch(() => {})
    await opening
    await waitForDesk(page)
    assert.equal(await page.evaluate(() => engine.savedPuzzles.currentId()), first)
    assert.notEqual((await savedDataOf(page, second)).link, before.link, 'the change made before the click was kept')
  })
})

describe('the Setter page in two tabs', () => {
  it('opens a copy of the puzzle the first tab has open, and says so', async (t) => {
    const opened = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => opened.context.close())
    const first = opened.page
    await waitForDesk(first)
    await typeGivens(first, 1)
    await first.evaluate(() => engine.savedPuzzles.whenWritten())
    const [held] = await indexOf(first)
    const second = await opened.context.newPage()
    await second.goto(first.url().split('#')[0])
    await waitForDesk(second)
    await settleTo(() => notice(second), '“Untitled puzzle” is open in another tab, so this tab opened a copy of it, kept as a puzzle of its own.Dismiss')
    await settleTo(async () => (await indexOf(second))?.length, 2)
    const copy = await second.evaluate(() => engine.savedPuzzles.currentId())
    assert.notEqual(copy, held.id, 'the copy has an id of its own')
    assert.deepEqual(await savedDataOf(second, copy), await savedDataOf(second, held.id), 'the copy is the same puzzle, history and all')
    assert.equal(await second.evaluate(() => engine.getState().canUndo), true)
  })
})

describe('the Setter page\'s thumbnail', () => {
  async function openHeld (t) {
    const { context, page } = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    // The puzzle from the link is saved and has its thumbnail before the clock stops.
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const id = await page.evaluate(() => engine.savedPuzzles.currentId())
    await holdClock(page)
    await page.evaluate(countThumbnailsInPage)
    return { page, id }
  }
  const undoSteps = async (page, id) => (await savedDataOf(page, id)).history.pu_q.command_undo.length

  it('is made once for a run of edits, after they stop, while each edit is saved', async (t) => {
    const { page, id } = await openHeld(t)
    for (const [edit, cell] of [12, 13, 14].entries()) {
      await page.evaluate(shadeInPage, cell)
      await page.clock.runFor(await pause(page) / 2)
      await settleTo(() => undoSteps(page, id), edit + 1, `edit ${edit + 1} is saved`)
    }
    assert.equal(await made(page), 0, 'none while the edits go on')
    await page.clock.runFor(await pause(page))
    assert.equal(await made(page), 1)
  })

  // Shades `cell` and returns what its thumbnail shows, which the one stored does not yet.
  async function shadeUnmade (page, id, cell) {
    await page.evaluate(shadeInPage, cell)
    const want = await page.evaluate(() => boardThumbnail())
    assert.notEqual(want, await savedThumbOf(page, id), 'the edit shows in a thumbnail')
    return want
  }

  // The page's leave event, fired by hand: whether a write begun as a page really goes away lands is the browser's to say.
  it('is current after leaving the page right after an edit', async (t) => {
    const { page, id } = await openHeld(t)
    const want = await shadeUnmade(page, id, 12)
    await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')))
    await settleTo(() => savedThumbOf(page, id), want)
  })

  it('is current after hiding the page right after an edit', async (t) => {
    const { page, id } = await openHeld(t)
    const want = await shadeUnmade(page, id, 12)
    await setPageHidden(page, true)
    await settleTo(() => savedThumbOf(page, id), want)
  })

  it('is current when the list reads it right after an edit', async (t) => {
    const { page, id } = await openHeld(t)
    const want = await shadeUnmade(page, id, 12)
    assert.equal(await page.evaluate((puzzle) => engine.savedPuzzles.thumbnail(puzzle), id), want)
  })

  it('is current when a delete is undone, and follows the next edit', async (t) => {
    const { page, id } = await openHeld(t)
    const want = await shadeUnmade(page, id, 12)
    await page.evaluate(async (puzzle) => { window.putBack = await engine.savedPuzzles.remove(puzzle) }, id)
    await page.evaluate(() => window.putBack())
    assert.equal(await savedThumbOf(page, id), want)
    const next = await shadeUnmade(page, id, 13)
    await page.clock.runFor(await pause(page))
    await settleTo(() => savedThumbOf(page, id), next)
  })

  it('is not stored for a puzzle removed in the meantime, and the puzzle open after gets its own', async (t) => {
    const { page, id } = await openHeld(t)
    await page.evaluate(holdWritesInPage, await page.evaluate(() => SAVED_INDEX_KEY))
    await page.evaluate(() => { window.removed = engine.savedPuzzles.remove(engine.savedPuzzles.currentId()) })
    // The list without the puzzle is still being written, so it is the open one, and it gets no thumbnail.
    await settleTo(() => page.evaluate(() => window.held), true)
    await page.evaluate(shadeInPage, 12)
    await page.clock.runFor(await pause(page))
    assert.equal(await made(page), 0)
    await page.evaluate(() => { window.letWrites(); return window.removed })
    const fresh = await page.evaluate(() => engine.savedPuzzles.currentId())
    assert.notEqual(fresh, id)
    await page.clock.runFor(await pause(page))
    await settleTo(async () => (await savedThumbOf(page, fresh)) !== null, true, 'the open puzzle has a thumbnail')
    assert.equal(await savedThumbOf(page, id), null)
  })

  it('is not stored for the puzzle open before, once another has taken its id', async (t) => {
    const { page, id } = await openHeld(t)
    const before = await savedThumbOf(page, id)
    await page.evaluate(holdWritesInPage, await page.evaluate(() => SAVED_INDEX_KEY))
    await page.evaluate(shadeInPage, 12)
    await page.clock.runFor(1)
    // The new puzzle's own save waits behind the held one, so the thumbnail still waiting is the old puzzle's.
    await page.evaluate(() => { engine.savedPuzzles.openAsNew() })
    await page.clock.runFor(await pause(page))
    assert.equal(await made(page), 0)
    assert.equal(await savedThumbOf(page, id), before)
  })
})

describe('the Setter page\'s save of a long history', () => {
  async function openLong (t) {
    const link = await editLink()
    const { context, page } = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    await page.evaluate(shadeManyInPage, 600)
    await page.evaluate(() => engine.savedPuzzles.keep())
    await page.evaluate(() => engine.savedPuzzles.keep())
    const id = await page.evaluate(() => engine.savedPuzzles.currentId())
    return { page, id }
  }
  // The stacks an entry holds: each layer's undo and redo.
  const inPage = async (page) => JSON.parse(await page.evaluate(historyStacksInPage)).map(([undo, redo]) => [undo, redo])
  const stored = async (page, id) => {
    const { history } = await savedDataOf(page, id)
    // Through JSON as the page's stacks are, which reads a missing timestamp as null.
    return JSON.parse(JSON.stringify(Object.values(history).map((layer) => [layer.command_undo, layer.command_redo])))
  }

  it('writes only what changed since the save before', async (t) => {
    const { page } = await openLong(t)
    await page.evaluate(countWrittenEntriesInPage)
    await page.evaluate(shadeManyInPage, 1)
    await page.evaluate(() => engine.savedPuzzles.keep())
    const written = await page.evaluate(() => window.entriesWritten)
    assert.equal(written > 0 && written <= await entriesPerEdit(page), true, `${written} entries written`)
  })

  it('leaves no block of a deleted puzzle, and puts its history back with it', async (t) => {
    const { page, id } = await openLong(t)
    const before = await stored(page, id)
    const prefix = await page.evaluate((puzzle) => `${HISTORY_CHUNK_PREFIX}${SAVED_PUZZLE_KEY(puzzle)}:`, id)
    const blocks = () => page.evaluate((start) => localforage.keys().then((keys) => keys.filter((key) => key.startsWith(start)).length), prefix)
    assert.equal(await blocks() > 0, true, 'the history had blocks')
    await page.evaluate(async (puzzle) => { window.putBack = await engine.savedPuzzles.remove(puzzle) }, id)
    assert.equal(await blocks(), 0)
    await page.evaluate(() => window.putBack())
    assert.deepEqual(await stored(page, id), before)
  })

  it('stores the entries a change of board size renumbers', async (t) => {
    const { page, id } = await openLong(t)
    await page.evaluate(widenBoardInPage)
    await page.evaluate(() => engine.savedPuzzles.keep())
    assert.deepEqual(await stored(page, id), await inPage(page))
  })
})

describe('leaving a puzzle whose last change could not be saved', () => {
  const unsavedDialog = (page) => page.getByRole('dialog', { name: 'This puzzle has an unsaved change' })
  const currentId = (page) => page.evaluate(() => engine.savedPuzzles.currentId())

  async function openWithAnotherSaved (t) {
    const { context, page } = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    const base = page.url().split('#')[0]
    await reopen(page, base + await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 2)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.evaluate(refuseWritesInPage)
    await typeGivens(page, 1)
    return { page, id: await currentId(page) }
  }

  const startNewGrid = async (page) => {
    await chooseSetterItem(page, 'New grid')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
  }
  const openOther = async (page) => {
    await chooseSetterItem(page, 'Saved puzzles')
    await rows(page).nth(1).locator('.ui-puzzle-open').click()
  }

  for (const [name, leave, anyway] of [['opening another Saved puzzle', openOther, 'Open anyway'], ['New grid', startNewGrid, 'Make it anyway']]) {
    it(`stops ${name}, says why, and goes ahead when asked to`, async (t) => {
      const { page, id } = await openWithAnotherSaved(t)
      await leave(page)
      await unsavedDialog(page).waitFor()
      assert.equal(await page.getByText(/could not be saved.*the storage is full/).isVisible(), true)
      assert.equal(await currentId(page), id)
      assert.deepEqual(await page.evaluate(numbersByLayerInPage), { problem: [[7, '1']], solution: [] })
      await page.getByRole('button', { name: anyway, exact: true }).click()
      // Another puzzle reloads the page; a new grid the storage refuses stays on this one, its given gone.
      await settleTo(async () => page.evaluate(numbersByLayerInPage).catch(() => null), { problem: [], solution: [] }, undefined, { patient: true })
      assert.notEqual(await currentId(page), id)
    })
  }

  it('leaves on "Open anyway" with no second question from the browser', async (t) => {
    const { page } = await openWithAnotherSaved(t)
    const asked = answerLeaving(page, { leave: true })
    await openOther(page)
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Open anyway', exact: true }).click()])
    assert.deepEqual(asked, [])
  })

  it('has the browser ask again after a setter who said "Open anyway" stays at its question', async (t) => {
    const { page } = await openWithAnotherSaved(t)
    const asked = answerLeaving(page, { leave: false })
    await page.evaluate(() => { UserSettings.reload_button = 1 })
    await openOther(page)
    await page.getByRole('button', { name: 'Open anyway', exact: true }).click()
    await settleTo(() => asked, ['beforeunload'])
    await page.evaluate(() => { UserSettings.reload_button = 2 })
    await reloadAndStay(page)
  })
})

describe('leaving the Setter page while a change is not saved', () => {
  const whenWritten = (page) => page.evaluate(() => engine.savedPuzzles.whenWritten())
  const givens = async (page) => (await numbersOf(page)).problem

  async function openSaved (t, link) {
    const { context, page } = await openPenpa(browser(), link ?? await editLink(), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    await whenWritten(page)
    return page
  }

  it('asks while the save is held back, and not once it has landed', async (t) => {
    const page = await openSaved(t)
    await page.evaluate(holdWritesInPage)
    await typeGivens(page, 1)
    await reloadAndStay(page)
    await page.evaluate(() => window.letWrites())
    await whenWritten(page)
    await reloadUnasked(page)
    assert.deepEqual(await givens(page), [[7, '1']])
  })

  it('asks for a change made in the same task, before its save has begun', async (t) => {
    const page = await openSaved(t)
    await typeGivens(page, 1)
    await whenWritten(page)
    await reloadAndStay(page, shadeInPage, 12)
    await whenWritten(page)
    await reloadUnasked(page)
    assert.equal(await historyLength(page), 2)
  })

  it('asks while a change waits behind a save that is being written, until both have landed', async (t) => {
    const page = await openSaved(t)
    // Each write to the list waits for a release of its own.
    await page.evaluate(() => {
      const setItem = localforage.setItem.bind(localforage)
      window.waiting = []
      localforage.setItem = async (key, value) => {
        if (key === SAVED_INDEX_KEY) await new Promise((resolve) => window.waiting.push(resolve))
        return setItem(key, value)
      }
    })
    const waiting = () => page.evaluate(() => window.waiting.length)
    await typeGivens(page, 1)
    await settleTo(waiting, 1)
    await page.evaluate(shadeInPage, 12)
    await page.evaluate(() => window.waiting[0]())
    await settleTo(waiting, 2, 'the first save has landed and the second is being written')
    await reloadAndStay(page)
    await page.evaluate(() => window.waiting[1]())
    await whenWritten(page)
    await reloadUnasked(page)
    assert.equal(await historyLength(page), 2)
  })

  it('asks after a save that failed, until a later one lands', async (t) => {
    const page = await openSaved(t)
    await page.evaluate(refuseWritesInPage)
    await typeGivens(page, 1)
    await settleTo(() => notice(page), 'Could not save this puzzle: the storage is fullDismiss')
    await reloadAndStay(page)
    await page.evaluate(() => window.letWrites())
    await page.evaluate(shadeInPage, 12)
    await whenWritten(page)
    await reloadUnasked(page)
    assert.equal(await historyLength(page), 2)
  })

  it('asks for the first change to a blank grid', async (t) => {
    const page = await openSaved(t, '')
    assert.deepEqual(await page.evaluate(() => engine.savedPuzzles.list()), [], 'the blank grid has no entry')
    await page.evaluate(holdWritesInPage)
    await typeGivens(page, 1)
    await reloadAndStay(page)
    await page.evaluate(() => window.letWrites())
    await whenWritten(page)
    await reloadUnasked(page)
    assert.deepEqual(await givens(page), [[7, '1']])
  })

  it('asks nothing after the puzzle whose save failed is deleted', async (t) => {
    const page = await openSaved(t)
    await page.evaluate(refuseWritesInPage)
    await typeGivens(page, 1)
    await settleTo(() => notice(page), 'Could not save this puzzle: the storage is fullDismiss')
    await page.evaluate(() => {
      window.letWrites()
      return engine.savedPuzzles.remove(engine.savedPuzzles.currentId())
    })
    await reloadUnasked(page)
  })

  it('asks nothing as another Saved puzzle or a New grid opens after a change', async (t) => {
    const page = await openSaved(t)
    await reopen(page, page.url().split('#')[0] + await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 2)
    const asked = answerLeaving(page, { leave: false })
    const leaveBy = async (button) => {
      await Promise.all([page.waitForEvent('load'), button.click()])
      await waitForDesk(page)
    }
    await typeGivens(page, 1)
    await chooseSetterItem(page, 'Saved puzzles')
    await leaveBy(rows(page).nth(1).locator('.ui-puzzle-open'))
    await typeGivens(page, 1)
    await chooseSetterItem(page, 'New grid')
    await leaveBy(page.getByRole('button', { name: 'Create', exact: true }))
    assert.deepEqual(asked, [])
  })
})

describe('a change the storage takes on the next try', () => {
  it('is saved as New grid is made, with nothing asked', async (t) => {
    const { context, page } = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.evaluate(refuseWritesInPage)
    await typeGivens(page, 1)
    await settleTo(() => notice(page), 'Could not save this puzzle: the storage is fullDismiss')
    await page.evaluate(() => window.letWrites())
    const id = await page.evaluate(() => engine.savedPuzzles.currentId())
    await chooseSetterItem(page, 'New grid')
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Create', exact: true }).click()])
    await waitForDesk(page)
    assert.equal((await savedDataOf(page, id)).history.pu_q.command_undo.length, 1)
  })
})

describe('a blank grid', () => {
  it('is not listed until its first change, and a reload then brings it back', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    assert.deepEqual(await page.evaluate(() => engine.savedPuzzles.list()), [])
    await reloadUnasked(page)
    assert.deepEqual(await page.evaluate(() => engine.savedPuzzles.list()), [])
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await reloadUnasked(page)
    assert.deepEqual((await numbersOf(page)).problem, [[7, '1']])
  })
})

describe('staying at "Leave site?" after picking another Saved puzzle', () => {
  it('forgets the pick, so a later reload opens the puzzle in view', async (t) => {
    const { context, page } = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await reopen(page, page.url().split('#')[0] + await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 2)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    const inView = await page.evaluate(() => engine.savedPuzzles.currentId())
    const asked = answerLeaving(page, { leave: false })
    await page.evaluate(() => { UserSettings.reload_button = 1 })
    await chooseSetterItem(page, 'Saved puzzles')
    await rows(page).nth(1).locator('.ui-puzzle-open').click()
    await settleTo(() => asked, ['beforeunload'])
    await page.evaluate(() => { UserSettings.reload_button = 2 })
    await reloadUnasked(page)
    assert.equal(await page.evaluate(() => engine.savedPuzzles.currentId()), inView)
  })
})

describe('two tabs writing the list at once', () => {
  it('lists every puzzle', async (t) => {
    const { context, page: first } = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(first)
    await settleTo(async () => (await indexOf(first))?.length, 1)
    const second = await context.newPage()
    await second.goto(first.url().split('#')[0])
    await waitForDesk(second)
    await settleTo(async () => (await indexOf(second))?.length, 2)
    const tabs = [first, second]
    await Promise.all(tabs.map((page) => page.evaluate(slowReadsInPage, 'chinstrap-edit-saved-v1')))
    for (let round = 0; round < 5; round++) {
      await first.evaluate(() => localforage.removeItem(SAVED_INDEX_KEY))
      await Promise.all(tabs.map((page) => page.evaluate(() => engine.savedPuzzles.keep())))
      assert.equal((await indexOf(first)).length, 2, `round ${round}`)
    }
  })
})
