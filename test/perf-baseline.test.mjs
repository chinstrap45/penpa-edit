// `perf-baseline.json` is read by the `performance` audit's shipped-runtime lens, which runs its `script` from the repo root
// and parses all of stdout as JSON. These checks read the file's shape; none times anything.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { median, METRICS, summarize } from '../live/time-solve.mjs'

const baseline = JSON.parse(readFileSync(new URL('../perf-baseline.json', import.meta.url), 'utf8'))
const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('the baseline names exactly the metrics the script declares, each a positive number of seconds', () => {
  assert.deepEqual(Object.keys(baseline.metrics).sort(), [...METRICS].sort())
  for (const [name, seconds] of Object.entries(baseline.metrics)) {
    assert.equal(typeof seconds, 'number', `${name} is a number`)
    assert.ok(seconds > 0, `${name} is above 0, got ${seconds}`)
  }
})

test('the baseline script is the npm alias\'s command, run directly so stdout holds the JSON alone', () => {
  assert.equal(baseline.script, scripts['time:solve'])
  assert.match(baseline.script, /^node live\//)
})

test('median takes the middle run, and the mean of the middle two for an even count, ordering numbers by value', () => {
  assert.equal(median([5, 1, 3]), 3)
  assert.equal(median([4, 1, 3, 2]), 2.5)
  assert.equal(median([10, 9, 1]), 9)
})

test('summarize prints exactly the declared metrics, and refuses a run whose step is missing or not a time', () => {
  const run = Object.fromEntries(METRICS.map((name) => [name, 0.5]))
  assert.deepEqual(Object.keys(summarize([run, run, run])), METRICS)
  const renamed = { ...run, type_digits: run.type_digit }
  delete renamed.type_digit
  assert.throws(() => summarize([run, renamed, run]), /type_digit/)
  assert.throws(() => summarize([run, { ...run, tab_step: NaN }, run]), /tab_step/)
})
