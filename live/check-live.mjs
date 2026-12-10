// The post-deploy check (`npm run check:live`): that GitHub Pages serves what this checkout holds, and that the served solve page
// opens. In turn: every file the built pages load is compared byte for byte, waiting for the deploy; the first gallery
// puzzle is reloaded 60 times; every gallery puzzle is opened in both themes. It exits 1 on any failure.
// Usage: node live/check-live.mjs [--url <site>] [--wait <seconds>] [--reloads <n>]   (from a checkout of the deployed commit)
import { readFile } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { buildEdit, buildSolve } from './build-solve.mjs'
import { listedPuzzles } from './gallery-puzzles.mjs'
import { barButton, THEME_KEY, WELCOME_KEY, WELCOME_SEEN } from './page.mjs'

const DOCS = new URL('../docs/', import.meta.url)
const SITE = 'https://chinstrap45.github.io/penpa-edit/'
const SIZE = { width: 1366, height: 768 }
const FETCH_MS = 30000
// How long a page that has opened is watched for a late error: a "nothing happened" window.
const LATE_ERROR_MS = 500
// A quoted `./` path: a `src`, an `href`, or an entry of the solve page's script list.
const LOADED = /["']\.\/([^"'?#\s]+\.\w+)(?:\?[^"']*)?["']/g
// The puzzle of the gallery that also takes a digit, a reload and a trial.
const TYPED_PUZZLE = 'sudoku-9x9'

export { listedPuzzles as galleryPuzzles }

export async function siteFiles () {
  const index = await readFile(new URL('index.html', DOCS), 'utf8')
  const pages = { 'index.html': index, 'solve.html': buildSolve(index), 'edit.html': buildEdit(index) }
  const loaded = Object.values(pages).flatMap((html) => [...html.matchAll(LOADED)].map((match) => match[1]))
  return [...new Set([...Object.keys(pages), ...loaded])]
}

async function compare (url, file) {
  try {
    const local = await readFile(new URL(file, DOCS))
    // The query passes any cache between here and the site.
    const response = await fetch(`${new URL(file, url)}?check=${Date.now()}`, { signal: AbortSignal.timeout(FETCH_MS) })
    if (!response.ok) return `${file} answers HTTP ${response.status}`
    return Buffer.from(await response.arrayBuffer()).equals(local) ? null : `${file} differs`
  } catch (error) {
    return `${file} could not be compared: ${error.cause?.message ?? error.message}`
  }
}

// The files that still differ after `waitSeconds`: GitHub Pages takes a few minutes to serve a merge.
export async function checkFiles ({ url = SITE, waitSeconds = 600, retrySeconds = 15, log = () => {} }) {
  const files = await siteFiles()
  const end = Date.now() + waitSeconds * 1000
  while (true) {
    const failures = (await Promise.all(files.map((file) => compare(url, file)))).filter(Boolean)
    if (!failures.length || Date.now() >= end) return failures
    log(`waiting for the deploy: ${failures.length} of ${files.length} files, such as ${failures[0]}`)
    await pause(retrySeconds * 1000)
  }
}

// A page in a context of its own, the welcome marked seen, with every error it raises in `errors`.
async function newPage (browser, { theme, setup }) {
  const context = await browser.newContext({ viewport: SIZE })
  await context.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, [[WELCOME_KEY, WELCOME_SEEN], ...(theme ? [[THEME_KEY, theme]] : [])])
  await setup?.(context)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console.error: ${message.text()}`) })
  return { context, page, errors }
}

const opened = (page, seconds) =>
  page.waitForFunction(() => window.pinList?.list && document.querySelector('.ui-bar'), null, { timeout: seconds * 1000 })

const firstLine = (error) => error.message.split('\n')[0]

export async function checkReloads (browser, { url = SITE, puzzle, reloads = 60, openSeconds = 12, setup }) {
  const { context, page, errors } = await newPage(browser, { setup })
  const requests = []
  page.on('requestfailed', (request) => requests.push(`${request.failure()?.errorText} ${request.url()}`))
  page.on('response', (response) => { if (response.status() >= 400) requests.push(`HTTP ${response.status()} ${response.url()}`) })
  const failures = []
  try {
    for (let i = 1; i <= reloads; i++) {
      errors.length = 0
      requests.length = 0
      try {
        if (i === 1) await page.goto(`${url}solve.html${puzzle.link}`)
        else await page.reload()
        await opened(page, openSeconds)
        await pause(LATE_ERROR_MS)
        if (errors.length) failures.push(`reload ${i} raised: ${errors.join(' | ')}`)
      } catch (error) {
        const says = await page.evaluate(() => document.body.innerText).catch((e) => `unreadable (${firstLine(e)})`)
        failures.push(`reload ${i} did not open: ${[...requests, ...errors, firstLine(error)].join(' | ')} | the page says: ${says.replace(/\s+/g, ' ').slice(0, 160)}`)
      }
    }
  } finally {
    await context.close()
  }
  return failures
}

const named = (what, promise) => promise.catch((error) => { throw new Error(`${what}: ${firstLine(error)}`) })

// A digit goes into a cell and is still there after a reload, and a trial starts.
async function typeAndReload (page, openSeconds) {
  const axes = await page.evaluate(() => window.engine.getGridAxes({ framedOnly: true }))
  await page.mouse.click(axes.columns[3], axes.rows[0])
  await page.keyboard.press('2')
  const undo = await barButton(page, 'Undo').elementHandle()
  await named('Undo stayed off after a digit', page.waitForFunction((button) => !button.disabled, undo))
  // Playwright takes a predicate's promise as truthy, so the read answers through `window` at the next poll.
  await named('the digit was not saved', page.waitForFunction(() => {
    const read = async () => {
      for (const key of await window.localforage.keys()) {
        if (!key.startsWith('chinstrap-solve-progress-v1:')) continue
        if ((await window.localforage.getItem(key)).history.pu_a.command_undo.length) window.digitSaved = true
      }
    }
    read()
    return window.digitSaved
  }, null, { polling: 100 }))
  await page.reload()
  await opened(page, openSeconds)
  await named('the digit was gone after a reload', page.waitForFunction(() => Object.values(window.pu.pu_a.number).some(([text]) => text === '2')))
  await page.locator('.ui-try').click()
  await named('the trial did not start', page.locator('.ui-trial').waitFor())
}

export async function checkPuzzles (browser, { url = SITE, puzzles, themes = ['light', 'dark'], openSeconds = 20, setup }) {
  const failures = []
  for (const theme of themes) {
    for (const puzzle of puzzles) {
      const { context, page, errors } = await newPage(browser, { theme, setup })
      page.setDefaultTimeout(openSeconds * 1000)
      try {
        await page.goto(`${url}solve.html${puzzle.link}`)
        await opened(page, openSeconds)
        await pause(LATE_ERROR_MS)
        if (puzzle.id === TYPED_PUZZLE) await typeAndReload(page, openSeconds)
      } catch (error) {
        errors.push(firstLine(error))
      } finally {
        await context.close()
      }
      if (errors.length) failures.push(`${theme} ${puzzle.id}: ${errors.slice(0, 2).join(' | ')}`)
    }
  }
  return failures
}

async function main () {
  const { values } = parseArgs({ options: { url: { type: 'string', default: SITE }, wait: { type: 'string', default: '600' }, reloads: { type: 'string', default: '60' } } })
  const [waitSeconds, reloads] = [Number(values.wait), Number(values.reloads)]
  if (!(waitSeconds >= 0)) throw new Error(`--wait takes seconds, not ${values.wait}`)
  if (!(Number.isInteger(reloads) && reloads > 0)) throw new Error(`--reloads takes a count above 0, not ${values.reloads}`)
  const url = values.url.replace(/\/?$/, '/')
  const report = (what, failures) => {
    for (const failure of failures) console.error(failure)
    console.log(`${what}: ${failures.length ? `${failures.length} failed` : 'passed'}`)
    if (failures.length) process.exitCode = 1
  }

  const stale = await checkFiles({ url, waitSeconds, log: console.log })
  report(`${(await siteFiles()).length} files of ${url} against this checkout`, stale)
  // A page opened off a half-deployed site says nothing about the merge.
  if (stale.length) return

  const puzzles = await listedPuzzles()
  if (!puzzles.some((puzzle) => puzzle.id === TYPED_PUZZLE)) throw new Error(`docs/gallery-puzzles.js lists no ${TYPED_PUZZLE}`)
  const browser = await chromium.launch()
  try {
    report(`${reloads} reloads`, await checkReloads(browser, { url, puzzle: puzzles[0], reloads }))
    report(`${puzzles.length} puzzles in two themes`, await checkPuzzles(browser, { url, puzzles }))
  } finally {
    await browser.close()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
