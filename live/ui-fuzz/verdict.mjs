// The verdict lines a UI fuzz run prints (with the replay command a failure prints) beside the reader of those lines. It
// imports no package: `nightly.mjs --did-not-run` runs after a failed `npm ci`, and `test/ui-fuzz-nightly.test.mjs` walks
// this chain for one. Not a check itself.

// A path holds digits, `:`, `@` and fast-check's replay letters, and a puzzle name or an area lowercase letters, digits
// and `-`, none of which a shell reads, so none is quoted.
export const replayCommand = ({ seed, puzzle, maxActions, path, focus = [] }) => [
  `npm run fuzz:ui -- --seed ${seed} --puzzle ${puzzle}`, ...(maxActions == null ? [] : [`--max-steps ${maxActions}`]), `--path ${path}`,
  ...focus.map((area) => `--focus ${area}`)
].join(' ')

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// The verdict lines for `result` (`runFuzz`'s), `puzzleCount` puzzles drawn from unless `result` ran one puzzle,
// after `seconds`: `parseVerdict` reads them back.
export function verdictLines (result, { puzzle, puzzleCount, seconds }) {
  if (!result.failed) return [`fuzz:ui passed: ${plural(result.runs, 'action list')} over ${puzzle == null ? `${puzzleCount} puzzles` : `the ${puzzle} puzzle`} in ${seconds} s (seed ${result.seed})`]
  return [
    `fuzz:ui FAILED on the ${result.puzzle} puzzle (seed ${result.seed}) after ${seconds} s, shrunk from ${plural(result.huntActions, 'step')}`,
    `error: ${result.error}`,
    `${plural(result.actions.length, 'step')}:`,
    ...result.actions.map((action, i) => `  ${i + 1}. ${action}`),
    `replay: ${replayCommand(result)}`
  ]
}

export const noVerdictLine = (message) => `fuzz:ui gave no verdict: ${message}`

// What `verdictLines` printed in `output`: a failure's parts, `{ passed: true }`, or null for no verdict. A pass that ran no
// action list (the time limit fired before the first) is no verdict.
export function parseVerdict (output) {
  const passed = /^fuzz:ui passed: (\d+) action lists?/m.exec(output)
  if (passed) return Number(passed[1]) > 0 ? { passed: true } : null
  const head = /^fuzz:ui FAILED on the (.+) puzzle \(seed (\d+)\)/m.exec(output)
  const error = /^error: (.*(?:\n(?!\d+ steps?:$).*)*)$/m.exec(output)?.[1]
  const replay = /^replay: (.*)$/m.exec(output)?.[1]
  if (!head || error == null || !replay) return null
  const actions = /^\d+ steps?:\n((?: {2}\d+\. .*\n?)*)/m.exec(output)?.[1].trimEnd().split('\n').map((l) => l.replace(/^ {2}\d+\. /, '')) ?? []
  return { failed: true, puzzle: head[1], seed: Number(head[2]), error: error.trim(), actions, replay }
}
