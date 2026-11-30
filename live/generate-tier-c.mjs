// Writes tier C's recordings (`live/tier-c.mjs`) under `live/recordings/solve/`, each with its expected file from a
// replay. Not a check itself, so `live/**/*.live.mjs` skips it.
//   node live/generate-tier-c.mjs [<puzzle> ...]
//     one generated solve per puzzle named (all of TIER_C_PUZZLES when none is), made with RECORDING_SEED, as
//     `solve/<puzzle>`, of only KEPT_OPEN_CELLS's count of open cells where it names one; the header's `generated`
//     names the puzzle, the seed and any such count.
// The header's `tier` is `C`. A solve that fails its answer run, or a recording whose replay is refused, leaves no
// expected file, any earlier one removed, and fails the command.
import { chromium } from 'playwright'
import { removeExpected, writeRecording } from './recordings.mjs'
import { engineCommit, settleExpected } from './replay.mjs'
import { answerRun, generateSolve, RECORDING_SEED, TIER_C_FOLDER } from './tier-c.mjs'
import { buildPuzzle, KEPT_OPEN_CELLS, TIER_C_PUZZLES } from './tier-c-puzzles.mjs'

async function write (browser, id, recording) {
  await writeRecording(id, recording)
  const { checkpoints, report } = await settleExpected(browser, id, recording, { dropStale: true })
  if (!report) console.log(`${id}: ${recording.steps.length} steps, ${checkpoints.length} checkpoints`)
  return report
}

async function generated (browser, name) {
  const open = KEPT_OPEN_CELLS[name]
  const puzzle = await buildPuzzle(browser, name, { open })
  const id = `${TIER_C_FOLDER}/${name}`
  const steps = generateSolve(puzzle, RECORDING_SEED)
  const { failure, final, gridtype, genre } = await answerRun(browser, puzzle, steps)
  if (failure) {
    await removeExpected(id)
    return failure
  }
  const header = { source: puzzle.source, gridtype, genre, commit: engineCommit(), tier: 'C', generated: { puzzle: name, seed: RECORDING_SEED, ...open && { open } } }
  return write(browser, id, { header, final, steps })
}

const args = process.argv.slice(2)
const browser = await chromium.launch()
const refused = []
try {
  const unknown = args.filter((name) => !TIER_C_PUZZLES.includes(name))
  if (unknown.length) throw new Error(`no tier C puzzle ${unknown.join(', ')}: the puzzles are ${TIER_C_PUZZLES.join(', ')}`)
  for (const name of args.length ? args : TIER_C_PUZZLES) {
    const report = await generated(browser, name)
    if (report) refused.push(report)
  }
} finally {
  await browser.close()
}
if (refused.length) {
  console.log(`\n${refused.length} refused:\n\n${refused.join('\n\n')}`)
  process.exitCode = 1
}
