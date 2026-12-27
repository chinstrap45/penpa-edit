// Without the cap node runs one file per core, and a Chromium per live file hangs the shared box.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LIVE_CONCURRENCY, nodeTestArgs } from '../live/run-live.mjs'

const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const caps = (words) => words.filter((w) => w.startsWith('--test-concurrency'))

test('npm test caps concurrency at 4, once, before the file glob', () => {
  const words = scripts.test.split(/\s+/)
  assert.deepEqual(caps(words), ['--test-concurrency=4'], 'exactly one cap, set to 4')
  // node reads a flag after the first file argument as a file argument, not a flag
  const glob = words.findIndex((w) => w.startsWith('"'))
  assert.ok(glob > words.indexOf(caps(words)[0]), 'the cap comes before the quoted file glob')
})

for (const name of ['test:live', 'test:live:changed']) {
  test(`npm run ${name} runs the live files through live/run-live.mjs, which caps concurrency, once`, () => {
    assert.match(scripts[name], /^node live\/run-live\.mjs\b/)
    const args = nodeTestArgs(['a.live.mjs'])
    assert.deepEqual(caps(args), [`--test-concurrency=${LIVE_CONCURRENCY}`])
    assert.ok(args.indexOf('a.live.mjs') > args.indexOf(caps(args)[0]), 'the cap comes before the files')
  })
}

// CI's runners have 4 cores: GitHub sets CI, and the live files keep 4 there while the shared box runs more.
const concurrencyWith = (env) => spawnSync(process.execPath, ['--input-type=module', '-e',
  "import { LIVE_CONCURRENCY } from './live/run-live.mjs'; console.log(LIVE_CONCURRENCY)"],
{ cwd: fileURLToPath(new URL('..', import.meta.url)), env, encoding: 'utf8' }).stdout.trim()

test('the live files run 4 at once where CI is set, and more on the shared box', () => {
  const { CI, ...local } = process.env
  assert.equal(concurrencyWith({ ...local, CI: 'true' }), '4')
  assert.ok(Number(concurrencyWith(local)) > 4)
})

// A full solve's comparison takes tens of seconds on a loaded runner, so the run that replays every recording gives each test longer.
test('a run of every recording on the UI driver gives each test 180 s, and any other run 60 s', () => {
  const timeout = (env) => nodeTestArgs(['a.live.mjs'], env).filter((w) => w.startsWith('--test-timeout'))
  assert.deepEqual(timeout({ REPLAY_UI_CORPUS: 'all' }), ['--test-timeout=180000'])
  assert.deepEqual(timeout({ REPLAY_UI_CORPUS: '' }), ['--test-timeout=60000'])
})
