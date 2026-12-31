// The soak's margin check over recorded samples, and the nightly's issue through a stub `gh`. The soak itself is run by
// `npm run soak`, never here.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { crossedMargins, judge, MARGINS, sampleLine } from '../live/soak.mjs'
import { stubGh } from './stub-gh.mjs'

const START = { actions: 100, entries: 120, keyMs: 8, saveMs: 4, saveKB: 3, storedKB: 4, heapMB: 10, nodes: 14000, listeners: 2000 }
const sample = (changed = {}) => ({ ...START, actions: 3100, ...changed })
const crossedNames = (samples) => crossedMargins(samples).map((line) => line.split(':')[0])

describe('the soak margin check', () => {
  it('passes a session whose end is no worse than its start', () => {
    assert.deepEqual(crossedMargins([START, sample()]), [])
  })

  for (const metric of Object.keys(MARGINS)) {
    it(`fails when the end's ${metric} is past its margin, and passes just inside it`, () => {
      const limit = START[metric] * MARGINS[metric]
      assert.deepEqual(crossedNames([START, sample({ [metric]: limit * 1.01 })]), [metric])
      assert.deepEqual(crossedNames([START, sample({ [metric]: limit * 0.99 })]), [])
    })
  }

  it('judges the end by its last three samples, so one slow one does not fail it', () => {
    const slow = sample({ keyMs: 800 })
    assert.deepEqual(crossedMargins([START, sample(), sample(), slow]), [])
    assert.deepEqual(crossedNames([START, sample(), slow, slow]), ['keyMs'])
    assert.deepEqual(crossedMargins([START, slow, sample(), sample(), sample()]), [])
  })

  it('passes no judgement on how large the milliseconds are', () => {
    const slow = { ...START, keyMs: 800, saveMs: 400 }
    assert.deepEqual(crossedMargins([slow, { ...slow, actions: 3100 }]), [])
  })

  it('judges neither the history length nor the stored total, which grow with the session', () => {
    assert.deepEqual(crossedMargins([START, sample({ entries: 5000, storedKB: 900 })]), [])
  })

  // The first and the last three samples `npm run soak` printed on 2026-12-25, with the autosave of before #978 and after it.
  const recorded = (...rows) => rows.map(([actions, keyMs, saveMs, saveKB, heapMB, nodes, listeners]) => ({ actions, keyMs, saveMs, saveKB, heapMB, nodes, listeners }))
  const solve = [8481, 1965]
  const edit = [12950, 2858]

  it('fails the recorded runs of the old autosave on save time and save size', () => {
    assert.deepEqual(crossedNames(recorded([100, 16.3, 2, 14.5, 9.8, ...solve], [2100, 21.3, 7.4, 256, 11.1, ...solve], [2600, 17.6, 5.8, 309.9, 11.3, ...solve], [3100, 26.7, 10.6, 367.5, 11.5, ...solve])), ['saveMs', 'saveKB'])
    assert.deepEqual(crossedNames(recorded([100, 16.8, 1.9, 6.3, 10.3, ...edit], [2100, 21.3, 4.2, 108.4, 11.3, ...edit], [2600, 21.3, 5.2, 132.9, 11.2, ...edit], [3100, 21.3, 5.3, 158, 11.3, ...edit])), ['saveMs', 'saveKB'])
  })

  it('passes the recorded runs of the fixed autosave', () => {
    assert.deepEqual(crossedMargins(recorded([100, 14.7, 2.4, 5.8, 9.8, ...solve], [2100, 21.5, 3.5, 13, 11.4, ...solve], [2600, 16.3, 3.1, 15.5, 11.6, ...solve], [3100, 24.5, 3.8, 17.4, 11.5, ...solve])), [])
    assert.deepEqual(crossedMargins(recorded([100, 17.1, 2.1, 2.4, 10.3, ...edit], [2100, 21.4, 9.3, 8.1, 11.4, ...edit], [2600, 20.4, 3.5, 8.6, 11.3, ...edit], [3100, 19, 3.3, 10.2, 11.4, ...edit])), [])
  })

  it('refuses one sample, and a sample with a missing or zero measurement', () => {
    assert.throws(() => crossedMargins([START]), /two samples/)
    assert.throws(() => crossedMargins([START, sample({ saveMs: undefined })]), /saveMs/)
    assert.throws(() => crossedMargins([sample({ saveKB: 0 }), sample()]), /saveKB/)
  })
})

it('a sample line names the page, the action count and every measurement', () => {
  assert.equal(sampleLine('solve', sample({ keyMs: 8.25 })),
    'solve 3100 actions: entries 120, keyMs 8.3, saveMs 4, saveKB 3, storedKB 4, heapMB 10, nodes 14000, listeners 2000')
})

describe('the soak verdict', () => {
  const judged = async (pages) => {
    const printed = []
    const status = await judge(pages, (line) => printed.push(line))
    return { status, printed }
  }
  const healthy = async () => [START, sample()]
  const grown = async () => [START, sample({ saveKB: 300 })]

  it('exits 0 and says it passed when no page crosses a margin', async () => {
    assert.deepEqual(await judged({ solve: healthy, edit: healthy }), { status: 0, printed: ['soak: passed'] })
  })

  it('exits 1 and names the page and measurement that crossed', async () => {
    const { status, printed } = await judged({ solve: healthy, edit: grown })
    assert.equal(status, 1)
    assert.match(printed[0], /^crossed edit saveKB: /)
    assert.equal(printed[1], 'soak: failed')
  })

  it('has printed a page\'s crossings before a later page fails to run', async () => {
    const printed = []
    const broken = async () => { throw new Error('no page') }
    await assert.rejects(judge({ solve: grown, edit: broken }, (line) => printed.push(line)), /no page/)
    assert.match(printed[0], /^crossed solve saveKB: /)
  })
})

it('the nightly runs the soak under a step limit, and reports the job result either way', () => {
  const workflow = readFileSync(new URL('../.github/workflows/soak-nightly.yml', import.meta.url), 'utf8')
  assert.match(workflow, /run: npm run soak .*\n(\s+#.*\n)*\s+timeout-minutes: \d+\n/)
  assert.match(workflow, /if: success\(\) \|\| failure\(\)\n\s+run: bash \.github\/scripts\/soak-issue\.sh .* "\$\{\{ job\.status \}\}"\n/)
})

describe('the soak issue', () => {
  const SCRIPT = fileURLToPath(new URL('../.github/scripts/soak-issue.sh', import.meta.url))
  const RUN_URL = 'https://github.com/owner/repo/actions/runs/7'
  const report = (log, open = {}, result = 'failure') => {
    const { dir, env, calls } = stubGh(open)
    const file = join(dir, 'soak.log')
    if (log !== undefined) writeFileSync(file, log)
    const { status, stderr } = spawnSync('bash', [SCRIPT, file, RUN_URL, result], { env, encoding: 'utf8' })
    return { status, stderr, writes: calls().filter(([, verb]) => verb !== 'list') }
  }

  it('files one issue carrying the log tail and the run', () => {
    const { status, stderr, writes } = report('solve 100 actions: keyMs 8\ncrossed solve keyMs: 8 -> 30\n')
    assert.equal(status, 0, stderr)
    assert.equal(writes.length, 1)
    assert.deepEqual(writes[0].slice(0, 8), ['issue', 'create', '--repo', 'owner/repo', '--label', 'bug,needs-info', '--title', 'Nightly soak failed'])
    assert.match(writes[0].at(-1), /crossed solve keyMs: 8 -> 30/)
    assert.ok(writes[0].at(-1).includes(RUN_URL))
    assert.equal(writes[0].at(-1).match(/^## Blocked by$/gm)?.length, 1)
  })

  it('comments on the open issue', () => {
    const { status, stderr, writes } = report('crossed\n', { listOutput: '12\tNightly soak failed\n' })
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes.map((args) => args.slice(0, 3)), [['issue', 'comment', '12']])
  })

  it('comments on the open issue that the soak is green again', () => {
    const { status, stderr, writes } = report('soak: passed\n', { listOutput: '12\tNightly soak failed\n' }, 'success')
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [['issue', 'comment', '12', '--repo', 'owner/repo', '--body', `The nightly soak is green again.\n\nRun: ${RUN_URL}`]])
  })

  it('files nothing for a green soak with no open issue', () => {
    const { status, stderr, writes } = report('soak: passed\n', {}, 'success')
    assert.equal(status, 0, stderr)
    assert.deepEqual(writes, [])
  })

  it('files when the soak left no log', () => {
    const { status, stderr, writes } = report(undefined)
    assert.equal(status, 0, stderr)
    assert.match(writes[0].at(-1), /never started/)
  })
})
