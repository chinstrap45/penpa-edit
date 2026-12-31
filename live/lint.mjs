// The lint: StandardJS over the JavaScript and shellcheck (error severity) over the shell scripts that
// `.gitattributes` marks `merge=ours`, so upstream's files never take a style change of ours. The engine's files are also
// failed on any line that names the page's `document`, `$(`, `Swal` or `UserSettings`. A script or style sheet of ours over
// LINE_LIMIT lines fails, unless SIZE_LIST holds it at its present size, which only goes down.
// StandardJS comes from `node_modules`; shellcheck is the system's, found on PATH (`sudo apt-get install shellcheck`; GitHub's
// ubuntu runners ship it), never a copy downloaded while the lint runs (Chris, 2026-11-24).
// Usage: node live/lint.mjs   (from the repo root; exits non-zero on a finding, a missing tool or an empty scope)
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const JS_EXTENSIONS = ['.js', '.mjs']
const SHELL_EXTENSIONS = ['.sh']
// docs/js/general.js, load_first_format.js, new_board.js, main.js and main_*.js keep upstream's style: reformatting one would bury each change to it.
export const NOT_LINTED = ['docs/ui/vendor/', 'docs/gallery-puzzles.js', 'docs/js/general.js', 'docs/js/load_first_format.js', 'docs/js/new_board.js', 'docs/js/main.js', 'docs/js/main_keys.js', 'docs/js/main_pointer.js']

// The engine takes what a page supplies through Puzzle.host, so no line of it names the page's (#924).
const ENGINE_ONLY = /^docs\/js\/class_p(_\w+)?\.js$/
const PAGE_CODE = /\bdocument\b|\$\(|\bSwal\b|\bUserSettings\b/

function pageCode (root, files) {
  return files.filter((file) => ENGINE_ONLY.test(file)).flatMap((engine) =>
    readFileSync(join(root, engine), 'utf8').split('\n').flatMap((line, at) =>
      PAGE_CODE.test(line) ? [`${engine}:${at + 1}: page code in the engine (document, $(, Swal or UserSettings): ${line.trim()}`] : []))
}

export const LINE_LIMIT = 1000
// `{ "<file>": <lines> }`: the files over the limit, each with its present size.
export const SIZE_LIST = 'live/size-limits.json'
const SIZED_EXTENSIONS = [...JS_EXTENSIONS, ...SHELL_EXTENSIONS, '.css']
// Code of others that sits in an owned directory, and a generated list.
const NOT_SIZED = ['docs/ui/vendor/', 'docs/js/libs/', 'docs/gallery-puzzles.js']

function sizes (root, owned) {
  const list = existsSync(join(root, SIZE_LIST)) ? JSON.parse(readFileSync(join(root, SIZE_LIST), 'utf8')) : {}
  const lines = new Map(owned
    .filter((file) => hasExtension(file, SIZED_EXTENSIONS) && !isUnder(file, NOT_SIZED) && existsSync(join(root, file)))
    .sort()
    .map((file) => [file, readFileSync(join(root, file), 'utf8').split('\n').length - 1]))
  const over = [...lines].flatMap(([file, count]) => {
    if (list[file] !== undefined) {
      if (count > list[file]) return [`${file}: ${count} lines, listed at ${list[file]} in ${SIZE_LIST}: a listed file may only shrink`]
      // An entry above the file's size would let it grow back.
      return count < list[file] && count > LINE_LIMIT ? [`${SIZE_LIST}: ${file} has shrunk to ${count} lines: lower its entry from ${list[file]}`] : []
    }
    return count > LINE_LIMIT ? [`${file}: ${count} lines, over the limit of ${LINE_LIMIT}: split it by topic`] : []
  })
  const stale = Object.keys(list).flatMap((file) => {
    if (!lines.has(file)) return [`${SIZE_LIST}: ${file} is no file the limit covers: remove its entry`]
    return lines.get(file) > LINE_LIMIT ? [] : [`${SIZE_LIST}: ${file} is no longer over the limit of ${LINE_LIMIT} lines: remove its entry`]
  })
  return [...over, ...stale]
}

const git = (root, args, input) => {
  const out = spawnSync('git', args, { cwd: root, input, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (out.status !== 0) throw new Error(`git ${args.join(' ')}: ${out.error?.message ?? out.stderr}`)
  return out.stdout
}

// Tracked and untracked files (the seam runs before the commit) that `.gitattributes` gives `merge=ours`, asked of git itself so no pattern is read twice.
export function ownedFiles (root) {
  const tracked = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean)
  const attrs = git(root, ['check-attr', '-z', '--stdin', 'merge'], tracked.join('\0') + '\0').split('\0')
  const owned = []
  for (let i = 0; i + 2 < attrs.length; i += 3) {
    if (attrs[i + 2] === 'ours') owned.push(attrs[i])
  }
  return owned
}

const isUnder = (file, paths) => paths.some((path) => file === path || (path.endsWith('/') && file.startsWith(path)))

export const isNotLinted = (file) => isUnder(file, NOT_LINTED)

const hasExtension = (file, extensions) => extensions.some((ext) => file.endsWith(ext))

export function lintScope (root) {
  const owned = ownedFiles(root)
  return {
    owned,
    js: owned.filter((file) => hasExtension(file, JS_EXTENSIONS) && !isNotLinted(file)),
    shell: owned.filter((file) => hasExtension(file, SHELL_EXTENSIONS))
  }
}

// Node's own lookup, which goes up from `root`: a worktree under the primary checkout finds the primary's copy.
function standardScript (root) {
  try {
    return createRequire(join(root, 'package.json')).resolve('standard/bin/cmd.cjs')
  } catch (error) {
    throw new Error('standard is not installed: run npm ci once in the primary checkout, which its worktrees share', { cause: error })
  }
}

// StandardJS ignores every path under a dot-directory (`.github/`), and no flag lifts that for a named file, so
// those files go through `--stdin`, named in its output by their own path.
const underDotDirectory = (file) => file.split('/').slice(0, -1).some((part) => part.startsWith('.'))

function standard (root, files) {
  const tool = standardScript(root)
  const direct = files.filter((file) => !underDotDirectory(file))
  const failures = []
  if (direct.length) {
    const out = spawnSync(process.execPath, [tool, ...direct], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
    if (out.error || out.status !== 0) failures.push(out.error?.message ?? out.stdout + out.stderr)
  }
  for (const file of files.filter(underDotDirectory)) {
    const source = readFileSync(join(root, file), 'utf8')
    const out = spawnSync(process.execPath, [tool, '--stdin'], { cwd: root, input: source, encoding: 'utf8' })
    if (out.error || out.status !== 0) failures.push((out.error?.message ?? out.stdout + out.stderr).replaceAll('<text>', file))
  }
  return failures
}

function shellcheck (root, files, env) {
  const out = spawnSync('shellcheck', ['--severity=error', ...files], { cwd: root, env, encoding: 'utf8' })
  if (out.error?.code === 'ENOENT') throw new Error('shellcheck is not installed on PATH: run sudo apt-get install shellcheck')
  return out.error || out.status !== 0 ? [out.error?.message ?? out.stdout + out.stderr] : []
}

// Each tool runs whatever the other did, so one tool's failure never hides the other's findings.
const attempt = (run) => {
  try {
    return run()
  } catch (error) {
    return [error.message]
  }
}

// `env` is shellcheck's environment, its PATH where it is looked up.
export function runLint (root, env = process.env) {
  const scope = attempt(() => lintScope(root))
  if (Array.isArray(scope)) return [`lint scope unreadable: ${scope[0]}`]
  if (!scope.js.length || !scope.shell.length) {
    return [`lint scope is empty (${scope.js.length} JavaScript files, ${scope.shell.length} shell scripts): .gitattributes marks nothing`]
  }
  return [...attempt(() => standard(root, scope.js)), ...attempt(() => pageCode(root, scope.js)), ...attempt(() => sizes(root, scope.owned)), ...attempt(() => shellcheck(root, scope.shell, env))]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const failures = runLint(process.cwd())
  for (const failure of failures) console.error(failure)
  if (failures.length) process.exitCode = 1
  else console.log('lint: StandardJS and shellcheck clean')
}
