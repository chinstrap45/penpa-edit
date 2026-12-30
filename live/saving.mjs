// What the tests of saved progress and saved puzzles share: holding writes and the clock, reading what was stored, and reloading.
// Not a check itself, so `live/**/*.live.mjs` skips it.
/* global HISTORY_CHUNK, HISTORY_CHUNK_PREFIX, HISTORY_LAYERS, THUMBNAIL_PAUSE_MS, keepThumbnailNow -- progress_autosave.js defines them in the page */
import { answerLeaving, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'
import assert from 'node:assert/strict'

// Reloads the page, checks that the browser asks and that the visitor who stays has the same page. `change`, a page function, runs in the
// reload's own task.
export async function reloadAndStay (page, change = () => {}, arg) {
  const asked = answerLeaving(page, { leave: false })
  await page.evaluate(() => { window.isSamePage = true })
  await page.evaluate(`setTimeout(() => { (${change})(${JSON.stringify(arg)}); location.reload() })`)
  await settleTo(() => asked, ['beforeunload'], 'the browser asks')
  assert.equal(await page.evaluate(() => window.isSamePage), true)
}

export async function reloadUnasked (page) {
  const asked = answerLeaving(page, { leave: true })
  await page.reload()
  await waitForDesk(page)
  assert.deepEqual(asked, [], 'the browser asks nothing')
}

// In a page: holds the writes to localforage's keys that start with `prefix`, every key by default, until `window.letWrites()`.
// `window.held` is true once one waits.
export function holdWritesInPage (prefix = '') {
  const setItem = localforage.setItem.bind(localforage)
  const { promise, resolve } = Promise.withResolvers()
  window.letWrites = resolve
  localforage.setItem = async (key, value) => {
    if (key.startsWith(prefix)) {
      window.held = true
      await promise
    }
    return setItem(key, value)
  }
}

// Stops the page's timers, which then run only as far as `page.clock.runFor` takes them.
export async function holdClock (page) {
  // A timer set before the hold runs on in real time and can no longer be cleared, so the thumbnail waiting since the page opened is made
  // now. The save that asks for it waits one task itself.
  await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve))
    await keepThumbnailNow()
  })
  await page.clock.install()
  // `pauseAt` takes only a time the clock has not reached yet.
  await page.clock.pauseAt(Date.now() + 1000)
}

export const thumbnailsMade = (page) => page.evaluate(() => window.thumbnailsMade)

export const thumbnailPause = (page) => page.evaluate(() => THUMBNAIL_PAUSE_MS)

// In a page: from here, counts the thumbnails made in `window.thumbnailsMade`.
export function countThumbnailsInPage () {
  window.thumbnailsMade = 0
  const make = window.boardThumbnail
  window.boardThumbnail = () => {
    window.thumbnailsMade++
    return make()
  }
}

// In a page: every history stack of the puzzle, as text.
export const historyStacksInPage = () => JSON.stringify(HISTORY_LAYERS
  .map((layer) => ['command_undo', 'command_redo', 'command_replay'].map((stack) => pu[layer][stack].__a)))

// In a page: from here, counts the history entries each write to storage holds, in `window.entriesWritten`.
export function countWrittenEntriesInPage () {
  window.entriesWritten = 0
  const setItem = localforage.setItem.bind(localforage)
  localforage.setItem = (key, value) => {
    if (key.startsWith(HISTORY_CHUNK_PREFIX)) window.entriesWritten += value.length
    for (const { tail } of Object.values(value?.stacks ?? {})) window.entriesWritten += tail.length
    for (const stack of Object.values(value?.history ?? {}).flatMap(Object.values)) window.entriesWritten += stack.length
    return setItem(key, value)
  }
}

// The history blocks in storage that the head under `headKey` does not name, and the named ones that are gone.
export const strayChunks = (page, headKey) => page.evaluate(async (key) => {
  const head = await localforage.getItem(key)
  const prefix = `${HISTORY_CHUNK_PREFIX}${key}:`
  const named = Object.values(head?.stacks ?? {}).flatMap(({ chunks }) => chunks).map((id) => prefix + id)
  const stored = (await localforage.keys()).filter((name) => name.startsWith(prefix))
  return { unnamed: stored.filter((name) => !named.includes(name)), gone: named.filter((name) => !stored.includes(name)) }
}, headKey)

// The most history entries one save writes after one edit: the last, partial block of each of the twelve stacks in the head,
// and a block of each of the four stacks an edit adds to, when it fills one.
export const entriesPerEdit = (page) => page.evaluate(() => 16 * HISTORY_CHUNK)

// In a page: each read of the list under `listKey` waits, so a write that does not lock reads what another tab is about to replace.
export function slowReadsInPage (listKey) {
  const getItem = localforage.getItem.bind(localforage)
  localforage.getItem = async (key) => {
    const value = await getItem(key)
    if (key === listKey) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    return value
  }
}
