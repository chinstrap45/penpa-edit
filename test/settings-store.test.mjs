// A fork setting is written only through the settings store (docs/js/settings_store.js, #826). Every other write to
// localStorage in our pages' scripts is data, and listed here: a new one fails until it is listed, or moved into the store.
// The storage scope (docs/js/dev_storage.js, #888) writes no key of its own: on the `/dev/` copy of the site it prefixes the
// key of every write listed here, and of the store's, and on prod each keeps the name it is listed under.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIRS = ['docs/js', 'docs/ui']
// build-solve.mjs holds the inline scripts it writes into the built pages' heads.
const FILES = ['docs/identity.js', 'docs/gallery.js', 'live/build-solve.mjs']
const STORE = 'docs/js/settings_store.js'

const DATA_WRITES = {
  'docs/js/engine_bridge.js': ['removeItem(conflictOffKey())', 'removeItem(solvedKey())', 'setItem(ORIGINAL_IDS_KEY)', 'setItem(conflictOffKey())', 'setItem(solvedKey())'],
  'docs/js/progress.js': ['removeItem(key)', 'removeItem(puzzleHash)'],
  'docs/js/progress_autosave.js': ['setItem(hash)'],
  'docs/ui/board-view.js': ['removeItem(key())', 'removeItem(prefix + old)', 'setItem(indexKey)', 'setItem(key())'],
  'docs/ui/pins.js': ['setItem(LAST_KEY)', 'setItem(storageKey)']
}

// The writes `text` makes to localStorage, as `method(key)`; a use that is neither a write nor a plain read (an index, an
// assigned property, another name for it) is given as its line. Comment lines do not count.
function writes (text) {
  const found = new Set()
  for (const line of text.split('\n').filter((l) => !/^\s*(\/\/|\/?\*)/.test(l))) {
    for (const use of line.matchAll(/(?<![\w'])localStorage\b(?!['\w])/g)) {
      const rest = line.slice(use.index + use[0].length)
      const write = rest.match(/^\.(setItem|removeItem)\(((?:[^,()]|\([^()]*\))+)/)
      if (write) found.add(`${write[1]}(${write[2].trim()})`)
      else if (!/^(\.getItem\(|\)\.forEach)/.test(rest)) found.add(line.trim())
    }
  }
  return [...found].sort()
}

const scripts = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
  const path = `${dir}/${entry.name}`
  if (entry.isDirectory()) return ['libs', 'vendor'].includes(entry.name) ? [] : scripts(path)
  return entry.name.endsWith('.js') ? [path] : []
})

describe('a write to localStorage', () => {
  it('outside the settings store writes data only', () => {
    const files = [...DIRS.flatMap(scripts), ...FILES].filter((file) => file !== STORE)
    const found = Object.fromEntries(files.map((file) => [file, writes(readFileSync(join(ROOT, file), 'utf8'))])
      .filter(([, list]) => list.length))
    assert.deepEqual(found, DATA_WRITES)
  })

  it('is not made by the storage scope, which only renames keys', () => {
    assert.deepEqual(writes(readFileSync(join(ROOT, 'docs/js/dev_storage.js'), 'utf8')), [])
  })

  it('is found on a planted line, in each of its forms', () => {
    const planted = "localStorage.setItem('chinstrap-new-v1', '1')\nlocalStorage.removeItem(closedKey(id))\nlocalStorage['x'] = 1\nconst s = localStorage\nwindow.localStorage.removeItem('y')"
    assert.deepEqual(writes(planted), ["localStorage['x'] = 1", 'const s = localStorage', 'removeItem(closedKey(id))', "removeItem('y')", "setItem('chinstrap-new-v1')"].sort())
    assert.deepEqual(writes("// localStorage.setItem('a', 1)\nconst v = localStorage.getItem('a')"), [])
  })
})
