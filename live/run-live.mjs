// Runs the live files a change needs: `chooseLiveFiles`, or with `--local` `chooseLocalFiles`, the worker's own check before it pushes, which
// leaves the rest to CI's `live` job. An empty change, a run with no `--base`, and a detection that fails run the full set.
// The nightly tier (`NIGHTLY_FILES`) is in the full set only, even for a change to one of its files; `--local` names such a file.
// The UI fuzz's own test (`live/ui-fuzz.live.mjs`) tests the fuzz tool, so a `docs/ui/` change does not pick it, and the nightly's full set runs
// it (Chris, 2026-12-20).
// A changed file whose every changed line is a comment, in its old and new version alike, is dropped from the change (`isCommentOnly`); a change with nothing left
// runs no live file.
// The files start longest first (`startOrder`, from `live/file-seconds.json`), at most `LIVE_CONCURRENCY` at once.
// Usage: node live/run-live.mjs [--base <ref>] [--local] [--part <k>/<n>] [--list]
//   --base <ref>    the change is the working tree, untracked files included, against its merge base with <ref>
//   --local         the local selection above, with --base
//   --part <k>/<n>  runs the k-th of n parts, split by those seconds (`partOf`)
//   --list          prints the chosen files, in start order, instead of running them
// With `PENPA_BROWSER=firefox`, the chosen files less those `live/firefox.mjs` leaves out; with `webkit`, those `live/webkit.mjs` runs.
import { execFileSync, spawnSync } from 'node:child_process'
import { globSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { inFirefoxRun, LEFT_OUT } from './firefox.mjs'
import { inWebKitRun, webKitFiles } from './webkit.mjs'

// At most this many files at once: node runs one per core otherwise, and a Chromium per live file hangs the shared box.
// CI's runners have 4 cores, so it keeps 4 (GitHub sets `CI`); the shared 32-core box runs LOCAL_CONCURRENCY.
const LOCAL_CONCURRENCY = 5
const CI_CONCURRENCY = 4
export const LOCAL_HELPER_MAX = 10
export const LIVE_CONCURRENCY = process.env.CI ? CI_CONCURRENCY : LOCAL_CONCURRENCY
// A full solve's comparison takes tens of seconds on a loaded runner, so the run that replays every recording on the UI
// driver (REPLAY_UI_CORPUS=all, the nightly) gives each test longer.
const testTimeout = (env) => env.REPLAY_UI_CORPUS === 'all' ? 180000 : 60000
export const nodeTestArgs = (files, env = process.env) =>
  ['--test', `--test-concurrency=${LIVE_CONCURRENCY}`, `--test-timeout=${testTimeout(env)}`, ...files]
// Each live file's seconds in a full run (`research/live-file-seconds-2026-12.md`).
export const FILE_SECONDS_PATH = new URL('./file-seconds.json', import.meta.url)
export const LIVE_GLOB = 'live/**/*.live.mjs'

export const SAFETY_NET_FILES = [
  'live/engine-replay-0.live.mjs',
  'live/engine-replay-1.live.mjs',
  'live/engine-replay-2.live.mjs',
  'live/fuzz.live.mjs',
  'live/tier-c.live.mjs',
  'live/replay.live.mjs',
  'live/ui-replay-0.live.mjs',
  'live/ui-replay-1.live.mjs',
  'live/ui-replay-2.live.mjs',
  'live/ui-replay-3.live.mjs',
  'live/upstream-links.live.mjs',
  'live/link-write.live.mjs',
  'live/safety-net.live.mjs'
]

// The engine side: the safety net's files but the UI driver's replays, which also replay on `solve.html` and so keep the
// skip list's rule (controller's ruling, 2026-11-18).
export const ENGINE_FILES = SAFETY_NET_FILES.filter((file) => !/^live\/ui-replay-\d+\.live\.mjs$/.test(file))

export const ENGINE_PAGE = 'docs/engine-test.html'

export const FUZZ_FILE = 'live/fuzz.live.mjs'

export const UI_FUZZ_FILE = 'live/ui-fuzz.live.mjs'

// The nightly tier (#971): files only the full set holds. The UI fuzz's test tests the fuzz tool, not the page (#880).
// The board-coordinates files are sweeps across sizes, ranges, grids and looks (#972); a PR runs one typical case per
// feature, from `live/board-coordinates-typical.live.mjs`.
// The viewport, gallery and contrast files are sweeps too (#973); a PR runs one case of each, from
// `live/sweeps-typical.live.mjs`.
export const NIGHTLY_FILES = [
  UI_FUZZ_FILE,
  'live/board-coordinates-bands.live.mjs',
  'live/board-coordinates-grids.live.mjs',
  'live/board-coordinates-inner.live.mjs',
  'live/board-coordinates-selection.live.mjs',
  'live/board-coordinates-text-look.live.mjs',
  'live/board-coordinates-menu.live.mjs',
  'live/patch-redraw-sweep.live.mjs',
  'live/phone-tap-tools.live.mjs',
  'live/phone-every-tool.live.mjs',
  'live/side-columns.live.mjs',
  'live/desk-window-sizes.live.mjs',
  'live/laptop-desk.live.mjs',
  'live/gallery.live.mjs',
  'live/axe-contrast.live.mjs'
]

// The page scripts the fuzz reads itself: `class_p.js`, which it plants its bugs in, and `solve_forward.js`, which
// `live/penpa-link.mjs` runs for `live/page.mjs`.
const FUZZ_SCRIPTS = ['docs/js/class_p.js', 'docs/js/solve_forward.js']

// What runs the engine side besides its page and its tests: the dependencies, the CI job and action that run the live
// files, and this selection. A path ending in `/` holds everything under it.
const ENGINE_HARNESS = ['package.json', 'package-lock.json', '.github/workflows/ci.yml', '.github/actions/',
  'live/run-live.mjs']

export const isLiveTest = (path) => /^live\/[^/]+\.live\.mjs$/.test(path)
export const inHelperTree = (path) => /^(live|test)\/./.test(path)

// A live test file outside the safety net is on the skip list: no other file imports it, and the reduced set runs it.
const onSkipList = (path) =>
  path.startsWith('docs/ui/') || path.startsWith('research/') || path.startsWith('adr/') || path.endsWith('.md') ||
  (isLiveTest(path) && !SAFETY_NET_FILES.includes(path))

// `files` as a set short of the full one holds them.
const perPr = (files) => files.filter((file) => !NIGHTLY_FILES.includes(file))

const BUT_NIGHTLY = "every live file but the nightly tier's"

// `reach` maps each live file among `allFiles` to the paths it imports or names, itself included (`liveReach`). Throws
// when `reach` has no entry for a live file the change reaches the last rule with.
export function chooseLiveFiles (changed, allFiles, inputs, fuzzSet, reach) {
  if (changed.length === 0) return { files: allFiles, reason: 'no changed file: the full set' }
  const input = changed.find((path) => isInput(path, inputs))
  if (input) {
    const fuzzed = changed.find((path) => isInput(path, fuzzSet))
    if (fuzzed) return { files: perPr(allFiles), reason: `${fuzzed} is an input of the engine side: ${BUT_NIGHTLY}` }
    return {
      files: perPr(allFiles).filter((file) => file !== FUZZ_FILE),
      reason: `${input} is an input of the engine side and no changed file is an input of the fuzz: every live file but the fuzz and the nightly tier's`
    }
  }
  const off = changed.find((path) => !onSkipList(path) && !inHelperTree(path))
  if (off) {
    return {
      files: perPr(allFiles).filter((file) => !ENGINE_FILES.includes(file)),
      reason: `${off} is off the skip list and no changed file is an input of the engine side: ` +
        "every live file but the engine side's and the nightly tier's"
    }
  }
  if (!changed.some(inHelperTree)) {
    return {
      files: perPr(allFiles).filter((file) => !SAFETY_NET_FILES.includes(file)),
      reason: `the ${changed.length} changed files are all on the skip list: every live file but the safety net's and the nightly tier's`
    }
  }
  return importersOf(changed, allFiles, reach)
}

function chooseLocalFiles (changed, allFiles, reach) {
  const helpers = changed.filter(inHelperTree)
  const importerCount = (path) => allFiles.filter((file) => {
    const reached = reach.get(file)
    if (reached === undefined) throw new Error(`no import list for the live file ${file}`)
    return file !== path && isInput(path, reached)
  }).length
  const counts = new Map(helpers.filter((path) => !isLiveTest(path)).map((path) => [path, importerCount(path)]))
  const wide = [...counts].filter(([, count]) => count > LOCAL_HELPER_MAX)
  const { files } = importersOf(helpers.filter((path) => !wide.some(([left]) => left === path)), allFiles, reach)
  const left = wide.length ? `; left to CI, imported by too many live files: ${wide.map(([path, count]) => `${path} (${count} importers)`).join(', ')}` : ''
  const unrun = allFiles.filter((file) => NIGHTLY_FILES.includes(file) && helpers.some((path) => isInput(path, reach.get(file))))
  const nightly = unrun.length ? `; nightly tier, run neither here nor by the PR, so run by hand: ${unrun.join(', ')}` : ''
  return {
    files,
    reason: `local run, ${changed.length} changed files: ${files.length} changed live test files or importers of a changed live/ or test/ file; CI's live job runs the PR set${left}${nightly}`
  }
}

// The line is blank or, by its file type, a comment on its own. Approximate, and meant to fail safe: a wrapped block-comment
// line that is really code, or a line inside a template string or YAML block text, still counts as a comment.
const LINE_IS_COMMENT = {
  js: (t) => /^(\/\/|\*)/.test(t) || (t.startsWith('/*') && (!t.includes('*/') || t.endsWith('*/'))),
  html: (t) => t.startsWith('<!--') && t.indexOf('-->') === t.length - 3,
  hash: (t) => t.startsWith('#') && !t.startsWith('#!')
}
const commentTest = (path) => /\.m?js$/.test(path) ? LINE_IS_COMMENT.js : path.endsWith('.html') ? LINE_IS_COMMENT.html : /\.(sh|ya?ml)$/.test(path) ? LINE_IS_COMMENT.hash : undefined

export function isCommentOnly (path, lines) {
  const isComment = commentTest(path)
  return isComment !== undefined && lines.length > 0 && lines.every((line) => line.trim() === '' || isComment(line.trim()))
}

function changedLines (base, path) {
  const tracked = git('ls-files', '--', path).length > 0
  if (!tracked && statSync(path, { throwIfNoEntry: false })?.isFile()) {
    const lines = readFileSync(path, 'utf8').split('\n')
    return lines.at(-1) === '' ? lines.slice(0, -1) : lines
  }
  const diff = execFileSync('git', ['diff', '-U0', '--no-renames', base, '--', path], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n')
  const start = diff.findIndex((line) => line.startsWith('@@'))
  return start === -1 ? [] : diff.slice(start).filter((line) => /^[+-]/.test(line)).map((line) => line.slice(1))
}

// The change is only `live/` and `test/` files and skip-list paths: each changed live test file, each live file that
// reaches a changed `live/` or `test/` path (a reached directory holding what is under it), and, when a `docs/ui/` path
// changed, every live file but the safety net's. Each file is credited to the one path that picked it: itself, else the
// first changed module it reaches, else the `docs/ui/` path.
function importersOf (changed, allFiles, reach) {
  const modules = changed.filter(inHelperTree)
  const ui = changed.find((path) => path.startsWith('docs/ui/'))
  const picked = new Map()
  for (const file of perPr(allFiles)) {
    const reached = reach.get(file)
    if (reached === undefined) throw new Error(`no import list for the live file ${file}`)
    const through = changed.includes(file)
      ? file
      : modules.find((path) => isInput(path, reached)) ?? (ui !== undefined && !SAFETY_NET_FILES.includes(file) ? ui : undefined)
    if (through !== undefined) picked.set(file, through)
  }
  const files = [...picked.keys()]
  const head = `the ${changed.length} changed files are only live and test files and skip-list paths: `
  if (files.length === 0) return { files, reason: head + 'no live file outside the nightly tier is changed or imports a changed one, so no live file runs' }
  const counts = new Map()
  for (const [file, through] of picked) {
    const key = through === file ? 'self' : through
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const parts = []
  if (counts.has('self')) parts.push(`${counts.get('self')} changed live test files`)
  const credited = modules.filter((path) => counts.has(path)).map((path) => `${path} picked ${counts.get(path)}`)
  parts.push(credited.length ? credited.join(', ') : 'no changed module picked one')
  if (counts.has(ui)) parts.push(`${ui}, a docs/ui/ path, picked ${counts.get(ui)}, every live file but the safety net's`)
  return { files, reason: head + `${files.length} live files (${parts.join('; ')})` }
}

// Throws when a module cannot be read.
export function liveReach (root, allFiles) {
  return new Map(allFiles.map((file) => [file, withImports(root, [], [file])]))
}

// Every file under `root` that `page` can load, repo-relative: the page, and each file named by a quoted string or a
// `url()` in it or in a script or sheet it reaches, read beside the page (a sheet's names beside the sheet). The page
// builds its `<script>` and `<link>` tags from such lists, and its scripts name the theme sheets, the GIF worker and the
// images the same way. A named path with an extension is kept even when no such file exists, so a change
// deleting a file the page loads reaches the page. Throws when the page is not a file.
export function pageReach (root, page) {
  const pageDir = posix.dirname(page)
  const reached = new Set()
  const visit = (path) => {
    if (reached.has(path)) return
    reached.add(path)
    if (!/\.(html|js|css)$/.test(path) || !isFile(join(root, path))) return
    const text = readFileSync(join(root, path), 'utf8')
    const css = path.endsWith('.css')
    const names = [...text.matchAll(/(["'`])([^"'`\s<>(){}]+?)\1/g), ...text.matchAll(/url\(\s*()([^"')\s]+)\s*\)/g)]
      .map((m) => m[2])
    for (const name of names) {
      const target = pathNamed(css ? posix.dirname(path) : pageDir, name)
      if (target !== null && (/^\.[a-z][a-z0-9]{0,4}$/i.test(posix.extname(target)) || isFile(join(root, target)))) visit(target)
    }
  }
  if (!isFile(join(root, page))) throw new Error(`the page ${page} is not a file`)
  visit(page)
  return reached
}

function pathNamed (dir, name) {
  if (/^[a-z][a-z0-9+.-]*:|^\/|^#/i.test(name)) return null
  const bare = name.replace(/[?#].*$/, '')
  if (!/^[\w@.~/-]+$/.test(bare) || bare === '.' || bare === './') return null
  const path = posix.normalize(posix.join(dir, bare))
  const top = dir.split('/')[0]
  return path.startsWith(top + '/') ? path : null
}

const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false

const isInput = (path, inputs) => inputs.has(path) || [...inputs].some((input) => input.endsWith('/') && path.startsWith(input))

// `seeds`, the modules `files` import, and the `live/` or `test/` paths those modules name with `new URL(...,
// import.meta.url)` (the recordings among them), read under `root`, a directory's ending in `/`. A module's own
// directory, a base to list or run git in, is no input. Throws when a module cannot be read.
function withImports (root, seeds, files) {
  const inputs = new Set(seeds)
  const visit = (path) => {
    if (inputs.has(path)) return
    inputs.add(path)
    const dir = posix.dirname(path)
    const text = readFileSync(join(root, path), 'utf8')
    for (const [, name] of text.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.{1,2}\/[^'"]+)['"]/g)) visit(posix.join(dir, name))
    for (const [, name] of text.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g)) {
      const named = posix.normalize(posix.join(dir, name))
      if (inHelperTree(named) && named !== dir + '/') inputs.add(named)
    }
  }
  files.forEach(visit)
  return inputs
}

export function engineInputs (root, liveFiles) {
  return withImports(root, [...pageReach(root, ENGINE_PAGE), ...ENGINE_HARNESS],
    ENGINE_FILES.filter((file) => liveFiles.includes(file)))
}

// The fuzz's page loads the engine's other scripts too; a change to one of them alone is left to the nightly's full set.
export function fuzzInputs (root, liveFiles) {
  return withImports(root, [...FUZZ_SCRIPTS, ...ENGINE_HARNESS], [FUZZ_FILE].filter((file) => liveFiles.includes(file)))
}

// `files` longest first by `seconds`, so a long file does not start last and run alone at the end; a file with no entry
// goes first, since nothing says it is short, and ties keep their order.
export function startOrder (files, seconds) {
  const of = (file) => seconds[file] ?? Infinity
  return [...files].sort((a, b) => of(b) - of(a))
}

// Longest first, each to the lightest part, so the parts finish together. A file with no time weighs as the longest recorded
// one, not `startOrder`'s Infinity, which would leave it a part to itself.
export function partOf (files, k, n, seconds) {
  const unknown = Math.max(1, ...Object.values(seconds))
  const parts = Array.from({ length: n }, () => ({ total: 0, files: [] }))
  for (const file of startOrder(files, seconds)) {
    const least = parts.reduce((a, b) => b.total < a.total ? b : a)
    least.files.push(file)
    least.total += seconds[file] ?? unknown
  }
  return parts[k - 1].files
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean)

// `--no-renames` lists a moved file's old path too, so a file moved out of `docs/js/` is a change there. A workspace's
// `node_modules` is a symlink, which `.gitignore`'s `node_modules/` does not match, so git lists it as untracked.
function changedSince (base) {
  const untracked = git('ls-files', '--others', '--exclude-standard').filter((path) => path !== 'node_modules')
  return [...new Set([...git('diff', '--name-only', '--no-renames', base), ...untracked])].sort()
}

// When the change, the engine side's inputs or a live file's imports cannot be read: the full set, saying why, so a broken detection never skips
// a test.
function detect (ref, all, local) {
  try {
    const [base] = git('merge-base', ref, 'HEAD')
    const paths = changedSince(base)
    const skipped = paths.filter((path) => isCommentOnly(path, changedLines(base, path)))
    const changed = paths.filter((path) => !skipped.includes(path))
    const note = skipped.length ? `; comment-only, dropped from the change: ${skipped.join(', ')}` : ''
    if (changed.length === 0 && skipped.length) return { files: [], reason: `every changed file is comment-only: no live file runs${note}` }
    const chosen = local
      ? chooseLocalFiles(changed, all, liveReach('.', all))
      : chooseLiveFiles(changed, all, engineInputs('.', all), fuzzInputs('.', all), liveReach('.', all))
    return { files: chosen.files, reason: chosen.reason + note }
  } catch (err) {
    return { files: all, reason: `change detection failed (${err.message.split('\n')[0]}): the full set` }
  }
}

function main () {
  const { values } = parseArgs({ options: { base: { type: 'string' }, local: { type: 'boolean' }, part: { type: 'string' }, list: { type: 'boolean' } } })
  const all = globSync(LIVE_GLOB).sort()
  if (all.length === 0) throw new Error(`no live file matches ${LIVE_GLOB} under ${process.cwd()}`)
  if (values.local && values.base === undefined) throw new Error('--local needs --base')
  const chosen = values.base === undefined ? { files: all, reason: 'no --base: the full set' } : detect(values.base, all, values.local)
  const seconds = JSON.parse(readFileSync(FILE_SECONDS_PATH, 'utf8'))
  let files = chosen.files
  let said = `live files: ${chosen.reason} (${files.length} files)`
  if (inFirefoxRun()) {
    const kept = files.filter((file) => !Object.hasOwn(LEFT_OUT, file))
    said += `; Firefox leaves out ${files.length - kept.length} of them (live/firefox.mjs)`
    files = kept
  }
  if (inWebKitRun()) {
    const kept = webKitFiles(files)
    said += `; WebKit runs ${kept.length} of them, the phone page's (live/webkit.mjs)`
    files = kept
  }
  if (values.part !== undefined) {
    const [k, n] = values.part.split('/').map(Number)
    if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 1 && k <= n)) throw new Error(`--part takes <k>/<n>, 1 <= k <= n: ${values.part}`)
    files = partOf(files, k, n, seconds)
    said += `, part ${k} of ${n}: ${files.length} files`
  }
  files = startOrder(files, seconds)
  console.error(said)
  if (values.list) {
    if (files.length) console.log(files.join('\n'))
    return 0
  }
  // node --test with no file runs its default glob, which is not this part.
  if (files.length === 0) return 0
  return spawnSync(process.execPath, nodeTestArgs(files), { stdio: 'inherit' }).status ?? 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main()
