import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { globSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { RECORDINGS_DIR } from '../live/recordings.mjs'
import { ENGINE, ENV, listedBy, PINS, scratchRepo, tree, UI } from './live-scratch.mjs'
import { chooseLiveFiles, isCommentOnly, LOCAL_HELPER_MAX, ENGINE_FILES, engineInputs, FUZZ_FILE, fuzzInputs, NIGHTLY_FILES, pageReach, liveReach, partOf, SAFETY_NET_FILES, startOrder, UI_FUZZ_FILE, FILE_SECONDS_PATH, LIVE_GLOB } from '../live/run-live.mjs'

const SOLVE_UI_FILES = ['live/pins.live.mjs', 'live/mouse-card.live.mjs', 'live/desk.live.mjs', 'live/tools.live.mjs']
const ALL = [...SAFETY_NET_FILES, ...SOLVE_UI_FILES, UI_FUZZ_FILE].sort()
const [A, B, C, D] = SOLVE_UI_FILES
const REACH = new Map(ALL.map((file) => [file, new Set([file])]))
REACH.get(A).add('live/shared.mjs')
REACH.get(B).add('live/shared.mjs')
REACH.get(C).add('test/other.mjs')
REACH.get(UI_FUZZ_FILE).add('live/ui-fuzz/actions.mjs').add('live/ui-fuzz/rules.mjs').add('live/shared.mjs')

const REPO = fileURLToPath(new URL('..', import.meta.url))
const INPUTS = engineInputs(REPO, SAFETY_NET_FILES)
const FUZZ_INPUTS = fuzzInputs(REPO, SAFETY_NET_FILES)
const choose = (changed, reach = REACH) => chooseLiveFiles(changed, ALL, INPUTS, FUZZ_INPUTS, reach)
// Every live file a set short of the full one may hold.
const PER_PR = ALL.filter((file) => !NIGHTLY_FILES.includes(file))
const BUT_FUZZ = PER_PR.filter((file) => file !== FUZZ_FILE)
const BUT_ENGINE = PER_PR.filter((file) => !ENGINE_FILES.includes(file))

describe('chooseLiveFiles', () => {
  it('takes every topic file of the engine as an input of the fuzz', () => {
    const topics = globSync(['docs/js/class_p.js', 'docs/js/class_p_*.js'], { cwd: REPO })
    assert.ok(topics.length > 1)
    for (const file of topics) assert.ok(choose([file]).files.includes(FUZZ_FILE), file)
  })

  it('runs every live file but the safety net when each changed file is on the skip list outside live/ and test/', () => {
    const changed = ['docs/ui/pins.js', 'docs/ui/desk.css', 'research/notes.md', 'adr/0001-x.md', 'docs/agents.md',
      'GLOSSARY.md']
    const { files, reason } = choose(changed)
    assert.deepEqual(files, [...SOLVE_UI_FILES].sort())
    assert.match(reason, /6 changed files are all on the skip list/)
  })

  it('runs every live file but the safety net for skip-list paths outside live/ and test/ only, a .md one alone too', () => {
    assert.deepEqual(choose(['AGENTS.md']).files, [...SOLVE_UI_FILES].sort())
  })

  it('runs every live file but the nightly tier when a change mixes skip-list paths with an input of the fuzz, and names that input', () => {
    const { files, reason } = choose(['docs/ui/pins.js', 'docs/js/class_p.js'])
    assert.deepEqual(files, PER_PR)
    assert.match(reason, /docs\/js\/class_p\.js is an input of the engine side/)
  })

  for (const path of ['docs/js/class_p.js', `${RECORDINGS_DIR}value/a.json`, 'live/fuzz.live.mjs', 'live/fuzz.mjs',
    'live/replay.mjs', 'live/page.mjs', 'docs/js/solve_forward.js', 'live/canonical-state.mjs', 'live/settle.mjs', 'live/recordings.mjs',
    'live/run-live.mjs', 'package.json', 'package-lock.json', '.github/workflows/ci.yml',
    '.github/actions/setup-tests/action.yml']) {
    it(`runs every live file but the nightly tier for a change to ${path}`, () => {
      assert.deepEqual(choose([path]).files, PER_PR)
    })
  }

  for (const path of ['docs/engine-test.html', 'docs/js/progress_autosave.js', 'docs/identity.js', 'live/tier-c.mjs', 'live/tier-c-puzzles.mjs',
    'live/engine-replay-0.live.mjs']) {
    it(`runs every live file but the fuzz for a change to ${path}, and says why`, () => {
      const { files, reason } = choose([path])
      assert.deepEqual(files, BUT_FUZZ)
      assert.ok(reason.startsWith(`${path} is an input of the engine side`), reason)
      assert.match(reason, /no changed file is an input of the fuzz/)
    })
  }

  it('runs every file but the nightly tier\'s when a change holds an input of the fuzz after another input of the engine side', () => {
    const { files, reason } = choose(['docs/js/progress_autosave.js', 'docs/js/class_p.js'])
    assert.deepEqual(files, PER_PR)
    assert.match(reason, /docs\/js\/class_p\.js is an input of the engine side: every live file but the nightly tier's/)
  })

  // Off the skip list but no input of the engine side: the UI driver's replays still run.
  for (const path of ['docs/solve.html', 'docs/edit.html', 'docs/js/engine_bridge.js', 'docs/gallery.js',
    'userscript/penpa-redirect.user.js',
    '.github/scripts/fetch-upstream.sh']) {
    it(`runs every live file but the engine side's for a change to ${path}, and says why`, () => {
      const { files, reason } = choose([path])
      assert.deepEqual(files, BUT_ENGINE)
      assert.match(reason, /no changed file is an input of the engine side/)
    })
  }

  // No live test reads these, so a change made only of them runs none (#1320).
  const READ_BY_NONE = ['.gitattributes', '.claude/settings.json', '.claude/hooks/deny-recording-writes.mjs',
    '.github/scripts/file-issue-once.sh', '.github/scripts/soak-issue.sh', '.github/workflows/nightly.yml',
    '.github/workflows/soak-nightly.yml', '.github/workflows/ui-fuzz-nightly.yml']
  for (const path of READ_BY_NONE) {
    it(`runs no live file for a change to ${path}, and says why`, () => {
      const { files, reason } = choose([path])
      assert.deepEqual(files, [])
      assert.match(reason, /no live test reads any changed file/)
    })
  }

  it('chooses by the other files when a change holds a file no live test reads', () => {
    assert.deepEqual(choose(['.gitattributes', 'docs/js/engine_bridge.js']).files, BUT_ENGINE)
    assert.deepEqual(choose(['.claude/settings.json', 'live/shared.mjs']).files, [A, B].sort())
    assert.deepEqual(choose(['.github/workflows/nightly.yml', 'AGENTS.md']).files, [...SOLVE_UI_FILES].sort())
  })

  // The script the fuzz plants in is named a second time in `run-live.mjs`; this ties the two together.
  it('counts every docs/ file the fuzz itself names among its inputs', () => {
    const named = [...readFileSync(join(REPO, FUZZ_FILE), 'utf8').matchAll(/new URL\('\.\.\/(docs\/[^']+)'/g)].map((m) => m[1])
    assert.ok(named.length > 0, `${FUZZ_FILE} names no docs/ file`)
    assert.deepEqual(named.filter((path) => !FUZZ_INPUTS.has(path)), [])
  })

  it('runs the full set for an empty change', () => {
    const { files, reason } = choose([])
    assert.deepEqual(files, ALL)
    assert.match(reason, /no changed file/)
  })
})

describe('chooseLiveFiles for a change made only of live/ and test/ files and skip-list paths', () => {
  it('runs only the live files that import a changed live module, and names it', () => {
    const { files, reason } = choose(['live/shared.mjs'])
    assert.deepEqual(files, [A, B].sort())
    assert.match(reason, /only live and test files and skip-list paths: 2 live files \(live\/shared\.mjs picked 2\)/)
  })

  it('runs a changed live test file with the importers of a changed module, and no other live file', () => {
    const { files, reason } = choose(['live/shared.mjs', C])
    assert.deepEqual(files, [A, B, C].sort())
    assert.match(reason, /1 changed live test files; live\/shared\.mjs picked 2\)/)
  })

  it('runs only the changed live test files for a change made only of them, and says no module picked one', () => {
    const { files, reason } = choose([C, D])
    assert.deepEqual(files, [C, D].sort())
    assert.match(reason, /2 changed live test files; no changed module picked one/)
  })

  it('runs only a changed UI replay part, which is in the safety net', () => {
    assert.deepEqual(choose(['live/ui-replay-0.live.mjs']).files, ['live/ui-replay-0.live.mjs'])
  })

  it('runs no live file for a module no live file imports, and says so', () => {
    const { files, reason } = choose(['test/unused.mjs'])
    assert.deepEqual(files, [])
    assert.match(reason, /no live file outside the nightly tier is changed or imports a changed one, so no live file runs/)
  })

  it('runs no live file for a test file changed with .md, research/ and adr/ paths (#836)', () => {
    const { files, reason } = choose(['AGENTS.md', 'adr/0002-y.md', 'research/notes.md', 'test/run-live.test.mjs'])
    assert.deepEqual(files, [])
    assert.match(reason, /no live file runs/)
  })

  it('adds nothing for .md, research/ and adr/ paths changed with a module', () => {
    assert.deepEqual(choose(['AGENTS.md', 'live/shared.mjs', 'research/notes.md']).files, [A, B].sort())
  })

  it('adds every live file but the safety net\'s for a docs/ui/ path, and credits each file to what picked it', () => {
    const { files, reason } = choose(['docs/ui/pins.js', 'live/shared.mjs'])
    assert.deepEqual(files, [...SOLVE_UI_FILES].sort())
    assert.match(reason, /live\/shared\.mjs picked 2; docs\/ui\/pins\.js, a docs\/ui\/ path, picked 2,/)
  })

  it('names the docs/ui/ path that widened a change to it and its own live test', () => {
    const { files, reason } = choose(['docs/ui/pins.js', A])
    assert.deepEqual(files, [...SOLVE_UI_FILES].sort())
    assert.match(reason, /1 changed live test files; no changed module picked one; docs\/ui\/pins\.js, a docs\/ui\/ path, picked 3,/)
  })

  it('runs a live file that names a directory when a file under it changes', () => {
    const reach = new Map([...REACH].map(([file, paths]) => [file, new Set(paths)]))
    reach.get(D).add('test/fixtures/')
    assert.deepEqual(choose(['test/fixtures/a.json'], reach).files, [D])
  })

  it('fails when a live file has no import list, rather than skipping it', () => {
    const reach = new Map(REACH)
    reach.delete(A)
    assert.throws(() => choose(['live/shared.mjs'], reach), new RegExp(`no import list for the live file ${A}`))
  })

  it('keeps the rule of a path off the skip list outside live/ and test/', () => {
    assert.deepEqual(choose(['live/shared.mjs', 'docs/js/engine_bridge.js']).files, BUT_ENGINE)
  })

  it('keeps the engine side\'s rule for an input of it', () => {
    assert.deepEqual(choose(['live/shared.mjs', 'live/run-live.mjs']).files, PER_PR)
  })
})

describe('NIGHTLY_FILES', () => {
  it('holds the UI fuzz\'s test alone, so a PR may run every other live file (#1283)', () => {
    assert.deepEqual(NIGHTLY_FILES, [UI_FUZZ_FILE])
  })

  it('names only live files that exist', () => {
    const live = globSync(LIVE_GLOB, { cwd: REPO })
    assert.deepEqual(NIGHTLY_FILES.filter((file) => !live.includes(file)), [])
  })

  // One change for each way of choosing a set short of the full one, the tier's own paths among them.
  const PARTIAL = {
    'an input of the fuzz': ['docs/js/class_p.js'],
    'an input of the engine side only': ['docs/js/progress_autosave.js'],
    'a path off the skip list': ['docs/js/engine_bridge.js'],
    'skip-list paths only': ['docs/ui/pins.js'],
    'the importers of a helper': ['live/shared.mjs'],
    'the UI fuzz\'s own modules': ['live/ui-fuzz/actions.mjs'],
    'the plants': ['live/plants.mjs'],
    'the nightly file itself': [UI_FUZZ_FILE],
    'the nightly file with a docs/ui/ path': ['docs/ui/pins.js', UI_FUZZ_FILE]
  }
  for (const [kind, changed] of Object.entries(PARTIAL)) {
    it(`is left out of the set for ${kind}`, () => {
      assert.deepEqual(choose(changed).files.filter((file) => NIGHTLY_FILES.includes(file)), [])
    })
  }

  it('is in the full set, which an empty change runs', () => {
    assert.deepEqual(choose([]).files, ALL)
  })

  it('is in the list with no --base and left out of it for an edit to a script the page loads, or to the file itself', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, UI_FUZZ_FILE), '// one\n')
    git('add', '-A')
    git('commit', '-q', '-m', 'ui fuzz')
    assert.ok(list(dir).lines.includes(UI_FUZZ_FILE))
    writeFileSync(join(dir, 'docs/js/class_p.js'), '// two\n')
    writeFileSync(join(dir, UI_FUZZ_FILE), 'void 2\n')
    assert.deepEqual(list(dir, '--base', 'dev').lines, [ENGINE, PINS, UI])
    const local = list(dir, '--base', 'dev', '--local')
    assert.deepEqual(local.lines, [])
    assert.ok(local.said.includes(`run neither here nor by the PR, so run by hand: ${UI_FUZZ_FILE}`), local.said)
  })
})

describe('pageReach', () => {
  const PAGE = {
    'docs/index.html': '<link rel="icon" href="./css/images/logo.png"/>\n<script>let s = ["./css/base.css", "./js/main.js"]\n' +
      'for (const f of s) load(f + "?v=" + ver)</script>\n<a href="https://example.com/x.js">x</a>',
    'docs/css/base.css': '.a { background: url(images/corner.png) } .b { background: url("../fonts/f.woff2?v=4#x") }',
    'docs/css/images/logo.png': '',
    'docs/css/images/corner.png': '',
    'docs/fonts/f.woff2': '',
    'docs/js/main.js': "const w = new Worker('./js/libs/worker.js'); const theme = './css/dark.css'; const t = 'button'\n" +
      "popup({ background: 'url(js/images/solved.jpg)' })",
    'docs/js/images/solved.jpg': '',
    'docs/js/libs/worker.js': '',
    'docs/css/dark.css': '.c { background: url(images/dark.png) }',
    'docs/css/images/dark.png': '',
    'docs/js/engine_bridge.js': '',
    'docs/ui/pins.js': '',
    'docs/solve.html': '<script src="./js/engine_bridge.js"></script>',
    'docs/edit.html': '<script src="./js/engine_bridge.js"></script>'
  }

  it('holds the page, every file it names in its scripts, and every file a stylesheet or script it reaches names', () => {
    const reach = pageReach(tree(PAGE), 'docs/index.html')
    for (const path of ['docs/index.html', 'docs/css/images/logo.png', 'docs/css/base.css', 'docs/js/main.js',
      'docs/css/images/corner.png', 'docs/fonts/f.woff2', 'docs/js/libs/worker.js', 'docs/css/dark.css',
      'docs/css/images/dark.png', 'docs/js/images/solved.jpg']) {
      assert.ok(reach.has(path), `${path} is reached`)
    }
  })

  it('leaves out what the page never names: the solve page, the Setter page, the bridge, the solve UI', () => {
    const reach = pageReach(tree(PAGE), 'docs/index.html')
    for (const path of ['docs/solve.html', 'docs/edit.html', 'docs/js/engine_bridge.js', 'docs/ui/pins.js']) {
      assert.ok(!reach.has(path), `${path} is not reached`)
    }
  })

  it('holds a file the page names that does not exist, so deleting a loaded file reaches the page', () => {
    const files = { ...PAGE }
    delete files['docs/js/main.js']
    assert.ok(pageReach(tree(files), 'docs/index.html').has('docs/js/main.js'))
  })

  it('fails when the page cannot be read', () => {
    assert.throws(() => pageReach(tree({}), 'docs/index.html'), /docs\/index\.html/)
  })
})

// The parts ci.yml's `live` job runs.
const CI_PARTS = [1, 2, 3, 4, 5, 6, 7, 8]
const RECORDED = JSON.parse(readFileSync(FILE_SECONDS_PATH, 'utf8'))
const ON_DISK = globSync(LIVE_GLOB, { cwd: fileURLToPath(new URL('..', import.meta.url)) }).sort()

// How far apart the heaviest and lightest of `parts` are, and the longest single file among them, in recorded seconds.
function balance (parts) {
  const totals = parts.map((part) => part.reduce((total, file) => total + RECORDED[file], 0))
  return { spread: Math.max(...totals) - Math.min(...totals), longest: Math.max(...parts.flat().map((file) => RECORDED[file])), totals }
}

describe('partOf', () => {
  it('gives each file, longest first, to the part with the least so far', () => {
    const seconds = { a: 3, b: 4, c: 5, d: 7, e: 10 }
    const parts = [1, 2].map((k) => partOf(['a', 'b', 'c', 'd', 'e'], k, 2, seconds))
    assert.deepEqual(parts, [['e', 'b'], ['d', 'c', 'a']])
  })

  it('counts a file with no time as the longest one recorded', () => {
    const seconds = { a: 10, b: 10, c: 100 }
    const parts = [1, 2].map((k) => partOf(['a', 'b', 'c', 'new'], k, 2, seconds))
    assert.deepEqual(parts, [['new', 'a'], ['c', 'b']])
  })

  it("keeps the eight parts of the per-PR set within one longest file's seconds of each other", () => {
    const perPr = ON_DISK.filter((file) => !NIGHTLY_FILES.includes(file))
    const { spread, longest, totals } = balance(CI_PARTS.map((k) => partOf(perPr, k, 8, RECORDED)))
    assert.ok(spread < longest, `the parts take ${totals.join(', ')} s; the longest file takes ${longest} s`)
  })

  it('leaves a part empty when there are fewer files than parts', () => {
    assert.deepEqual(partOf(['live/a.live.mjs'], 2, 2, {}), [])
  })
})

const RUN_LIVE = fileURLToPath(new URL('../live/run-live.mjs', import.meta.url))
const runLive = (dir, ...args) => spawnSync(process.execPath, [RUN_LIVE, ...args], { cwd: dir, env: ENV, encoding: 'utf8' })
const list = (dir, ...args) => listedBy(RUN_LIVE, dir, ...args)

describe('node live/run-live.mjs', () => {
  it('runs every live file but the safety net for an edit under docs/ui/, and says why', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/ui/pins.js'), 'void 2\n')
    const { lines, said } = list(dir, '--base', 'dev')
    assert.deepEqual(lines, [PINS])
    assert.match(said, /all on the skip list/)
  })

  it('lists the files longest first, a file with no time before them all (#879)', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'live/zzz-new.live.mjs'), 'void 3\n')
    assert.deepEqual(list(dir).lines, ['live/zzz-new.live.mjs', ENGINE, PINS, UI])
  })

  it('runs only the live files importing an edited live helper, and names it', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, 'live/helper.mjs'), '// one\n')
    writeFileSync(join(dir, PINS), "import './helper.mjs'\n")
    git('add', '-A')
    git('commit', '-q', '-m', 'helper')
    writeFileSync(join(dir, 'live/helper.mjs'), 'void 2\n')
    const { lines, said } = list(dir, '--base', 'HEAD')
    assert.deepEqual(lines, [PINS])
    assert.match(said, /live\/helper\.mjs picked 1/)
  })

  it('runs the full set when a live file\'s import cannot be read, and says why', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, 'live/helper.mjs'), '// one\n')
    writeFileSync(join(dir, PINS), "import './missing.mjs'\n")
    git('add', '-A')
    git('commit', '-q', '-m', 'helper')
    writeFileSync(join(dir, 'live/helper.mjs'), 'void 2\n')
    const { lines, said } = list(dir, '--base', 'HEAD')
    assert.deepEqual(lines, [ENGINE, PINS, UI])
    assert.match(said, /change detection failed .*missing\.mjs.*: the full set/)
  })

  it('takes an edit to a script the page loads as an input of the engine side, and names it', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/class_p.js'), 'void 2\n')
    const { lines, said } = list(dir, '--base', 'dev')
    assert.deepEqual(lines, [ENGINE, PINS, UI])
    assert.match(said, /docs\/js\/class_p\.js is an input of the engine side/)
  })

  it('runs every live file but the engine side\'s for an edit to a script the page does not load', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/engine_bridge.js'), 'void 2\n')
    const { lines, said } = list(dir, '--base', 'dev')
    assert.deepEqual(lines, [PINS, UI])
    assert.match(said, /docs\/js\/engine_bridge\.js is off the skip list and no changed file is an input/)
  })

  it('reads the page as the change leaves it: a script added to it reaches the engine side', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/engine_bridge.js'), 'void 2\n')
    writeFileSync(join(dir, 'docs/engine-test.html'), '<script>load(["./js/class_p.js", "./js/engine_bridge.js"])</script>\n')
    assert.match(list(dir, '--base', 'dev').said, /is an input of the engine side/)
  })

  it('runs the fuzz only when the change reaches one of its inputs', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, FUZZ_FILE), '// one\n')
    git('add', '-A')
    git('commit', '-q', '-m', 'fuzz')
    writeFileSync(join(dir, 'docs/js/new.js'), 'void 3\n')
    assert.deepEqual(list(dir, '--base', 'dev').lines, [ENGINE, PINS, UI])
    writeFileSync(join(dir, 'docs/js/class_p.js'), 'void 2\n')
    assert.deepEqual(list(dir, '--base', 'dev').lines.sort(), [ENGINE, FUZZ_FILE, PINS, UI].sort())
  })

  it('counts an untracked file as changed', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/new.js'), 'void 3\n')
    const { lines, said } = list(dir, '--base', 'dev')
    assert.deepEqual(lines, [ENGINE, PINS, UI])
    assert.match(said, /docs\/js\/new\.js is an input of the engine side/)
  })

  it('counts a file moved from docs/js/ to docs/ui/ as a change to its old path', () => {
    const { dir, git } = scratchRepo()
    git('mv', 'docs/js/class_p.js', 'docs/ui/class_p.js')
    git('commit', '-q', '-m', 'move')
    assert.match(list(dir, '--base', 'dev~1').said, /docs\/js\/class_p\.js is an input of the engine side/)
  })

  it('runs the full set with no --base, and names it', () => {
    const { dir } = scratchRepo()
    const { lines, said } = list(dir)
    assert.deepEqual(lines, [ENGINE, PINS, UI])
    assert.match(said, /no --base/)
  })

  it('does not count a workspace\'s symlinked node_modules as changed', () => {
    const { dir } = scratchRepo()
    symlinkSync(tmpdir(), join(dir, 'node_modules'))
    writeFileSync(join(dir, 'docs/ui/pins.js'), 'void 2\n')
    assert.deepEqual(list(dir, '--base', 'dev').lines, [PINS])
  })

  it('runs the full set when the base cannot be read, and says why', () => {
    const { dir } = scratchRepo()
    const { lines, said } = list(dir, '--base', 'no-such-ref')
    assert.deepEqual(lines, [ENGINE, PINS, UI])
    assert.match(said, /change detection failed .*: the full set/)
  })

  it('runs the full set when the page cannot be read, and says why', () => {
    const { dir } = scratchRepo()
    rmSync(join(dir, 'docs/engine-test.html'))
    writeFileSync(join(dir, 'docs/ui/pins.js'), 'void 2\n')
    const { lines, said } = list(dir, '--base', 'dev')
    assert.deepEqual(lines, [ENGINE, PINS, UI])
    assert.match(said, /change detection failed .*docs\/engine-test\.html.*: the full set/)
  })

  it('fails when no live file is found, rather than passing having run none', () => {
    const { dir } = scratchRepo()
    rmSync(join(dir, 'live'), { recursive: true })
    assert.notEqual(runLive(dir, '--list').status, 0)
  })

  for (const part of ['0/4', '5/4', '4']) {
    it(`fails on --part ${part}, rather than passing having run nothing`, () => {
      assert.notEqual(runLive(scratchRepo().dir, '--list', '--part', part).status, 0)
    })
  }

  // node --test given no file runs its default glob, which here holds a failing test.
  it('runs nothing for an empty part', () => {
    const { dir } = scratchRepo()
    mkdirSync(join(dir, 'test'))
    writeFileSync(join(dir, 'test/fails.test.mjs'), "import { it } from 'node:test'\nit('fails', () => { throw new Error('ran') })\n")
    const out = runLive(dir, '--part', '4/4')
    assert.equal(out.status, 0, out.stdout + out.stderr)
    assert.match(out.stderr, /part 4 of 4: 0 files/)
  })

  it('lists only its own part with --part', () => {
    const { dir } = scratchRepo()
    assert.deepEqual(list(dir, '--part', '3/3').lines, [UI])
  })

  it('lists each file of the full set in one of eight parts, balanced by the recorded seconds', () => {
    const parts = CI_PARTS.map((k) => list(REPO, '--part', `${k}/8`).lines)
    assert.deepEqual(parts.flat().sort(), ON_DISK)
    const { spread, longest, totals } = balance(parts)
    assert.ok(spread < longest, `the parts take ${totals.join(', ')} s; the longest file takes ${longest} s`)
  })
})

describe('isCommentOnly (#984)', () => {
  it('takes blank and comment lines of a file type with a marker', () => {
    assert.equal(isCommentOnly('live/a.mjs', ['// x', '  /* y', ' * z', ' */', '']), true)
    assert.equal(isCommentOnly('a.sh', ['# x']), true)
    assert.equal(isCommentOnly('a.yml', ['  # x']), true)
    assert.equal(isCommentOnly('a.html', ['<!-- x -->']), true)
  })

  it('takes a line of code with a trailing comment as code', () => {
    assert.equal(isCommentOnly('live/a.mjs', ['// x', 'const a = 1 // y']), false)
    assert.equal(isCommentOnly('a.html', ['<p>x</p> <!-- y -->']), false)
    assert.equal(isCommentOnly('a.html', ['<!-- opens']), false)
    assert.equal(isCommentOnly('a.html', ['<!-- a --> <b>x</b> <!-- c -->']), false)
    assert.equal(isCommentOnly('live/a.mjs', ['/* a */ f(1)']), false)
    assert.equal(isCommentOnly('a.sh', ['#!/bin/sh']), false)
  })

  it('never takes a file type with no marker, or a change of no line', () => {
    assert.equal(isCommentOnly('a.py', ['# x']), false)
    assert.equal(isCommentOnly('live/a.mjs', []), false)
  })
})

describe('node live/run-live.mjs and comment-only changes (#984)', () => {
  const commentChange = (dir, path) => writeFileSync(join(dir, path), '// two\n')

  for (const path of ['live/settle.mjs', 'live/page.mjs', 'docs/js/class_p.js']) {
    for (const flags of [[], ['--local']]) {
      it(`selects no live file for a comment-only change to ${path}${flags.length ? ' locally' : ''}, and names it`, () => {
        const { dir, git } = scratchRepo()
        writeFileSync(join(dir, path), '// one\n')
        if (path.startsWith('live/')) writeFileSync(join(dir, PINS), `import './${path.slice(5)}'\n`)
        git('add', '-A')
        git('commit', '-q', '-m', 'comment base')
        commentChange(dir, path)
        const { lines, said } = list(dir, '--base', 'HEAD', ...flags)
        assert.deepEqual(lines, [])
        assert.match(said, new RegExp(`comment-only, dropped from the change: ${path.replace('.', '\\.')}`))
      })
    }
  }

  it('counts a line of code with a trailing comment as a change', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/class_p.js'), 'one() // note\n')
    assert.deepEqual(list(dir, '--base', 'dev').lines, [ENGINE, PINS, UI])
  })

  it('counts an untracked file with no final newline by its last line too', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/new.js'), '// header\nwindow.x = 1')
    assert.match(list(dir, '--base', 'dev').said, /docs\/js\/new\.js is an input of the engine side/)
  })

  it('counts a removed line that starts with two dashes as a line of the change', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/engine_bridge.js'), '// one\n-- x\n')
    git('add', '-A')
    git('commit', '-q', '-m', 'dashes')
    writeFileSync(join(dir, 'docs/js/engine_bridge.js'), '// one\n')
    assert.deepEqual(list(dir, '--base', 'HEAD').lines, [PINS, UI])
  })

  it('counts a comment-only file beside a code change only for the code', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/class_p.js'), '// one\n')
    git('add', '-A')
    git('commit', '-q', '-m', 'comment base')
    commentChange(dir, 'docs/js/class_p.js')
    writeFileSync(join(dir, 'docs/ui/pins.js'), 'void 9\n')
    const { lines, said } = list(dir, '--base', 'HEAD')
    assert.deepEqual(lines, [PINS])
    assert.match(said, /comment-only, dropped from the change: docs\/js\/class_p\.js/)
  })
})

describe('node live/run-live.mjs --local and a widely imported helper (#984)', () => {
  const withImporters = (count) => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, 'live/helper.mjs'), 'void 1\n')
    for (let i = 0; i < count; i++) writeFileSync(join(dir, `live/imp${i}.live.mjs`), "import './helper.mjs'\n")
    git('add', '-A')
    git('commit', '-q', '-m', 'importers')
    writeFileSync(join(dir, 'live/helper.mjs'), 'void 2\n')
    return dir
  }

  it('adds none of the importers of a helper over the limit, and says it is left to CI with the count', () => {
    const dir = withImporters(LOCAL_HELPER_MAX + 1)
    const { lines, said } = list(dir, '--base', 'HEAD', '--local')
    assert.deepEqual(lines, [])
    assert.match(said, new RegExp(`left to CI.*live/helper\\.mjs \\(${LOCAL_HELPER_MAX + 1} importers\\)`))
  })

  it('still adds the importers of a helper at the limit', () => {
    const dir = withImporters(LOCAL_HELPER_MAX)
    assert.equal(list(dir, '--base', 'HEAD', '--local').lines.length, LOCAL_HELPER_MAX)
  })

  it('still adds every changed live test file beside a helper over the limit', () => {
    const dir = withImporters(LOCAL_HELPER_MAX + 1)
    writeFileSync(join(dir, 'live/imp0.live.mjs'), "import './helper.mjs'\nvoid 5\n")
    assert.deepEqual(list(dir, '--base', 'HEAD', '--local').lines, ['live/imp0.live.mjs'])
  })

  it('leaves CI\'s selection for the same helper change unchanged', () => {
    const dir = withImporters(LOCAL_HELPER_MAX + 1)
    assert.equal(list(dir, '--base', 'HEAD').lines.length, LOCAL_HELPER_MAX + 1)
  })
})

// The replay parts are spread over files by hand (`live/engine-replay-<k>.live.mjs`), and `SAFETY_NET_FILES` is a hand-kept
// list: a part file left off it would run as an ordinary live file and skip the safety net's rules. The part counts are read
// from the part modules' text, since the runner must not import them (they load Playwright when imported).
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const partCount = (file, name) => Number(readFileSync(join(ROOT, file), 'utf8').match(new RegExp(`export const ${name} = (\\d+)`))[1])
const REPLAY_PART_KINDS = [
  { kind: 'engine', glob: 'live/engine-replay-*.live.mjs', count: partCount('live/engine-replay-part.mjs', 'REPLAY_PARTS') },
  { kind: 'UI', glob: 'live/ui-replay-*.live.mjs', count: partCount('live/ui-replay-part.mjs', 'UI_REPLAY_PARTS') }
]

function replayPartProblems (onDisk) {
  return REPLAY_PART_KINDS.flatMap(({ kind, glob, count }) => {
    const prefix = glob.replace('*.live.mjs', '')
    const mine = (files) => files.filter((file) => file.startsWith(prefix) && /-\d+\.live\.mjs$/.test(file)).sort()
    const problems = mine(onDisk).filter((file) => !SAFETY_NET_FILES.includes(file)).map((file) => `${file} is not in SAFETY_NET_FILES`)
    if (mine(onDisk).length !== count) problems.push(`${mine(onDisk).length} ${kind} part files on disk, ${count} parts declared`)
    return problems
  })
}

describe('SAFETY_NET_FILES', () => {
  it('names every engine and UI replay part file, and the part counts match the files', () => {
    assert.deepEqual(replayPartProblems(globSync('live/*.live.mjs', { cwd: ROOT })), [])
  })

  it('finds a replay part file left off the list, and a count that no longer matches the files', () => {
    const onDisk = [...globSync('live/*.live.mjs', { cwd: ROOT }), 'live/ui-replay-4.live.mjs']
    assert.deepEqual(replayPartProblems(onDisk), [
      'live/ui-replay-4.live.mjs is not in SAFETY_NET_FILES',
      '5 UI part files on disk, 4 parts declared'
    ])
  })
})

describe('startOrder', () => {
  it('starts the longest file first, a file with no time before them all, and keeps ties in order', () => {
    const seconds = { 'a.mjs': 5, 'b.mjs': 400, 'c.mjs': 5, 'd.mjs': 60 }
    assert.deepEqual(startOrder(['a.mjs', 'b.mjs', 'c.mjs', 'd.mjs', 'new.mjs'], seconds), ['new.mjs', 'b.mjs', 'd.mjs', 'a.mjs', 'c.mjs'])
  })

  it('leaves the list it was given as it was', () => {
    const files = ['a.mjs', 'b.mjs']
    startOrder(files, { 'b.mjs': 9 })
    assert.deepEqual(files, ['a.mjs', 'b.mjs'])
  })

  it('names only live files that exist, each with a number of seconds', () => {
    const seconds = JSON.parse(readFileSync(FILE_SECONDS_PATH, 'utf8'))
    const live = new Set(globSync(LIVE_GLOB, { cwd: REPO }))
    for (const [file, s] of Object.entries(seconds)) {
      assert.ok(live.has(file), `${file} is a live file`)
      assert.ok(Number.isFinite(s) && s >= 0, `${file} has a time`)
    }
  })
})

describe('what a change to the made-up boards selects', () => {
  const all = globSync(LIVE_GLOB, { cwd: REPO }).sort()
  const reach = liveReach(REPO, all)

  it('runs only the live files that use the made-up boards for a change to live/boards.mjs', () => {
    const users = all.filter((file) => reach.get(file).has('live/boards.mjs') && !NIGHTLY_FILES.includes(file))
    const { files } = chooseLiveFiles(['live/boards.mjs'], all, engineInputs(REPO, all), fuzzInputs(REPO, all), reach)
    assert.ok(users.length > 0 && users.length < all.length, `${users.length} of ${all.length} live files use the boards`)
    assert.deepEqual(files, users)
  })
})
