import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { ANSWER_CELL, makeNumberSolveLink, openPenpa, openSolvePage, SAME_ROW_CELL, typeDigitInPage, useBrowser, withPage } from './page.mjs'
import { duplicateLinkInPage } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'

const browser = useBrowser()

function authorOrAnswerInPage () {
  const cell = pu.centerlist[5]
  pu.pu_a.surface[cell] = 1
  document.getElementById('sol_or_surface').checked = true
  document.getElementById('sol_or_square').checked = true
  const url = pu.maketext_solve_solution()
  return { query: url.slice(url.indexOf('#')), cell, answer: pu.make_solution() }
}

describe('an OR answer check with an empty category', () => {
  let author
  before(async () => {
    author = await withPage(browser(), '', (page) => page.evaluate(authorOrAnswerInPage))
  })

  it('is made with one empty category (the premise of the other tests)', () => {
    assert.deepEqual(author.answer, [[String(author.cell)], []])
  })

  it('leaves the empty grid unsolved', async (t) => {
    const { context, page } = await openPenpa(browser(), author.query)
    t.after(() => context.close())
    // Waits for 1 (solved); a fixed page stays 0 until `settle` gives up on it.
    const solved = await settle(() => page.evaluate(() => pu.sol_flag), 1)
    assert.equal(solved, 0)
    assert.equal(await page.evaluate(() => sw_timer.isPaused()), false, 'timer still running')
  })

  it('solves once the cell is shaded', async (t) => {
    const { context, page } = await openSolvePage(browser(), author.query)
    t.after(() => context.close())
    await page.evaluate(() => { window.solvedEvents = 0; engine.on('solved', () => window.solvedEvents++) })
    await page.evaluate((cell) => { pu.pu_a.surface[cell] = 1; pu.redraw() }, author.cell)
    await settleTo(() => page.evaluate(() => pu.sol_flag), 1)
    await settleTo(() => page.evaluate(() => window.solvedEvents), 1, 'the solve is announced once')
  })
})

describe('the solved flag of a number answer check', () => {
  let query
  before(async () => { query = await makeNumberSolveLink(browser()) })

  // A solve link carries no genre tags, so the page is tagged here for its conflict check to run.
  it('clears when a move puts a conflict on a solved board', async (t) => {
    const { context, page } = await openPenpa(browser(), query)
    t.after(() => context.close())
    await page.evaluate(() => { pu.user_tags = ['classic'] })
    await page.evaluate(typeDigitInPage, { index: ANSWER_CELL, digit: '2' })
    await settleTo(() => page.evaluate(() => pu.sol_flag), 1, 'the board is solved (the premise)')
    // The given 1 shares row 0 with this cell.
    await page.evaluate(typeDigitInPage, { index: SAME_ROW_CELL, digit: '1' })
    assert.notEqual(await page.evaluate(() => pu.conflict_cells.length), 0, 'the move makes a conflict (the premise)')
    assert.equal(await page.evaluate(() => pu.sol_flag), 0)
  })

  it('is set when a solved board is loaded, with no input', async (t) => {
    const source = await openPenpa(browser(), query)
    t.after(() => source.context.close())
    await source.page.evaluate(typeDigitInPage, { index: ANSWER_CELL, digit: '2' })
    await settleTo(() => source.page.evaluate(() => pu.sol_flag), 1, 'the board is solved (the premise)')
    const link = await source.page.evaluate(duplicateLinkInPage)
    const copy = await openPenpa(browser(), link.slice(link.indexOf('#')))
    t.after(() => copy.context.close())
    await settleTo(() => copy.page.evaluate(() => pu.sol_flag), 1)
  })
})
