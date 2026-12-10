// `npm run check:live` (`live/check-live.mjs`), run against `docs/` served from a local address.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, symlink, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkFiles, checkPuzzles, checkReloads, siteFiles, staleCheckout } from './check-live.mjs'
import { listedPuzzles } from './gallery-puzzles.mjs'
import { stubNetwork, THEME_KEY, useBrowser } from './page.mjs'

const DOCS = new URL('../docs/', import.meta.url)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' }

const browser = useBrowser()

// `changed` maps a file to what the site serves in its place (null: not found).
async function serve (t, changed = {}) {
  const server = createServer(async (request, response) => {
    const file = decodeURIComponent(new URL(request.url, 'http://x').pathname).slice(1)
    try {
      const body = file in changed ? changed[file] : await readFile(new URL(file, DOCS))
      if (body === null) throw new Error('not found')
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
      response.end(body)
    } catch {
      response.writeHead(404)
      response.end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return `http://127.0.0.1:${server.address().port}/`
}

// Only the local site answers.
const offline = (context) => stubNetwork(context, (url) => url.hostname !== '127.0.0.1')

const puzzle = (id) => listedPuzzles().filter((entry) => entry.id === id)
const typed = puzzle('sudoku-9x9')

test('the file list holds the built pages and what they and their style sheets load, each a file of docs/', async () => {
  const files = await siteFiles()
  for (const file of ['index.html', 'solve.html', 'edit.html', 'ui/desk.css', 'ui/welcome.js', 'js/class_p.js', 'css/images/corners.png', 'fonts/fontawesome-webfont.woff2']) {
    assert.ok(files.includes(file), `${file} is not in the list`)
  }
  assert.deepEqual(files.filter((file) => !existsSync(new URL(file, DOCS))), [])
})

test('a site that serves this checkout differs in no file', async (t) => {
  assert.deepEqual(await checkFiles({ url: await serve(t), waitSeconds: 0 }), [])
})

test('a stale file and a missing one are each named', async (t) => {
  const url = await serve(t, { 'ui/desk.js': 'old', 'ui/welcome.js': null })
  assert.deepEqual(await checkFiles({ url, waitSeconds: 0 }), ['ui/desk.js differs', 'ui/welcome.js answers HTTP 404'])
})

test('a deploy that arrives while the check waits passes', async (t) => {
  const changed = { 'ui/desk.js': 'old' }
  const url = await serve(t, changed)
  const log = () => delete changed['ui/desk.js']
  assert.deepEqual(await checkFiles({ url, waitSeconds: 30, retrySeconds: 0, log }), [])
})

test('a checkout whose docs/ is not origin/master is refused', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'check-live-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const [origin, clone] = [join(dir, 'origin'), join(dir, 'clone')]
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=master', ...args], { cwd, stdio: 'pipe' })
  const commit = async (text) => {
    await writeFile(join(origin, 'docs', 'page.html'), text)
    git(origin, 'add', '-A')
    git(origin, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', text)
  }
  await mkdir(join(origin, 'docs'), { recursive: true })
  git(origin, 'init', '-q')
  await commit('one')
  git(dir, 'clone', '-q', origin, clone)
  assert.equal(staleCheckout(clone), null)
  await commit('two')
  assert.match(staleCheckout(clone), /docs\/ here is not origin\/master's/)
  git(clone, 'pull', '-q')
  await writeFile(join(clone, 'docs', 'page.html'), 'edited')
  assert.match(staleCheckout(clone), /docs\/ here is not origin\/master's/)
  await rm(origin, { recursive: true })
  assert.match(staleCheckout(clone), /could not be fetched/)
})

test('every reload of a good site opens', async (t) => {
  const url = await serve(t)
  assert.deepEqual(await checkReloads(browser(), { url, puzzle: typed[0], reloads: 2, setup: offline }), [])
})

test('a reload that does not open is named with the file that failed', async (t) => {
  const url = await serve(t, { 'ui/desk.js': null })
  const failures = await checkReloads(browser(), { url, puzzle: typed[0], reloads: 1, openSeconds: 3, setup: offline })
  assert.equal(failures.length, 1)
  assert.match(failures[0], /^reload 1 did not open: .*HTTP 404 .*ui\/desk\.js/)
})

const planted = async (file, code) => ({ [file]: `${await readFile(new URL(file, DOCS), 'utf8')}\n;${code}` })

// Runs `code` a moment after the page counts as opened.
const afterOpened = (code) => planted('ui/welcome.js', `const wait = setInterval(() => {
  if (!window.pinList?.list || !document.querySelector('.ui-bar')) return
  clearInterval(wait)
  setTimeout(() => { ${code} }, 100)
}, 10)`)

test('an error raised after a reload has opened is named', async (t) => {
  const url = await serve(t, await afterOpened('console.error("late")'))
  const failures = await checkReloads(browser(), { url, puzzle: typed[0], reloads: 1, setup: offline })
  assert.deepEqual(failures, ['reload 1 raised: console.error: late'])
})

test('an error raised after a puzzle has opened fails that puzzle, in each theme', async (t) => {
  const url = await serve(t, await afterOpened(`throw new Error("planted " + localStorage.getItem("${THEME_KEY}"))`))
  const failures = await checkPuzzles(browser(), { url, puzzles: puzzle('killer'), setup: offline })
  assert.deepEqual(failures, ['light killer: planted light', 'dark killer: planted dark'])
})

test('a puzzle opens in both themes, takes a digit, keeps it over a reload and starts a trial', async (t) => {
  const url = await serve(t)
  assert.deepEqual(await checkPuzzles(browser(), { url, puzzles: typed, setup: offline }), [])
})

const FAULTS = [
  ['a key press that enters no digit', 'ui/welcome.js', "window.addEventListener('keydown', (e) => { if (e.key === '2') e.stopImmediatePropagation() }, true)", 'Undo stayed off after a digit'],
  ['a save that leaves the digit out', 'js/progress_autosave.js', "SolveProgress.write = async function (hash) { await localforage.setItem(this.key(hash), { link: '', history: { pu_a: { command_undo: [] } } }) }", 'the digit was not saved'],
  ['a reload that loses the digit', 'js/progress_autosave.js', "if (performance.getEntriesByType('navigation')[0].type === 'reload') SolveProgress.read = async () => null", 'the digit was gone after a reload'],
  ['a Try button that starts nothing', 'ui/trial.js', "window.addEventListener('click', (e) => { if (e.target.closest('.ui-try')) e.stopImmediatePropagation() }, true)", 'the trial did not start']
]

for (const [fault, file, code, says] of FAULTS) {
  test(`${fault} fails the typed puzzle`, async (t) => {
    const url = await serve(t, await planted(file, code))
    const failures = await checkPuzzles(browser(), { url, puzzles: typed, themes: ['light'], openSeconds: 5, setup: offline })
    assert.equal(failures.length, 1)
    assert.ok(failures[0].startsWith(`light sudoku-9x9: ${says}`), failures[0])
  })
}

// Stopping at the stale file takes a second or so: a run that goes on to the browser is killed and has no status 1.
async function run (script, url) {
  const child = spawn(process.execPath, [script, '--url', url, '--wait', '0'], { timeout: 15000, killSignal: 'SIGKILL' })
  let output = ''
  child.stdout.on('data', (data) => { output += data })
  child.stderr.on('data', (data) => { output += data })
  const status = await new Promise((resolve) => child.on('close', resolve))
  return { status, output }
}

test('the command exits 1 on a site that differs from this checkout, and names the file', async (t) => {
  const url = await serve(t, { 'solve.html': 'old' })
  const { status, output } = await run(fileURLToPath(new URL('check-live.mjs', import.meta.url)), url)
  assert.equal(status, 1, output)
  assert.match(output, /solve\.html differs/)
})

test('the command still runs when reached through a symlink', async (t) => {
  const url = await serve(t, { 'solve.html': 'old' })
  const dir = await mkdtemp(join(tmpdir(), 'check-live-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await symlink(fileURLToPath(new URL('..', import.meta.url)), join(dir, 'repo'))
  const { status, output } = await run(join(dir, 'repo', 'live', 'check-live.mjs'), url)
  assert.equal(status, 1, output)
  assert.match(output, /solve\.html differs/)
})
