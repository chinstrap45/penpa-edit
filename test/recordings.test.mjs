// `live/recordings.mjs`: reading and writing recordings with no browser library, and the helpers the replay, the
// fuzz and the expected-file gate share. The import chains of the gate, the fuzz nightly's did-not-run filer and the site builder are walked for packages.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  EXPECTED_SUFFIX, RECORDINGS_DIR, STEPS_SUFFIX, changedExpectedFiles, diffLine, entries, expectedFile, isSetterRecording, readExpected, recordingText, withoutDuplicateDrops, withoutEditLinkDrops, writeExpected, writeRecording
} from '../live/recordings.mjs'

// What `source` imports or re-exports, statically or not: an `import`/`export ... from` over any number of lines, a bare
// `import '...'` and an `import('...')`.
const importsOf = (source) => [...source.matchAll(
  /^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm
)].map((m) => m[1] ?? m[2] ?? m[3])

// Every module and package `file` imports, followed through the relative imports.
function importChain (file, seen = new Set()) {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
    if (specifier.startsWith('.')) importChain(resolve(dirname(file), specifier), seen)
    else seen.add(specifier)
  }
  return seen
}

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

describe('the expected-file gate', () => {
  it('imports no Playwright, nor any module that does', () => {
    const chain = [...importChain(here('../.github/scripts/expected-gate.mjs'))]
    assert.ok(chain.includes(here('../live/expected-diff.mjs')) && chain.includes(here('../live/recordings.mjs')), 'the walk reaches the gate\'s own modules')
    assert.deepEqual(chain.filter((m) => /playwright/.test(m) || /\/(replay|page)\.mjs$/.test(m)), [])
  })

  it('is walked through every form of import', () => {
    const source = [
      "import { a } from './one.mjs'",
      'import {\n  b,\n  c\n} from "./two.mjs"',
      "export { d } from './three.mjs'",
      "export * from './four.mjs'",
      "import './five.mjs'",
      "const six = await import('./six.mjs')",
      "import { chromium } from 'playwright'",
      "// a line that says it comes from 'nowhere.mjs'",
      "const seven = 'from'"
    ].join('\n')
    assert.deepEqual(importsOf(source), ['./one.mjs', './two.mjs', './three.mjs', './four.mjs', './five.mjs', './six.mjs', 'playwright'])
  })
})

describe('the scripts a workflow runs with no `npm ci`', () => {
  it('load no package: the fuzz nightly\'s did-not-run filer and the site builder', () => {
    for (const script of ['../live/ui-fuzz/nightly.mjs', '../live/build-site.mjs']) {
      const chain = [...importChain(here(script))]
      assert.ok(chain.length > 1, `${script} imports something`)
      assert.deepEqual(chain.filter((m) => !m.startsWith('/') && !m.startsWith('node:')), [], script)
    }
  })
})

describe('withoutDuplicateDrops', () => {
  it('leaves out the selection and the redo stacks\' lengths, as a duplicate link drops them', () => {
    const state = 'pu_a.command_redo.length = 3\npu_a_col.command_redo.length = 1\nselection = [1,2]\nsurface.4 = 1\n'
    assert.equal(withoutDuplicateDrops(state), 'surface.4 = 1\n')
  })
})

describe('withoutEditLinkDrops', () => {
  it('leaves out the selection and both layers\' undo, redo and replay, as an edit link drops them, and keeps their marks', () => {
    const state = 'pu_q.command_undo.length = 3\npu_a_col.command_redo.length = 1\npu_a.command_replay = []\n' +
      'pu_a_col.command_replay.0 = [1]\nselection = [1,2]\npu_q.number.4 = [1]\ncenterlist = [4]\n'
    assert.equal(withoutEditLinkDrops(state), 'pu_q.number.4 = [1]\ncenterlist = [4]\n')
  })
})

describe('diffLine', () => {
  it('reads `key: want → got`, a missing side as absent', () => {
    assert.equal(diffLine('a', entries('a = 1\n'), entries('a = 2\n')), 'a: 1 → 2')
    assert.equal(diffLine('b', entries('a = 1\n'), entries('b = 2\n')), 'b: absent → 2')
  })
})

describe('writing recordings', () => {
  it('writeRecording and writeExpected put a recording and its expected file where readExpected reads them', async () => {
    const dir = pathToFileURL(mkdtempSync(resolve(tmpdir(), 'rec-')) + '/')
    try {
      const recording = { header: { source: '?a' }, final: { x: 1 }, steps: [{ kind: 'undo' }] }
      await writeRecording('fam/name', recording, dir)
      assert.equal(readFileSync(new URL('fam/name.steps.json', dir), 'utf8'), recordingText(recording))
      await writeExpected('fam/name', [{ step: 0, state: 'a = 1\n' }], dir)
      assert.deepEqual(await readExpected('fam/name', dir), [{ step: 0, state: 'a = 1\n' }])
      assert.deepEqual(expectedFile([{ step: 0, state: 'a = 1\n' }]), { checkpoints: [{ step: 0, state: ['a = 1'] }] })
    } finally { rmSync(dir, { recursive: true }) }
  })
})

describe('changedExpectedFiles', () => {
  // A scratch repo with recordings `genre/box` and `genre/gone`, each with a steps and an expected file, then a commit
  // that modifies box's, deletes gone's, adds new's, and changes things that are no expected file.
  function changedRepo () {
    const root = mkdtempSync(resolve(tmpdir(), 'changed-'))
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, encoding: 'utf8' })
    const write = (path, text) => {
      mkdirSync(dirname(resolve(root, path)), { recursive: true })
      writeFileSync(resolve(root, path), text)
    }
    const at = (id, suffix) => `${RECORDINGS_DIR}${id}${suffix}`
    git('init', '-q', '-b', 'dev')
    for (const id of ['genre/box', 'genre/gone']) {
      write(at(id, STEPS_SUFFIX), '{}')
      write(at(id, EXPECTED_SUFFIX), '1')
    }
    git('add', '.')
    git('commit', '-q', '-m', 'base')
    write(at('genre/box', EXPECTED_SUFFIX), '2')
    write(at('genre/box', STEPS_SUFFIX), '{"changed":1}')
    write(at('genre/new', EXPECTED_SUFFIX), '1')
    write(`elsewhere/genre/other${EXPECTED_SUFFIX}`, '1')
    git('rm', '-q', at('genre/gone', EXPECTED_SUFFIX))
    git('add', '-A')
    git('commit', '-q', '-m', 'head')
    return root
  }

  it('lists each changed expected file by id and status, and no other changed file', () => {
    const root = changedRepo()
    try {
      const got = changedExpectedFiles('HEAD~1', 'HEAD', root).sort((a, b) => a.id.localeCompare(b.id))
      assert.deepEqual(got, [
        { id: 'genre/box', path: `${RECORDINGS_DIR}genre/box${EXPECTED_SUFFIX}`, status: 'modified' },
        { id: 'genre/gone', path: `${RECORDINGS_DIR}genre/gone${EXPECTED_SUFFIX}`, status: 'deleted' },
        { id: 'genre/new', path: `${RECORDINGS_DIR}genre/new${EXPECTED_SUFFIX}`, status: 'added' }
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reads the repository from the root, whatever directory it runs in', () => {
    const root = changedRepo()
    try {
      const sub = resolve(root, RECORDINGS_DIR, 'genre')
      assert.equal(changedExpectedFiles('HEAD~1', 'HEAD', sub).length, 3)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// The directory is spelled once, in `live/recordings.mjs`; every other file takes it from there, so moving it is one
// edit, and the two checks of expected files cannot be left reading the old place. Documents, the vendored bundle and
// the recordings themselves are not code; a comment may name the directory.
describe('the recordings directory', () => {
  it('is spelled by no code file but the recordings module', () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: here('..'), encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean)
    const files = tracked.filter((f) => /\.(mjs|js|sh|yml|json)$/.test(f) && !/^(docs|research|node_modules)\//.test(f) && !f.startsWith(RECORDINGS_DIR) &&
      !['live/recordings.mjs', 'test/recordings.test.mjs', 'package-lock.json'].includes(f))
    const code = (text) => text.split('\n').filter((line) => !/^\s*(\/\/|#|\*)/.test(line)).join('\n')
    assert.ok(files.length > 50, 'the walk reaches the repository\'s code')
    // From the root (`live/recordings/`) or from beside it (`./recordings/`, `'recordings/`).
    const leaf = RECORDINGS_DIR.slice(RECORDINGS_DIR.lastIndexOf('/', RECORDINGS_DIR.length - 2) + 1)
    const spells = (text) => text.includes(RECORDINGS_DIR) || new RegExp(`(['"\`]|\\./)${leaf}`).test(text)
    assert.deepEqual(files.filter((f) => spells(code(readFileSync(here(`../${f}`), 'utf8')))), [])
  })
})

describe('a setter\'s recording', () => {
  const recording = (source) => ({ header: { source } })

  it('is one that starts from an edit link, in either form or with no `m`', () => {
    for (const source of ['#m=edit&p=abc', '?m=edit&p=abc', '#p=abc']) {
      assert.equal(isSetterRecording(recording(source)), true, source)
    }
  })

  it('is not one that starts from a solve link or a solve\'s Clone', () => {
    for (const source of ['#m=solve&p=abc', '?m=solve&p=abc', '#m=edit&p=abc&l=solvedup']) {
      assert.equal(isSetterRecording(recording(source)), false, source)
    }
  })
})
