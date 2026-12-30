import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { LINE_LIMIT, NOT_LINTED, SIZE_LIST, isNotLinted, lintScope, ownedFiles, runLint } from '../live/lint.mjs'
import { committedTree } from './live-scratch.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function scratch (files, owned) {
  return committedTree({ ...files, '.gitattributes': owned.map((pattern) => `${pattern} merge=ours\n`).join('') }).dir
}

function withTools (dir) {
  mkdirSync(join(dir, 'node_modules'), { recursive: true })
  symlinkSync(dirname(createRequire(import.meta.url).resolve('standard/package.json')), join(dir, 'node_modules/standard'))
  return dir
}

const CLEAN_JS = 'export const one = 1\n'
const BAD_JS = 'var x = 1;\n'
const CLEAN_SH = '#!/bin/sh\necho ok\n'
const BAD_SH = '#!/bin/sh\nif [ then\n'
// The Engine's files, as the repo holds them.
const ENGINE = readdirSync(join(ROOT, 'docs/js')).filter((name) => /^class_p(_[a-z]+)?\.js$/.test(name)).map((name) => `docs/js/${name}`)

describe('lintScope', () => {
  it('holds exactly the JavaScript and shell files .gitattributes gives merge=ours', () => {
    const dir = scratch({
      'live/a.mjs': CLEAN_JS,
      'docs/ui/b.js': CLEAN_JS,
      'docs/js/upstream.js': CLEAN_JS,
      '.github/scripts/c.sh': CLEAN_SH,
      'scripts/other.sh': CLEAN_SH,
      'live/notes.md': '# x\n'
    }, ['live/**', 'docs/ui/**', '/.github/scripts/**'])
    const scope = lintScope(dir)
    assert.deepEqual(scope.js.sort(), ['docs/ui/b.js', 'live/a.mjs'])
    assert.deepEqual(scope.shell, ['.github/scripts/c.sh'])
  })

  it('leaves out the vendored bundle and the generated gallery list', () => {
    const dir = scratch({ 'docs/ui/vendor/w.js': CLEAN_JS, 'docs/gallery-puzzles.js': CLEAN_JS, 'docs/ui/b.js': CLEAN_JS }, ['docs/ui/**', 'docs/gallery-puzzles.js'])
    assert.deepEqual(lintScope(dir).js, ['docs/ui/b.js'])
  })
})

describe('the repo', () => {
  const owned = ownedFiles(ROOT)

  it('names only exceptions that exist', () => {
    for (const path of NOT_LINTED) assert.ok(owned.filter(isNotLinted).some((file) => file.startsWith(path)), `${path} is not an owned file`)
  })

  it('leaves out upstream files', () => {
    const scope = lintScope(ROOT)
    assert.ok(scope.js.includes('docs/ui/desk.js'))
    assert.ok(scope.shell.includes('.github/scripts/require-checks.sh'))
    assert.ok(![...scope.js, ...scope.shell].some((file) => /^docs\/js\/class_(?!p[._])|^docs\/js\/main\.js$/.test(file)), 'an upstream file is linted')
    assert.equal(ENGINE.length, 11)
    for (const file of ENGINE) assert.ok(scope.js.includes(file), `the engine file ${file} is not linted`)
  })

  it('reads the hooks and the gate tests', () => {
    const { js } = lintScope(ROOT)
    for (const file of ['.claude/hooks/deny-npm-ci-symlink.mjs', '.claude/hooks/deny-recording-writes.mjs', 'test/recordings-approve.test.mjs', 'test/recordings-hook.test.mjs', 'test/expected-gate.test.mjs', 'test/required-checks.test.mjs', 'test/npm-ci-hook.test.mjs']) {
      assert.ok(js.includes(file), `${file} is not linted`)
    }
  })

  // A new owned file of a kind neither tool reads stays unlinted unless someone adds it here on purpose.
  it('leaves unlinted only owned files of the kinds no tool here reads', () => {
    const scope = lintScope(ROOT)
    const linted = new Set([...scope.js, ...scope.shell])
    const kinds = new Set(owned.filter((file) => !linted.has(file) && !isNotLinted(file)).map((file) => extname(file)))
    assert.deepEqual([...kinds].sort(), ['', '.css', '.html', '.json', '.md', '.png', '.svg', '.yml'].filter((kind) => kinds.has(kind)))
  })
})

describe('the entry points', () => {
  const read = (path) => readFileSync(join(ROOT, path), 'utf8')

  it('runs the lint script from live/lint.mjs', () => {
    assert.equal(JSON.parse(read('package.json')).scripts.lint, 'node live/lint.mjs')
  })

  it('runs the lint in CI and in the Seam', () => {
    assert.match(read('.github/workflows/ci.yml'), /^ +- run: npm run lint$/m)
    assert.match(read('AGENTS.md'), /^- \*\*Seam\*\*: `npm run lint && npm test && /m)
  })
})

describe('runLint', () => {
  const engine = (file, line) => withTools(scratch({ [file]: `${line}\n`, 'live/ok.sh': CLEAN_SH }, ['docs/js/**', 'live/**']))

  for (const [name, line] of [
    ['document', 'export const title = () => document.title'],
    ['$(', "export const picker = () => window.$('#x')"],
    ['Swal', 'export const popup = () => window.Swal'],
    ['UserSettings', 'export const size = () => window.UserSettings']
  ]) {
    it(`fails each engine file on ${name}, and no other owned file`, () => {
      for (const file of ENGINE) assert.match(runLint(engine(file, line)).join('\n'), new RegExp(`${file}:1: page code in the engine`), file)
      const elsewhere = withTools(scratch({ 'live/a.mjs': `${line}\n`, 'docs/js/class_pyramid.js': `${line}\n`, 'live/ok.sh': CLEAN_SH }, ['live/**', 'docs/js/class_pyramid.js']))
      assert.doesNotMatch(runLint(elsewhere).join('\n'), /page code/)
    })
  }

  it('reports a StandardJS finding in an owned file', () => {
    const dir = withTools(scratch({ 'live/a.mjs': BAD_JS, 'live/ok.sh': CLEAN_SH }, ['live/**']))
    const out = runLint(dir).join('\n')
    assert.match(out, /a\.mjs:1:\d+: Extra semicolon/)
  })

  it('reports a shellcheck error in an owned script', () => {
    const dir = withTools(scratch({ 'live/a.mjs': CLEAN_JS, 'live/bad.sh': BAD_SH }, ['live/**']))
    assert.match(runLint(dir).join('\n'), /bad\.sh/)
  })

  it('does not report a finding in a file it does not own', () => {
    const dir = withTools(scratch({ 'live/a.mjs': CLEAN_JS, 'live/ok.sh': CLEAN_SH, 'docs/js/class_p.js': BAD_JS, 'docs/js/bad.sh': BAD_SH }, ['live/**']))
    assert.deepEqual(runLint(dir), [])
  })

  it('checks an owned file under a dot-directory, which StandardJS skips by itself', () => {
    const dir = withTools(scratch({ '.github/scripts/g.mjs': BAD_JS, 'live/a.mjs': CLEAN_JS, 'live/ok.sh': CLEAN_SH }, ['.github/scripts/**', 'live/**']))
    assert.match(runLint(dir).join('\n'), /\.github\/scripts\/g\.mjs:1:\d+: Extra semicolon/)
  })

  it('takes StandardJS from the checkout a worktree sits in when the worktree has none', () => {
    const primary = withTools(scratch({ 'live/a.mjs': BAD_JS, 'live/ok.sh': CLEAN_SH }, ['live/**']))
    const worktree = join(primary, '.claude/worktrees/w')
    execFileSync('git', ['worktree', 'add', '-q', '-b', 'w', worktree], { cwd: primary })
    assert.ok(!existsSync(join(worktree, 'node_modules')))
    assert.match(runLint(worktree).join('\n'), /a\.mjs:1:\d+: Extra semicolon/)
  })

  it('fails when a tool is not installed', () => {
    const dir = scratch({ 'live/a.mjs': CLEAN_JS, 'live/ok.sh': CLEAN_SH }, ['live/**'])
    assert.ok(!existsSync(join(dir, 'node_modules')))
    assert.match(runLint(dir).join('\n'), /standard is not installed: run npm ci once in the primary checkout/)
  })

  it('fails when shellcheck is not on PATH, names the install command, and still reports StandardJS findings', () => {
    const dir = withTools(scratch({ 'live/a.mjs': BAD_JS, 'live/ok.sh': CLEAN_SH }, ['live/**']))
    const out = runLint(dir, { ...process.env, PATH: join(dir, 'no-such-dir') }).join('\n')
    assert.match(out, /shellcheck is not installed on PATH: run sudo apt-get install shellcheck/)
    assert.match(out, /Extra semicolon/)
  })

  it('fails when .gitattributes owns no shell script, or no JavaScript file', () => {
    assert.match(runLint(withTools(scratch({ 'live/a.mjs': CLEAN_JS }, ['live/**']))).join('\n'), /scope is empty/)
    assert.match(runLint(withTools(scratch({ 'live/ok.sh': CLEAN_SH }, ['live/**']))).join('\n'), /scope is empty/)
  })

  it('checks an owned file that is not yet added to git', () => {
    const dir = withTools(scratch({ 'live/a.mjs': CLEAN_JS, 'live/ok.sh': CLEAN_SH }, ['live/**']))
    writeFileSync(join(dir, 'live/new.mjs'), BAD_JS)
    assert.match(runLint(dir).join('\n'), /new\.mjs:1:\d+: Extra semicolon/)
  })
})

describe('the size limit', () => {
  const lines = (count) => 'one()\n'.repeat(count)
  const sheet = (count) => 'a {}\n'.repeat(count)
  const sizes = (files, list, owned = ['live/**', 'docs/ui/**']) => {
    const dir = withTools(scratch({ 'live/ok.mjs': CLEAN_JS, 'live/ok.sh': CLEAN_SH, ...(list && { [SIZE_LIST]: `${JSON.stringify(list)}\n` }), ...files }, owned))
    return runLint(dir).filter((failure) => /lines|entry/.test(failure))
  }

  it('fails a script or style sheet of ours over the limit, and passes one at it', () => {
    assert.equal(LINE_LIMIT, 1000)
    assert.deepEqual(sizes({ 'live/a.mjs': lines(1000), 'docs/ui/a.css': sheet(1000) }), [])
    const out = sizes({ 'live/a.mjs': lines(1001), 'docs/ui/a.css': sheet(1002) })
    assert.deepEqual(out, [
      'docs/ui/a.css: 1002 lines, over the limit of 1000: split it by topic',
      'live/a.mjs: 1001 lines, over the limit of 1000: split it by topic'
    ])
  })

  it('leaves upstream\'s files, vendor/, libs/ and the generated gallery list alone', () => {
    const files = { 'docs/js/class_square.js': lines(1001), 'docs/ui/vendor/w.js': lines(1001), 'docs/js/libs/z.js': lines(1001), 'docs/gallery-puzzles.js': lines(1001) }
    assert.deepEqual(sizes(files, undefined, ['live/**', 'docs/ui/**', 'docs/js/libs/**', 'docs/gallery-puzzles.js']), [])
  })

  it('passes a listed file at its listed size, and fails one that grew or one whose entry it has shrunk under', () => {
    assert.deepEqual(sizes({ 'live/a.mjs': lines(1200) }, { 'live/a.mjs': 1200 }), [])
    assert.deepEqual(sizes({ 'live/a.mjs': lines(1100) }, { 'live/a.mjs': 1200 }), [`${SIZE_LIST}: live/a.mjs has shrunk to 1100 lines: lower its entry from 1200`])
    assert.deepEqual(sizes({ 'live/a.mjs': lines(1201) }, { 'live/a.mjs': 1200 }), [`live/a.mjs: 1201 lines, listed at 1200 in ${SIZE_LIST}: a listed file may only shrink`])
  })

  it('fails an entry no longer needed: a file at or under the limit, or one that is gone', () => {
    assert.deepEqual(sizes({ 'live/a.mjs': lines(1000) }, { 'live/a.mjs': 1200, 'live/gone.mjs': 1500 }), [
      `${SIZE_LIST}: live/a.mjs is no longer over the limit of 1000 lines: remove its entry`,
      `${SIZE_LIST}: live/gone.mjs is no file the limit covers: remove its entry`
    ])
  })
})
