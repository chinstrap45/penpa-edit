/* global HISTORY_CHUNK, HISTORY_CHUNK_PREFIX, HistoryStore, PuzzleHistory, SolveProgress, UnsolvedPuzzles -- progress_autosave.js defines them in the page */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { board, refuseStorageInPage, setPageHidden, setTool, shadeInPage, storedSolveProgress as ownEntry, typedDigits, useBrowser, waitForDesk } from './page.mjs'
import { clickCell, duplicateLinkInPage } from './replay.mjs'
import { refuseWritesInPage } from './setter-page.mjs'
import { settleTo } from './settle.mjs'
import { countThumbnailsInPage, countWrittenEntriesInPage, entriesPerEdit, historyStacksInPage, holdClock, holdWritesInPage, reloadAndStay, reloadUnasked, strayChunks, thumbnailsMade as made } from './saving.mjs'
import { openNumberBoard, shadeManyInPage } from './boards.mjs'

const browser = useBrowser()

const CELL = 12
const OTHER_CELL = 13
const SHADED = 2
const NUMBER_TOOL = { mode: 'number', submode: '1' }

const penpaEntry = (page) => page.evaluate(() => localforage.getItem(PenpaProgress.getHash(pu.url)))
const entered = async (page) => (await board(page)).entered
const saveNow = (page) => settleTo(() => page.evaluate(() => engine.saveProgress()), true)

// Puts an entry where Penpa+'s own save would, as that save writes it.
async function storePenpaEntry (page) {
  const link = await page.evaluate(duplicateLinkInPage)
  await page.evaluate((text) => localforage.setItem(PenpaProgress.getHash(pu.url), text), link)
}

async function reload (page) {
  await page.reload()
  await waitForDesk(page)
}

async function typeDigit (page, cell, digit) {
  await setTool(page, NUMBER_TOOL)
  await clickCell(page, cell)
  await page.keyboard.press(digit)
  await settleTo(async () => (await typedDigits(page)).includes(digit), true, 'the digit is on the board')
}

async function open (t) {
  const opened = await openNumberBoard(browser())
  t.after(() => opened.context.close())
  return opened.page
}

async function walk (page, action) {
  const states = []
  while (await page.evaluate((name) => engine[name](), action)) {
    states.push(await entered(page))
  }
  return states
}

describe('solve progress across a reload', () => {
  it('opens with the same board and walks the same undo and redo states', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await page.evaluate(shadeInPage, SHADED)
    await typeDigit(page, OTHER_CELL, '8')
    await page.evaluate(() => { engine.undo(); engine.undo(); engine.redo() })
    const walkAll = async () => {
      const redone = await walk(page, 'redo')
      const undone = await walk(page, 'undo')
      await page.evaluate(() => { engine.redo(); engine.redo() })
      return { redone, undone }
    }
    const before = await walkAll()
    assert.deepEqual([before.redone.length, before.undone.length], [1, 3], 'the walk covers every state')
    const boardBefore = await entered(page)

    await saveNow(page)
    await reload(page)
    assert.deepEqual(await entered(page), boardBefore)
    assert.deepEqual(await walkAll(), before)
  })

  it('keeps the history out of the stored link', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await typeDigit(page, OTHER_CELL, '8')
    await page.evaluate(() => engine.undo())
    await saveNow(page)
    const { link, history } = await ownEntry(page)
    assert.deepEqual([history.pu_a.command_undo.length, history.pu_a.command_redo.length, history.pu_a.command_replay.length > 0], [1, 1, true])
    const stacks = await page.evaluate((url) => {
      let text = decrypt_data(window.penpaLink.param(url.slice(url.indexOf('#')), 'p'))
      for (let i = COMPRESS_SUB.length - 1; i >= 0; i--) text = text.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0])
      const lines = text.split('\n')
      return lines.filter((line) => line.includes('"command_undo"')).map((line) => JSON.parse(line))
        .flatMap((layer) => [layer.command_undo, layer.command_redo, layer.command_replay].map((stack) => stack.__a.length))
    }, link)
    assert.deepEqual(stacks, new Array(12).fill(0))
    assert.deepEqual(await page.evaluate(() => engine.getState().historyLength), 1, 'the page keeps its own history after a save')
  })

  it('keeps the time spent after the last change', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await saveNow(page)
    const stored = JSON.stringify(await ownEntry(page))
    // The page's leave event, fired by hand: a reload does not wait for the write the event starts.
    await page.evaluate(() => {
      sw_timer.stop()
      sw_timer.start({ precision: 'secondTenths', startValues: { minutes: 42 } })
      window.dispatchEvent(new Event('beforeunload'))
    })
    await settleTo(async () => JSON.stringify(await ownEntry(page)) !== stored, true, 'leaving the page saved')
    await reload(page)
    assert.equal(await page.evaluate(() => sw_timer.getTimeValues().minutes), 42)
  })

  it('undoes a change made after the reload without taking one made before it', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await saveNow(page)
    const before = await entered(page)
    await reload(page)
    await typeDigit(page, OTHER_CELL, '8')
    await page.evaluate(() => engine.undo())
    assert.deepEqual(await entered(page), before)
  })

  it('opens the board, with no history, when the stored history is damaged', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await saveNow(page)
    const warnings = []
    page.on('console', (message) => { if (message.type() === 'warning') warnings.push(message.text()) })
    // Saving is off for the rest of this visit, so the save on leaving does not repair the entry.
    await page.evaluate(async () => {
      UserSettings.save_current_puzzle = false
      const key = SolveProgress.key(PenpaProgress.getHash(pu.url))
      const stored = await localforage.getItem(key)
      await localforage.setItem(key, { link: stored.link, history: null })
    })
    await reload(page)
    assert.deepEqual(await typedDigits(page), ['7'])
    assert.equal(await page.evaluate(() => engine.undo()), false)
    assert.equal(warnings.some((text) => text.includes('could not restore the undo history')), true, warnings.join('\n'))
  })
})

describe('leaving the solve page while a change is not saved', () => {
  it('asks while the save is held back, and not once it has landed', async (t) => {
    const page = await open(t)
    await saveNow(page)
    await page.evaluate(holdWritesInPage)
    await typeDigit(page, CELL, '7')
    await reloadAndStay(page)
    await page.evaluate(() => window.letWrites())
    await saveNow(page)
    await reloadUnasked(page)
    assert.deepEqual(await typedDigits(page), ['7'])
  })

  it('asks for a change made in the same task, before its save has begun', async (t) => {
    const page = await open(t)
    await clickCell(page, CELL)
    await saveNow(page)
    await reloadAndStay(page, shadeInPage, SHADED)
    await saveNow(page)
    await reloadUnasked(page)
    assert.equal(await page.evaluate(() => engine.getState().historyLength), 1)
  })

  it('asks after a save that failed, until a later one lands', async (t) => {
    const page = await open(t)
    await saveNow(page)
    await page.evaluate(() => {
      window.failures = 0
      engine.on('saveFailed', () => window.failures++)
    })
    await page.evaluate(refuseWritesInPage)
    await typeDigit(page, CELL, '7')
    await settleTo(() => page.evaluate(() => window.failures > 0), true)
    await reloadAndStay(page)
    await page.evaluate(() => window.letWrites())
    await saveNow(page)
    await reloadUnasked(page)
    assert.deepEqual(await typedDigits(page), ['7'])
  })

  // The save that fills a block of the history writes it after its head, so the next save can land first.
  it('asks nothing once every save has landed, the older one last', async (t) => {
    const page = await open(t)
    await clickCell(page, CELL)
    await page.evaluate(shadeManyInPage, await page.evaluate(() => HISTORY_CHUNK) - 1)
    await saveNow(page)
    await page.evaluate(holdWritesInPage, await page.evaluate(() => HISTORY_CHUNK_PREFIX))
    await page.evaluate(shadeInPage, SHADED)
    const older = page.evaluate(() => engine.saveProgress())
    await settleTo(() => page.evaluate(() => window.held), true, 'the older save waits for its block')
    await page.evaluate(shadeInPage, OTHER_CELL)
    await saveNow(page)
    await page.evaluate(() => window.letWrites())
    await older
    await reloadUnasked(page)
  })

  for (const [name, stopKeeping] of [
    ['saving is off', () => engine.setSetting('local_storage', false)],
    ['the progress was cleared', () => engine.clearSavedProgress()],
    ['the page shows a replay', () => { pu.replay = true }]
  ]) {
    it(`asks nothing where no progress is kept: ${name}`, async (t) => {
      const page = await open(t)
      await clickCell(page, CELL)
      await saveNow(page)
      await page.evaluate(stopKeeping)
      await page.evaluate(shadeInPage, SHADED)
      await reloadUnasked(page)
    })
  }
})

describe('a puzzle whose only saved progress is a Penpa+ entry', () => {
  it('opens with that progress, and the next change makes our entry', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    // Penpa+'s entry in place of ours; saving is off so leaving the page does not write ours back.
    await storePenpaEntry(page)
    await page.evaluate(async () => {
      UserSettings.save_current_puzzle = false
      await SolveProgress.remove(PenpaProgress.getHash(pu.url))
    })
    await reload(page)
    assert.deepEqual(await typedDigits(page), ['7'])
    assert.equal(await page.evaluate(() => engine.undo()), true, 'Penpa+\'s own undo came with it')
    await page.evaluate(() => engine.redo())
    await typeDigit(page, OTHER_CELL, '8')
    await settleTo(async () => (await ownEntry(page))?.history.pu_a.command_undo.length, 2)
  })

  it('opens from that progress, and warns, when our entry holds no link', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await storePenpaEntry(page)
    const warnings = []
    page.on('console', (message) => { if (message.type() === 'warning') warnings.push(message.text()) })
    await page.evaluate(async () => {
      UserSettings.save_current_puzzle = false
      await localforage.setItem(SolveProgress.key(PenpaProgress.getHash(pu.url)), { link: 5 })
    })
    await reload(page)
    assert.deepEqual(await typedDigits(page), ['7'])
    assert.equal(warnings.some((text) => text.includes('the saved progress is damaged')), true, warnings.join('\n'))
  })
})

describe('Clear progress', () => {
  it('removes both entries, and a reload opens the puzzle fresh', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await saveNow(page)
    await storePenpaEntry(page)
    await page.evaluate(() => engine.clearSavedProgress())
    assert.deepEqual([await ownEntry(page), await penpaEntry(page)], [null, null])
    await reload(page)
    assert.deepEqual(await typedDigits(page), [])
  })
})

describe('Penpa+\'s close-time save', () => {
  it('writes nothing on the solve page', async (t) => {
    const page = await open(t)
    await typeDigit(page, CELL, '7')
    await settleTo(async () => (await ownEntry(page)) !== null, true, 'the autosave wrote')
    await page.evaluate(async () => {
      await SolveProgress.remove(PenpaProgress.getHash(pu.url))
      await PenpaProgress.save()
    })
    assert.deepEqual([await ownEntry(page), await penpaEntry(page)], [null, null])
  })
})

describe('an older tab of one solve', () => {
  const savedEntries = async (page) => (await ownEntry(page)).history.pu_a.command_undo.length

  // A tab hears of another's save by a message and through localStorage, which a slow machine can deliver after that save returns.
  const untilTold = (page) => settleTo(() => page.evaluate(() => HistoryStore.superseded(SolveProgress.key(PenpaProgress.getHash(pu.url)))), true)

  async function openBehind (t) {
    const older = await open(t)
    await typeDigit(older, CELL, '7')
    await saveNow(older)
    const newer = await openSecond(older)
    await typeDigit(newer, OTHER_CELL, '8')
    await typeDigit(newer, OTHER_CELL + 1, '9')
    await saveNow(newer)
    assert.equal(await savedEntries(newer), 3)
    await untilTold(older)
    return { older, newer }
  }

  for (const [name, leave] of [
    ['hidden', (page) => setPageHidden(page, true)],
    ['left', (page) => page.evaluate(() => window.dispatchEvent(new Event('beforeunload')))]
  ]) {
    it(`writes nothing over the newer save when it is ${name}`, async (t) => {
      const { older, newer } = await openBehind(t)
      await leave(older)
      // The leaving save asks for its write before this read, and IndexedDB runs them in order.
      assert.equal(await savedEntries(older), 3)
      assert.equal(await savedEntries(newer), 3)
    })
  }

  it('writes nothing over the newer save when only its tool changes', async (t) => {
    const { older } = await openBehind(t)
    await setTool(older, { mode: 'surface' })
    await saveNow(older)
    assert.equal(await savedEntries(older), 3)
  })

  it('writes nothing over the newer save when a redo with nothing to redo is pressed', async (t) => {
    const { older } = await openBehind(t)
    await older.keyboard.press('Control+y')
    await saveNow(older)
    assert.equal(await savedEntries(older), 3)
  })

  it('writes nothing over the newer save when localStorage is full', async (t) => {
    const older = await open(t)
    // No writer's name is kept, in either tab.
    const names = { prefix: 'chinstrap-history-v1:' }
    await older.evaluate(refuseStorageInPage, names)
    await typeDigit(older, CELL, '7')
    await saveNow(older)
    const newer = await openSecond(older)
    await newer.evaluate(refuseStorageInPage, names)
    await typeDigit(newer, OTHER_CELL, '8')
    await typeDigit(newer, OTHER_CELL + 1, '9')
    await saveNow(newer)
    await untilTold(older)
    await setPageHidden(older, true)
    assert.equal(await savedEntries(older), 3)
  })

  it('makes no thumbnail over the newer save\'s', async (t) => {
    const older = await open(t)
    await holdClock(older)
    await older.evaluate(countThumbnailsInPage)
    await typeDigit(older, CELL, '7')
    await saveNow(older)
    const newer = await openSecond(older)
    await typeDigit(newer, OTHER_CELL, '8')
    await saveNow(newer)
    await untilTold(older)
    await setPageHidden(older, true)
    assert.equal(await made(older), 0, 'the one waiting is not made')
  })

  it('saves its board once that changes, the later save winning', async (t) => {
    const { older } = await openBehind(t)
    await typeDigit(older, OTHER_CELL, '5')
    await saveNow(older)
    assert.equal(await savedEntries(older), 2)
  })
})

// Past several of HistoryStore's blocks.
const LONG = 600

const stacks = (page) => page.evaluate(historyStacksInPage)
const headKey = (page) => page.evaluate(() => SolveProgress.key(PenpaProgress.getHash(pu.url)))
const NO_STRAYS = { unnamed: [], gone: [] }

// Saved twice, so the second head names the blocks the first one wrote.
async function openLong (t) {
  const page = await open(t)
  await page.evaluate(shadeManyInPage, LONG)
  await saveNow(page)
  await saveNow(page)
  return page
}

const writerName = async (page) => page.evaluate((key) => localStorage.getItem(`${HISTORY_CHUNK_PREFIX}${key}:writer`), await headKey(page))

// A slow machine can deliver another tab's localStorage write after that tab's save returns, so this waits for `reader` to hold the
// name `writer` saved last.
const untilSeen = async (reader, writer) => settleTo(() => writerName(reader), await writerName(writer))

async function openSecond (page) {
  const second = await page.context().newPage()
  await second.goto(page.url())
  await waitForDesk(second)
  // Opening the desk does not wait for the save the second tab makes as it loads. Until the first tab sees one, it takes the history
  // for its own, and its next save lists no blocks to clear up (#1229).
  await saveNow(second)
  await untilSeen(page, second)
  return second
}

// Saves `page` once more, and checks a reload brings back every entry of its history.
async function savedWhole (page, other) {
  await saveNow(page)
  await saveNow(page)
  assert.deepEqual((await strayChunks(page, await headKey(page))).gone, [])
  const before = await stacks(page)
  await other.close()
  await reload(page)
  await settleTo(() => stacks(page), before)
}

describe('the save of a long history', () => {
  it('writes only what changed since the save before', async (t) => {
    const page = await openLong(t)
    await page.evaluate(countWrittenEntriesInPage)
    await page.evaluate(shadeManyInPage, 1)
    await saveNow(page)
    const written = await page.evaluate(() => window.entriesWritten)
    assert.equal(written > 0 && written <= await entriesPerEdit(page), true, `${written} entries written`)
  })

  // The load itself saves, so this compares block ids across the reload instead of counting one save's writes.
  it('keeps the blocks of a reloaded history that have not changed', async (t) => {
    const page = await openLong(t)
    const blockIds = async () => page.evaluate(async (key) => Object.values((await localforage.getItem(key)).stacks).flatMap(({ chunks }) => chunks), await headKey(page))
    const saved = await blockIds()
    assert.equal(saved.length > 4, true, `${saved.length} blocks named`)
    const before = await stacks(page)
    // The saves made as the page leaves change only the clock, and may be cut off after they were asked for.
    await page.evaluate((key) => {
      const setItem = localforage.setItem.bind(localforage)
      localforage.setItem = (name, value) => name === key ? new Promise(() => {}) : setItem(name, value)
    }, await headKey(page))
    await reload(page)
    await settleTo(() => stacks(page), before)
    await page.evaluate(shadeManyInPage, 1)
    await saveNow(page)
    const now = await blockIds()
    assert.deepEqual(saved.filter((id) => !now.includes(id)), [], 'every block is still named')
  })

  it('restores every stack entry for entry, after undo, redo and a new edit, twice over', async (t) => {
    const page = await openLong(t)
    for (let round = 0; round < 2; round++) {
      // A long walk back past a chunk or two, part of the way forward, a save, then an edit that drops the redo stack.
      await page.evaluate(() => { for (let i = 0; i < 300; i++) engine.undo(); for (let i = 0; i < 20; i++) engine.redo() })
      await saveNow(page)
      await page.evaluate(shadeManyInPage, 140)
      await page.evaluate(() => { engine.undo(); engine.undo() })
      await saveNow(page)
      await saveNow(page)
      assert.deepEqual(await strayChunks(page, await headKey(page)), NO_STRAYS)
      const before = await stacks(page)
      await reload(page)
      await settleTo(() => stacks(page), before)
    }
  })

  it('loads a progress stored whole, as `{ link, history }`', async (t) => {
    const page = await openLong(t)
    const before = await stacks(page)
    await page.evaluate(async () => {
      UserSettings.save_current_puzzle = false
      const hash = PenpaProgress.getHash(pu.url)
      await localforage.setItem(SolveProgress.key(hash), await SolveProgress.read(hash))
    })
    await reload(page)
    await settleTo(() => stacks(page), before)
  })

  it('keeps the history whole when a second tab saved the same puzzle in between', async (t) => {
    const page = await openLong(t)
    const second = await openSecond(page)
    await second.evaluate(() => { for (let i = 0; i < 200; i++) engine.undo() })
    await second.evaluate(shadeManyInPage, 1)
    await saveNow(second)
    await second.evaluate(() => { UserSettings.save_current_puzzle = false })
    await page.evaluate(shadeManyInPage, 1)
    await saveNow(page)
    await saveNow(page)
    assert.deepEqual(await strayChunks(page, await headKey(page)), NO_STRAYS)
    const before = await stacks(page)
    await second.close()
    await reload(page)
    await settleTo(() => stacks(page), before)
  })

  // The first tab's cleanup lists the stored blocks while the second one's are new, and deletes only once the second has saved.
  it('keeps the blocks a second tab stores while the first one clears up', async (t) => {
    const page = await openLong(t)
    const second = await openSecond(page)
    await page.evaluate(() => {
      const keys = localforage.keys.bind(localforage)
      localforage.keys = async () => {
        window.clearingUp = true
        await new Promise((resolve) => { window.goOn = resolve })
        return keys()
      }
      window.firstSave = SolveProgress.write(PenpaProgress.getHash(pu.url))
      UserSettings.save_current_puzzle = false
    })
    await settleTo(() => page.evaluate(() => window.clearingUp), true)
    await second.evaluate(shadeManyInPage, 1)
    await saveNow(second)
    await page.evaluate(async () => {
      window.goOn()
      await window.firstSave
    })
    await savedWhole(second, page)
  })

  // The two storages take the tabs' writes in opposite orders: the writer's name ends as the second tab's, the head as the first one's.
  it('keeps the blocks of a second tab whose head the first one wrote over', async (t) => {
    const page = await openLong(t)
    const second = await openSecond(page)
    await page.evaluate(() => {
      const setItem = localforage.setItem.bind(localforage)
      const head = SolveProgress.key(PenpaProgress.getHash(pu.url))
      const secondSaved = new Promise((resolve) => { window.goOn = resolve })
      localforage.setItem = async (key, value) => {
        if (key === head) {
          await secondSaved
        }
        return setItem(key, value)
      }
      window.firstSave = SolveProgress.write(PenpaProgress.getHash(pu.url))
      UserSettings.save_current_puzzle = false
    })
    await second.evaluate(shadeManyInPage, 1)
    await saveNow(second)
    await page.evaluate(async () => {
      window.goOn()
      await window.firstSave
    })
    await second.evaluate(shadeManyInPage, 1)
    await savedWhole(second, page)
  })

  // The opposite order: the writer's name ends as the second tab's, and the head as the first one's, which names stored blocks.
  it('keeps the blocks of the first tab whose head lands over the second one while that one clears up', async (t) => {
    const page = await openLong(t)
    const second = await openSecond(page)
    // A change, or the first tab leaves the second one's newer save alone. Its second save names the blocks the first one stored.
    await page.evaluate(shadeManyInPage, 1)
    await saveNow(page)
    await saveNow(page)
    await untilSeen(second, page)
    await page.evaluate(() => {
      const setItem = localforage.setItem.bind(localforage)
      const head = SolveProgress.key(PenpaProgress.getHash(pu.url))
      const letThrough = new Promise((resolve) => { window.goOn = resolve })
      localforage.setItem = async (key, value) => {
        if (key === head) {
          await letThrough
        }
        return setItem(key, value)
      }
      window.lateSave = SolveProgress.write(PenpaProgress.getHash(pu.url))
      UserSettings.save_current_puzzle = false
    })
    await second.evaluate(() => {
      const keys = localforage.keys.bind(localforage)
      localforage.keys = async () => {
        window.clearingUp = true
        await new Promise((resolve) => { window.goOn = resolve })
        return keys()
      }
      window.itsSave = SolveProgress.write(PenpaProgress.getHash(pu.url))
      UserSettings.save_current_puzzle = false
    })
    await settleTo(() => second.evaluate(() => window.clearingUp), true)
    await page.evaluate(async () => {
      window.goOn()
      await window.lateSave
    })
    const lateHead = await page.evaluate((key) => localforage.getItem(key), await headKey(page))
    assert.equal(Object.values(lateHead.stacks).some(({ chunks }) => chunks.length > 0), true, 'the late head names blocks')
    await second.evaluate(async () => {
      window.goOn()
      await window.itsSave
    })
    assert.deepEqual((await strayChunks(page, await headKey(page))).gone, [])
    const before = await stacks(page)
    await second.close()
    await reload(page)
    await settleTo(() => stacks(page), before)
  })

  it('names no block that the first tab removed since the second one read its head', async (t) => {
    const page = await openLong(t)
    const second = await openSecond(page)
    await second.evaluate(() => { UserSettings.save_current_puzzle = false })
    await saveNow(page)
    await saveNow(page)
    await second.evaluate(async () => {
      const { history } = await SolveProgress.read(PenpaProgress.getHash(pu.url))
      PuzzleHistory.restore(history, SolveProgress.stacks)
    })
    await page.evaluate(() => { for (let i = 0; i < 200; i++) engine.undo() })
    await page.evaluate(shadeManyInPage, 1)
    await saveNow(page)
    await page.evaluate(() => { UserSettings.save_current_puzzle = false })
    await second.evaluate(() => { UserSettings.save_current_puzzle = true })
    await second.evaluate(shadeManyInPage, 1)
    await savedWhole(second, page)
  })

  it('stores no blocks when the storage refuses the head', async (t) => {
    const page = await open(t)
    await page.evaluate(() => {
      const setItem = localforage.setItem.bind(localforage)
      const head = SolveProgress.key(PenpaProgress.getHash(pu.url))
      localforage.setItem = (key, value) => key === head ? Promise.reject(new Error('refused')) : setItem(key, value)
    })
    await page.evaluate(shadeManyInPage, LONG)
    const refused = await page.evaluate(() => SolveProgress.write(PenpaProgress.getHash(pu.url)).then(() => false, () => true))
    assert.equal(refused, true)
    assert.deepEqual((await strayChunks(page, await headKey(page))).unnamed, [])
  })

  it('puts the history back with a puzzle removed from Unsolved puzzles and put back', async (t) => {
    const page = await openLong(t)
    const before = await stacks(page)
    await page.evaluate(async () => {
      UserSettings.save_current_puzzle = false
      const putBack = await UnsolvedPuzzles.remove(PenpaProgress.getHash(pu.url))
      await putBack()
    })
    await reload(page)
    await settleTo(() => stacks(page), before)
  })

  it('keeps in the head a block the storage refused', async (t) => {
    const page = await open(t)
    await page.evaluate(() => {
      const setItem = localforage.setItem.bind(localforage)
      localforage.setItem = (key, value) => key.startsWith(HISTORY_CHUNK_PREFIX) ? Promise.reject(new Error('refused')) : setItem(key, value)
    })
    await page.evaluate(shadeManyInPage, LONG)
    await saveNow(page)
    await saveNow(page)
    const before = await stacks(page)
    await reload(page)
    await settleTo(() => stacks(page), before)
  })

  it('restores no history, and says so, when a block of it is lost', async (t) => {
    const page = await openLong(t)
    const warnings = []
    page.on('console', (message) => { if (message.type() === 'warning') warnings.push(message.text()) })
    await page.evaluate(async () => {
      UserSettings.save_current_puzzle = false
      await localforage.removeItem((await localforage.keys()).find((key) => key.startsWith(HISTORY_CHUNK_PREFIX)))
    })
    await reload(page)
    await settleTo(() => warnings.some((text) => text.includes('could not restore the undo history')), true)
    assert.equal(await page.evaluate(() => engine.getState().historyLength), 0)
  })

  it('leaves no chunk behind when the progress is cleared', async (t) => {
    const page = await openLong(t)
    const key = await headKey(page)
    await page.evaluate(() => engine.clearSavedProgress())
    assert.deepEqual(await page.evaluate((k) => localforage.keys().then((keys) => keys.filter((name) => name.includes(k))), key), [])
  })
})
