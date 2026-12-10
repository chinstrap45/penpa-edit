// `npm run check:live` (`live/check-live.mjs`), run against `docs/` served from a local address.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkFiles, checkPuzzles, checkReloads, galleryPuzzles, siteFiles } from './check-live.mjs'
import { useBrowser } from './page.mjs'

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
const offline = (context) => context.route((url) => url.hostname !== '127.0.0.1', (route) => route.fulfill({ status: 200, body: '' }))

test('the file list holds the built pages and what they load, each a file of docs/', async () => {
  const files = await siteFiles()
  for (const file of ['index.html', 'solve.html', 'edit.html', 'ui/desk.css', 'ui/welcome.js', 'js/class_p.js']) {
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

test('every reload of a good site opens', async (t) => {
  const url = await serve(t)
  const [puzzle] = await galleryPuzzles()
  assert.deepEqual(await checkReloads(browser(), { url, puzzle, reloads: 2, setup: offline }), [])
})

test('a reload that does not open is named with the file that failed', async (t) => {
  const url = await serve(t, { 'ui/desk.js': null })
  const [puzzle] = await galleryPuzzles()
  const failures = await checkReloads(browser(), { url, puzzle, reloads: 1, openSeconds: 3, setup: offline })
  assert.equal(failures.length, 1)
  assert.match(failures[0], /^reload 1 did not open: .*HTTP 404 .*ui\/desk\.js/)
})

test('a puzzle opens in both themes, takes a digit, keeps it over a reload and starts a trial', async (t) => {
  const url = await serve(t)
  const puzzles = (await galleryPuzzles()).filter((puzzle) => puzzle.id === 'sudoku-9x9')
  assert.deepEqual(await checkPuzzles(browser(), { url, puzzles, setup: offline }), [])
})

// `file` of docs/ with `code` run after it.
const planted = async (file, code) => ({ [file]: `${await readFile(new URL(file, DOCS), 'utf8')}\n;${code}` })

test('a page error during a reload that opens is named', async (t) => {
  const url = await serve(t, await planted('ui/welcome.js', 'console.error(\'planted\')'))
  const [puzzle] = await galleryPuzzles()
  const failures = await checkReloads(browser(), { url, puzzle, reloads: 1, setup: offline })
  assert.deepEqual(failures, ['reload 1 raised: console.error: planted'])
})

test('a digit that is not saved fails the typed puzzle', async (t) => {
  const url = await serve(t, await planted('js/progress_autosave.js', 'SolveProgress.write = async () => {}'))
  const puzzles = (await galleryPuzzles()).filter((puzzle) => puzzle.id === 'sudoku-9x9')
  const failures = await checkPuzzles(browser(), { url, puzzles, themes: ['light'], openSeconds: 5, setup: offline })
  assert.equal(failures.length, 1)
  assert.match(failures[0], /^light sudoku-9x9: the digit was not saved/)
})

test('a page error on a puzzle load fails that puzzle, in each theme', async (t) => {
  const url = await serve(t, await planted('ui/welcome.js', 'setTimeout(() => { throw new Error("planted " + localStorage.getItem("chinstrap-solve-theme-v1")) })'))
  const puzzles = (await galleryPuzzles()).filter((puzzle) => puzzle.id === 'sudoku-9x9')
  const failures = await checkPuzzles(browser(), { url, puzzles, setup: offline })
  assert.deepEqual(failures.map((failure) => failure.split(':')[0]), ['light sudoku-9x9', 'dark sudoku-9x9'])
  assert.match(failures[0], /planted light/)
  assert.match(failures[1], /planted dark/)
})

test('the command exits 1 on a site that differs from this checkout, and names the file', async (t) => {
  const url = await serve(t, { 'solve.html': 'old' })
  const script = fileURLToPath(new URL('check-live.mjs', import.meta.url))
  // Stopping at the stale file takes a second or so: a run that goes on to the browser is killed and has no status 1.
  const child = spawn(process.execPath, [script, '--url', url, '--wait', '0'], { timeout: 15000, killSignal: 'SIGKILL' })
  let output = ''
  child.stdout.on('data', (data) => { output += data })
  child.stderr.on('data', (data) => { output += data })
  const status = await new Promise((resolve) => child.on('close', resolve))
  assert.equal(status, 1, output)
  assert.match(output, /solve\.html differs/)
})
