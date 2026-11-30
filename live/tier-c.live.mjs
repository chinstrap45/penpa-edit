// Tier C (`live/tier-c.mjs`): full solves on solve links with an answer check. The answer-aimed fuzz solves every
// puzzle with several seeds of the generator and checks that no page error is raised and that the answer check reads
// unsolved until the last correct entry and solved after it.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'
import { engineDriver } from './replay.mjs'
import { settle } from './settle.mjs'
import { answerRun, generateSolve, RECORDING_SEED, TIER_C_SEEDS } from './tier-c.mjs'
import { boardLoaded, buildPuzzle, TIER_C_PUZZLES } from './tier-c-puzzles.mjs'

const browser = useBrowser()

async function solvedPage (puzzle, steps, options) {
  const opened = await openPenpa(browser(), puzzle.source, options)
  await boardLoaded(opened.page)
  const apply = engineDriver.start(opened.page)
  for (const step of steps) await apply(step)
  return opened
}

function replayHistoryInPage () {
  return pu.maketext_replay().split('&r=')[1]
}

describe('tier C', () => {
  const puzzles = {}
  before(async () => {
    for (const name of TIER_C_PUZZLES) puzzles[name] = await buildPuzzle(browser(), name)
  })

  describe('the answer-aimed fuzz', () => {
    for (const name of TIER_C_PUZZLES) {
      for (const seed of TIER_C_SEEDS) {
        it(`solves ${name} with seed ${seed}, unsolved until the last correct entry and solved after it`, async () => {
          const { failure } = await answerRun(browser(), puzzles[name], generateSolve(puzzles[name], seed))
          assert.equal(failure, null)
        })
      }
    }
  })

  // A Replay link of a puzzle reopened from saved progress (`PenpaProgress.save`, which stores the solve-mode duplicate link)
  // must still hold the whole solve history, not only the board.
  describe('saved progress of a solved puzzle, reloaded', () => {
    let saved, reloaded, solvedAfter
    before(async () => {
      const puzzle = puzzles.starbattle
      const { context, page } = await solvedPage(puzzle, generateSolve(puzzle, RECORDING_SEED), { served: true })
      try {
        saved = await page.evaluate(replayHistoryInPage)
        await page.evaluate(() => PenpaProgress.save())
        await page.reload()
        await page.waitForFunction(() => typeof pu !== 'undefined')
        reloaded = await settle(() => page.evaluate(replayHistoryInPage), saved)
        solvedAfter = await settle(() => page.evaluate(() => pu.sol_flag), 1)
      } finally {
        await context.close()
      }
    })

    it('keeps the solve history: its Replay link holds the same changes', () => {
      assert.ok(saved && !saved.includes('penpaerror'), 'the solve made a history (the premise)')
      assert.equal(reloaded, saved)
    })

    // #83 (the solved flag unset on load) was found on tier D's audit-c14 board; a solved board of tier C's reads
    // solved once loaded.
    it('reads solved', () => {
      assert.equal(solvedAfter, 1)
    })
  })

  it('reads unsolved once a solved sudoku has a conflict', async (t) => {
    const puzzle = puzzles['sudoku-9x9']
    const [cell] = puzzle.answer
    const other = puzzle.answer.find((c) => c.row === cell.row && c.digit !== cell.digit)
    const { x, y } = puzzle.points[cell.num]
    const conflict = [
      { kind: 'pointer', action: 'down', button: 'left', ctrl: false, x, y, num: cell.num },
      { kind: 'pointer', action: 'up', button: null, ctrl: false, x, y, num: cell.num },
      { kind: 'key', call: 'key_number', args: [String(other.digit)] }
    ]
    const { context, page } = await solvedPage(puzzle, [...generateSolve(puzzle, RECORDING_SEED), ...conflict])
    t.after(() => context.close())
    assert.notDeepEqual(await page.evaluate(() => pu.conflict_cells), [], 'the digit makes a conflict (the premise)')
    assert.equal(await page.evaluate(() => pu.sol_flag), 0)
  })
})
