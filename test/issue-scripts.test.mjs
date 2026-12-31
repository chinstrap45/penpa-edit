import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { stubGh } from './stub-gh.mjs'

const FILE_ISSUE_SCRIPT = fileURLToPath(new URL('../.github/scripts/file-issue-once.sh', import.meta.url))

function runFileIssueOnce ({ title, body, commentOnly, ...stub }) {
  const { dir, env, calls } = stubGh(stub)
  const bodyFile = join(dir, 'body.md')
  writeFileSync(bodyFile, body)
  const { status, stderr } = spawnSync('bash', [FILE_ISSUE_SCRIPT, title, bodyFile, ...(commentOnly ? ['--comment-only'] : [])], { env, encoding: 'utf8' })
  return { status, stderr, writes: calls().filter(([, verb]) => verb !== 'list') }
}

const TITLE = 'Nightly seam failed'
const BODY = '`npm test` failed.'
const FILED = `${BODY}\n\n## Blocked by\n\n- None — can start immediately.`

describe('file-issue-once', () => {
  it('files a bug, needs-info issue, ending in a Blocked by section, when none with the title is open', () => {
    const { status, stderr, writes } = runFileIssueOnce({ title: TITLE, body: BODY, listOutput: `7\t${TITLE} again\n` })
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [['issue', 'create', '--repo', 'owner/repo', '--label', 'bug,needs-info', '--title', TITLE, '--body', FILED]])
  })

  it('comments on the open issue with exactly the title instead of filing another', () => {
    const { status, stderr, writes } = runFileIssueOnce({ title: TITLE, body: BODY, listOutput: `7\t${TITLE} again\n42\t${TITLE}\n` })
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [['issue', 'comment', '42', '--repo', 'owner/repo', '--body', BODY]])
  })

  it('files nothing under --comment-only when no issue with the title is open', () => {
    const { status, stderr, writes } = runFileIssueOnce({ title: TITLE, body: BODY, commentOnly: true, listOutput: '' })
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [])
  })

  it('fails and writes nothing when the open issues cannot be listed', () => {
    const { status, writes } = runFileIssueOnce({ title: TITLE, body: BODY, listFails: true })
    assert.notEqual(status, 0)
    assert.deepEqual(writes, [])
  })
})
