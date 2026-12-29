// The list behind Saved puzzles and Unsolved puzzles (docs/js/kept_list.js), run through both over an in-memory store.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import vm from 'node:vm'
import { loadScripts, memoryStorage, plain } from './ui-sandbox.mjs'

const SAVED_INDEX = 'chinstrap-edit-saved-v1'
const UNSOLVED_INDEX = 'chinstrap-unsolved-v1'
const savedData = (id) => `${SAVED_INDEX}:${id}`
const savedThumb = (id) => `${savedData(id)}:thumb`
const unsolvedThumb = (hash) => `${UNSOLVED_INDEX}:${hash}:thumb`
const SOLVED_INDEX = 'chinstrap-solved-list-v1'
const progress = (hash) => `chinstrap-solve-progress-v1:${hash}`

// An in-memory `localforage`. `broken(key)` makes a removal fail; `stuck(key)` leaves it unfinished, as a closed tab does.
function memoryStore (stored = {}) {
  const items = new Map(Object.entries(stored))
  const copy = (value) => structuredClone(value)
  const store = {
    items,
    broken: () => false,
    stuck: () => false,
    getItem: async (key) => (items.has(key) ? copy(items.get(key)) : null),
    setItem: async (key, value) => { items.set(key, copy(plain(value))) },
    removeItem: async (key) => {
      if (store.broken(key)) throw new Error('the storage refused')
      if (store.stuck(key)) await new Promise(() => {})
      items.delete(key)
    },
    keys: async () => [...items.keys()]
  }
  return store
}

// One page over `store`: the two lists and what they take from the rest of the page.
function openPage (store, { openId } = {}) {
  let changes = 0
  const puzzle = { title: '', id: 'puzzle' }
  const localStorage = memoryStorage()
  let now = Date.now()
  const stacks = () => ({ command_undo: { __a: [] }, command_redo: { __a: [] }, command_replay: { __a: [] } })
  const session = memoryStorage(openId ? { 'chinstrap-edit-open-v1': openId } : {})
  const { sandbox } = loadScripts(['js/kept_list.js', 'js/progress_autosave.js', 'js/saved_puzzles.js'], {
    localforage: store,
    localStorage,
    sessionStorage: session,
    crypto,
    // Each save comes later than the one before.
    Date: { now: () => ++now },
    structuredClone,
    BroadcastChannel: class { postMessage () {} },
    setTimeout,
    clearTimeout,
    devicePixelRatio: 1,
    addEventListener: () => {},
    location: { search: '', hash: '#m=solve&p=x', pathname: '/edit.html', assign: () => {} },
    history: { replaceState: () => {} },
    // The list's lock is asked for with no options and waits for its job; a saved puzzle's is taken and not waited for.
    navigator: { locks: { request: async (name, options, held) => { if (!held) return options({}); held({}) } } },
    document: {
      cookie: '',
      addEventListener: () => {},
      createElement: () => ({ getContext: () => ({ drawImage: () => {} }), toDataURL: () => 'data:image/webp;base64,x' })
    },
    solvePage: { hasLink: () => openId === undefined, setterPage: true },
    Identity: { untitled: 'Untitled' },
    PuzzleCalls: { subscribe: () => {} },
    PenpaProgress: { canSaveProgress: async () => true, clearPuzzle: async () => {} },
    engine: {
      getInfo: () => ({ title: puzzle.title, author: '' }),
      getOriginalPuzzleId: () => puzzle.id,
      getTimer: () => ({ seconds: 75 }),
      getBoardSize: () => ({ columns: 6, rows: 7 })
    },
    pu: { canvas: { width: 100, height: 100 }, pu_q: stacks(), pu_a: stacks(), pu_q_col: stacks(), pu_a_col: stacks(), maketext: () => 'https://penpa.test/#m=edit&p=x' }
  })
  const saved = vm.runInContext('SavedPuzzles', sandbox)
  const unsolved = vm.runInContext('UnsolvedPuzzles', sandbox)
  const notices = []
  saved.onNotice((text) => notices.push(text))
  saved.onChange(() => { changes++ })
  return {
    saved,
    unsolved,
    notices,
    changes: () => changes,
    // Saves the board as a new puzzle named `title`, and returns its id.
    async addSaved (title) {
      puzzle.title = title
      assert.equal(await saved.openAsNew(), true)
      return saved.currentId()
    },
    async keepUnsolved (hash, title = hash) {
      puzzle.title = title
      puzzle.id = `id-${hash}`
      if (!store.items.has(progress(hash))) store.items.set(progress(hash), { link: hash, history: {} })
      await unsolved.keep(hash)
    },
    // As the engine marks a solve, and takes the mark back at a restart.
    markSolved: (hash) => localStorage.setItem(`chinstrap-solved-v1-id-${hash}`, '1'),
    unmarkSolved: (hash) => localStorage.removeItem(`chinstrap-solved-v1-id-${hash}`)
  }
}

const rows = (store, key) => (store.items.get(key) ?? []).map((entry) => entry.title)
const turn = () => new Promise((resolve) => setImmediate(resolve))
// Entries `1` (the oldest) to `count`, newest first, each with a thumbnail and its data.
function filled (count, entryOf, keysOf) {
  const entries = Array.from({ length: count }, (_, i) => entryOf(count - i))
  const stored = entries.flatMap((entry) => keysOf(entry).map((key) => [key, 'data:image/webp;base64,x']))
  return { entries, stored: Object.fromEntries(stored) }
}
const savedFilled = (count) => {
  const { entries, stored } = filled(count, (i) => ({ id: `s${i}`, title: `Filler ${i}`, changed: i }), ({ id }) => [savedData(id), savedThumb(id)])
  return memoryStore({ ...stored, [SAVED_INDEX]: entries })
}
const unsolvedFilled = (count) => {
  const { entries, stored } = filled(count, (i) => ({ hash: `penpa${i}`, data: '#x', title: `Filler ${i}`, author: '', changed: i, puzzleId: `id${i}` }),
    ({ hash }) => [progress(hash), unsolvedThumb(hash)])
  return memoryStore({ ...stored, [UNSOLVED_INDEX]: entries })
}

describe('Saved puzzles over the kept list', () => {
  it('adds newest first, and a puzzle changed again moves to the top', async () => {
    const store = memoryStore()
    const page = openPage(store)
    const first = await page.addSaved('First')
    await page.addSaved('Second')
    assert.deepEqual(rows(store, SAVED_INDEX), ['Second', 'First'])
    const again = openPage(store, { openId: first })
    await again.saved.beforeBoot()
    await again.saved.keep()
    assert.deepEqual(again.saved.list().map((entry) => entry.id)[0], first)
    assert.equal(store.items.get(SAVED_INDEX).length, 2)
  })

  it('keeps 100: the oldest loses its row, data and thumbnail, and the user is told', async () => {
    const store = savedFilled(100)
    const page = openPage(store)
    await page.addSaved('Newest')
    assert.equal(store.items.get(SAVED_INDEX).length, 100)
    assert.equal(store.items.has(savedData('s1')), false)
    assert.equal(store.items.has(savedThumb('s1')), false)
    assert.deepEqual(page.notices, ['Saved puzzles keeps 100 puzzles at most: “Filler 1” was dropped to make room.'])
  })

  it('deletes the row, data and thumbnail, and Undo puts all three back in place', async () => {
    const store = savedFilled(3)
    const page = openPage(store)
    const before = new Map(store.items)
    const putBack = await page.saved.remove('s2')
    assert.deepEqual(rows(store, SAVED_INDEX), ['Filler 3', 'Filler 1'])
    assert.equal(store.items.has(savedData('s2')), false)
    assert.equal(store.items.has(savedThumb('s2')), false)
    await putBack()
    assert.deepEqual(store.items, before)
  })

  it('resolves no Undo for a puzzle that is not listed', async () => {
    const page = openPage(savedFilled(1))
    assert.equal(await page.saved.remove('gone'), null)
    assert.deepEqual(page.notices, [])
  })

  it('leaves no row without its data when a delete stops half way', async () => {
    const store = savedFilled(2)
    const page = openPage(store)
    store.stuck = (key) => key === savedData('s2')
    page.saved.remove('s2')
    await turn()
    assert.equal(store.items.has(savedData('s2')), true, 'the delete stopped before the data')
    assert.deepEqual(rows(store, SAVED_INDEX), ['Filler 1'])
    // The page shows the row until it has the Undo line to put in its place.
    assert.equal(page.changes(), 0)
  })

  it('tells of a delete that failed, and redraws the list without the row', async () => {
    const store = savedFilled(2)
    const page = openPage(store)
    store.broken = (key) => key === savedData('s2')
    const putBack = await page.saved.remove('s2')
    assert.deepEqual(page.notices, ['Could not remove all of this puzzle\'s data: the storage refused'])
    assert.deepEqual(page.saved.list().map((entry) => entry.id), ['s1'])
    assert.equal(page.changes(), 1)
    await putBack()
    assert.deepEqual(plain(page.saved.list()).map((entry) => entry.id), ['s2', 's1'])
  })

  it('tells once of a damaged list and starts a new one', async () => {
    const store = memoryStore({ [SAVED_INDEX]: 'not a list' })
    const page = openPage(store)
    // The page's own read meets the damaged list before the first save does.
    await page.saved.beforeBoot()
    await page.addSaved('First')
    await page.addSaved('Second')
    assert.deepEqual(rows(store, SAVED_INDEX), ['Second', 'First'])
    assert.deepEqual(page.notices, ['The list of Saved puzzles could not be read, so a new list starts with this puzzle.'])
  })

  it('opens a list stored before, its puzzle kept as a plain link', async () => {
    const stored = { [SAVED_INDEX]: [{ id: 'old', title: 'Old one', changed: 5 }], [savedData('old')]: 'm=edit&p=x' }
    const store = memoryStore(stored)
    const page = openPage(store, { openId: 'old' })
    await page.saved.beforeBoot()
    assert.equal(page.saved.currentId(), 'old')
    assert.deepEqual(plain(page.saved.list()), stored[SAVED_INDEX])
    assert.deepEqual(Object.fromEntries(store.items), stored)
  })
})

describe('Unsolved puzzles over the kept list', () => {
  const listed = async (page) => (await page.unsolved.list()).map((entry) => entry.title)

  it('adds newest first, and a puzzle changed again moves to the top', async () => {
    const page = openPage(memoryStore())
    await page.keepUnsolved('penpaA', 'First')
    await page.keepUnsolved('penpaB', 'Second')
    assert.deepEqual(await listed(page), ['Second', 'First'])
    await page.keepUnsolved('penpaA', 'First')
    assert.deepEqual(await listed(page), ['First', 'Second'])
  })

  it('keeps 100: the oldest loses its row and thumbnail, and its progress stays', async () => {
    const store = unsolvedFilled(100)
    const page = openPage(store)
    await page.keepUnsolved('penpaNew')
    assert.equal(store.items.get(UNSOLVED_INDEX).length, 100)
    assert.equal(store.items.has(unsolvedThumb('penpa1')), false)
    assert.equal(store.items.has(progress('penpa1')), true)
  })

  it('deletes the row, thumbnail and progress, and Undo puts all three back in place', async () => {
    const store = unsolvedFilled(3)
    const page = openPage(store)
    const before = new Map(store.items)
    const putBack = await page.unsolved.remove('penpa2')
    assert.deepEqual(rows(store, UNSOLVED_INDEX), ['Filler 3', 'Filler 1'])
    assert.equal(store.items.has(progress('penpa2')), false)
    assert.equal(store.items.has(unsolvedThumb('penpa2')), false)
    await putBack()
    assert.deepEqual(store.items, before)
  })

  it('drops the oldest with its thumbnail when Undo goes past 100', async () => {
    const store = unsolvedFilled(100)
    const page = openPage(store)
    const putBack = await page.unsolved.remove('penpa50')
    await page.keepUnsolved('penpaNew')
    await putBack()
    assert.equal(store.items.get(UNSOLVED_INDEX).length, 100)
    assert.equal(store.items.has(unsolvedThumb('penpa1')), false)
  })

  it('leaves no row without its progress when a delete stops half way', async () => {
    const store = unsolvedFilled(2)
    const page = openPage(store)
    store.stuck = (key) => key === progress('penpa2')
    page.unsolved.remove('penpa2')
    await turn()
    assert.equal(store.items.has(progress('penpa2')), true, 'the delete stopped before the progress')
    assert.deepEqual(rows(store, UNSOLVED_INDEX), ['Filler 1'])
  })

  it('rejects a delete that failed, for the page to tell', async () => {
    const store = unsolvedFilled(2)
    const page = openPage(store)
    store.broken = (key) => key === progress('penpa2')
    await assert.rejects(page.unsolved.remove('penpa2'), /the storage refused/)
  })

  it('reports a damaged list, and the next save starts a new one', async () => {
    const page = openPage(memoryStore({ [UNSOLVED_INDEX]: 'not a list' }))
    await assert.rejects(page.unsolved.list(), /the stored list is damaged/)
    await page.keepUnsolved('penpaA', 'First')
    assert.deepEqual(await listed(page), ['First'])
  })

  it('opens a list stored before', async () => {
    const entry = { hash: 'penpaOld', data: '?a#b', title: 'Old one', author: 'Test Setter', changed: 5, puzzleId: 'idOld' }
    const store = memoryStore({ [UNSOLVED_INDEX]: [entry], [progress('penpaOld')]: 'm=solve&p=x' })
    assert.deepEqual(plain(await openPage(store).unsolved.list()), [entry])
  })
})

describe('Recent puzzles', () => {
  const recent = async (page) => plain(await page.unsolved.recent()).map(({ title, solved }) => [title, solved])
  async function keepSolved (page, hash) {
    page.markSolved(hash)
    await page.keepUnsolved(hash)
  }

  it('are the unsolved and the solved, the last changed first, with the size and the time of each', async () => {
    const page = openPage(memoryStore())
    for (const act of [() => page.keepUnsolved('penpaA'), () => keepSolved(page, 'penpaB'), () => page.keepUnsolved('penpaC')]) {
      await act()
    }
    assert.deepEqual(await recent(page), [['penpaC', false], ['penpaB', true], ['penpaA', false]])
    const [{ size, seconds }] = await page.unsolved.recent()
    assert.deepEqual([plain(size), seconds], [{ columns: 6, rows: 7 }, 75])
  })

  it('have a puzzle once, as it is now, when it is solved, restarted and solved again', async () => {
    const page = openPage(memoryStore())
    const seen = []
    for (const act of [() => page.keepUnsolved('penpaA'), () => keepSolved(page, 'penpaA'), () => { page.unmarkSolved('penpaA'); return page.keepUnsolved('penpaA') }, () => keepSolved(page, 'penpaA')]) {
      await act()
      seen.push(...await recent(page))
    }
    assert.deepEqual(seen, [['penpaA', false], ['penpaA', true], ['penpaA', false], ['penpaA', true]])
  })

  it('keep a puzzle just solved when its place among the solved cannot be stored', async () => {
    const store = memoryStore()
    const page = openPage(store)
    await page.keepUnsolved('penpaA')
    const { setItem } = store
    store.setItem = async (key, value) => {
      if (key === SOLVED_INDEX) throw new Error('stubbed')
      return setItem(key, value)
    }
    await assert.rejects(keepSolved(page, 'penpaA'), /stubbed/)
    assert.deepEqual(await recent(page), [['penpaA', true]])
  })

  it('leave the places of the unsolved list alone, and leave out one with no progress or whose progress was cleared', async () => {
    const store = unsolvedFilled(100)
    const page = openPage(store)
    await keepSolved(page, 'penpaSolved')
    assert.equal(store.items.get(UNSOLVED_INDEX).length, 100)
    assert.equal((await recent(page)).length, 101)
    await page.unsolved.forget('penpaSolved')
    assert.deepEqual(rows(store, SOLVED_INDEX), [])
    store.items.delete(progress('penpa100'))
    assert.equal((await recent(page)).length, 99)
  })
})

describe('two tabs deleting and adding at once', () => {
  // Each read of the list waits, so a write that does not lock reads what the other is about to replace.
  function slowStore (stored) {
    const store = memoryStore(stored)
    const getItem = store.getItem
    store.getItem = async (key) => {
      const value = await getItem(key)
      await new Promise((resolve) => setTimeout(resolve, 20))
      return value
    }
    return store
  }
  const tabOver = (localforage) => {
    const { sandbox } = loadScripts(['js/kept_list.js'], { localforage, navigator })
    return sandbox.keptList({ key: SAVED_INDEX, idOf: (entry) => entry.id })
  }
  const entry = (id, changed) => ({ id, title: id, changed })
  const ids = (store) => store.items.get(SAVED_INDEX).map((kept) => kept.id).sort()
  it('keeps the other tab\'s row through a delete, and through its Undo', async () => {
    const store = slowStore({ [SAVED_INDEX]: [entry('old', 1)] })
    const [first, second] = [tabOver(store), tabOver(store)]
    // The other tab's add is asked for as the step before each of the delete's writes runs, so the two overlap.
    let added
    const addAs = (id, changed) => { added = second.put(entry(id, changed)) }
    const { putBack } = await first.remove('old', { hold: async () => addAs('new', 2), erase: async () => {}, restore: async () => addAs('newer', 3) })
    await added
    assert.deepEqual(ids(store), ['new'])
    await putBack()
    await added
    assert.deepEqual(ids(store), ['new', 'newer', 'old'])
  })
})
