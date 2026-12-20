// `npm run measure:selection`: what a narrower live-file selection would save (#864, for #856). Run by hand, not by the seam.
//   node live/measure-selection.mjs run --out <map.json> [--limit <n>]
//     runs every live file the "every live file but the engine side's" rule picks, as many at once as the seam does, each as
//     its own `node --test`, and records its wall seconds and, through `live/selection-coverage.mjs`, the `docs/ui/` scripts
//     its pages execute and the functions of each. A file already in `--out` is skipped, so a killed run resumes, but only
//     on the checkout the map was made on. A run in which a page's coverage could not be read fails.
//   node live/measure-selection.mjs report --map <map.json> [--prs <n>] [--master <sha>]
//     prints, as Markdown, the live-file table and, for each of the last `--prs` (30) merged PRs, the files the current rule
//     picks and what a per-script and a per-function rule would pick, with the medians. The PRs are read from `gh`; the
//     diffs and the scripts are read against the checkout, which must have the map's `docs/ui/`.
// A finer rule applies only when every changed path off the skip list is a `docs/ui/` file, a live test, or a live or test
// module some live file imports; any other change keeps the current rule's files.
// A PR the current rule already narrows, such as one made only of `live/` and `test/` files (#871), is printed with its
// files and not estimated.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, globSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chooseLiveFiles, ENGINE_FILES, engineInputs, fuzzInputs, inHelperTree, isLiveTest, liveReach, LIVE_GLOB, NODE_TEST_FLAGS, onSkipList } from './run-live.mjs'
import { carryLine, changedLines, functionsTouched, lineSpan, median, parseHunks } from './selection-savings.mjs'

const flag = (name) => NODE_TEST_FLAGS.find((f) => f.startsWith(`--${name}=`))
const CONCURRENCY = Number(flag('test-concurrency').split('=')[1])
const PRELOAD = fileURLToPath(new URL('./selection-coverage.mjs', import.meta.url))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 })
const log = (line) => process.stderr.write(line + '\n')
const liveFiles = () => globSync(LIVE_GLOB).sort()
const runSet = () => liveFiles().filter((file) => !ENGINE_FILES.includes(file))

function runOne (file, coverage) {
  const dir = mkdtempSync(join(tmpdir(), 'selection-'))
  const env = { ...process.env }
  delete env.NODE_OPTIONS
  if (coverage) Object.assign(env, { SELECTION_COVERAGE_DIR: dir, NODE_OPTIONS: `--import=${PRELOAD}` })
  const started = Date.now()
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--test', flag('test-timeout'), file], { env, stdio: 'ignore' })
    child.on('close', (code) => {
      const result = { seconds: (Date.now() - started) / 1000, exit: code }
      if (coverage) {
        const scripts = {}
        const resources = new Set()
        const failures = []
        for (const name of readdirSync(dir)) {
          const part = JSON.parse(readFileSync(join(dir, name), 'utf8'))
          for (const [path, fns] of Object.entries(part.scripts)) {
            // Several processes of one file (a test that starts a node child) each wrote their own: a function ran if any ran it.
            const merged = new Map((scripts[path] ?? []).map((f) => [`${f[1]}-${f[2]}`, f]))
            for (const f of fns) {
              const was = merged.get(`${f[1]}-${f[2]}`)
              merged.set(`${f[1]}-${f[2]}`, was ? [f[0], f[1], f[2], was[3] || f[3] ? 1 : 0] : f)
            }
            scripts[path] = [...merged.values()]
          }
          part.resources.forEach((r) => resources.add(r))
          failures.push(...part.failures)
        }
        Object.assign(result, { scripts, resources: [...resources].sort(), failures })
      }
      resolve(result)
    })
  })
}

async function run ({ out, limit }) {
  const head = git('rev-parse', 'HEAD').trim()
  const map = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { sha: head, files: {} }
  if (map.sha !== head) throw new Error(`${out} was made on ${map.sha}, this checkout is ${head}`)
  const todo = runSet().filter((file) => !(file in map.files)).slice(0, limit)
  log(`${todo.length} live files to run, ${CONCURRENCY} at once, on ${map.sha}`)
  let next = 0
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < todo.length) {
      const file = todo[next++]
      map.files[file] = await runOne(file, true)
      log(`${file} ${map.files[file].seconds.toFixed(1)} s, exit ${map.files[file].exit}`)
      writeFileSync(out, JSON.stringify(map))
    }
  }))
  const unread = Object.entries(map.files).filter(([, r]) => r.failures.length)
  if (unread.length) throw new Error(`coverage could not be read for ${unread.map(([file, r]) => `${file} (${r.failures[0]})`).join(', ')}`)
}

const minutes = (seconds) => (seconds / 60).toFixed(1)
const sum = (files, seconds) => files.reduce((total, file) => total + (seconds[file] ?? 0), 0)

// What each live file executes, from the map: `scripts[path]` is the union of the functions seen, `ran[file][path]` the
// keys (`start-end`) the file's pages called.
function indexMap (map) {
  const universe = {}
  const ran = {}
  for (const [file, { scripts = {} }] of Object.entries(map.files)) {
    ran[file] = {}
    for (const [path, fns] of Object.entries(scripts)) {
      universe[path] ??= new Map()
      ran[file][path] = new Set()
      for (const [name, start, end, called] of fns) {
        const key = `${start}-${end}`
        universe[path].set(key, { name, start, end })
        if (called) ran[file][path].add(key)
      }
    }
  }
  return { universe, ran }
}

function pullRequests (limit, masterSha) {
  const merged = JSON.parse(execFileSync('gh', ['pr', 'list', '--state', 'merged', '--base', 'master', '--limit', String(limit + 40),
    '--json', 'number,title,mergeCommit,mergedAt,files'], { encoding: 'utf8', maxBuffer: 1 << 28 }))
  const onMaster = (sha) => {
    try {
      git('merge-base', '--is-ancestor', sha, masterSha)
      return true
    } catch (e) {
      if (e.status === 1) return false
      throw e
    }
  }
  return merged.filter((pr) => pr.mergeCommit && onMaster(pr.mergeCommit.oid))
    .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt)).slice(0, limit)
}

// The live files a per-script and a per-function rule would pick for `changed`, or null for a rule when the change has a
// path neither can read.
function finerSelections (changed, picked, { map, universe, ran, reach, masterSha, sha }) {
  const own = []
  const scripts = []
  for (const path of changed) {
    if (path.startsWith('docs/ui/')) scripts.push(path)
    else if (isLiveTest(path)) own.push(path)
    else if (inHelperTree(path)) own.push(...picked.filter((file) => reach.get(file).has(path)))
    else if (!onSkipList(path)) return { blocked: path }
  }
  const alwaysOwn = own.filter((file) => picked.includes(file))
  const loads = (file, path) => (map.files[file].resources ?? []).includes(path) || path in (map.files[file].scripts ?? {})
  const perScript = new Set(alwaysOwn)
  const perFunction = new Set(alwaysOwn)
  for (const path of scripts) {
    if (!existsSync(path)) return { blocked: `${path} is gone from master` }
    const readers = picked.filter((file) => loads(file, path))
    readers.forEach((file) => perScript.add(file))
    if (!universe[path]) { readers.forEach((file) => perFunction.add(file)); continue }
    const touched = touchedFunctions(path, masterSha, sha, universe[path])
    if (touched === null) { readers.forEach((file) => perFunction.add(file)); continue }
    for (const file of picked) {
      if (touched.some((key) => ran[file]?.[path]?.has(key))) perFunction.add(file)
    }
  }
  return { perScript: [...perScript], perFunction: [...perFunction] }
}

// The `start-end` keys of the functions of `path` (as `master` has it) that the PR merged as `sha` changed; null when the
// diff cannot be read or no changed line survives to master, which the caller treats as the whole script.
function touchedFunctions (path, masterSha, sha, universe) {
  let before, after
  try {
    before = parseHunks(git('diff', '-U0', `${sha}^`, sha, '--', path))
    after = parseHunks(git('diff', '-U0', sha, masterSha, '--', path))
  } catch { return null }
  const text = readFileSync(path, 'utf8')
  const functions = [...universe.values()]
  const keys = new Set()
  for (const line of changedLines(before)) {
    const carried = carryLine(line, after)
    const span = carried === null ? null : lineSpan(text, carried)
    if (!span) continue
    for (const f of functionsTouched(functions, span[0], span[1])) keys.add(`${f.start}-${f.end}`)
  }
  return keys.size ? [...keys] : null
}

function report ({ map: mapPath, prs: prCount, master }) {
  const map = JSON.parse(readFileSync(mapPath, 'utf8'))
  const masterSha = master ?? map.sha
  const seconds = Object.fromEntries(Object.entries(map.files).map(([file, r]) => [file, r.seconds]))
  const timed = seconds
  if (Object.values(map.files).some((r) => !r.scripts)) throw new Error(`${mapPath} holds a file with no coverage, which would read as one that runs no script`)
  git('diff', '--quiet', map.sha, 'HEAD', '--', 'docs/ui') // throws when the scripts differ from the ones the offsets are of
  const all = liveFiles()
  const picked = runSet()
  const inputs = engineInputs('.', all)
  const fuzzSet = fuzzInputs('.', all)
  const { universe, ran } = indexMap(map)
  const reach = liveReach('.', all)
  const out = []
  out.push(`Coverage run on \`${map.sha}\`: ${picked.length} live files, ${minutes(sum(picked, seconds))} summed minutes with coverage on.`, '')
  const failed = picked.filter((file) => map.files[file]?.exit !== 0)
  if (failed.length) out.push(`Files that did not exit 0: ${failed.map((f) => `\`${f}\``).join(', ')}`, '')
  out.push('| live file | seconds | `docs/ui/` scripts it executes |', '| --- | --- | --- |')
  for (const file of picked) {
    const r = map.files[file]
    const names = Object.keys(r?.scripts ?? {}).filter((p) => !p.includes('/vendor/')).map((p) => basename(p)).sort()
    out.push(`| \`${file.slice('live/'.length)}\` | ${(timed[file] ?? NaN).toFixed(1)} | ${names.join(', ')} |`)
  }
  out.push('')
  const rows = []
  const prList = pullRequests(prCount, masterSha)
  for (const pr of prList) {
    const sha = pr.mergeCommit.oid
    const changed = pr.files.map((f) => f.path)
    const rule = chooseLiveFiles(changed, all, inputs, fuzzSet, reach)
    const affected = rule.files.length === picked.length && picked.every((f) => rule.files.includes(f))
    const row = { pr, sha, rule, affected, changed }
    if (affected) {
      row.now = sum(picked, timed)
      const finer = finerSelections(changed, picked, { map, universe, ran, reach, masterSha, sha })
      row.blocked = finer.blocked
      row.perScript = finer.perScript ?? picked
      row.perFunction = finer.perFunction ?? picked
    }
    rows.push(row)
  }
  out.push('| PR | squash sha | selection today | files now | per-script files | per-script minutes | per-function files | per-function minutes |', '| --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const r of rows) {
    const label = `#${r.pr.number}`
    if (!r.affected) { out.push(`| ${label} | \`${r.sha.slice(0, 8)}\` | ${r.rule.reason.split(':').pop().trim()}: ${r.rule.files.length} files, not estimated | | | | | |`); continue }
    const note = r.blocked ? ` (kept: ${r.blocked})` : ''
    out.push(`| ${label} | \`${r.sha.slice(0, 8)}\` | every live file but the engine side's${note} | ${picked.length}, ${minutes(r.now)} min | ${r.perScript.length} | ${minutes(sum(r.perScript, timed))} | ${r.perFunction.length} | ${minutes(sum(r.perFunction, timed))} |`)
  }
  out.push('')
  const hit = rows.filter((r) => r.affected)
  const saving = (key) => hit.map((r) => (r.now - sum(r[key], timed)) / 60)
  out.push(`${prList.length} merged PRs read; ${hit.length} affected, ${prList.length - hit.length} not.`, '')
  for (const [name, key] of [['per-script', 'perScript'], ['per-function', 'perFunction']]) {
    const s = saving(key)
    out.push(`- ${name}: median saving ${median(s).toFixed(1)} summed minutes per affected PR (on ${CONCURRENCY} cores about ${(median(s) / CONCURRENCY).toFixed(1)} wall minutes)`)
  }
  console.log(out.join('\n'))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' }, map: { type: 'string' }, prs: { type: 'string', default: '30' }, master: { type: 'string' }, limit: { type: 'string' } }
  })
  const count = (text) => {
    const n = Number(text)
    if (!Number.isInteger(n) || n < 1) throw new Error(`not a count: ${text}`)
    return n
  }
  if (positionals[0] === 'run' && values.out) {
    await run({ out: values.out, limit: values.limit ? count(values.limit) : Infinity })
  } else if (positionals[0] === 'report' && values.map) {
    report({ map: values.map, prs: count(values.prs), master: values.master })
  } else {
    console.error('usage: node live/measure-selection.mjs run --out <map.json> [--limit <n>] | report --map <map.json> [--prs <n>] [--master <sha>]')
    process.exitCode = 2
  }
}
