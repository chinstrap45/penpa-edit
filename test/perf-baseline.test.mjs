// `perf-baseline.json` is read by the `performance` audit's shipped-runtime lens, which runs its `script` from the repo root
// and parses all of stdout as JSON. These checks read the file's shape; none times anything.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { median, METRICS } from '../live/time-solve.mjs'

const baseline = JSON.parse(readFileSync(new URL('../perf-baseline.json', import.meta.url), 'utf8'))
const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('the baseline names exactly the metrics the script declares, each a positive number of seconds', () => {
  assert.deepEqual(Object.keys(baseline.metrics).sort(), [...METRICS].sort())
  for (const [name, seconds] of Object.entries(baseline.metrics)) {
    assert.equal(typeof seconds, 'number', `${name} is a number`)
    assert.ok(seconds > 0, `${name} is above 0, got ${seconds}`)
  }
})

test('the baseline script is a direct command that leaves stdout to the script: no bare npm run', () => {
  assert.equal(baseline.script, 'node live/time-solve.mjs')
})

test('the npm alias runs the same script without npm\'s header lines', () => {
  assert.equal(scripts['time:solve'], 'node live/time-solve.mjs')
})

test('median takes the middle run, and the mean of the middle two for an even count', () => {
  assert.equal(median([5, 1, 3]), 3)
  assert.equal(median([4, 1, 3, 2]), 2.5)
})
