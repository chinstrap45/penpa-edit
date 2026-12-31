// The post-deploy check (`npm run check:live`): GitHub Pages serves prod (`origin/main`) at the root and dev (`origin/dev`) under `dev/`,
// byte for byte what the Pages workflow builds from those branches, and every gallery puzzle opens on both. Exits 1 on any failure.
// Usage: node live/check-live.mjs [--url <site>] [--wait <seconds>] [--repo <checkout>]   (from a current checkout of dev:
// the bytes are the two branches' own, the passes over the pages are this checkout's code)
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { runInNewContext } from 'node:vm'
import { chromium } from 'playwright'
import { listedPuzzles } from './gallery-puzzles.mjs'
import { settingsEntry } from './page.mjs'
import { settle } from './settle.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DOCS = new URL('../docs/', import.meta.url)
const SITE = 'https://chinstrap45.github.io/penpa-edit/'
const BRANCHES = ['main', 'dev']
// A setting written before the page's scripts run has to carry dev's key prefix there, so dev's host, path and prefix are
// read from the script that owns them, run as on a page that is not dev.
function devStorage () {
  const window = {}
  runInNewContext(readFileSync(new URL('js/dev_storage.js', DOCS), 'utf8'), { window, location: { hostname: '', pathname: '' } })
  const { host, devPath, prefix } = window.devStorage
  return { host, path: devPath, prefix }
}
const SIZE = { width: 1366, height: 768 }
const FETCH_MS = 30000
// How long a page that has opened is watched for a late error: a "nothing happened" window.
const LATE_ERROR_MS = 500
// A quoted `./` path: a `src`, an `href`, or an entry of the solve page's script list.
const LOADED = /["']\.\/([^"'?#\s]+\.\w+)(?:\?[^"']*)?["']/g
const STYLED = /url\(\s*["']?(?!data:)([^"')?#]+)/g
const TYPED_PUZZLE = 'sudoku-9x9'

export async function siteFiles (docs = DOCS) {
  const files = new Set(['index.html', 'solve.html', 'edit.html'])
  // Prod has no phone page until a promotion gives it one.
  if (existsSync(new URL('phone.html', docs))) files.add('phone.html')
  for (const page of [...files]) {
    for (const [, path] of (await readFile(new URL(page, docs), 'utf8')).matchAll(LOADED)) files.add(path)
  }
  // A set is walked with what is added during the walk, so a sheet's own imports are read too.
  for (const file of files) {
    if (!file.endsWith('.css')) continue
    const sheet = new URL(file, docs)
    for (const [, path] of (await readFile(sheet, 'utf8')).matchAll(STYLED)) {
      const target = new URL(path.trim(), sheet).href
      if (target.startsWith(docs.href)) files.add(target.slice(docs.href.length))
    }
  }
  return [...files]
}

function git (repo, ...args) {
  const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${args[0]}: ${(result.error?.message ?? result.stderr).trim()}`)
  return result.stdout.trim()
}

function fetchBranches (repo) {
  git(repo, 'fetch', '--quiet', 'origin', ...BRANCHES.map((branch) => `+refs/heads/${branch}:refs/remotes/origin/${branch}`))
  return BRANCHES.map((branch) => git(repo, 'rev-parse', `origin/${branch}`))
}

// Writes at `out`, which must not exist, what the site should serve now: `dev`'s builder run on the two branches as
// `repo`'s origin has them.
export async function expectedSite (repo, out) {
  const commits = fetchBranches(repo)
  const work = await mkdtemp(join(tmpdir(), 'check-live-tree-'))
  try {
    const [main, dev] = await Promise.all(BRANCHES.map(async (branch, i) => {
      const tree = join(work, branch)
      await mkdir(tree)
      const paths = branch === 'dev' ? ['docs', 'package.json', 'live/build-site.mjs'] : ['docs', 'package.json']
      git(repo, 'archive', `--output=${tree}.tar`, commits[i], '--', ...paths)
      const unpacked = spawnSync('tar', ['-xf', `${tree}.tar`, '-C', tree], { encoding: 'utf8' })
      if (unpacked.status !== 0) throw new Error(`tar: ${(unpacked.error?.message ?? unpacked.stderr).trim()}`)
      // This checkout's install, for the builder's esbuild. A worktree can share the one above it, so it is found by a package that is
      // in every install: esbuild itself may not be there, which the builder reports.
      await symlink(dirname(dirname(createRequire(import.meta.url).resolve('playwright/package.json'))), join(tree, 'node_modules'))
      return tree
    }))
    const built = spawnSync(process.execPath, [join(dev, 'live', 'build-site.mjs'), main, dev, out], { encoding: 'utf8' })
    if (built.status !== 0) throw new Error(`the site could not be built: ${(built.error?.message ?? built.stderr).trim()}`)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
  return commits
}

export function movedBranches (repo, commits) {
  const moved = fetchBranches(repo).flatMap((commit, i) => commit === commits[i] ? [] : [`origin/${BRANCHES[i]}`])
  return moved.length ? `${moved.join(' and ')} moved while the deploy was waited for: rerun` : null
}

// `built` is a `file:` URL.
export function sitesOf (url, built) {
  return [
    { name: 'prod', url, docs: built },
    { name: 'dev', url: `${url}dev/`, docs: new URL('dev/', built) }
  ]
}

async function compare ({ name, url, docs }, file) {
  try {
    const local = await readFile(new URL(file, docs))
    // The query passes any cache between here and the site.
    const response = await fetch(`${new URL(file, url)}?check=${Date.now()}`, { signal: AbortSignal.timeout(FETCH_MS) })
    if (!response.ok) return `${name}: ${file} answers HTTP ${response.status}`
    return Buffer.from(await response.arrayBuffer()).equals(local) ? null : `${name}: ${file} differs`
  } catch (error) {
    return `${name}: ${file} could not be compared: ${error.cause?.message ?? error.message}`
  }
}

const filesOf = async (sites) =>
  (await Promise.all(sites.map(async (site) => (await siteFiles(site.docs)).map((file) => [site, file])))).flat()

// GitHub Pages takes a few minutes to serve a merge.
export async function checkFiles ({ sites, waitSeconds = 600, retrySeconds = 15, log = () => {} }) {
  const files = await filesOf(sites)
  const end = Date.now() + waitSeconds * 1000
  while (true) {
    const failures = (await Promise.all(files.map(([site, file]) => compare(site, file)))).filter(Boolean)
    if (!failures.length || Date.now() >= end) return failures
    log(`waiting for the deploy: ${failures.length} of ${files.length} files, such as ${failures[0]}`)
    await pause(retrySeconds * 1000)
  }
}

async function newPage (browser, entries, setup) {
  const context = await browser.newContext({ viewport: SIZE })
  await context.addInitScript(([entries, dev]) => {
    const prefix = location.hostname === dev.host && location.pathname.startsWith(dev.path) ? dev.prefix : ''
    for (const [key, value] of entries) localStorage.setItem(prefix + key, value)
  }, [entries, devStorage()])
  await setup?.(context)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console.error: ${message.text()}`) })
  return { context, page, errors }
}

// Prod can be a promotion behind this checkout, so the parts looked for here are ones both layouts have.
const opened = (page, seconds) =>
  page.waitForFunction(() => window.pinList?.list && document.querySelector('.ui-try'), null, { timeout: seconds * 1000 })

const firstLine = (error) => error.message.split('\n')[0]

export async function checkReloads (browser, { url = SITE, puzzle, reloads = 60, openSeconds = 12, setup }) {
  // A first visit, welcome and all.
  const { context, page, errors } = await newPage(browser, [], setup)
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

async function typeAndReload (page, openSeconds) {
  const axes = await page.evaluate(() => window.engine.getGridAxes({ framedOnly: true }))
  // The page opens on its first pin, which may not write digits.
  await page.evaluate(() => window.engine.setTool({ mode: 'sudoku', submode: '1' }))
  // The first cell of the top row with no given takes the digit.
  const open = await page.evaluate(() => [...Array(pu.nx).keys()].find((x) => !pu.pu_q.number[pu.conflicts.xy_to_index(x, 0)]))
  await page.mouse.click(axes.columns[open], axes.rows[0])
  await page.keyboard.press('2')
  const undo = await page.locator('wa-button', { has: page.locator('.ui-sr-only', { hasText: /^Undo$/ }) }).first().elementHandle()
  await named('Undo stayed off after a digit', page.waitForFunction((button) => !button.disabled, undo))
  const saved = await settle(() => page.evaluate(async () =>
    (await SolveProgress.read(PenpaProgress.getHash(pu.url)))?.history.pu_a.command_undo.length > 0), true, { patient: true })
  if (!saved) throw new Error('the digit was not saved')
  await page.reload()
  await opened(page, openSeconds)
  await named('the digit was gone after a reload', page.waitForFunction(() => Object.values(readEngineState().pu_a.number ?? {}).some(([text]) => text === '2')))
  await page.locator('.ui-try').click()
  await named('the trial did not start', page.locator('.ui-trial').waitFor())
}

export async function checkPuzzles (browser, { url = SITE, puzzles, themes = ['light', 'dark'], openSeconds = 20, setup }) {
  const failures = []
  for (const theme of themes) {
    for (const puzzle of puzzles) {
      const { context, page, errors } = await newPage(browser, [settingsEntry({ welcomeSeen: true, theme })], setup)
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
      if (errors.length) failures.push(`${theme} ${puzzle.id}: ${errors.join(' | ')}`)
    }
  }
  return failures
}

async function main () {
  const { values } = parseArgs({
    options: {
      url: { type: 'string', default: SITE },
      wait: { type: 'string', default: '600' },
      repo: { type: 'string', default: ROOT }
    }
  })
  const waitSeconds = Number(values.wait)
  if (!(waitSeconds >= 0)) throw new Error(`--wait takes seconds, not ${values.wait}`)
  const url = values.url.replace(/\/?$/, '/')
  const report = (what, failures) => {
    for (const failure of failures) console.error(failure)
    console.log(`${what}: ${failures.length ? `${failures.length} failed` : 'passed'}`)
    if (failures.length) process.exitCode = 1
  }

  const work = await mkdtemp(join(tmpdir(), 'check-live-'))
  try {
    const built = join(work, 'site')
    const commits = await expectedSite(values.repo, built)
    const sites = sitesOf(url, pathToFileURL(`${built}/`))
    const stale = await checkFiles({ sites, waitSeconds, log: console.log })
    report(`${(await filesOf(sites)).length} files of ${url} against origin/main and origin/dev`, stale)
    // A page opened off a half-deployed site says nothing about the merge.
    if (stale.length) {
      // A later merge can be deployed while this one is waited for.
      const moved = movedBranches(values.repo, commits)
      if (moved) console.error(moved)
      return
    }
    await checkPages(sites, report)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

async function checkPages (sites, report) {
  const browser = await chromium.launch()
  try {
    for (const site of sites) {
      const puzzles = listedPuzzles(new URL('gallery-puzzles.js', site.docs))
      if (!puzzles.some((puzzle) => puzzle.id === TYPED_PUZZLE)) throw new Error(`${site.name}: docs/gallery-puzzles.js lists no ${TYPED_PUZZLE}`)
      report(`${site.name}: reloads`, await checkReloads(browser, { url: site.url, puzzle: puzzles[0] }))
      report(`${site.name}: ${puzzles.length} puzzles in two themes`, await checkPuzzles(browser, { url: site.url, puzzles }))
    }
  } finally {
    await browser.close()
  }
}

// Node resolves a link in `import.meta.url` and not in `argv`.
if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
