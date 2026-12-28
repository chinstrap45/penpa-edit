// PenpaProgress.canSaveProgress (docs/js/progress.js) writes a value to tell whether this browser stores anything, and caches the
// answer for the visit (#1229).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import vm from 'node:vm'
import { loadScripts } from './ui-sandbox.mjs'

describe('the probe of whether progress can be saved', () => {
  // The storage one origin's pages share. Each call takes a turn, so two probes made together interleave.
  const items = new Map()
  const localforage = {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => { items.set(key, value) },
    removeItem: async (key) => { items.delete(key) }
  }
  // `read(key)` is how the page reads, so a test can hold one page's read back.
  const openPage = (read = localforage.getItem) => {
    const page = { ...localforage, getItem: read }
    const { sandbox } = loadScripts(['js/progress.js'], { window: { localforage: page }, localforage: page, crypto })
    return vm.runInContext('PenpaProgress', sandbox)
  }

  // Another tab of the same origin, or the same one: a whole probe runs between this one's write and its read.
  it('says yes although another probe ran between its write and its read, and leaves nothing stored', async () => {
    const otherDone = Promise.withResolvers()
    const held = openPage(async (key) => {
      await otherDone.promise
      return localforage.getItem(key)
    })
    const first = held.canSaveProgress()
    assert.equal(await openPage().canSaveProgress(), true)
    otherDone.resolve()
    assert.equal(await first, true)
    assert.deepEqual([...items.keys()], [])
  })
})
