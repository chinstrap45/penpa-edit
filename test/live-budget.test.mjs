// The per-PR live time budget (#974): the largest set a PR's CI runs, an engine-side input change's, sums to at most
// `BUDGET_SECONDS` of `live/file-seconds.json`, and every live file has an entry there, so none counts as nothing.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chooseLiveFiles, engineInputs, FILE_SECONDS_PATH, fuzzInputs, LIVE_GLOB } from '../live/run-live.mjs'

// About 10% over the set's sum (#1014, Chris 2026-12-24); raising it takes Chris's ruling.
const BUDGET_SECONDS = 3630

// What is wrong with `seconds` for `perPr`, a PR's set, among `all` the live files; null when nothing is.
function overBudget (perPr, all, seconds) {
  const missing = all.filter((file) => !Object.hasOwn(seconds, file))
  if (missing.length) return `no entry in live/file-seconds.json for ${missing.join(', ')}: add each file's seconds`
  const sum = perPr.reduce((total, file) => total + seconds[file], 0)
  if (sum <= BUDGET_SECONDS) return null
  return `a PR's live files sum to ${sum} s, over the ${BUDGET_SECONDS} s budget: move a file to NIGHTLY_FILES ` +
    '(live/run-live.mjs), move a check to Node, or raise BUDGET_SECONDS with Chris\'s ruling'
}

describe('the per-PR live time budget', () => {
  it('holds for the set an engine-side input change runs', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const all = globSync(LIVE_GLOB, { cwd: root }).sort()
    // `class_p.js` is an input of the fuzz too, so no file but the nightly tier's is left out; no reach is read for it.
    const { files } = chooseLiveFiles(['docs/js/class_p.js'], all, engineInputs(root, all), fuzzInputs(root, all), new Map())
    assert.ok(files.length > 0, `no live file matches ${LIVE_GLOB}`)
    assert.equal(overBudget(files, all, JSON.parse(readFileSync(FILE_SECONDS_PATH, 'utf8'))), null)
  })

  it('passes at the budget, counting only the PR set', () => {
    assert.equal(overBudget(['a', 'b'], ['a', 'b', 'nightly'], { a: BUDGET_SECONDS - 1, b: 1, nightly: 500 }), null)
  })

  it('fails one second over, saying how to get back under', () => {
    const said = overBudget(['a', 'b'], ['a', 'b'], { a: BUDGET_SECONDS, b: 1 })
    assert.ok(said.includes(`sum to ${BUDGET_SECONDS + 1} s, over the ${BUDGET_SECONDS} s budget`), said)
    assert.match(said, /move a file to NIGHTLY_FILES .*move a check to Node, or raise .* Chris/)
  })

  it('fails on a live file with no entry, one outside the PR set too', () => {
    assert.match(overBudget(['a'], ['a', 'nightly'], { a: 1 }), /no entry in live\/file-seconds\.json for nightly:/)
  })
})
