// The solve UI (docs/ui/) reaches Penpa+ only through `engine`: no UI file may name Penpa+'s puzzle object, its settings, its
// timer, its popup library or an element id of its page, nor what the Bridge's files share among themselves. A Node check, since only a
// grep can see a name that does nothing in silence.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { importChain } from '../live/import-chain.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const UI_DIR = join(ROOT, 'docs/ui')
const UI_EXTENSIONS = /\.(js|css|html)$/
const VENDOR_DIR = 'vendor'

// Penpa+'s, then the globals of the Bridge's files and of the two plain modules it calls.
const INTERNAL_NAMES = ['pu', 'UserSettings', 'sw_timer', 'Swal', 'engineParts', 'engineCalls', 'addToEngine', 'parseSudokuText', 'pictureLayout']

// The files of the Bridge: the one `engine` object's.
const BRIDGE_FILES = readdirSync(join(ROOT, 'docs/js')).filter((name) => /^engine_(bridge\w*|calls)\.js$/.test(name))
  .map((name) => join(ROOT, 'docs/js', name))

function legacyIds (html) {
  return new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))
}

const escapeForRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// An id counts when used as one: `getElementById`, a `#id` selector, an `id="..."` attribute or `[id=...]`, so a plain word that
// happens to equal an id is not flagged.
function findViolations (text, ids) {
  const found = []
  const idUse = new RegExp(`(^|[^\\w&])#(${[...ids].map(escapeForRegExp).join('|')})(?![\\w-])|\\bid\\s*=\\s*["']?(${[...ids].map(escapeForRegExp).join('|')})(?![\\w-])|getElementById\\(`)
  text.split('\n').forEach((lineText, i) => {
    for (const name of INTERNAL_NAMES) {
      if (new RegExp(`\\b${name}\\b`).test(lineText)) found.push({ line: i + 1, name })
    }
    if (idUse.test(lineText)) found.push({ line: i + 1, name: 'a legacy DOM id' })
  })
  return found
}

function uiFiles (dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === VENDOR_DIR ? [] : uiFiles(path)
    return UI_EXTENSIONS.test(entry.name) ? [path] : []
  })
}

const ids = legacyIds(readFileSync(join(ROOT, 'docs/engine-test.html'), 'utf8'))

describe('the solve UI files', () => {
  it('name none of Penpa+\'s internals', () => {
    const files = uiFiles(UI_DIR)
    assert.notEqual(files.length, 0, 'there are UI files to check')
    const violations = files.flatMap((file) =>
      findViolations(readFileSync(file, 'utf8'), ids).map((v) => `${relative(ROOT, file)}:${v.line} names ${v.name}`))
    assert.deepEqual(violations, [])
  })
})

// Each part is a name a return of the streamer setup code would bring back, with a line that only that part catches.
const STREAM_FIT_PARTS = [
  { name: 'a stream-fit message type, marker or file', pattern: /stream-?fit/i, planted: ["'chinstrap:stream-fit-ready'", 'document.documentElement.dataset.streamFit = READY_MARKER', '"./ui/stream-fit.js"'] },
  { name: 'the stream card class', pattern: /\bis-stream\b/, planted: ['node.classList.add("is-stream")'] },
  { name: 'the desk\'s stream switch', pattern: /\b(streamRefit|isStreaming)\b/, planted: ['if (isStreaming()) streamRefit()'] },
  { name: 'the engine\'s ink fit', pattern: /\bfitInk\b/, planted: ['engine.fitInk(w, h)'] },
  { name: 'the engine\'s ink rect', pattern: /\bgetInkRect\b/, planted: ['engine.getInkRect()'] }
]

const streamFitLines = (text) => text.split('\n').flatMap((lineText, i) => (STREAM_FIT_PARTS.some((part) => part.pattern.test(lineText)) ? [i + 1] : []))

const shippedFiles = () => [...uiFiles(UI_DIR), ...BRIDGE_FILES, join(ROOT, 'docs/solve.html')]

describe('the shipped page', () => {
  it('reads the files the page runs', () => {
    const read = shippedFiles().map((file) => relative(ROOT, file))
    for (const file of ['docs/ui/desk.js', 'docs/ui/desk.css', 'docs/js/engine_bridge.js', 'docs/js/engine_bridge_board.js', 'docs/solve.html']) {
      assert.equal(read.includes(file), true, `${file} is read`)
    }
  })

  it('holds no stream fit code', () => {
    const found = shippedFiles().flatMap((file) => streamFitLines(readFileSync(file, 'utf8')).map((line) => `${relative(ROOT, file)}:${line}`))
    assert.deepEqual(found, [])
  })

  for (const part of STREAM_FIT_PARTS) {
    for (const planted of part.planted) {
      it(`finds ${part.name} on the planted line ${planted}`, () => {
        assert.equal(part.pattern.test(planted), true)
        assert.deepEqual(streamFitLines(`const fine = 1\n${planted}\n`), [2])
      })
    }
  }
})

describe('the check', () => {
  it('reads Penpa+\'s element ids off the engine page', () => {
    assert.equal(ids.has('dvique'), true)
    assert.equal(ids.has('saveinfotitle'), true)
  })

  const planted = {
    pu: 'const size = pu.size',
    UserSettings: 'UserSettings.displaysize = 20',
    sw_timer: 'sw_timer.pause()',
    Swal: 'Swal.fire({ title: "x" })',
    engineParts: 'engineParts.cropBlankRing()',
    engineCalls: 'engineCalls([], () => {})',
    addToEngine: 'addToEngine("ui", { peek () {} })',
    parseSudokuText: 'const { rows } = parseSudokuText(text)',
    pictureLayout: 'pictureLayout(region, {})',
    'a legacy DOM id': 'document.querySelector("#dvique").remove()',
    'a legacy DOM id (getElementById)': 'document.getElementById(name)',
    'a legacy DOM id (CSS)': '#stop_watch { display: none }'
  }
  for (const [name, line] of Object.entries(planted)) {
    it(`finds ${name} on a planted line`, () => {
      const found = findViolations(`const fine = 1\n${line}\n`, ids)
      assert.deepEqual(found.map((v) => v.line), [2])
      assert.equal(found[0].name, name.replace(/ \(.*\)$/, ''))
    })
  }

  it('passes the words that only look like Penpa+\'s names', () => {
    const text = 'const published = 1 // Swallow, UserSettingsX, input_pu\nel.className = "ui-title"\nconst h = document.createElement("header")'
    assert.deepEqual(findViolations(text, ids), [])
  })
})

describe('window.uiKit', () => {
  const UI_KIT_FILE = 'docs/ui/ui-kit.js'
  const jsFiles = uiFiles(UI_DIR).filter((file) => file.endsWith('.js')).map((file) => relative(ROOT, file))
  const read = (file) => readFileSync(join(ROOT, file), 'utf8')

  it('is defined by ui-kit.js alone', () => {
    assert.deepEqual(jsFiles.filter((file) => /window\.uiKit\s*=/.test(read(file))), [UI_KIT_FILE])
  })

  it('is loaded before every UI file that reads it, by each page that loads it, and some page loads each', () => {
    const orders = ['solve.html', 'edit.html', 'phone.html', 'phone-edit.html'].map((page) => [...read(`docs/${page}`).matchAll(/"\.\/(ui\/[\w-]+\.js)"/g)].map((m) => `docs/${m[1]}`))
    for (const order of orders) {
      assert.notEqual(order.indexOf(UI_KIT_FILE), -1, `${UI_KIT_FILE} is loaded`)
    }
    const readers = jsFiles.filter((file) => file !== UI_KIT_FILE && /\buiKit\b/.test(read(file)))
    assert.notEqual(readers.length, 0, 'some UI file reads uiKit')
    const late = readers.filter((file) => orders.some((order) => order.includes(file) && order.indexOf(file) < order.indexOf(UI_KIT_FILE)))
    assert.deepEqual(late, [])
    assert.deepEqual(readers.filter((file) => !orders.some((order) => order.includes(file))), [], 'no page loads these')
  })
})

// The files under `live/` that read Penpa+'s `pu.` and are a live file whose text opens `solve.html`, `edit.html` or `phone.html`, or a module
// one imports, directly or through others. A new file must not reach into the engine's internals, so this list may only
// shrink: take a file off when it stops reading `pu.`, never put one on.
const SOLVE_FILES_READING_PU = [
  'live/answer-check.live.mjs',
  'live/answer-label.live.mjs',
  'live/big-board.live.mjs',
  'live/board-coordinates-grids.live.mjs',
  'live/board-coordinates-inner.live.mjs',
  'live/board-coordinates-selection.live.mjs',
  'live/board-zoom.live.mjs',
  'live/change-size.live.mjs',
  'live/chip-click.live.mjs',
  'live/conflicts.live.mjs',
  'live/copy-replay.live.mjs',
  'live/edit-background.live.mjs',
  'live/edit-broken-link.live.mjs',
  'live/edit-link.live.mjs',
  'live/edit-new-grid.live.mjs',
  'live/edit-page.live.mjs',
  'live/edit-share.live.mjs',
  'live/edit-transform.live.mjs',
  'live/form-fields.live.mjs',
  'live/gallery.live.mjs',
  'live/holds.live.mjs',
  'live/engine-autosave.live.mjs',
  'live/keys.live.mjs',
  'live/line-width.live.mjs',
  'live/link-origin.live.mjs',
  'live/make-solution.live.mjs',
  'live/mouse-card.live.mjs',
  'live/redirect.live.mjs',
  'live/redraw.live.mjs',
  'live/reset-layout.live.mjs',
  'live/settings-dialog.live.mjs',
  'live/shape-click.live.mjs',
  'live/settings-penpa.live.mjs',
  'live/shortcut-sheet.live.mjs',
  'live/solve-forward.live.mjs',
  'live/solve-page.live.mjs',
  'live/solve-progress.live.mjs',
  'live/solved-state.live.mjs',
  'live/text-outline.live.mjs',
  'live/thermo-tip.live.mjs',
  'live/tool-colour.live.mjs',
  'live/tool-reload.live.mjs',
  'live/tools.live.mjs',
  'live/controls.live.mjs',
  'live/phone-edit-places.live.mjs', // finds the places of a grid and where a mark landed on them, which the Bridge does not tell
  'live/phone-edit-objects.live.mjs', // finds a hexagon grid's cells, and reads the board's cage and shading, which the Bridge does not list
  // The modules a solve-page live file imports, each with why it reads `pu.`.
  'live/board-coordinates.mjs', // the cells Penpa+ draws, which the board coordinates' labels are checked against
  'live/boards.mjs', // builds the made-up boards and links
  'live/check-live.mjs', // the deploy check reads the board each served page opened
  'live/edit-load.mjs', // the board read the same way on the engine page and edit.html
  'live/edit-new-grid.mjs', // builds and reads new grids on the engine page
  'live/fuzz.mjs', // the fuzz steps and checks the engine itself
  'live/gallery-page.mjs', // reads the board a gallery entry opens
  'live/gallery-puzzles.mjs', // builds the review page's boards with Penpa+'s calls
  'live/linedir-drag.mjs', // the drag cases run on the engine page and the solve page
  'live/page.mjs', // the shared harness: builds boards and links on the engine page and reads a page's state
  'live/sudoku-text.live.mjs', // reads the digits a layer holds by cell and plants small marks
  'live/save-image.live.mjs', // draws on the board with Penpa+'s calls and reads its canvas, selection and cursor
  'live/replay.mjs', // the engine driver replays each step through pu
  'live/setter-page.mjs', // builds edit boards and seeds Saved puzzles with Penpa+'s calls
  'live/tier-c-puzzles.mjs' // builds tier C's puzzles on the engine page
]

// Read in the live file's own text: one that opens a page only through another module's wrapper is not found.
// Each `open...` name is a helper that opens one of the three pages.
const OPENS_SOLVE_PAGE = /(solve|edit|phone): true|(solve|edit|phone)\.html|\b(openSolvePage|openPhonePage|openPastePage|openNumberBoard|withPinnedPage)\(/
const READS_PU = /\bpu\./

// A comment line does not count.
const readsPu = (text) => READS_PU.test(text.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n'))

// The files among `files` that read `pu.` and are a solve-page live file or imported by one.
function solveFilesReadingPu (files) {
  const texts = new Map(files.map(({ name, text }) => [name, text]))
  const reached = new Set()
  for (const { name, text } of files) {
    if (name.endsWith('.live.mjs') && OPENS_SOLVE_PAGE.test(text)) importChain(name, (module) => texts.get(module) ?? '', reached)
  }
  return [...reached].filter((name) => texts.has(name) && readsPu(texts.get(name))).sort()
}

const liveModules = () => readdirSync(join(ROOT, 'live'), { recursive: true }).filter((name) => name.endsWith('.mjs'))
  .map((name) => ({ name: `live/${name}`, text: readFileSync(join(ROOT, 'live', name), 'utf8') }))

describe('the live files that open solve.html, edit.html or phone.html', () => {
  it('read pu. only in the files listed, and the list names no file that stopped', () => {
    const found = solveFilesReadingPu(liveModules())
    assert.deepEqual(found.filter((file) => !SOLVE_FILES_READING_PU.includes(file)), [], 'a new file reads pu. (use the Bridge)')
    assert.deepEqual(SOLVE_FILES_READING_PU.filter((file) => !found.includes(file)), [], 'a listed file no longer reads pu.: remove it from the list')
  })

  it('finds a new solve-page file that reads pu., and passes one that only mentions it in a comment', () => {
    const opens = 'await openPenpa(browser, query, { solve: true })\n'
    const files = [
      { name: 'live/new.live.mjs', text: `${opens}const n = await page.evaluate(() => pu.size)\n` },
      { name: 'live/quiet.live.mjs', text: `${opens}// the engine's pu.size is read through the API\n` },
      { name: 'live/helper.live.mjs', text: 'const opened = await openSolvePage(browser(), link)\nawait opened.page.evaluate(() => pu.redraw())\n' },
      { name: 'live/engine.live.mjs', text: 'await openPenpa(browser, query)\npu.size\n' }
    ]
    assert.deepEqual(solveFilesReadingPu(files), ['live/helper.live.mjs', 'live/new.live.mjs'])
  })

  it('finds the pu. read of a helper a solve-page file imports, directly or through another', () => {
    const files = [
      { name: 'live/new.live.mjs', text: "import { a } from './near.mjs'\nawait openNumberBoard(browser)\n" },
      { name: 'live/near.mjs', text: "import { b } from './far.mjs'\n" },
      { name: 'live/far.mjs', text: 'export const b = () => pu.size\n' },
      { name: 'live/engine.live.mjs', text: "import { c } from './other.mjs'\n" },
      { name: 'live/other.mjs', text: 'export const c = () => pu.size\n' }
    ]
    assert.deepEqual(solveFilesReadingPu(files), ['live/far.mjs'])
  })

  for (const opens of ['openPastePage(browser, query)', 'openNumberBoard(browser)', 'openPhonePage(browser, query)', 'openPenpa(browser, query, { edit: true })', "page.goto(origin + '/edit.html')"]) {
    it(`counts ${opens} as opening the solve page`, () => {
      assert.deepEqual(solveFilesReadingPu([{ name: 'live/new.live.mjs', text: `await ${opens}\nawait page.evaluate(() => pu.size)\n` }]), ['live/new.live.mjs'])
    })
  }
})
