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

function runReport (logs, result = 'failure', open = {}, firefox = 'success', webkit = 'success') {
  const { dir, env, calls } = stubGh(open)
  const logDir = join(dir, 'logs')
  mkdirSync(logDir)
  for (const [name, text] of Object.entries(logs)) writeFileSync(join(logDir, name), text)
  const { status, stderr } = spawnSync('bash', [SCRIPT, logDir, RUN_URL, result, firefox, webkit], { env, encoding: 'utf8' })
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
    assert.equal(body.match(/^## Blocked by$/gm)?.length, 1)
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

  it('names a planted failure of the UI driver\'s replay by its recording', () => {
    // The title as `live/ui-replay-part.mjs` writes it, so a title that stops naming its recording fails here.
    const source = readFileSync(new URL('../live/ui-replay-part.mjs', import.meta.url), 'utf8')
    const [, title] = /\bit\(`([^`]*\$\{id\}[^`]*)`/.exec(source)
    const ID = '$' + '{id}'
    const dir = mkdtempSync(join(tmpdir(), 'corpus-fixture-'))
    writeFileSync(join(dir, 'fixture.test.mjs'), [
      "import assert from 'node:assert/strict'",
      "import { describe, it } from 'node:test'",
      "describe('the UI driver on solve.html', () => {",
      `  it(${JSON.stringify(title.replace(ID, 'genre/planted'))}, () => { assert.equal('a difference', null) })`,
      `  it(${JSON.stringify(title.replace(ID, 'genre/agreed'))}, () => {})`,
      '})',
      ''
    ].join('\n'))
    const { NODE_TEST_CONTEXT, ...env } = process.env
    const run = spawnSync(process.execPath, ['--test', 'fixture.test.mjs'], { cwd: dir, env, encoding: 'utf8' })
    const { body } = runReport({ 'live-1.log': run.stdout + run.stderr })
    assert.match(body, /^- `fixture\.test\.mjs:\d+:\d+` replays genre\/planted /m)
    assert.doesNotMatch(body, /genre\/agreed/)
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

  it('names Firefox over the tests that failed there, when the Chromium seam passed', () => {
    const { status, stderr, body } = runReport({ 'firefox-3.log': FAILING_LOG }, 'success', {}, 'failure')
    assert.equal(status, 0, stderr)
    assert.match(body, /^The nightly Firefox run failed on dev\.\n\n## Failing tests in Firefox\n\n- `live\/fuzz\.live\.mjs:12:3` akari seed 3 keeps the invariants\n\nRun: /)
  })

  it('keeps each browser\'s failures under its own heading when both failed', () => {
    const { body } = runReport({ 'live-1.log': FAILING_LOG, 'firefox-1.log': FAILING_LOG.replaceAll('akari', 'kakuro') }, 'failure', {}, 'failure')
    assert.match(body, /## Failing tests\n\n- `[^`]+` akari seed 3 keeps the invariants\n\n## Failing tests in Firefox\n\n- `[^`]+` kakuro seed 3/)
  })

  it('names WebKit over the tests that failed there, when the rest passed', () => {
    const { status, stderr, body } = runReport({ 'webkit.log': FAILING_LOG }, 'success', {}, 'success', 'failure')
    assert.equal(status, 0, stderr)
    assert.match(body, /^The nightly WebKit run failed on dev\.\n\n## Failing tests in WebKit\n\n- `live\/fuzz\.live\.mjs:12:3` akari seed 3 keeps the invariants\n\nRun: /)
  })

  it('names both when Firefox and WebKit failed', () => {
    const { body } = runReport({ 'firefox-1.log': FAILING_LOG, 'webkit.log': FAILING_LOG }, 'success', {}, 'failure', 'failure')
    assert.match(body, /^The nightly Firefox and WebKit runs failed on dev\./)
    assert.match(body, /## Failing tests in Firefox\n[^#]*## Failing tests in WebKit\n/)
  })

  it('does not call a night green while the Firefox run failed', () => {
    const { writes, body } = runReport({}, 'success', { listOutput: '41\tNightly seam failed\n' }, 'failure')
    assert.equal(writes.length, 1)
    assert.doesNotMatch(body, /green again/)
    assert.match(body, /## Failing tests in Firefox\n\n- No part left a log; read the run\.\n/)
  })

  it('files nothing after a green night when no issue is open', () => {
    const { status, stderr, writes } = runReport({}, 'success')
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [])
  })
})

describe('the nightly full round trips', () => {
  const workflow = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8')

  it('is passed by the nightly to the CI it calls', () => {
    assert.match(workflow('nightly.yml'), /uses: \.\/\.github\/workflows\/ci\.yml\n(?: {4}#.*\n)*? {4}with:\n {6}full-replays: true\n/)
  })

  it('runs the report job on a green night too and passes it the seam result and the Firefox result', () => {
    const nightly = workflow('nightly.yml')
    assert.match(nightly, /report:\n {4}needs: \[seam, firefox, webkit\]\n {4}if: success\(\) \|\| failure\(\)\n/)
    assert.match(nightly, /nightly-seam-issue\.sh .*\$GITHUB_RUN_ID" "\$\{\{ needs\.seam\.result \}\}" "\$\{\{ needs\.firefox\.result \}\}" "\$\{\{ needs\.webkit\.result \}\}"\n/)
  })

  it('runs the phone files in WebKit in the nightly only, logging under the name the report tells apart', () => {
    const nightly = workflow('nightly.yml')
    assert.match(nightly, /\n {2}webkit:\n(?:.*\n)*? {10}browser: webkit\n(?:.*\n)*? {10}PENPA_BROWSER: webkit\n(?:.*\n)*?.*tee "\$RUNNER_TEMP\/logs\/webkit\.log"/)
    assert.doesNotMatch(workflow('ci.yml'), /webkit/i)
  })

  it('runs the live files in Firefox in the nightly only, logging under a name the report tells apart', () => {
    const nightly = workflow('nightly.yml')
    assert.match(nightly, /\n {2}firefox:\n(?:.*\n)*? {10}browser: firefox\n(?:.*\n)*? {10}PENPA_BROWSER: firefox\n(?:.*\n)*?.*tee "\$RUNNER_TEMP\/logs\/firefox-\$\{\{ matrix\.part \}\}\.log"/)
    assert.doesNotMatch(workflow('ci.yml'), /firefox/i)
  })

  it('is an input of CI that defaults to off and reaches the live job as REPLAY_FULL_ROUND_TRIPS', () => {
    const ci = workflow('ci.yml')
    assert.match(ci, /workflow_call:\n {4}inputs:\n(?: {6}#.*\n)* {6}full-replays:\n(?: {8}.*\n)*? {8}default: false\n/)
    assert.match(ci, /REPLAY_FULL_ROUND_TRIPS: \$\{\{ inputs\.full-replays && '1' \|\| '' \}\}/)
  })

  it('has the nightly, and no PR, replay every recording on the UI driver', () => {
    assert.match(workflow('ci.yml'), /REPLAY_UI_CORPUS: \$\{\{ inputs\.full-replays && 'all' \|\| '' \}\}/)
  })
})
