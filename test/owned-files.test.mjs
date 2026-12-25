// `.gitattributes` is the record of what is ours, and the lint's scope: a line dropped from it shrinks the lint in
// silence. Upstream's file list is read from the `upstream/master` ref, which CI's `unit` job fetches (`git fetch
// --depth=1`, ci.yml) and a clone has as a remote.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))
// `.gitattributes` is the record of what is ours: each `<pattern> merge=ours` line is one owned path. A directory (`dir/**`)
// becomes `dir/`, and it is probed by a made-up file name in it. Read from that file, these tests check only that each
// pattern matches what it names; the two below it check the file against sources of their own.
const OWNED_PATHS = readFileSync(join(REPO_ROOT, '.gitattributes'), 'utf8').split('\n')
  .filter((line) => line.endsWith(' merge=ours'))
  .map((line) => line.slice(0, -' merge=ours'.length).replace(/^\//, '').replace(/\*\*$/, ''))

describe("the repo's .gitattributes", () => {
  for (const path of OWNED_PATHS) {
    it(`its line for ${path} marks it merge=ours`, () => {
      const probe = path.endsWith('/') ? `${path}sub/probe.txt` : path
      assert.equal(git(REPO_ROOT, 'check-attr', 'merge', '--', probe), `${probe}: merge: ours`)
    })
  }

  const markedOurs = (files) => execFileSync('git', ['check-attr', '--stdin', 'merge'], { cwd: REPO_ROOT, input: files.join('\n'), encoding: 'utf8' })
    .split('\n').filter((line) => line.endsWith(': merge: ours')).map((line) => line.slice(0, -': merge: ours'.length))

  // A mark on a file upstream ships lints upstream's style (unless NOT_LINTED holds it, as it does class_p.js, general.js and main.js) and keeps our side of a hand merge's clash; these we took over on purpose.
  const TAKEN_OVER = ['docs/identity.js', 'docs/js/class_p.js', 'docs/js/general.js', 'docs/js/main.js', 'docs/js/settings.js']
  it('marks no file upstream/master tracks but the ones we took over, so upstream\'s files stay upstream\'s', () => {
    assert.deepEqual(markedOurs(git(REPO_ROOT, 'ls-tree', '-r', '--name-only', 'upstream/master').split('\n')), TAKEN_OVER)
  })

  // The converse: a tracked file absent from upstream/master is ours, so it needs its line (and the lint reads those lines).
  // `docs/js/io.js` is the one upstream-era file no longer in upstream's tree that stays unmarked.
  const UPSTREAM_ERA = ['docs/js/io.js']
  it('marks every tracked file upstream/master lacks, bar the upstream-era ones', () => {
    const upstream = new Set(git(REPO_ROOT, 'ls-tree', '-r', '--name-only', 'upstream/master').split('\n'))
    const added = git(REPO_ROOT, 'ls-files').split('\n').filter((file) => !upstream.has(file) && !UPSTREAM_ERA.includes(file))
    const owned = new Set(markedOurs(added))
    assert.deepEqual(added.filter((file) => !owned.has(file)), [])
  })

  // Owned files named apart from `.gitattributes` (Chris, 2026-11-24), so a line dropped from it fails here.
  const RULED_OURS = ['.claude/settings.json', '.claude/hooks/command-parser.mjs', '.claude/hooks/deny-npm-ci-symlink.mjs',
    '.claude/hooks/deny-recording-writes.mjs', 'docs/js/puzzlink_import.js', 'test/recordings-approve.test.mjs',
    'test/recordings-hook.test.mjs', 'test/expected-gate.test.mjs', 'test/required-checks.test.mjs', 'test/npm-ci-hook.test.mjs']
  it('marks each file Chris ruled ours', () => {
    assert.deepEqual(markedOurs(RULED_OURS), RULED_OURS)
  })

  it('does not mark a same-named file in another directory, even on a case-insensitive clone', () => {
    const attr = (file) => execFileSync('git', ['-c', 'core.ignorecase=true', 'check-attr', 'merge', '--', file], { cwd: REPO_ROOT, encoding: 'utf8' }).trim()
    for (const file of ['docs/AGENTS.md', 'docs/agents.md', 'docs/GLOSSARY.md']) assert.equal(attr(file), `${file}: merge: unspecified`)
  })
})

// With the key set, a local merge keeps our side of an owned file with no conflict, and the other side's work is lost
// (#117): the driver is only ever passed to one command with `git -c` (AGENTS.md § Upstream).
const assertNoMergeOursDriver = (dir) => {
  const { status, stdout } = spawnSync('git', ['config', '--get', 'merge.ours.driver'], { cwd: dir, encoding: 'utf8' })
  assert.deepEqual({ status, stdout }, { status: 1, stdout: '' }, 'merge.ours.driver is set in git config: unset it')
}

describe('the merge.ours.driver config key', () => {
  it('is unset for this checkout', () => {
    assertNoMergeOursDriver(REPO_ROOT)
  })

  it('fails the check when a repo sets it', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'merge-driver-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    git(dir, 'init', '-q')
    git(dir, 'config', 'merge.ours.driver', 'true')
    assert.throws(() => assertNoMergeOursDriver(dir), /unset it/)
  })
})
