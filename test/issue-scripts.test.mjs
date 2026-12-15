// The two scripts the nightly workflows file their issues with.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { stubGh } from './stub-gh.mjs'

const script = (name) => fileURLToPath(new URL(`../.github/scripts/${name}`, import.meta.url))
const FILE_ISSUE_SCRIPT = script('file-issue-once.sh')
const FAILING_TESTS_SCRIPT = script('failing-tests.sh')

function runFileIssueOnce ({ title, body, ...stub }) {
  const { dir, env, calls } = stubGh(stub)
  const bodyFile = join(dir, 'body.md')
  writeFileSync(bodyFile, body)
  const { status, stderr } = spawnSync('bash', [FILE_ISSUE_SCRIPT, title, bodyFile], { env, encoding: 'utf8' })
  return { status, stderr, writes: calls().filter(([, verb]) => verb !== 'list') }
}

const TITLE = 'Nightly seam failed'
const BODY = '`npm test` failed.'

describe('file-issue-once', () => {
  it('files a bug, needs-info issue when none with the title is open', () => {
    const { status, stderr, writes } = runFileIssueOnce({ title: TITLE, body: BODY, listOutput: `7\t${TITLE} again\n` })
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [['issue', 'create', '--repo', 'owner/repo', '--label', 'bug,needs-info', '--title', TITLE, '--body', BODY]])
  })

  it('comments on the open issue with exactly the title instead of filing another', () => {
    const { status, stderr, writes } = runFileIssueOnce({ title: TITLE, body: BODY, listOutput: `7\t${TITLE} again\n42\t${TITLE}\n` })
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [['issue', 'comment', '42', '--repo', 'owner/repo', '--body', BODY]])
  })

  it('fails and writes nothing when the open issues cannot be listed', () => {
    const { status, writes } = runFileIssueOnce({ title: TITLE, body: BODY, listFails: true })
    assert.notEqual(status, 0)
    assert.deepEqual(writes, [])
  })
})

function failingTests (log) {
  const file = join(mkdtempSync(join(tmpdir(), 'failing-tests-')), 'test.log')
  writeFileSync(file, log)
  return execFileSync('bash', [FAILING_TESTS_SCRIPT, file], { encoding: 'utf8' })
}

describe('the failing-test extractor', () => {
  it('names each failing test of a real node --test run by file, line and title, and not a todo test', () => {
    const dir = mkdtempSync(join(tmpdir(), 'failing-fixture-'))
    writeFileSync(join(dir, 'fixture.test.mjs'), [
      "import assert from 'node:assert/strict'",
      "import { describe, it } from 'node:test'",
      "describe('a suite', () => {",
      "  it('passes', () => {})",
      "  it('breaks here', () => { assert.equal(1, 2) })",
      "  it('owed', { todo: '#9' }, () => { assert.equal(1, 2) })",
      '})',
      "it('breaks at top level', () => { assert.equal(3, 4) })",
      ''
    ].join('\n'))
    // Piped, as in CI, so the runner prints its non-TTY report; without NODE_TEST_CONTEXT, which makes a child runner
    // report to this one instead.
    const { NODE_TEST_CONTEXT, ...env } = process.env
    const run = spawnSync(process.execPath, ['--test', 'fixture.test.mjs'], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(run.status, 1, 'the fixture run should fail')
    assert.equal(failingTests(run.stdout + run.stderr),
      '- `fixture.test.mjs:5:3` breaks here\n- `fixture.test.mjs:8:1` breaks at top level\n')
  })

  it('says it found no failing test rather than printing nothing', () => {
    assert.equal(failingTests('npm error code ERESOLVE\n'), '- No failing test is named in the log; read the run.\n')
  })
})
