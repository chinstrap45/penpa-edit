// Runs the live files a change needs. A change to an input of the engine side (a file `docs/index.html`
// loads, or one the engine side's tests import or read) runs the full set, but the fuzz only when a changed file is an
// input of the fuzz (`fuzzInputs`); any other change off the skip list runs every live file but the engine side's; a
// change made only of skip-list paths runs every live file but the safety net's. A change made only of `live/` and
// `test/` files, skip-list paths and live test files, none an input of the engine side, runs each changed live test
// file and every live file that imports a changed module, directly or through others, plus what the skip-list paths
// alone would run (`importersOf`). An empty change, a run with no `--base`, and a detection that fails run the full set.
// Usage: node live/run-live.mjs [--base <ref>] [--part <k>/<n>] [--list]
//   --base <ref>    the change is the working tree, untracked files included, against its merge base with <ref>
//   --part <k>/<n>  runs the k-th of n parts
//   --list          prints the chosen files instead of running them
import { execFileSync, spawnSync } from 'node:child_process'
import { globSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

// At most 4 files at once: node runs one per core otherwise, and a Chromium per live file hangs the shared box.
export const NODE_TEST_FLAGS = ['--test-concurrency=4', '--test-timeout=60000']
export const LIVE_GLOB = 'live/**/*.live.mjs'

// The safety net's live files, heaviest first, so `partOf` spreads the slowest across the parts.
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
  'live/safety-net.live.mjs'
]

// The engine side: the safety net's files but the UI driver's replays, which also replay on `solve.html` and so keep the
// skip list's rule (controller's ruling, 2026-11-18).
export const ENGINE_FILES = SAFETY_NET_FILES.filter((file) => !/^live\/ui-replay-\d+\.live\.mjs$/.test(file))

export const ENGINE_PAGE = 'docs/index.html'

export const FUZZ_FILE = 'live/fuzz.live.mjs'

// The page scripts the fuzz reads itself: `class_p.js`, which it plants its bugs in, and `solve_forward.js`, which
// `live/penpa-link.mjs` runs for `live/page.mjs`.
const FUZZ_SCRIPTS = ['docs/js/class_p.js', 'docs/js/solve_forward.js']

// What runs the engine side besides its page and its tests: the dependencies, the CI job and action that run the live
// files, and this selection. A path ending in `/` holds everything under it.
const ENGINE_HARNESS = ['package.json', 'package-lock.json', '.github/workflows/ci.yml', '.github/actions/',
  'live/run-live.mjs']

// A live test file outside the safety net is on the skip list: no other file imports it, and the reduced set runs it.
export const onSkipList = (path) =>
  path.startsWith('docs/ui/') || path.startsWith('research/') || path.startsWith('adr/') || path.endsWith('.md') ||
  (/^live\/[^/]+\.live\.mjs$/.test(path) && !SAFETY_NET_FILES.includes(path))

const inHelperTree = (path) => /^(live|test)\/./.test(path)
const isLiveTest = (path) => /^live\/[^/]+\.live\.mjs$/.test(path)

// `reach` maps each live file to the paths it imports or names, itself included (`liveReach`). Without it a change in
// `live/` or `test/` keeps the rule of any path off the skip list.
export function chooseLiveFiles (changed, allFiles, inputs, fuzzSet, reach) {
  if (changed.length === 0) return { files: allFiles, reason: 'no changed file: the full set' }
  const input = changed.find((path) => isInput(path, inputs))
  if (input) {
    const fuzzed = changed.find((path) => isInput(path, fuzzSet))
    if (fuzzed) return { files: allFiles, reason: `${fuzzed} is an input of the engine side: the full set` }
    return {
      files: allFiles.filter((file) => file !== FUZZ_FILE),
      reason: `${input} is an input of the engine side and no changed file is an input of the fuzz: every live file but the fuzz`
    }
  }
  const off = changed.find((path) => !onSkipList(path) && !(reach && inHelperTree(path)))
  if (off) {
    return {
      files: allFiles.filter((file) => !ENGINE_FILES.includes(file)),
      reason: `${off} is off the skip list and no changed file is an input of the engine side: ` +
        'every live file but the engine side\'s'
    }
  }
  if (!reach || !changed.some(inHelperTree)) {
    return {
      files: allFiles.filter((file) => !SAFETY_NET_FILES.includes(file)),
      reason: `the ${changed.length} changed files are all on the skip list: every live file but the safety net's`
    }
  }
  return importersOf(changed, allFiles, reach)
}

// The change is only `live/` and `test/` files, skip-list paths and live test files: each changed live test file, each
// live file that reaches a changed module, and, when a skip-list path other than a live test file changed, every live
// file but the safety net's.
function importersOf (changed, allFiles, reach) {
  const skipped = changed.find((path) => onSkipList(path) && !isLiveTest(path))
  const picked = new Map()
  for (const file of allFiles) {
    const through = skipped !== undefined && !SAFETY_NET_FILES.includes(file)
      ? skipped
      : changed.find((path) => reach.get(file)?.has(path))
    if (through !== undefined) picked.set(file, through)
  }
  const files = [...picked.keys()]
  const modules = changed.filter((path) => inHelperTree(path) && !isLiveTest(path) && [...picked.values()].includes(path))
  const named = files.filter((file) => picked.get(file) !== file)
  const reason = files.length === 0
    ? `the ${changed.length} changed files are live and test files no live file imports: no live file runs`
    : `the ${changed.length} changed files are live and test files, skip-list paths and live test files: ` +
      `${files.length} live files, each changed or importing a changed module (` +
      (modules.length ? `${modules.join(', ')} picked ${named.length}` : 'no changed module picked one') + ')'
  return { files, reason }
}

// Each live file among `allFiles` mapped to the paths it imports or names, itself included. Throws when a module cannot
// be read.
export function liveReach (root, allFiles) {
  return new Map(allFiles.map((file) => [file, withImports(root, [], [file])]))
}

// Every file under `root` that `page` can load, repo-relative: the page, and each file named by a quoted string or a
// `url()` in it or in a script or sheet it reaches, read beside the page (a sheet's names beside the sheet). The page
// builds its `<script>` and `<link>` tags from such lists, and its scripts name the theme sheets, the GIF worker and the
// solved popup's image the same way. A named path with an extension is kept even when no such file exists, so a change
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
export function withImports (root, seeds, files) {
  const inputs = new Set(seeds)
  const visit = (path) => {
    if (inputs.has(path)) return
    inputs.add(path)
    const dir = posix.dirname(path)
    const text = readFileSync(join(root, path), 'utf8')
    for (const [, name] of text.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.{1,2}\/[^'"]+)['"]/g)) visit(posix.join(dir, name))
    for (const [, name] of text.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g)) {
      const named = posix.normalize(posix.join(dir, name))
      if (/^(live|test)\/./.test(named) && named !== dir + '/') inputs.add(named)
    }
  }
  files.forEach(visit)
  return inputs
}

// The engine side's inputs: what its page loads (`pageReach`), what its live files among `liveFiles` import and name
// (`withImports`), and `ENGINE_HARNESS`. Throws when the page or a module cannot be read.
export function engineInputs (root, liveFiles) {
  return withImports(root, [...pageReach(root, ENGINE_PAGE), ...ENGINE_HARNESS],
    ENGINE_FILES.filter((file) => liveFiles.includes(file)))
}

// The fuzz's inputs, a part of the engine side's: `FUZZ_SCRIPTS`, what it imports and names, and
// `ENGINE_HARNESS`. Its page loads the engine's other scripts too; a change to one of them alone is left to the
// nightly's full set.
export function fuzzInputs (root, liveFiles) {
  return withImports(root, [...FUZZ_SCRIPTS, ...ENGINE_HARNESS], [FUZZ_FILE].filter((file) => liveFiles.includes(file)))
}

export function partOf (files, k, n) {
  const ordered = [...SAFETY_NET_FILES.filter((file) => files.includes(file)), ...files.filter((file) => !SAFETY_NET_FILES.includes(file))]
  return ordered.filter((_, i) => i % n === k - 1)
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean)

// `--no-renames` lists a moved file's old path too, so a file moved out of `docs/js/` is a change there. A workspace's
// `node_modules` is a symlink, which `.gitignore`'s `node_modules/` does not match, so git lists it as untracked.
function changedSince (ref) {
  const [base] = git('merge-base', ref, 'HEAD')
  const untracked = git('ls-files', '--others', '--exclude-standard').filter((path) => path !== 'node_modules')
  return [...new Set([...git('diff', '--name-only', '--no-renames', base), ...untracked])].sort()
}

// The files `chooseLiveFiles` picks for the change since `ref`; when the change or the engine side's inputs cannot be
// read, the full set, saying why, so a broken detection never skips a test.
function detect (ref, all) {
  let changed, inputs, fuzzSet, reach
  try {
    changed = changedSince(ref)
    inputs = engineInputs('.', all)
    fuzzSet = fuzzInputs('.', all)
    reach = liveReach('.', all)
  } catch (err) {
    return { files: all, reason: `change detection failed (${err.message.split('\n')[0]}): the full set` }
  }
  return chooseLiveFiles(changed, all, inputs, fuzzSet, reach)
}

function main () {
  const { values } = parseArgs({ options: { base: { type: 'string' }, part: { type: 'string' }, list: { type: 'boolean' } } })
  const all = globSync(LIVE_GLOB).sort()
  if (all.length === 0) throw new Error(`no live file matches ${LIVE_GLOB} under ${process.cwd()}`)
  const chosen = values.base === undefined ? { files: all, reason: 'no --base: the full set' } : detect(values.base, all)
  let files = chosen.files
  let said = `live files: ${chosen.reason} (${files.length} files)`
  if (values.part !== undefined) {
    const [k, n] = values.part.split('/').map(Number)
    if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 1 && k <= n)) throw new Error(`--part takes <k>/<n>, 1 <= k <= n: ${values.part}`)
    files = partOf(files, k, n)
    said += `, part ${k} of ${n}: ${files.length} files`
  }
  console.error(said)
  if (values.list) {
    if (files.length) console.log(files.join('\n'))
    return 0
  }
  // node --test with no file runs its default glob, which is not this part.
  if (files.length === 0) return 0
  return spawnSync(process.execPath, ['--test', ...NODE_TEST_FLAGS, ...files], { stdio: 'inherit' }).status ?? 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main()
