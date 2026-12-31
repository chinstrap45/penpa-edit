import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, symlink, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { FORK_URL } from '../test/redirect-urls.mjs'
import { checkFiles, checkPuzzles, checkReloads, expectedSite, movedBranches, siteFiles, sitesOf } from './check-live.mjs'
import { listedPuzzles } from './gallery-puzzles.mjs'
import { openPenpa, serveDocs, stubNetwork, useBrowser } from './page.mjs'

const DOCS = new URL('../docs/', import.meta.url)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' }

const browser = useBrowser()

async function serve (t, changed = {}, root = DOCS) {
  const server = createServer(async (request, response) => {
    const file = decodeURIComponent(new URL(request.url, 'http://x').pathname).slice(1)
    try {
      const body = file in changed ? changed[file] : await readFile(new URL(file, root))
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

const offline = (context) => stubNetwork(context, (url) => url.hostname !== '127.0.0.1')

const puzzle = (id) => listedPuzzles().filter((entry) => entry.id === id)
const typed = puzzle('sudoku-9x9')

const prod = (url) => [{ name: 'prod', url, docs: DOCS }]

test('a site that serves this checkout differs in no file', async (t) => {
  assert.deepEqual(await checkFiles({ sites: prod(await serve(t)), waitSeconds: 0 }), [])
})

test('a stale file and a missing one are each named', async (t) => {
  const url = await serve(t, { 'ui/desk.js': 'old', 'ui/welcome.js': null })
  assert.deepEqual(await checkFiles({ sites: prod(url), waitSeconds: 0 }),
    ['prod: ui/desk.js differs', 'prod: ui/welcome.js answers HTTP 404'])
})

test('a deploy that arrives while the check waits passes', async (t) => {
  const changed = { 'ui/desk.js': 'old' }
  const url = await serve(t, changed)
  const log = () => delete changed['ui/desk.js']
  assert.deepEqual(await checkFiles({ sites: prod(url), waitSeconds: 30, retrySeconds: 0, log }), [])
})

const tempDir = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'check-live-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

async function buildThisCheckout (t) {
  const out = join(await tempDir(t), 'site')
  const repo = fileURLToPath(new URL('..', import.meta.url))
  const built = spawnSync(process.execPath, [join(repo, 'live', 'build-site.mjs'), repo, repo, out], { encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)
  return pathToFileURL(`${out}/`)
}

test('every file of the built folder but the .md ones is compared, the dev site\'s as its own', async (t) => {
  const root = await buildThisCheckout(t)
  const [prodSite, devSite] = sitesOf('http://unused/', root)
  const files = await siteFiles(prodSite.docs)
  for (const file of ['solve.html', 'gallery.html', 'gallery.js', 'gallery-puzzles.js', 'phone-icons/icon-512.png', 'ui/vendor/lit/LICENSE']) {
    assert.ok(files.includes(file), `${file} is not in the list`)
  }
  assert.deepEqual(files.filter((file) => file.endsWith('.md') || file.startsWith('dev/') || file === 'engine-test.html'), [])
  assert.deepEqual(await siteFiles(devSite.docs), files)
})

test('a stale page and a stale icon that no page loads are each named', async (t) => {
  const root = await buildThisCheckout(t)
  const url = await serve(t, { 'gallery.html': 'old', 'phone-icons/icon-512.png': 'old', 'dev/gallery.js': 'old' }, root)
  assert.deepEqual((await checkFiles({ sites: sitesOf(url, root), waitSeconds: 0 })).sort(),
    ['dev: gallery.js differs', 'prod: gallery.html differs', 'prod: phone-icons/icon-512.png differs'])
})

test('a mismatch at the root or under /dev/ names the file and the site', async (t) => {
  const root = await buildThisCheckout(t)
  const good = await serve(t, {}, root)
  assert.deepEqual(await checkFiles({ sites: sitesOf(good, root), waitSeconds: 0 }), [])
  const bad = await serve(t, { 'ui/desk.js': 'old', 'dev/ui/welcome.js': 'old' }, root)
  assert.deepEqual(await checkFiles({ sites: sitesOf(bad, root), waitSeconds: 0 }),
    ['prod: ui/desk.js differs', 'dev: ui/welcome.js differs'])
})

async function twoBranches (t, { devPackage = {} } = {}) {
  const dir = await tempDir(t)
  const [origin, clone] = [join(dir, 'origin'), join(dir, 'clone')]
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe' })
  const put = async (path, text) => {
    await mkdir(dirname(join(origin, path)), { recursive: true })
    await writeFile(join(origin, path), text)
  }
  const commit = async (branch) => {
    for (const page of ['index.html', 'solve.html', 'edit.html']) {
      await put(`docs/${page}`, `<head></head><script src="./js/a.js"></script><!-- ${branch} -->`)
    }
    await put('docs/phone-manifest.json', '{ "name": "App", "short_name": "App" }')
    await put('package.json', JSON.stringify(branch === 'dev' ? devPackage : {}))
    await put('docs/js/a.js', `// ${branch}\n`)
    git(origin, 'add', '-A')
    git(origin, 'commit', '-qm', branch)
  }
  await mkdir(origin)
  git(origin, 'init', '-q')
  await put('live/build-site.mjs', await readFile(new URL('build-site.mjs', import.meta.url), 'utf8'))
  await commit('main')
  git(origin, 'checkout', '-qb', 'dev')
  await commit('dev')
  git(dir, 'clone', '-q', origin, clone)
  return { dir, origin, clone, git }
}

test('what each site should serve is built from origin/main and origin/dev, not from the checkout', async (t) => {
  const { dir, origin, clone, git } = await twoBranches(t)
  await writeFile(join(clone, 'docs', 'js', 'a.js'), '// edited here\n')
  const out = join(dir, 'site')
  const branches = await expectedSite(clone, out)
  assert.equal(await readFile(join(out, 'js', 'a.js'), 'utf8'), '// main\n')
  assert.equal(await readFile(join(out, 'dev', 'js', 'a.js'), 'utf8'), '// dev\n')
  assert.equal(movedBranches(clone, branches), null)
  git(origin, 'commit', '-q', '--allow-empty', '-m', 'later')
  assert.match(movedBranches(clone, branches), /origin\/dev moved/)
  await rm(origin, { recursive: true })
  await assert.rejects(expectedSite(clone, join(dir, 'again')), /git fetch/)
})

test('a branch whose package.json lists esbuild should be served stripped, and the other as it is', async (t) => {
  const { devDependencies: { esbuild } } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const { dir, clone } = await twoBranches(t, { devPackage: { devDependencies: { esbuild } } })
  const out = join(dir, 'site')
  await expectedSite(clone, out)
  assert.equal(await readFile(join(out, 'js', 'a.js'), 'utf8'), '// main\n')
  assert.equal(await readFile(join(out, 'dev', 'js', 'a.js'), 'utf8'), '')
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

const afterOpened = (code) => planted('ui/welcome.js', `const wait = setInterval(() => {
  if (!window.pinList?.list || !document.querySelector('.ui-try')) return
  clearInterval(wait)
  setTimeout(() => { ${code} }, 100)
}, 10)`)

test('an error raised after a reload has opened is named', async (t) => {
  const url = await serve(t, await afterOpened('console.error("late")'))
  const failures = await checkReloads(browser(), { url, puzzle: typed[0], reloads: 1, setup: offline })
  assert.deepEqual(failures, ['reload 1 raised: console.error: late'])
})

test('an error raised after a puzzle has opened fails that puzzle, in each theme', async (t) => {
  const url = await serve(t, await afterOpened('throw new Error("planted " + settingsStore.get("theme"))'))
  const failures = await checkPuzzles(browser(), { url, puzzles: puzzle('killer'), setup: offline })
  assert.deepEqual(failures, ['light killer: planted light', 'dark killer: planted dark'])
})

test('a puzzle on the built site opens in both themes, takes a digit, keeps it over a reload and starts a trial', async (t) => {
  const url = await serve(t, {}, await buildThisCheckout(t))
  assert.deepEqual(await checkPuzzles(browser(), { url, puzzles: typed, setup: offline }), [])
})

test('the built Setter page opens', async (t) => {
  const url = await serve(t, {}, await buildThisCheckout(t))
  const { page } = await openPenpa(browser(), '', { url: `${url}edit.html`, edit: true, setup: (context) => context.route(`${url}**`, (route) => route.continue()) })
  await page.locator('.ui-card-board').waitFor()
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
async function run (script, url, repo) {
  const child = spawn(process.execPath, [script, '--url', url, '--wait', '0', '--repo', repo], { timeout: 15000, killSignal: 'SIGKILL' })
  let output = ''
  child.stdout.on('data', (data) => { output += data })
  child.stderr.on('data', (data) => { output += data })
  const status = await new Promise((resolve) => child.on('close', resolve))
  return { status, output }
}

async function staleSite (t) {
  const { dir, clone } = await twoBranches(t)
  const out = join(dir, 'site')
  await expectedSite(clone, out)
  return { dir, clone, url: await serve(t, { 'solve.html': 'old', 'dev/js/a.js': 'old' }, pathToFileURL(`${out}/`)) }
}

test('the command exits 1 on a site that differs from origin/main or origin/dev, and names the file and the site', async (t) => {
  const { clone, url } = await staleSite(t)
  const { status, output } = await run(fileURLToPath(new URL('check-live.mjs', import.meta.url)), url, clone)
  assert.equal(status, 1, output)
  assert.match(output, /prod: solve\.html differs/)
  assert.match(output, /dev: js\/a\.js differs/)
})

test('the command still runs when reached through a symlink', async (t) => {
  const { dir, clone, url } = await staleSite(t)
  await symlink(fileURLToPath(new URL('..', import.meta.url)), join(dir, 'repo'))
  const { status, output } = await run(join(dir, 'repo', 'live', 'check-live.mjs'), url, clone)
  assert.equal(status, 1, output)
  assert.match(output, /prod: solve\.html differs/)
})

test('on the dev site, the settings a check saves reach the page', async (t) => {
  const url = `${FORK_URL}dev/`
  const script = await planted('ui/welcome.js', 'setTimeout(() => { throw new Error("planted " + settingsStore.get("theme")) }, 100)')
  const setup = async (context) => {
    await stubNetwork(context)
    await serveDocs(context, url)
    await context.route(`${url}ui/welcome.js*`, (route) => route.fulfill({ contentType: 'text/javascript', body: script['ui/welcome.js'] }))
  }
  const failures = await checkPuzzles(browser(), { url, puzzles: puzzle('killer'), themes: ['dark'], setup })
  assert.deepEqual(failures, ['dark killer: planted dark'])
})
