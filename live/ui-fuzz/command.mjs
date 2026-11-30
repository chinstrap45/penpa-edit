// The UI fuzz's command line: `npm run fuzz:ui -- [--seed <n>] [--minutes <m>] [--puzzle <name>] [--max-steps <n>]
// [--path <printed path>] [--focus <area> ...]`, read, and the verdict lines a run prints (with the replay command a failure
// prints) beside the reader of those lines. Not a check itself.
import { parseArgs } from 'node:util'
import { AREAS } from './actions.mjs'

// A value that is not a number stops the run: NaN would switch a limit off.
function numberOption (values, name, { integer = false } = {}) {
  if (values[name] == null) return undefined
  const n = Number(values[name])
  if (Number.isNaN(n) || n <= 0 || (integer && !Number.isInteger(n))) throw new Error(`--${name} needs a positive ${integer ? 'whole number' : 'number'}, got "${values[name]}"`)
  return n
}

// `args` (the words after `--`) as `runFuzz`'s `{ seed, minutes, puzzle, maxActions, path, focus }`, `maxActions` from
// `--max-steps`, each undefined when not given but `focus`, the areas named (AREAS), none when not given.
export function parseFuzzArgs (args) {
  const options = { seed: { type: 'string' }, minutes: { type: 'string' }, puzzle: { type: 'string' }, 'max-steps': { type: 'string' }, path: { type: 'string' }, focus: { type: 'string', multiple: true } }
  const { values } = parseArgs({ args, options })
  const focus = values.focus ?? []
  const unknown = focus.find((area) => !AREAS.includes(area))
  if (unknown != null) throw new Error(`--focus needs one of ${AREAS.join(', ')}, got "${unknown}"`)
  return { seed: numberOption(values, 'seed', { integer: true }), minutes: numberOption(values, 'minutes'), puzzle: values.puzzle, maxActions: numberOption(values, 'max-steps', { integer: true }), path: values.path, focus }
}

// A path holds digits, `:`, `@` and fast-check's replay letters, and a puzzle name or an area lowercase letters, digits
// and `-`, none of which a shell reads, so none is quoted.
export const replayCommand = ({ seed, puzzle, maxActions, path, focus = [] }) => [
  `npm run fuzz:ui -- --seed ${seed} --puzzle ${puzzle}`, ...(maxActions == null ? [] : [`--max-steps ${maxActions}`]), `--path ${path}`,
  ...focus.map((area) => `--focus ${area}`)
].join(' ')

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// The lines `run.mjs` prints for `result` (`runFuzz`'s), `puzzleCount` puzzles drawn from unless `result` ran one puzzle,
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
