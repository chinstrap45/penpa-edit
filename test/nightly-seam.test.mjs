// The nightly full seam's report (`.github/workflows/nightly.yml`): a planted failing test in a part's log files one
// issue naming it, and a green night comments on the open issue only, through a stub `gh`. The workflow's run on GitHub is proven only by a scheduled run.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { stubGh } from './stub-gh.mjs'

const SCRIPT = fileURLToPath(new URL('../.github/scripts/nightly-seam-issue.sh', import.meta.url))
const RUN_URL = 'https://github.com/owner/repo/actions/runs/7'
const FAILING_LOG = [
  '✔ the desk (114364ms)',
  '✖ failing tests:',
  '',
  'test at live/fuzz.live.mjs:12:3',
  '✖ akari seed 3 keeps the invariants (60001.5ms)',
  ''
].join('\n')

function runReport (logs, result = 'failure', open = {}) {
  const { dir, env, calls } = stubGh(open)
  const logDir = join(dir, 'logs')
  mkdirSync(logDir)
  for (const [name, text] of Object.entries(logs)) writeFileSync(join(logDir, name), text)
  const { status, stderr } = spawnSync('bash', [SCRIPT, logDir, RUN_URL, result], { env, encoding: 'utf8' })
  const writes = calls().filter(([, verb]) => verb !== 'list')
  // The body of a filed issue: the last argument of `gh issue create`.
  return { status, stderr, writes, body: writes[0]?.at(-1) }
}

describe('the nightly seam issue', () => {
  it('files one issue naming the planted failing test and the run', () => {
    const { status, stderr, writes, body } = runReport({ 'live-1.log': '✔ the engine driver (1ms)\n', 'live-2.log': FAILING_LOG })
    assert.equal(status, 0, stderr)
    assert.equal(writes.length, 1)
    const [args] = writes
    assert.deepEqual(args.slice(0, 8), ['issue', 'create', '--repo', 'owner/repo', '--label', 'bug,needs-info', '--title', 'Nightly seam failed'])
    assert.match(body, /- `live\/fuzz\.live\.mjs:12:3` akari seed 3 keeps the invariants\n/)
    assert.match(body, new RegExp(`Run: ${RUN_URL}`))
  })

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
    const { body } = runReport({ 'live-1.log': run.stdout + run.stderr })
    assert.match(body, /## Failing tests\n\n- `fixture\.test\.mjs:5:3` breaks here\n- `fixture\.test\.mjs:8:1` breaks at top level\n\nRun: /)
  })

  it('says it found no failing test rather than naming nothing', () => {
    const { body } = runReport({ 'live-1.log': 'npm error code ERESOLVE\n' })
    assert.match(body, /## Failing tests\n\n- No failing test is named in the log; read the run\.\n/)
  })

  it('still files the issue, saying so, when no part left a log', () => {
    const { status, stderr, body } = runReport({})
    assert.equal(status, 0, stderr)
    assert.match(body, /No part left a log; read the run\./)
  })

  it('comments the green note on the open issue after a green night', () => {
    const { status, stderr, writes } = runReport({}, 'success', { listOutput: '41\tNightly seam failed\n' })
    assert.equal(status, 0, stderr)
    assert.equal(writes.length, 1)
    assert.deepEqual(writes[0].slice(0, 5), ['issue', 'comment', '41', '--repo', 'owner/repo'])
    assert.match(writes[0][6], /green again/)
  })

  it('files nothing after a green night when no issue is open', () => {
    const { status, stderr, writes } = runReport({}, 'success')
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [])
  })
})

// The full mode of the engine replay (`FULL_ROUND_TRIPS_ENV` in `live/replay.mjs`): the nightly's call of CI turns it on
// and no other run of CI does.
describe('the nightly full round trips', () => {
  const workflow = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8')

  it('is passed by the nightly to the CI it calls', () => {
    assert.match(workflow('nightly.yml'), /uses: \.\/\.github\/workflows\/ci\.yml\n(?: {4}#.*\n)*? {4}with:\n {6}full-round-trips: true\n/)
  })

  it('runs the report job on a green night too and passes it the seam result', () => {
    const nightly = workflow('nightly.yml')
    assert.match(nightly, /report:\n {4}needs: seam\n {4}if: success\(\) \|\| failure\(\)\n/)
    assert.match(nightly, /nightly-seam-issue\.sh .*\$GITHUB_RUN_ID" "\$\{\{ needs\.seam\.result \}\}"\n/)
  })

  it('is an input of CI that defaults to off and reaches the live job as REPLAY_FULL_ROUND_TRIPS', () => {
    const ci = workflow('ci.yml')
    assert.match(ci, /workflow_call:\n {4}inputs:\n(?: {6}#.*\n)* {6}full-round-trips:\n(?: {8}.*\n)*? {8}default: false\n/)
    assert.match(ci, /REPLAY_FULL_ROUND_TRIPS: \$\{\{ inputs\.full-round-trips && '1' \|\| '' \}\}/)
  })
})
