// A fork setting is written only through the settings store (docs/js/settings_store.js). Every other write to localStorage in
// our pages' scripts is data, and listed here: a new one fails until it is listed, or moved into the store.
// A setting put back to its default leaves no key in the store; that one is checked on the solve page, in headless Chromium.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { openSolvePage, useBrowser } from '../live/page.mjs'
import { deletePreset, savePreset } from '../live/pin-card.mjs'
import { loadScripts, memoryStorage, plain } from './ui-sandbox.mjs'
import { newBoardSolveLink } from '../live/boards.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIRS = ['docs/js', 'docs/ui']
// build-solve.mjs holds the inline scripts it writes into the built pages' heads.
const FILES = ['docs/identity.js', 'docs/gallery.js', 'live/build-solve.mjs']
const STORE = 'docs/js/settings_store.js'

const DATA_WRITES = {
  'docs/js/engine_bridge.js': ['removeItem(conflictOffKey())', 'removeItem(engineParts.solvedKey())', 'setItem(conflictOffKey())'],
  'docs/js/engine_bridge_board.js': ['setItem(ORIGINAL_IDS_KEY)'],
  'docs/js/engine_bridge_clock.js': ['removeItem(solvedKey())', 'setItem(solvedKey())'],
  'docs/js/progress.js': ['removeItem(key)', 'removeItem(puzzleHash)'],
  'docs/js/progress_autosave.js': ['removeItem(writerKey(key))', 'setItem(hash)', 'setItem(writerKey(key))'],
  'docs/ui/board-coordinates.js': ['removeItem(key())', 'removeItem(prefix + old)', 'setItem(indexKey)', 'setItem(key())'],
  'docs/ui/phone.js': ['setItem(LAST_PUZZLE_KEY)', 'setItem(rulesSeenKey())'],
  'docs/ui/pin-list.js': ['setItem(LAST_KEY)', 'setItem(storageKey)']
}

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

describe('the cookies Penpa+ kept its settings in', () => {
  function run (setItem, held = {}) {
    const expired = []
    const sandbox = {
      window: {},
      console,
      DOMException,
      localStorage: { getItem: (key) => held[key] ?? null, removeItem: () => {}, setItem },
      document: {
        get cookie () { return 'secondcolor=3' },
        set cookie (text) { expired.push(text.split('=')[0]) }
      }
    }
    const script = () => runInNewContext(readFileSync(join(ROOT, STORE), 'utf8'), sandbox)
    return { expired, script }
  }

  it('are expired once the store holds them', () => {
    const { expired, script } = run(() => {})
    script()
    assert.deepEqual(expired, ['secondcolor'])
  })

  it('stay when the store cannot be written', () => {
    const { expired, script } = run(() => { throw new Error('quota') })
    assert.throws(script, /quota/)
    assert.deepEqual(expired, [])
  })

  it('stay when the browser refuses the store', () => {
    const expired = []
    const storage = memoryStorage()
    storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
    const document = {
      get cookie () { return 'secondcolor=3' },
      set cookie (text) { expired.push(text.split('=')[0]) }
    }
    const { sandbox } = loadScripts(['js/settings_store.js'], { localStorage: storage, document, DOMException })
    assert.equal(sandbox.settingsStore.get('secondcolor'), 3, 'held for this page')
    assert.deepEqual(storage.keys(), [], 'nothing was stored')
    assert.deepEqual(expired, [])
  })

  it('are moved in when the larger move of the old keys is refused', () => {
    let writes = 0
    // The first write is the move of the old keys.
    const { expired, script } = run(() => { if (++writes === 1) throw new Error('quota') }, { 'chinstrap-solve-theme-v1': 'dark' })
    assert.throws(script, /quota/)
    assert.deepEqual(expired, ['secondcolor'])
  })
})

describe('an old key left beside a store', () => {
  it('gives the store what it lacks, loses to what it holds, and goes', () => {
    const storage = memoryStorage({
      'chinstrap-settings': '{"version":1,"settings":{"theme":"light"}}',
      'chinstrap-solve-theme-v1': 'dark',
      'chinstrap-solve-tour-v1': 'seen'
    })
    loadScripts(['js/settings_store.js'], { localStorage: storage, document: { cookie: '' } })
    assert.deepEqual(JSON.parse(storage.getItem('chinstrap-settings')).settings, { theme: 'light', welcomeSeen: true })
    assert.equal(storage.getItem('chinstrap-solve-theme-v1'), null)
    assert.equal(storage.getItem('chinstrap-solve-tour-v1'), null)
  })
})

describe('a label size saved in px', () => {
  const KEY = 'chinstrap-settings'
  const load = (settings, storage = memoryStorage({ [KEY]: JSON.stringify({ version: 1, settings }) })) => {
    const { sandbox } = loadScripts(['js/settings_store.js'], { localStorage: storage, document: { cookie: '' } })
    return { store: sandbox.settingsStore, storage, saved: () => JSON.parse(storage.getItem(KEY)).settings }
  }

  // The percent of half a cell that was the same size on a 38px cell, to the nearest 5, from 20 to 140.
  for (const [px, percent] of [[8, 40], [11, 60], [19, 100], [24, 125], [2, 20], [40, 140]]) {
    it(`of ${px} is converted to ${percent}%, under the new name, at load`, () => {
      assert.deepEqual(load({ coordinatesSize: px }).saved(), { coordinatesLabelPercent: percent })
    })
  }

  it('is not converted again by the next load', () => {
    const { storage } = load({ coordinatesSize: 24 })
    assert.deepEqual(load(undefined, storage).saved(), { coordinatesLabelPercent: 125 })
  })

  it('copied in beside a percent loses to it, and goes', () => {
    assert.deepEqual(load({ coordinatesSize: 24, coordinatesLabelPercent: 45 }).saved(), { coordinatesLabelPercent: 45 })
  })

  it('that is no number is dropped, not converted', () => {
    assert.deepEqual(load({ coordinatesSize: null, theme: 'dark' }).saved(), { theme: 'dark' })
  })

  it('leaves a store holding no size with none', () => {
    assert.deepEqual(load({ theme: 'dark' }).saved(), { theme: 'dark' })
  })

  it('is converted in an imported settings file', () => {
    assert.deepEqual(plain(load({}).store.upgrade({ version: 1, settings: { coordinatesSize: 11 } })), { version: 1, settings: { coordinatesLabelPercent: 60 } })
  })
})

describe('a store from a newer version of the page', () => {
  const KEY = 'chinstrap-settings'
  const NEWER = '{"version":2,"later":{"theme":"dark"}}'
  // One page's load of the store script over `storage`, with a Penpa+ cookie present.
  function load (storage = memoryStorage({ [KEY]: NEWER })) {
    const cookies = []
    const document = {
      get cookie () { return 'secondcolor=3' },
      set cookie (text) { cookies.push(text) }
    }
    const { sandbox, warnings } = loadScripts(['js/settings_store.js'], { localStorage: storage, document })
    return { store: sandbox.settingsStore, storage, warnings, cookies }
  }

  it('is left as it is, its Penpa+ cookies too, with one warning', () => {
    const { store, storage, warnings, cookies } = load()
    assert.equal(store.get('secondcolor'), undefined, 'the defaults')
    store.set('theme', 'dark')
    store.write(store.read())
    assert.equal(storage.getItem(KEY), NEWER)
    assert.deepEqual(cookies, [])
    assert.equal(warnings.length, 1)
  })

  it('is left as it is by a page that was open before it was saved', () => {
    const { store, storage } = load(memoryStorage())
    storage.setItem(KEY, NEWER)
    store.set('theme', 'dark')
    assert.equal(storage.getItem(KEY), NEWER)
  })

  it('keeps a choice until the page reloads', () => {
    const { store, storage } = load()
    store.set('theme', 'dark')
    assert.equal(store.get('theme'), 'dark')
    assert.equal(load(storage).store.get('theme'), undefined)
  })
})

describe('a write the browser refuses', () => {
  const KEY = 'chinstrap-settings'
  function load (storage) {
    const { sandbox, warnings } = loadScripts(['js/settings_store.js'], { localStorage: storage, document: { cookie: '' }, DOMException })
    return { store: sandbox.settingsStore, warnings }
  }
  const full = () => { throw new DOMException('full', 'QuotaExceededError') }

  it('holds the value for this page, and is told once, to a late listener too', () => {
    const storage = memoryStorage()
    const { store } = load(storage)
    let told = 0
    store.onRefused(() => told++)
    storage.setItem = full
    store.set('theme', 'dark')
    store.set('boardBrightness', 80)
    assert.equal(store.get('theme'), 'dark')
    assert.equal(store.get('boardBrightness'), 80)
    assert.equal(told, 1)
    let late = 0
    store.onRefused(() => late++)
    assert.equal(late, 1)
  })

  it('is stored whole by the next write that is taken', () => {
    const storage = memoryStorage()
    const setItem = storage.setItem
    const { store } = load(storage)
    storage.setItem = full
    store.set('theme', 'dark')
    storage.setItem = setItem
    store.set('boardBrightness', 80)
    assert.deepEqual(JSON.parse(storage.getItem(KEY)).settings, { theme: 'dark', boardBrightness: 80 })
  })

  it('leaves what another tab saved since, when a later write is taken', () => {
    const storage = memoryStorage()
    const setItem = storage.setItem
    const first = load(storage).store
    const second = load(storage).store
    first.set('boardBrightness', 80)
    storage.setItem = full
    first.set('boardBrightness', undefined)
    first.set('welcomeSeen', true)
    storage.setItem = setItem
    second.set('theme', 'dark')
    assert.equal(first.get('theme'), 'dark', 'read over what is stored')
    first.set('crop', false)
    assert.deepEqual(JSON.parse(storage.getItem(KEY)).settings, { theme: 'dark', welcomeSeen: true, crop: false })
  })

  it('keeps the old keys and reads them for this page', () => {
    const storage = memoryStorage({ 'chinstrap-solve-theme-v1': 'dark' })
    storage.setItem = full
    const { store } = load(storage)
    assert.equal(store.get('theme'), 'dark')
    assert.equal(storage.getItem('chinstrap-solve-theme-v1'), 'dark')
  })
})

describe('a write to localStorage', () => {
  it('outside the settings store writes data only', () => {
    const files = [...DIRS.flatMap(scripts), ...FILES].filter((file) => file !== STORE)
    const found = Object.fromEntries(files.map((file) => [file, writes(readFileSync(join(ROOT, file), 'utf8'))])
      .filter(([, list]) => list.length))
    assert.deepEqual(found, DATA_WRITES)
  })

  it('is found on a planted line, in each of its forms', () => {
    const planted = "localStorage.setItem('chinstrap-new-v1', '1')\nlocalStorage.removeItem(closedKey(id))\nlocalStorage['x'] = 1\nconst s = localStorage\nwindow.localStorage.removeItem('y')"
    assert.deepEqual(writes(planted), ["localStorage['x'] = 1", 'const s = localStorage', 'removeItem(closedKey(id))', "removeItem('y')", "setItem('chinstrap-new-v1')"].sort())
    assert.deepEqual(writes("// localStorage.setItem('a', 1)\nconst v = localStorage.getItem('a')"), [])
  })
})

describe('a setting put back to its default', () => {
  const browser = useBrowser()

  it('leaves no key in the settings store: brightness, theme and an emptied preset list', async (t) => {
    const { context, page } = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Surface']))
    t.after(() => context.close())
    const mine = ['boardBrightness', 'pinPresets', 'theme']
    const stored = async () => (await page.evaluate(() => Object.keys(settingsStore.read().settings))).filter((name) => mine.includes(name)).sort()
    await page.evaluate(() => {
      engine.setTheme('dark')
      window.boardView.setBrightness(84)
    })
    await savePreset(page, 'Mine')
    assert.deepEqual(await stored(), mine)
    await page.evaluate(() => {
      engine.setTheme('system')
      window.boardView.setBrightness(92)
    })
    await deletePreset(page, 'Mine')
    assert.deepEqual(await stored(), [])
  })
})
