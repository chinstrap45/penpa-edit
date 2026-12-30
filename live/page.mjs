/* global HISTORY_CHUNK, HISTORY_CHUNK_PREFIX, HISTORY_LAYERS, THUMBNAIL_PAUSE_MS, keepThumbnailNow -- progress_autosave.js defines them in the page */
import assert from 'node:assert/strict'
import { after, before, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { inFirefoxRun } from './firefox.mjs'
import { inWebKitRun } from './webkit.mjs'
import { readPenpaLink } from './penpa-link.mjs'
import { settle, settleTo } from './settle.mjs'
import { USER_AGENTS } from './user-agents.mjs'

// The default page: the engine alone, with no page of ours round it.
const ENGINE_URL = new URL('../docs/engine-test.html', import.meta.url).href
const SOLVE_URL = new URL('../docs/solve.html', import.meta.url).href
const EDIT_URL = new URL('../docs/edit.html', import.meta.url).href
const PHONE_URL = new URL('../docs/phone.html', import.meta.url).href

export const PENPA_ORIGIN = 'https://penpa.test'

const penpaLink = readPenpaLink()
export const PENPA_MARK = penpaLink.MARK

export const UPSTREAM_PAGE = /^https:\/\/swaroopg92\.github\.io\/penpa-edit\//

export const UPSTREAM_SITE = 'https://swaroopg92.github.io/penpa-edit/'

export async function goToEnginePage (page) {
  const { search, hash } = new URL(page.url())
  await page.goto(new URL('/engine-test.html' + search + hash, page.url()).href)
}

// `pu.maketext_solve()` after importing Akari 1 of `test/public/example_urls.js`, whose snapshot holds 13 numbers.
export const AKARI_SOLVE = '#m=solve&p=1VTtb7pIEP7uX9Hs124QBC2SNBff2qRpvXq1P68SY1BRUHQtL63BtH97Z3bxcNE2l7vchwvszOwzy+zMss9Er4kTulRT8dVNChoeQzP5qJg1PtTs6ftx4FoXtJHEHgvB8OJ4G1nl8jZJh+lQCfzNqrz9zVk5oV/WVHwVZaF4iq8slZUSKLGqGfoE124p/f3mhs6dIHLp3cuy2V413juNP8vVoa4/d+eXy3bveTkb/NJ6ql8O1W5gbh4e283g8jYdPniNN7fj1h4jNvUC15k56XBwtws2N+bCm2utO69lzp2NGr2a/fpbs3d9XbKzGkYlm2iEkgoMjYw+yZStJz75tAnPmlB9VNqnf1j7dGzZow+aPuemmZtP1p7oKrEMSnRNKF2oGleGIVSdq6pQNeEzxawuPq+Lz+sVoTAKxO9m8W1yQegVT1XsJAOwWgZgBwnAPGQANpcAzE0CMEsJwHzh+A5TzNvW8ikmZeRTqMPW8ylmeFgMdWnWHuQLl304SprqXLa5VLmscnnP13S4HHDZ4tLgssbXXOHPKJVsXVxb+an+/zC8nE9JOHemLlzPFltvWeTHLoErSSIWjCPhG7s7ZxoTS5Dn2CNhm2Q9cUMJChjbAknPRTi4JNBfbFjonnUh6M4W34VC15lQExbOCjm9O0Eg18J7kgRN/XAayFAMZD2eO2HI3iVk7cSeBEycGPpX5PlbOZK7KRxm7MgpitYgxc6P46NEdoQPuPcVamD/qFtpg6a3wKOjXkPTHjSQBytrOdhEbELgr1OyToLYn7KAwb4ZBgTgX1fA7OTmgPvRaglQU8HuZjaYL2CK4xrfC+TRstM+JZhAk3+NJlmzN6hAJIhzkRQAR6cEzRDKTWZslWRLNSRx4x+UAZEOZaApykDrTBlY3b8u4692XqigPvoQf0z9m31edOP/qHftMmaz8Ady584ifIbigP7A8iPvOfwbQh95i/gJezHZUwIDeobDgBZpDNApkwE8ITNg3/AZoxYpjVkVWY1bnRAbtzrm9uEijUoc+AI='

const pageErrors = []

export function takePageErrors () {
  return pageErrors.flatMap((errs) => errs.splice(0))
}

export const browserUnderTest = (name) => {
  if (inFirefoxRun(name)) return firefox
  return inWebKitRun(name) ? webkit : chromium
}

// Without it Firefox can hold a read of the clipboard for a paste button no test presses, and the test times out.
const FIREFOX_PREFS = { 'dom.events.testing.asyncClipboard': true }

// One browser per file. After each test it closes any context the test opened (one from a `before` hook is older and stays) and fails the test
// if a page raised an error or logged a `console.error`. That check is registered inside a `t.after`, which node runs last, so an error a test's
// own `t.after` (the context's close) raises is caught too; an `afterEach` runs before those. Read `browser()` in a `describe`'s hooks or tests,
// never in a top-level `before`.
export function useBrowser () {
  let browser
  const type = browserUnderTest()
  before(async () => { browser = await type.launch(type === firefox ? { firefoxUserPrefs: FIREFOX_PREFS } : {}) })
  beforeEach((t) => {
    const open = new Set(browser.contexts())
    t.after(() => Promise.all(browser.contexts().filter((context) => !open.has(context)).map((context) => context.close())))
    t.after(() => {
      t.after(() => assert.deepEqual(takePageErrors(), [], 'no page error or console.error'))
    })
  })
  after(async () => { await browser?.close() })
  return () => browser
}

// Serves `docs/` at `base` with each page's forward (`forwardSolveLink`, `forwardPhone`) cut out, so a test opens the page it names whatever its
// screen or link; `forward: true` keeps it, for the tests of the forward.
export function serveDocs (context, base, { forward = false } = {}) {
  const prefix = new URL(base).pathname.replace(/\/$/, '')
  return context.route(`${base.replace(/\/$/, '')}/**`, (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname).slice(prefix.length)
    const file = fileURLToPath(new URL('../docs' + (path === '/' ? '/index.html' : path), import.meta.url))
    if (forward || !file.endsWith('.html')) {
      return route.fulfill({ path: file })
    }
    const page = readFileSync(file, 'utf8')
    const served = page.replace(/forward(SolveLink|Phone)\(\);/g, '')
    // A page of ours that has a forward must lose it: a rename that stops the pattern matching fails here, not in a test that runs forwarded.
    if (/\/(index|solve|edit)\.html$/.test(file) && served === page) {
      throw new Error(`serveDocs: no forward call to cut out of ${file}`)
    }
    return route.fulfill({ body: served, contentType: 'text/html' })
  })
}

export function jsRequest (file) {
  return new RegExp(`/js/${RegExp.escape(file)}(\\?|$)`)
}

// Opens Penpa+ with `query` (such as `#m=solve&p=...`) in a context of its own and returns once `ready` holds (default: `pu` exists).
// `served: true` serves `docs/` from `https://penpa.test/`: Chromium keeps no cookie for `file://`, so a cookie test needs it. `url` replaces the
// checkout's page, `setup(context)` runs before the page opens, and `forward: true` keeps the page's forward (`serveDocs`). solve.html's welcome
// dialog is closed on every page of the context unless `welcome` is true. `dialogs` holds the message of every native dialog, each
// dismissed but "Leave site?", which is answered by leaving, and `errors` every page error and `console.error` so far.
export async function openPenpa (browser, query = '', { cookies = [], served = false, solve = false, edit = false, phone = false, url, ready = () => typeof pu !== 'undefined', setup, contextOptions, welcome = false, forward = false } = {}) {
  const context = await penpaContext(browser, { served, setup, contextOptions, forward })
  if (!welcome) context.on('page', closeWelcomeOnEveryLoad)
  if (cookies.length) await context.addCookies(cookies)
  const page = await context.newPage()
  const errors = []
  pageErrors.push(errors)
  onErrors(page, (e) => errors.push(e))
  const dialogs = []
  page.on('dialog', async (d) => { dialogs.push(d.message()); await (d.type() === 'beforeunload' ? d.accept() : d.dismiss()) })
  await page.goto((url ?? penpaAddress(served, solve, edit, phone)) + query)
  await page.waitForFunction(ready)
  if ((solve || edit) && !welcome) await welcomeClosed(page)
  return { context, page, dialogs, errors }
}

// Waits until Penpa+ has loaded its saved settings; a setter saves only after that, and a read before it sees defaults.
export const waitForSettingsLoaded = (page) =>
  page.waitForFunction(() => typeof UserSettings !== 'undefined' && UserSettings._settingsLoaded)

// One page that boots Penpa+ afresh for every link, cheaper than a context each: every load is a navigation, so the page's globals start over,
// and its storage and cookies are emptied first, whatever `setup` left included (`setup` runs once, on the context). `load(query)` returns the
// page once `pu` exists and the errors raised since that load began.
export async function openReloader (browser, { served = false, setup, contextOptions, loadTimeout } = {}) {
  const context = await penpaContext(browser, { served, setup, contextOptions })
  await context.addInitScript(wipeStorageInPage)
  const page = await context.newPage()
  let errors = []
  onErrors(page, (e) => errors.push(e))
  return {
    async load (query) {
      // Penpa+ saves progress as it unloads, so the cookies are cleared once it has.
      await page.goto('about:blank')
      await context.clearCookies()
      errors = []
      pageErrors.push(errors)
      await page.goto(penpaAddress(served) + query)
      await page.waitForFunction(() => typeof pu !== 'undefined', undefined, { timeout: loadTimeout })
      return { page, errors }
    },
    close: () => context.close()
  }
}

// Runs before any of the page's scripts. `PenpaProgress` keeps progress in localforage's IndexedDB database (named `localforage` by default) and
// reads it back at boot, so a progress saved before would load in place of the link. The delete is queued ahead of the page's own open of the
// database, which IndexedDB runs in order.
function wipeStorageInPage () {
  // The blank page between loads has no origin to keep storage for.
  if (location.protocol === 'about:') return
  localStorage.clear()
  sessionStorage.clear()
  indexedDB.deleteDatabase('localforage')
}

const welcomeCloseErrors = []
pageErrors.push(welcomeCloseErrors)

// Not an init script: a context with one loses kept layouts over a reload under load (the desk's live tests failed 21 of 36 runs, against 0 without one).
function closeWelcomeOnEveryLoad (page) {
  page.on('domcontentloaded', () => {
    if (!/\/(solve|edit)\.html$/.test(new URL(page.url()).pathname)) return
    page.evaluate(closeWelcomeInPage).catch((e) => {
      // A page that navigated on or closed has no welcome left to close; its next load is handled by its own event.
      if (!page.isClosed() && !/Execution context was destroyed|Target .*closed/.test(e.message)) welcomeCloseErrors.push(`closing the welcome: ${e.message}`)
    })
  })
}

function closeWelcomeInPage () {
  const close = () => {
    const button = document.querySelector('.ui-welcome wa-button[data-dialog="close"]')
    // A wa-button presses its inner button, which exists once Lit has rendered it, a microtask after it is added.
    button?.updateComplete.then(() => button.click())
    return Boolean(button)
  }
  if (close()) return
  const watcher = new MutationObserver(() => { if (close()) watcher.disconnect() })
  // Not `document.body`, which Firefox may not have yet on a page that is on its way elsewhere.
  watcher.observe(document, { childList: true, subtree: true })
}

// No request leaves the box.
export const stubNetwork = (context, match = /^https?:\/\//) => context.route(match, (route) => route.fulfill({ status: 200, body: '' }))

async function penpaContext (browser, { served, setup, contextOptions, forward }) {
  // The solve page's default theme is the system's: light here unless a test asks otherwise, whatever the machine's.
  const context = await browser.newContext({ colorScheme: 'light', ...contextOptions })
  await stubNetwork(context)
  await writeErrorsOut(context)
  if (served) {
    await serveDocs(context, PENPA_ORIGIN, { forward })
  }
  // Registered after the catch-all and `served`, so a test's own routes win.
  await setup?.(context)
  return context
}

function penpaAddress (served, solve = false, edit = false, phone = false) {
  if (served) return PENPA_ORIGIN + (solve ? '/solve.html' : edit ? '/edit.html' : phone ? '/phone.html' : '/engine-test.html')
  return solve ? SOLVE_URL : edit ? EDIT_URL : phone ? PHONE_URL : ENGINE_URL
}

function onErrors (page, add) {
  page.on('pageerror', (e) => {
    // The browser's notice that it puts a resize off to the next frame: no error, and only Playwright's WebKit passes it on as one.
    if (!(inWebKitRun() && e.message === 'ResizeObserver loop completed with undelivered notifications.')) add(e?.stack || String(e))
  })
  page.on('console', (m) => { if (m.type() === 'error') add(`console.error: ${m.text()}`) })
}

// Firefox reports an error object a page logs as `JSHandle@object`, where Chromium gives its name and message.
// This makes a Firefox page hand such an object to the console already written out.
export async function writeErrorsOut (context) {
  if (context.browser().browserType().name() === 'firefox') await context.addInitScript(writeErrorsOutInPage)
}

function writeErrorsOutInPage () {
  for (const level of ['error', 'warn']) {
    const log = console[level].bind(console)
    console[level] = (...args) => log(...args.map((a) => a instanceof Error ? `${a.name}: ${a.message}\n${a.stack}` : a))
  }
}

// Moves the pointer off the page's controls and waits for their tooltips to leave the screen: one still there can cover the next control to click, or be read half-faded.
export async function pointerAway (page) {
  await page.mouse.move(0, 0)
  // Not `open`, which a tooltip drops before it fades out; and `animationsDone` sees no animation in a shadow root.
  await settleTo(() => page.evaluate(() => [...document.querySelectorAll('wa-tooltip')].filter((t) => t.popup.active).length), 0, undefined, { patient: true })
}

// The clipboard's text, '' while it holds none: Firefox refuses a read of an empty clipboard, where Chromium gives ''.
export const readClipboard = (page) => page.evaluate(() => navigator.clipboard.readText().catch((e) => {
  if (e.name === 'NotAllowedError') return ''
  throw e
}))

export async function allowClipboard (context) {
  // Firefox has no such permission: `FIREFOX_PREFS` lets a page read the clipboard.
  if (context.browser().browserType().name() === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
}

export function shadeInPage (cell) {
  const { index, style = 1 } = typeof cell === 'number' ? { index: cell } : cell
  pu.mode_set('surface')
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[index], style)
  pu.redraw()
}

// The `wa-button` of the corners and the Board card's header named `name` to screen readers. Not a role locator, which finds the native button inside its
// shadow root, and which a disabled button (Undo with nothing to undo) does not let the pointer reach.
export const controlButton = (page, name) => {
  const buttons = page.locator(':is(.ui-corner, .ui-card-board > .ui-head) wa-button')
  const hasText = new RegExp(`^\\s*${name.replace(/[+]/g, '\\$&')}\\s*$`)
  // An icon with text in it adds that text to the button's own, so an icon button is also found by its name span.
  return buttons.filter({ hasText }).or(buttons.filter({ has: page.locator('span:not([slot])', { hasText }) }))
}

const itemText = (item) => ({ hasText: new RegExp(`^\\s*${item}\\s*$`) })

export const setterMenuItem = (page, item) => page.locator('.ui-corner-left wa-dropdown-item', itemText(item))

export async function chooseSetterItem (page, item) {
  // A `has` locator is matched from inside the menu, so it names the item alone.
  await page.locator('.ui-corner-left wa-dropdown').filter({ has: page.locator('wa-dropdown-item', itemText(item)) }).locator('wa-button[slot="trigger"]').click()
  await setterMenuItem(page, item).click()
}

// An item of the solve page's "⋯" menu, which holds the actions whose icons do not fit.
export const moreItem = (page, name) => page.getByRole('menuitem', { name, exact: true })

export async function openMore (page) {
  await controlButton(page, 'More').click()
  await page.locator('.ui-more wa-dropdown-item').first().waitFor()
}

// Presses one of the solve page's actions (Restart, Penpa+, ...), on its icon or, where the column is too narrow for that, in "⋯".
export async function chooseAction (page, name) {
  const icon = controlButton(page, name)
  await icon.or(controlButton(page, 'More')).filter({ visible: true }).first().waitFor()
  if (await icon.isVisible()) {
    await icon.click()
  } else {
    await openMore(page)
    await moreItem(page, name).click()
  }
}

export const viewIsOpen = (page) => page.locator('.ui-view-menu').evaluate((node) => node.open)

// Narrows the Board card's header past room for its controls, which puts them in View; `null` gives the card its width back.
const HEADER_WITH_NO_ROOM_PX = 420
export const narrowBoard = (page, px = HEADER_WITH_NO_ROOM_PX) => page.locator('.ui-card-board').evaluate((node, width) => { node.style.maxWidth = width === null ? '' : `${width}px` }, px)

// Opens or closes the View menu with the mouse, which hands the focus back to the board as it closes. Where the header holds all
// the menu would, there is no View to open.
async function setView (page, open) {
  if (!await controlButton(page, 'View').isVisible() || await viewIsOpen(page) === open) return
  const menu = page.locator('.ui-view-menu')
  await menu.evaluate((node, type) => {
    window.viewSettled = new Promise((resolve) => node.addEventListener(type, (e) => { if (e.target === node) resolve() }))
  }, open ? 'wa-after-show' : 'wa-after-hide')
  await controlButton(page, 'View').click()
  await page.evaluate(() => window.viewSettled)
}
export const openView = (page) => setView(page, true)
export const closeView = (page) => setView(page, false)

// Presses one of the header's or the View menu's buttons, and closes the menu again.
export async function pressInView (page, name, times = 1) {
  await openView(page)
  for (let i = 0; i < times; i++) await page.getByRole('button', { name, exact: true }).click()
  await closeView(page)
}

// The keys the theme and the seen welcome had before the settings store (docs/js/settings_store.js), which a first load
// still reads: seeding one before a page's first load sets it.
export const THEME_KEY = 'chinstrap-solve-theme-v1'
export const WELCOME_KEY = 'chinstrap-solve-tour-v1'
export const WELCOME_SEEN = 'seen'

export const SITE_NAME = 'Penpa (chinstrap45 fork)'

export const GIVEN_CELL = 0
// Penpa+'s surface style 4 is black (`engine.SURFACE_COLOURS`, which the engine page does not have).
export const BLACK_SURFACE = 4
export const ANSWER_CELL = 1
export const SAME_ROW_CELL = 2

export const DIGIT_CELL = 12
export const MARK_CELL = 13
export const SHADED_CELL = 14

export async function withPage (browser, query, act, options) {
  const { context, page } = await openPenpa(browser, query, options)
  try {
    return await act(page)
  } finally {
    await context.close()
  }
}

export const linkFromNewBoard = (browser, inPage, arg) => withPage(browser, '', (page) => page.evaluate(inPage, arg))

// Every tab Penpa+ lists, for a link that shows the whole Mode tree.
export const allTabs = (browser) => withPage(browser, '', (page) => page.evaluate(() => PenpaText.modes.EN.slice()))

export const NURIKABE_IMPORT = 'https://puzz.link/p?nurikabe/v:/6/6/4j4p6h4p6j6'

export const solveLinkOfImport = (browser, url) => linkFromNewBoard(browser, async (u) => {
  await import_url(u)
  const solve = pu.maketext_solve()
  return solve.slice(solve.indexOf('#'))
}, url)

export const LONG_RULES_PUZZLE = {
  title: 'Long rules',
  author: '',
  rules: 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna ' +
    'aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex.\n\nCommodo consequat duis aute ' +
    'irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur lorem ipsum dolor sit amet consectetur ' +
    'adipiscing elit sed do eiusmod tempor.\n\nUt labore et dolore magna aliqua enim ad minim.',
  tabs: ['Surface', 'Line Normal', 'Composite']
}

// A solve clone is the clone a solve page writes, marked `solvedup`.
export const LINK_KINDS = { edit: 'maketext', solve: 'maketext_solve_solution', clone: 'maketext_duplicate', contest: 'maketext_compsolve', replay: 'maketext_replay' }
export const ROUND_TRIP_KINDS = [...Object.keys(LINK_KINDS), 'solve clone']

export function linkTextInPage (url) {
  let text = decrypt_data(url.slice(url.indexOf('p=') + 2).split('&')[0])
  for (let i = COMPRESS_SUB.length - 1; i >= 0; i--) text = text.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0])
  return text
}

export function taggedSolveLinkInPage ({ tags }) {
  create_newboard()
  pu.user_tags = tags
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export function competitiveLinkInPage () {
  create_newboard()
  const url = pu.maketext_compsolve()
  return url.slice(url.indexOf('#'))
}

// `&ui=penpa` is the mark that sends a replay link to upstream's site.
export function unmarkedReplayLinkInPage () {
  create_newboard()
  pu.mode_qa('pu_a')
  pu.set_surface(pu.centerlist[0], 1)
  const url = pu.maketext_replay()
  return url.slice(url.indexOf('#')).replace(/&ui=penpa/, '')
}

// `undoredo_counter++` makes it one Undo step of the solver's own.
export function shadeFirstCellInPage () {
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[0], 1)
  pu.redraw()
}

export const shadedCellsInPage = () => Object.keys(pu.pu_a.surface).length
// Indices of `pu.centerlist`: the selected cells in the order selected, and the answer's shaded ones.
export const selectedCells = (page) => page.evaluate(() => pu.selection.map((num) => pu.centerlist.indexOf(num)))
export const shadedCellIndices = (page) => page.evaluate(() => Object.keys(pu.pu_a.surface).map((num) => pu.centerlist.indexOf(Number(num))))
// Each cell's centre in Penpa+'s canvas units, and `size`, the units its grid is drawn to.
export const cellCentres = (page, cells) => page.evaluate((cells) => ({
  size: pu.size,
  centres: cells.map((index) => {
    const { x, y } = pu.point[pu.centerlist[index]]
    return { x, y }
  })
}), cells)
export const userTagsInPage = () => pu.user_tags
export const boardSizeInPage = () => [pu.gridtype, pu.nx, pu.ny]
export const replayingInPage = () => window.pu?.replay === true && !document.body.classList.contains('engine-no-puzzle')

// By Penpa+'s own calls: the engine page has no Bridge.
export function useCompositeInPage (submode) {
  pu.mode_set('combi')
  pu.subcombimode(submode)
}

export function puzzleSolveLinkInPage ({ title, author, rules, tabs, size = 10, rows = size, outsideClues = [], checks = [], points = false }) {
  create_newboard(undefined, { ...newgrid_form(), size1: size, size2: rows, space: Array(4).fill(outsideClues.length ? 1 : 0) })
  outsideClues.forEach((clue, i) => { pu.pu_q.number[pu.centerlist[i]] = [String(clue), 1, '1'] })
  pu.share_info.title = title
  pu.share_info.author = author
  pu.share_info.rules = rules
  UserSettings.tab_settings = tabs
  if (points) pu.mode.grid[1] = '1'
  pu.answer_check = new Set(checks)
  const url = checks.length ? pu.maketext_solve_solution() : pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

// A columns x rows grid whose cell list holds only the cells `ring` in from each side (one number, or `{ top, bottom, left, right }`), so
// Penpa+ draws the thick frame round them. `clue` puts a given in the ring's top row, in column 1 (or at `[row, column]`), `hideLines`
// hides that row's grid lines, and `clues` are `[row, column, digit]` givens.
export function insetFrameBoardInPage ({ columns, rows, ring, clue = false, hideLines = false, clues = [] }) {
  UserSettings.gridtype = 'square'
  create_newboard('square', { size1: columns, size2: rows, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0], sudoku_size: 9 })
  // Penpa+ keeps two cells of canvas margin round the grid (PENPA_MARGIN_CELLS in engine_bridge_board.js).
  const margin = 2
  const cellId = (r, c) => (r + margin) * pu.nx0 + c + margin
  const { top, bottom, left, right } = typeof ring === 'number' ? { top: ring, bottom: ring, left: ring, right: ring } : ring
  const isFramed = (r, c) => r >= top && r < rows - bottom && c >= left && c < columns - right
  pu.centerlist = pu.centerlist.filter((id) => isFramed(Math.floor(id / pu.nx0) - margin, (id % pu.nx0) - margin))
  pu.make_frameline()
  if (hideLines) {
    for (let c = 0; c < columns; c++) {
      const corners = pu.point[cellId(0, c)].surround
      pu.pu_q.deletelineE[corners[0] < corners[1] ? `${corners[0]},${corners[1]}` : `${corners[1]},${corners[0]}`] = 1
    }
  }
  for (const [r, c, digit] of clues) pu.pu_q.number[cellId(r, c)] = [digit, 1, '1']
  if (clue) pu.pu_q.number[Array.isArray(clue) ? cellId(...clue) : cellId(0, 1)] = ['7', 1, '1']
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export function labelsInPage () {
  return [...document.querySelectorAll('.ui-grid-coordinate')].map((node) => {
    const r = node.getBoundingClientRect()
    return { text: node.textContent, band: node.classList.contains('ui-grid-band'), axis: node.dataset.axis, side: node.dataset.side, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom }
  })
}

export function buildNumberBoardInPage ({ given, answer }) {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  pu.pu_q.number[pu.centerlist[given]] = [1, 1, '1']
  pu.pu_a.number[pu.centerlist[answer]] = [2, 2, '1']
}

export const titledNumberLink = (browser, title, author) => withPage(browser, '', (page) => page.evaluate(({ given, answer, title, author }) => {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  pu.pu_q.number[pu.centerlist[given]] = [1, 1, '1']
  pu.pu_a.number[pu.centerlist[answer]] = [2, 2, '1']
  pu.share_info.title = title
  pu.share_info.author = author
  const url = pu.maketext_solve_solution()
  return url.slice(url.indexOf('#'))
}, { given: GIVEN_CELL, answer: ANSWER_CELL, title, author }))

function solveLinkInPage () {
  const url = pu.maketext_solve_solution()
  return url.slice(url.indexOf('#'))
}

// A solve link whose givens are a digit, a shaded cell and an erased grid line. Returns the link's `#` part.
export function givenMarksLinkInPage () {
  create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 })
  pu.pu_q.number[pu.centerlist[0]] = ['1', 1, '1']
  pu.pu_q.surface[pu.centerlist[1]] = 1
  const corners = pu.point[pu.centerlist[0]].surround
  pu.pu_q.deletelineE[[corners[1], corners[2]].sort((a, b) => a - b).join(',')] = 1
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export const markCountsInPage = (layer) => ({
  number: Object.keys(pu[layer].number).length,
  surface: Object.keys(pu[layer].surface).length,
  erased: Object.keys(pu[layer].deletelineE).length
})

// A solve link with a circle on the middle of the first cell's outer side, half of it outside the grid. Returns the link's `#` part.
export function borderClueLinkInPage () {
  create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 })
  const cell = pu.point[pu.centerlist[0]]
  const border = pu.point.findIndex((point) => point?.type === 3 && Math.abs(point.y - cell.y) < 1 && point.x < cell.x)
  pu.pu_q.symbol[border] = [1, 'circle_L', 1]
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export function typeDigitInPage ({ index, digit }) {
  pu.mode_set('number')
  pu.cursol = pu.centerlist[index]
  pu.selection = [pu.cursol]
  pu.key_number(digit)
  pu.redraw()
}

// The Share fields, which `engine` has no call for.
export const sourceInPage = () => pu.share_info.source
export function retitleInPage (title) {
  pu.share_info.title = title
  update_title()
  return document.title
}

export const readSolverDigits = (page) => page.evaluate(() => JSON.stringify(pu.pu_a.number))
// The text in each of the solver's corner and side marks.
export const readSolverMarks = (page) => page.evaluate(() => Object.values(pu.pu_a.numberS).map(([text]) => text))

// The page's link of one kind, from `#` on: the kinds of `LINK_KINDS`, and `unanswered`, a solve link with no answer check.
export function linkOfKindInPage (kind) {
  const write = {
    edit: () => pu.maketext(),
    unanswered: () => pu.maketext_solve(),
    clone: () => pu.maketext_duplicate() + (pu.mmode === 'solve' ? '&l=solvedup' : ''),
    contest: () => pu.maketext_compsolve(),
    solve: () => pu.maketext_solve_solution(),
    replay: () => pu.maketext_replay()
  }[kind]
  const url = write()
  return url.slice(url.indexOf('#'))
}

let numberLink
export async function makeNumberSolveLink (browser) {
  numberLink ??= await withPage(browser, '', async (page) => {
    await page.evaluate(buildNumberBoardInPage, { given: GIVEN_CELL, answer: ANSWER_CELL })
    return page.evaluate(solveLinkInPage)
  })
  return numberLink
}

export async function openNumberBoard (browser, options) {
  const opened = await openSolvePage(browser, await makeNumberSolveLink(browser), options)
  await setTool(opened.page, { mode: 'number', submode: '1' })
  return opened
}

// The drawn canvas: Penpa+ keeps a hidden pause canvas beside it.
export function boardCanvasInPage () {
  const canvases = [...document.querySelectorAll('section[aria-label="Board"] canvas')]
  return canvases.find((c) => c.getBoundingClientRect().width > 0)
}

export async function boardAgainstCard (page) {
  const boardCanvas = await page.evaluateHandle(boardCanvasInPage)
  try {
    return await boardCanvas.evaluate((canvasNode) => {
      const card = document.querySelector('section[aria-label="Board"]').getBoundingClientRect()
      const canvas = canvasNode.getBoundingClientRect()
      return { cardW: card.width, cardH: card.height, w: canvas.width, h: canvas.height, inside: canvas.left >= card.left - 1 && canvas.right <= card.right + 1 && canvas.top >= card.top - 1 && canvas.bottom <= card.bottom + 1 }
    })
  } finally {
    await boardCanvas.dispose()
  }
}

// A puzzle list's full date and time, as this browser writes it.
export const fullDateInPage = (changed) => new Date(changed).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

export const LAPTOP = { width: 1366, height: 768 }

// Where a notice sits under the Board card's header: its gap below it, and how far its middle is off the page's.
export const placeUnderHeader = (notice) => notice.evaluate((node) => {
  const { left, right, top } = node.getBoundingClientRect()
  return { gap: top - document.querySelector('.ui-card-board > .ui-head').getBoundingClientRect().bottom, offCentre: Math.round((left + right) / 2 - innerWidth / 2) }
})

// Chris's phone in Chrome, 412 px wide: 768 px high under the browser's bar, 824 px in an installed app. Penpa+ listens for touches where the user agent names a phone.
// WebKit's run keeps that size, so the layout tests read the same, and names an iPhone.
const PHONE_AGENT = inWebKitRun() ? USER_AGENTS.iPhone : USER_AGENTS.androidPhone
export const PHONE_HEIGHTS = [768, 824]
export const PHONE_SCREEN = {
  viewport: { width: 412, height: PHONE_HEIGHTS[0] },
  hasTouch: true,
  userAgent: PHONE_AGENT
}

// The phone page with its puzzle on it. Served, so a page opened after it in the same context finds what it saved. The line that says a cell
// can be held takes a little of the keys' height until it is done with; `hasHoldHint` opens the page as a new browser does, with it still to come.
export async function openPhonePage (browser, query, { contextOptions, setup, hasHoldHint = false, ...options } = {}) {
  const opened = await openPenpa(browser, query, {
    phone: true,
    served: true,
    contextOptions: { ...PHONE_SCREEN, ...contextOptions },
    setup: async (context) => {
      if (!hasHoldHint) {
        await context.addInitScript(([key, value]) => {
          // about:blank, which a test goes back to, has no storage.
          if (location.origin !== 'null') localStorage.getItem(key) ?? localStorage.setItem(key, value)
        }, settingsEntry({ holdHintDone: true }))
      }
      await setup?.(context)
    },
    ...options
  })
  await opened.page.evaluate(() => window.phoneReady)
  return opened
}

export const DESK_SIZE = { viewport: { width: 1400, height: 900 } }

export function newBoardSolveLinkInPage ({ names, rules, drawEdges, size = 6 } = {}) {
  create_newboard(undefined, { ...newgrid_form(), size1: size, size2: size })
  if (names) UserSettings.tab_settings = names
  if (rules) pu.share_info.rules = rules
  if (drawEdges) UserSettings.draw_edges = true
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

const newBoardLinks = new Map()

export function newBoardSolveLink (browser, names, rules, drawEdges) {
  const key = JSON.stringify([names ?? null, rules ?? null, drawEdges ?? null])
  if (!newBoardLinks.has(key)) newBoardLinks.set(key, linkFromNewBoard(browser, newBoardSolveLinkInPage, { names, rules, drawEdges }))
  return newBoardLinks.get(key)
}

export async function waitForDesk (page) {
  await page.getByRole('region', { name: 'Board' }).waitFor()
  await page.evaluate(() => engine.ready)
}

// The solve page where `query` ends on the paste page (no link, or one that does not load), so no desk and no welcome are waited for; a board
// opened from it afterwards finds the welcome seen.
export async function openPastePage (browser, query, { served, setup, contextOptions } = {}) {
  const opened = await openPenpa(browser, query, {
    solve: true,
    served,
    welcome: true,
    contextOptions,
    setup: async (context) => {
      await context.addInitScript(([key, seen]) => localStorage.setItem(key, seen), [WELCOME_KEY, WELCOME_SEEN])
      await setup?.(context)
    }
  })
  const box = opened.page.getByRole('textbox', { name: 'Puzzle link' })
  await box.waitFor()
  return { ...opened, box }
}

// Opens `link` on a page already open: the address changes only after the `#`, so a reload is what loads it.
export async function loadLink (page, link) {
  await page.goto(page.url().split('#')[0] + link)
  await page.reload()
  await waitForDesk(page)
}

// The board coordinates' keys from before the settings store, which a first load still reads.
export const COORDINATE_KEYS = {
  coordinates: 'chinstrap-solve-grid-numbers-v1',
  sidesV1: 'chinstrap-solve-labels-all-sides-v1',
  sides: 'chinstrap-solve-labels-all-sides-v2',
  sizePercentV1: 'chinstrap-solve-coordinates-size-v1',
  size: 'chinstrap-solve-coordinates-size-v2',
  ink: 'chinstrap-solve-coordinates-ink-v1',
  bold: 'chinstrap-solve-coordinates-bold-v1',
  band: 'chinstrap-solve-coordinates-band-v1',
  highlight: 'chinstrap-solve-coordinates-highlight-v1',
  marker: 'chinstrap-solve-coordinates-look-migrated-v1'
}
// The light theme's coordinate gutter as the old look saved it.
export const OLD_GUTTER_TINT = '#e4e1d8'

// The colours, weight and sides a browser that had the coordinates on before the look was adjustable saw, under its
// pre-settings-store keys, at the default size and not its 19 px, which converts to labels larger than these checks are for.
// `look: 'new'` opens at the quiet defaults instead. It goes in the context's storage state, since an init script loses kept
// state over a reload under load (see `closeWelcomeOnEveryLoad`); a page not `served` has no origin to hold it, so it starts empty.
export const OLD_COORDINATE_LOOK = {
  [COORDINATE_KEYS.size]: '11',
  [COORDINATE_KEYS.ink]: '"page-text"',
  [COORDINATE_KEYS.band]: JSON.stringify(OLD_GUTTER_TINT),
  [COORDINATE_KEYS.bold]: '1',
  [COORDINATE_KEYS.sides]: '1',
  [COORDINATE_KEYS.marker]: '1'
}

export async function openSolvePage (browser, query, { look = 'old', storage = {}, contextOptions, ...options } = {}) {
  // The welcome is seeded as seen, unless asked for: opening it and waiting out its closing took a quarter second of every load.
  const welcome = options.welcome ? {} : { [WELCOME_KEY]: WELCOME_SEEN }
  const entries = { ...(look === 'old' ? OLD_COORDINATE_LOOK : {}), ...welcome, ...storage }
  const storageState = options.served && Object.keys(entries).length
    ? { cookies: [], origins: [{ origin: PENPA_ORIGIN, localStorage: Object.entries(entries).map(([name, value]) => ({ name, value })) }] }
    : undefined
  const opened = await openPenpa(browser, query, { solve: true, contextOptions: { ...(contextOptions ?? DESK_SIZE), storageState }, ...options })
  await waitForDesk(opened.page)
  return opened
}

// Waits out the first visit's welcome dialog, which the harness closes: its closing animation would otherwise overlap the test's first steps.
// `solveWelcome` is set in the task that opens the dialog, so once it is there the dialog is in the page or never will be. The paste page builds
// no desk and so no welcome; a page with neither fails the test on this wait.
const PASTE_PAGE = '.ui-paste-page'
async function welcomeClosed (page) {
  const built = await page.waitForFunction((pastePage) => window.solveWelcome !== undefined || document.querySelector(pastePage) !== null, PASTE_PAGE)
    .then(() => page.evaluate(() => window.solveWelcome !== undefined))
  if (!built) return
  await page.waitForFunction(() => !document.querySelector('.ui-welcome'))
}

// Returns the `wa-dialog` host, not the role's inner `dialog` (see `footerButton`).
export async function openSettings (page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('dialog', { name: 'Settings' }).waitFor()
  return page.locator('wa-dialog[open]')
}

export async function showSection (page, name) {
  await page.getByRole('tab', { name, exact: true }).click()
  return page.getByRole('tabpanel', { name, exact: true })
}

export async function showSectionOf (page, control) {
  const tab = await control.evaluate((node) => node.closest('[role="tabpanel"]').getAttribute('aria-labelledby'))
  await page.locator(`#${tab}`).click()
}

// The input of one wa-input. A page-wide `getByLabel` also matches buttons and regions whose name holds the label.
// `scope` is the page or a dialog.
export const waInput = (scope, label) => scope.locator(`wa-input[label=${JSON.stringify(label)}] input`)

// A dialog's footer buttons are the host's children, outside the shadow `dialog` that holds the role, so a
// `getByRole('dialog')` locator finds none. `dialog` is the `wa-dialog` host, as `openSettings` returns.
export const footerButton = (dialog, name) => dialog.locator(':scope > wa-button[slot="footer"]').getByRole('button', { name, exact: true })

// Web Awesome's switch hides its input under the visible track, so Playwright's check for a covered target never passes on the
// input. The click goes to the switch element holding it, which waits for the dialog's opening animation to settle first.
export async function flipSwitch (page, name) {
  const toggle = page.locator('wa-dialog[open] wa-switch', { hasText: name })
  await showSectionOf(page, toggle)
  await toggle.click()
}

// Longer than a tooltip takes to show, and than the quiet window after a dialog or menu closes.
export const NO_TOOLTIP_MS = 700
// Longer than a tooltip takes to show.
const TOOLTIP_SHOWN_MS = 400

// Runs `hover` with the pointer first moved off, until a tooltip opens. The page drops a tooltip asked for just after a dialog
// closed, the welcome's included, and only a new hover asks again. The caller asserts what opened.
export async function hoverUntilTooltip (page, hover) {
  await settleTo(async () => {
    await page.mouse.move(0, 0)
    await hover()
    // The read is retried, so a hover that raised nothing is not a failure by itself.
    await page.locator('wa-tooltip[open]').first().waitFor({ timeout: TOOLTIP_SHOWN_MS }).catch(() => {})
    return await page.locator('wa-tooltip[open]').count() > 0
  }, true, 'a tooltip opens on hover', { patient: true })
}

export async function closeSettings (page) {
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'hidden' })
}

export async function flipSettingsSwitch (page, name) {
  await openSettings(page)
  await flipSwitch(page, name)
  await closeSettings(page)
}

export async function resetLayoutInSettings (page) {
  await openSettings(page)
  await (await showSection(page, 'Page')).getByRole('button', { name: 'Reset layout' }).click()
  await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'hidden' })
}

// Waits out the opening zoom of the open dialog `selector`, whose animation is in its shadow tree, so its boxes measure full size.
export const dialogAtRest = (page, selector = 'wa-dialog[open]') => page.waitForFunction((selector) => {
  const panel = document.querySelector(selector).shadowRoot.querySelector('[part~="dialog"]')
  return panel.getAnimations().length === 0 && Math.abs(panel.getBoundingClientRect().width - panel.offsetWidth) < 0.5
}, selector)

export const cellSize = (page) => page.evaluate(() => engine.getState().cellSize)

export const recentCard = (page) => page.getByRole('region', { name: 'Recent' })

// In the Cards menu's order.
export const CLOSEABLE_CARDS = ['Mouse', 'Pinned', 'Mode', 'Recent']

export const cardsMenuItem = (page, name) => page.getByRole('menuitemcheckbox', { name, exact: true })

export async function openCardsMenu (page) {
  // The tooltip of the right column's top × can reach over Cards.
  await pointerAway(page)
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await cardsMenuItem(page, CLOSEABLE_CARDS[0]).waitFor()
}

export async function readCardsMenu (page) {
  await openCardsMenu(page)
  const items = await page.locator('wa-dropdown[open] wa-dropdown-item').evaluateAll((nodes) =>
    nodes.map((node) => ({ name: node.textContent.trim(), type: node.type, disabled: node.disabled, checked: node.checked })))
  await closeCardsMenu(page)
  return items
}

export async function closeCardsMenu (page) {
  const item = cardsMenuItem(page, CLOSEABLE_CARDS[0])
  // Escape again while the menu is still there: one pressed as it opens can be lost, seen in Firefox on a slow runner.
  await settleTo(async () => {
    if (await item.isVisible()) await page.keyboard.press('Escape')
    return item.isVisible()
  }, false, 'the Cards menu closes', { patient: true })
}

export async function toggleInCardsMenu (page, name) {
  await openCardsMenu(page)
  await cardsMenuItem(page, name).click()
  await closeCardsMenu(page)
}

export const cardBodyButtons = (page, name, options) => page.getByRole('region', { name }).locator('.ui-body').getByRole('button', options)

// A chip's text is its shortcut key (Z X C V B N, if it has one) then the tool's name; a soft hyphen in the name is a break point, not a letter.
export const chipName = (text) => text.replaceAll('\u00AD', '').replace(/\s+/g, ' ').trim().replace(/^[ZXCVBN] /, '')

export const currentTool = (page) => page.evaluate(() => engine.getTool())
export const listedTools = (page) => page.evaluate(() => engine.listTools().map(({ mode, submode }) => ({ mode, submode })))

// Splits a loop into one `it` per share so each gets its own `--test-timeout` and a failed check names its tool.
export const shareOf = (items, index, count) => items.filter((_, i) => i % count === index)

export const setTool = (page, tool) => page.evaluate((t) => engine.setTool(t), tool)

export const computedColour = (page, css) => page.evaluate((value) => {
  const probe = document.body.appendChild(document.createElement('i'))
  probe.style.color = value
  const colour = getComputedStyle(probe).color
  probe.remove()
  return colour
}, css)

export async function waitForTool (page, want, message = 'the tool settles') {
  const tool = await settle(async () => {
    const { mode, submode } = await currentTool(page)
    return { mode, submode }
  }, want)
  assert.deepEqual(tool, want, message)
  return tool
}

// Two animation frames: the bridge's `change` fires in the first, and the UI has drawn it by the second. A ResizeObserver also runs in a frame, so this waits for a layout change the page reacts to.
export const afterChange = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

export async function useTool (page, tool) {
  await setTool(page, tool)
  await waitForTool(page, tool)
  await afterChange(page)
}

// Leaves the page on the link's first tool that is neither pinned nor current. Recent stays hidden until it has listed a tool to switch to, so
// the tool is used, left and used again.
export async function useUnpinnedTool (page) {
  const { opening, unpinned } = await page.evaluate(() => {
    const { toolKey } = window.toolGuide
    const current = engine.getTool()
    const found = engine.listTools().find((t) => !window.pinList.list.has(t) && toolKey(t) !== toolKey(current))
    const named = ({ mode, submode }) => ({ mode, submode })
    return { opening: named(current), unpinned: named(found) }
  })
  for (const tool of [unpinned, opening, unpinned]) await useTool(page, tool)
}

export async function showRecent (page) {
  const { mode, submode } = await currentTool(page)
  await useUnpinnedTool(page)
  await useTool(page, { mode, submode })
}

export const setShortcuts = (page, on) => page.evaluate((value) => engine.setSetting('shortcuts_enabled', value), on)

export async function setTheme (page, theme) {
  await page.evaluate((t) => engine.setTheme(t), theme)
  const dark = theme === 'dark'
  await settleTo(() => page.evaluate(() => document.documentElement.classList.contains('wa-dark')), dark, `the page is in the ${theme} theme`)
}

export const scaleText = (page, scale) => page.evaluate((s) => document.querySelector('.ui-desk').style.setProperty('--ui-text-scale', s), scale)

// A cancelled animation is done too: one whose node leaves the page, as the tool cue does, rejects its `finished`.
export const animationsDone = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))

// Fails on 5 or more engine changes in one idle second: a redraw that wakes the next change loops every frame, about 60 a second. Not zero, since Penpa+'s own clock (h1#timer) rewrites its text once a second.
export async function assertQuiet (page) {
  await afterChange(page)
  const changes = await page.evaluate(() => new Promise((resolve) => {
    let count = 0
    engine.on('change', () => { count += 1 })
    setTimeout(() => resolve(count), 1000)
  }))
  assert.ok(changes < 5, `${changes} engine changes in one idle second: a redraw keeps triggering the next`)
}

export const board = (page) => page.evaluate(() => {
  const state = readEngineState()
  // The undo and replay logs carry the time between keys, which differs between runs.
  const { command_undo: undo, command_redo: redo, command_replay: replay, ...entered } = state.pu_a
  return { entered, selection: state.selection, mode: state.mode }
})

export const progressHash = (page) => page.evaluate(() => PenpaProgress.getHash(pu.url))

// `{ link, history }`, or null.
export const storedSolveProgress = (page) => page.evaluate(() => SolveProgress.read(PenpaProgress.getHash(pu.url)))

// What localStorage holds, but the name of the last progress save's writer, which each save changes.
export const storedEntries = (page) => page.evaluate(() => JSON.stringify(Object.entries(localStorage)
  .filter(([key]) => !key.startsWith(HISTORY_CHUNK_PREFIX)).sort()))

export const typedDigits = async (page) => Object.values((await board(page)).entered.number ?? {}).map(([digit]) => digit)

export const WCAG_GRAPHIC = 3

// The ring and tint of a tool that is not pinned, as desk.css's `--ui-neutral-colour` has it.
export const NEUTRAL_COLOUR = '#585d68'

// The board selection's blue, which is also the page's accent.
export const SELECTION_BLUE = 'oklch(0.55 0.13 255)'

// The page needs `addContrastHelpers`.
export const textRatio = (locator) => locator.evaluate((node) => {
  const { parse, over, ratio } = window.__helpers()
  const ground = window.__groundOf(node, parse, over)
  return ratio(over(parse(getComputedStyle(node).color), ground), ground)
})

// WCAG AA's least contrast for text under 24 px (18.66 px bold).
export const WCAG_AA_TEXT = 4.5

export function contrastHelpersInPage () {
  const channel = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  const parse = (css) => {
    const c = document.createElement('canvas').getContext('2d')
    c.clearRect(0, 0, 1, 1)
    c.fillStyle = css
    c.fillRect(0, 0, 1, 1)
    return [...c.getImageData(0, 0, 1, 1).data]
  }
  const over = (top, under) => {
    const a = top[3] / 255
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(255)
  }
  const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
  return { luminance, parse, over, ratio }
}

export function opacityOfInPage (node) {
  let product = 1
  for (let n = node; n; n = n.assignedSlot ?? n.parentElement ?? n.getRootNode()?.host ?? null) {
    if (n.nodeType === 1) product *= Number(getComputedStyle(n).opacity)
  }
  return product
}

export function groundOfInPage (node, parse, over) {
  const layers = []
  for (let n = node; n; n = n.assignedSlot ?? n.parentElement ?? n.getRootNode()?.host ?? null) {
    if (n.nodeType !== 1) continue
    const bg = parse(getComputedStyle(n).backgroundColor)
    if (bg[3] > 0) layers.push(bg)
    if (bg[3] === 255) break
  }
  return layers.reduceRight((under, top) => over(top, under), [255, 255, 255, 255])
}

export const addContrastHelpers = (page) => page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}; window.__groundOf = ${groundOfInPage}; window.__opacityOf = ${opacityOfInPage}` })

// Penpa+'s own listener reads `visibilityState`, so both are faked.
export const pretendHidden = (hidden) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
}

// `pretendHidden` and the event run in one task, so no redraw falls between.
export async function setPageHidden (page, hidden) {
  await page.evaluate(`(${pretendHidden})(${hidden}); document.dispatchEvent(new Event('visibilitychange'))`)
}

// Answers the browser's "Leave site?" from here on, and returns the list each question's type goes on. Chromium asks only on a page the
// visitor has clicked or typed in.
export function answerLeaving (page, { leave }) {
  const asked = []
  page.removeAllListeners('dialog')
  page.on('dialog', async (d) => {
    asked.push(d.type())
    await (leave ? d.accept() : d.dismiss())
  })
  return asked
}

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

// The one localStorage key every fork setting is kept under (docs/js/settings_store.js). `savedSetting` gives null for a setting left at its default.
export const SETTINGS_KEY = 'chinstrap-settings'
export const settingsEntry = (settings) => [SETTINGS_KEY, JSON.stringify({ version: 1, settings })]
export const savedSetting = (page, name) => page.evaluate((n) => settingsStore.get(n) ?? null, name)
export const saveSetting = (page, name, value) => page.evaluate(([n, v]) => settingsStore.set(n, v), [name, value])

// In a page or before its scripts: localStorage refuses every write of a key that starts with `prefix`, as when it is full. With `until`
// 'once' it refuses the first write alone; with 'reload', the writes made before the tab's first reload.
export function refuseStorageInPage ({ prefix, until }) {
  const DONE = 'test-refusal-over'
  if (until && sessionStorage.getItem(DONE) !== null) return
  if (until === 'reload') addEventListener('pagehide', () => sessionStorage.setItem(DONE, '1'))
  const setItem = Storage.prototype.setItem
  Storage.prototype.setItem = function (name, value) {
    if (name.startsWith(prefix) && !(until === 'once' && sessionStorage.getItem(DONE) !== null)) {
      if (until === 'once') setItem.call(sessionStorage, DONE, '1')
      throw new DOMException('the storage is full', 'QuotaExceededError')
    }
    return setItem.call(this, name, value)
  }
}

export const labelOf = (page, tool) => page.evaluate((t) => window.toolGuide.chipLabel(engine.listTools().find((x) => x.mode === t.mode && x.submode === t.submode)), tool)

// In a page: `count` shadings on the answer (the question on the Setter page), one undo step each.
export function shadeManyInPage (count) {
  pu.mode_set('surface')
  for (let i = 0; i < count; i++) {
    pu.undoredo_counter++
    pu.set_surface(pu.centerlist[i % pu.centerlist.length], i % 2 ? 1 : 8)
  }
  pu.redraw()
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
