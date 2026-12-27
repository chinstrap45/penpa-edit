// What the board coordinates compute with no layout (docs/ui/board-coordinates.js), run in Node with no page: the label texts
// counted from a pick, and the per-puzzle pick and labelled range kept in this browser.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadScripts, memoryStorage, plain } from './ui-sandbox.mjs'

const PICK = 'chinstrap-solve-coordinates-pick-v1-'
const PICK_INDEX = 'chinstrap-solve-coordinates-pick-index-v1'
const RANGE = 'chinstrap-solve-coordinates-range-v1-'
const RANGE_INDEX = 'chinstrap-solve-coordinates-range-index-v1'
const ID = 'mine'

// A board of `size` x `size` cells, 10 px apart, with no cropped ring.
function load ({ size = 7, stored = {} } = {}) {
  const ats = Array.from({ length: size }, (_, i) => i * 10)
  const storage = memoryStorage(stored)
  const engine = {
    getOriginalPuzzleId: () => ID,
    getGridAxes: () => ({ rows: ats, columns: ats }),
    getState: () => ({ croppedCells: 0 })
  }
  const { sandbox, warnings } = loadScripts(['js/settings_store.js', 'ui/ui-kit.js', 'ui/board-coordinates.js'], {
    localStorage: storage, engine, penpaLink: { originOf: () => null }, location: { search: '', hash: '' }
  })
  const { picks } = sandbox.boardCoordinates
  // The settings store is what `isWanted` reads "Letters" from.
  const letters = (on) => sandbox.settingsStore.set('letters', on)
  const texts = (pick, range = null) => {
    const labels = picks.pickedLabels({ columns: ats, rows: ats }, pick, 0)
    return plain(picks.withinRange(labels, range)).columns.map((l) => String(l.text))
  }
  return { picks, storage, warnings, letters, texts }
}

const upTo = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i))

describe('labels counted from a pick', () => {
  it('read 0 and -1 before the pick with Letters off', () => {
    assert.deepEqual(load().texts({ row: 2, col: 2 }), upTo(-1, 5))
  })

  it('keep a lone 0 before 1 as 0 with Letters on', () => {
    const board = load()
    board.letters(true)
    assert.deepEqual(board.texts({ row: 1, col: 1 }), upTo(0, 6))
  })

  it('are letters before 1 with Letters on, decided over the whole grid though a range cuts off the first label', () => {
    const board = load()
    board.letters(true)
    assert.deepEqual(board.texts({ row: 2, col: 2 }), ['A', 'B', '1', '2', '3', '4', '5'])
    assert.deepEqual(board.texts({ row: 2, col: 2 }, { row1: 1, col1: 1, row2: 5, col2: 5 }), ['B', '1', '2', '3', '4'])
  })
})

describe('the pick and range kept per puzzle', () => {
  const stores = [
    ['pick', PICK, PICK_INDEX, 'originStore', 'savedPickInGrid', { row: 1, col: 1 }, { row: 40, col: 1 }],
    ['range', RANGE, RANGE_INDEX, 'rangeStore', 'savedRangeInGrid', { row1: 1, col1: 1, row2: 2, col2: 2 }, { row1: 0, col1: 0, row2: 40, col2: 2 }]
  ]
  for (const [what, prefix, indexKey, store, savedInGrid, value, outside] of stores) {
    const keysOf = (storage) => storage.keys().filter((key) => key.startsWith(prefix))
    const index = ['old-0', ...Array.from({ length: 49 }, (_, i) => `p${i}`)]
    const full = Object.fromEntries([...index.map((id) => [prefix + id, JSON.stringify(value)]), [indexKey, JSON.stringify(index)]])

    it(`keeps the newest 50 puzzles' ${what}s, dropping the oldest`, () => {
      const { picks, storage } = load({ stored: full })
      picks[store].set(value)
      assert.equal(keysOf(storage).length, 50)
      assert.equal(storage.getItem(`${prefix}old-0`), null)
      assert.notEqual(storage.getItem(prefix + ID), null)
    })

    it(`moves a puzzle whose ${what} is read to the newest end`, () => {
      const { picks, storage } = load({ stored: { [prefix + ID]: JSON.stringify(value), [indexKey]: JSON.stringify([ID, 'p0', 'p1']) } })
      assert.deepEqual(plain(picks[savedInGrid]()), value)
      assert.deepEqual(JSON.parse(storage.getItem(indexKey)), ['p0', 'p1', ID])
    })

    it(`reads a saved ${what} outside the grid, or unreadable, as none and warns`, () => {
      for (const saved of [JSON.stringify(outside), 'not json']) {
        const { picks, warnings } = load({ stored: { [prefix + ID]: saved } })
        assert.equal(picks[savedInGrid](), null, saved)
        assert.ok(warnings.some((w) => w.includes(prefix + ID)), `${saved} warns: ${warnings}`)
      }
    })
  }
})
