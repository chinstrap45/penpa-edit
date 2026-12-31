import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { describe, it } from 'node:test'
import { ANSWER_CELL, openSolvePage, setTool, typedDigits, useBrowser, waitForTool, chooseAction, controlButton, allowClipboard, readClipboard } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { DIGIT_CELL, openNumberBoard } from './boards.mjs'

const browser = useBrowser()

// How long a "the clock held" check watches a stopped clock; a held clock cannot be waited for, only watched.
const HOLD_WATCH_MS = 1500

const openSolve = () => openNumberBoard(browser())

const timer = (page) => page.evaluate(() => engine.getTimer())
const clockText = (page) => page.getByRole('timer').textContent()
const button = (page, name) => page.getByRole('button', { name, exact: true })
const cardIsInert = (page, card) => page.getByRole('region', { name: card }).evaluate((node) => node.querySelector('.ui-body').closest('[inert]') !== null)
const solvedDialog = (page) => page.getByRole('dialog', { name: 'Puzzle solved' })
const dialogButton = (page, text) => page.locator('wa-dialog[label="Puzzle solved"] > wa-button[slot="footer"]', { hasText: text })
const swalCount = (page) => page.locator('.swal2-container').count()

const countSolvedDialogs = (page) => page.evaluate(() => {
  window.solvedDialogsShown = 0
  document.addEventListener('wa-show', (e) => {
    if (e.target.matches('wa-dialog') && e.target.getAttribute('label') === 'Puzzle solved') window.solvedDialogsShown++
  })
})
const solvedDialogsShown = (page) => page.evaluate(() => window.solvedDialogsShown)

async function enterAnswer (page) {
  await clickCell(page, ANSWER_CELL)
  await page.keyboard.press('2')
}

async function solve (page) {
  await enterAnswer(page)
  await solvedDialog(page).waitFor()
  await button(page, 'Close').first().click()
  await solvedDialog(page).waitFor({ state: 'hidden' })
  await settleTo(async () => (await timer(page)).paused, true, 'the solve stopped the clock')
  return timer(page)
}

describe('the solved message', () => {
  it('is the desk\'s own dialog, with no SweetAlert2 popup', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await enterAnswer(page)
    await solvedDialog(page).waitFor()
    assert.notEqual((await page.locator('.ui-solved-message').textContent()).trim(), '', 'the dialog says something')
    assert.equal(await swalCount(page), 0, 'no Swal element')
    await button(page, 'Close').first().click()
    await solvedDialog(page).waitFor({ state: 'hidden' })
    assert.equal(await swalCount(page), 0, 'and none after it closes')
  })

  it('shows once: an undo and a redo back into the solved state show nothing more, and the clock stays stopped', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await countSolvedDialogs(page)
    const stopped = await solve(page)
    await button(page, 'Undo').click()
    await settleTo(() => typedDigits(page), [], 'the undo took the answer out')
    await button(page, 'Redo').click()
    await settleTo(() => typedDigits(page), ['2'], 'the redo put it back')
    await sleep(HOLD_WATCH_MS)
    assert.equal(await solvedDialog(page).isVisible(), false, 'no second dialog')
    assert.equal(await solvedDialogsShown(page), 1, 'one dialog in total')
    assert.deepEqual(await timer(page), stopped, 'the clock never moved')
  })

  it('shows the timer as solved once the message is closed', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    assert.doesNotMatch(await clockText(page), /✓/, 'a running clock has no check mark')
    await solve(page)
    assert.match(await clockText(page), /✓/, 'the solved clock has one')
  })
})

describe('the solved dialog', () => {
  it('says the time the solve took and has a Copy replay link that copies the replay link', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await allowClipboard(context)
    await settleTo(async () => (await timer(page)).seconds >= 2, true, 'the clock ran past two seconds', { patient: true })
    await enterAnswer(page)
    await solvedDialog(page).waitFor()
    const { seconds } = await timer(page)
    const shown = (await page.locator('.ui-solved-time').textContent()).trim()
    assert.match(shown, /^Solved in \d+:\d\d$/)
    assert.notEqual(shown, 'Solved in 0:00', 'the solve took time')
    assert.equal(shown, `Solved in ${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`, 'it is the clock\'s time')
    await dialogButton(page, 'Copy replay link').click()
    await settleTo(() => dialogButton(page, 'Copied').count(), 1, 'the button says it copied')
    const link = await readClipboard(page)
    assert.equal(link, await page.evaluate(() => window.boardView.withOrigin(engine.getReplayLink())), 'the replay link is on the clipboard')
  })
})

describe('the engine\'s solved event', () => {
  it('sends the title and message once, and check_solution returns the verdict and calls no Swal', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate(() => {
      window.solvedEvents = []
      engine.on('solved', (detail) => window.solvedEvents.push(detail))
      window.swalCalls = 0
      Swal.fire = () => { window.swalCalls++ }
    })
    await enterAnswer(page)
    await settleTo(() => page.evaluate(() => window.solvedEvents.length), 1, 'the event came')
    const [detail] = await page.evaluate(() => window.solvedEvents)
    assert.deepEqual(Object.keys(detail).sort(), ['message', 'title'])
    assert.notEqual(detail.message, '')
    const verdict = await page.evaluate(() => pu.check_solution())
    assert.deepEqual([verdict.solved, verdict.newly_solved, verdict.message], [true, false, ''], 'a solved board is no new solve')
    assert.equal(await page.evaluate(() => window.swalCalls), 0, 'no Swal call')
    assert.equal(await page.evaluate(() => window.solvedEvents.length), 1, 'once')
  })
})

describe('the clock after a solve', () => {
  it('cannot be paused: Pause is hidden and the engine\'s pause covers nothing', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const stopped = await solve(page)
    await settleTo(() => button(page, 'Pause').isHidden(), true, 'Pause is hidden')
    assert.equal(await page.evaluate(() => { engine.pauseTimer(); return engine.getTimer().covered }), false, 'engine.pauseTimer covers nothing either')
    await sleep(HOLD_WATCH_MS)
    assert.equal(await page.getByRole('region', { name: 'Paused' }).isVisible(), false, 'no cover')
    assert.deepEqual(await timer(page), stopped, 'the clock did not run')
  })

  it('stays stopped through F4, which resumes a stopped clock and so does nothing', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const stopped = await solve(page)
    await page.keyboard.press('F4')
    await page.keyboard.press('F4')
    await sleep(HOLD_WATCH_MS)
    assert.deepEqual(await timer(page), stopped)
    assert.equal(await page.getByRole('region', { name: 'Paused' }).isVisible(), false)
  })

  it('runs again after Restart', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await solve(page)
    await chooseAction(page, 'Restart')
    await button(page, 'Restart puzzle').click()
    await settleTo(async () => (await timer(page)).paused, false, 'the restart started the clock')
    assert.equal(await button(page, 'Pause').isVisible(), true, 'and Pause is back')
    assert.doesNotMatch(await clockText(page), /✓/)
  })
})

describe('a solved puzzle reloaded', () => {
  it('opens with the board visible, the clock stopped at its solve time and no popup', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)
    const stopped = await solve(page)
    assert.equal(await page.evaluate(() => engine.saveProgress()), true, 'the progress is saved')
    await page.reload()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    await sleep(HOLD_WATCH_MS)
    assert.equal(await swalCount(page), 0, 'no Swal element')
    assert.equal(await solvedDialog(page).isVisible(), false, 'no dialog')
    const after = await timer(page)
    assert.equal(after.paused, true, 'the clock is stopped')
    assert.equal(after.covered, false, 'the board is not covered')
    assert.equal(await page.getByRole('region', { name: 'Paused' }).isVisible(), false, 'no pause cover')
    assert.equal(Math.floor(after.seconds), Math.floor(stopped.seconds), 'at its solve time')
    assert.match(await clockText(page), /✓/, 'and looks solved')
    await sleep(HOLD_WATCH_MS)
    assert.deepEqual(await timer(page), after, 'it holds')
  })
})

describe('a solved puzzle that was undone and reloaded', () => {
  it('keeps the clock stopped and shows no dialog when it is solved again', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)
    const stopped = await solve(page)
    await button(page, 'Undo').click()
    await settleTo(() => typedDigits(page), [], 'the undo took the answer out')
    // Penpa+ saves on unload without waiting for the write, so the reload would race it.
    assert.equal(await page.evaluate(() => engine.saveProgress()), true, 'the progress is saved')
    await page.reload()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    await countSolvedDialogs(page)
    const after = await timer(page)
    assert.equal(after.paused, true, 'the clock is stopped')
    assert.equal(Math.floor(after.seconds), Math.floor(stopped.seconds), 'at the first solve time')
    await setTool(page, { mode: 'number', submode: '1' })
    await waitForTool(page, { mode: 'number', submode: '1' })
    await enterAnswer(page)
    await settleTo(() => typedDigits(page), ['2'], 'solved again')
    await sleep(HOLD_WATCH_MS)
    assert.equal(await solvedDialogsShown(page), 0, 'no dialog')
    assert.deepEqual(await timer(page), after, 'the clock held')
  })
})

describe('a solved puzzle that was restarted and reloaded', () => {
  it('runs its clock, and after a digit is in Unsolved puzzles', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await solve(page)
    await chooseAction(page, 'Restart')
    await button(page, 'Restart puzzle').click()
    await settleTo(() => typedDigits(page), [])
    assert.equal(await page.evaluate(() => engine.saveProgress()), true, 'the progress is saved')
    await page.reload()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    await settleTo(async () => (await timer(page)).paused, false, 'the clock runs')
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, DIGIT_CELL)
    await page.keyboard.press('7')
    await settleTo(() => typedDigits(page), ['7'])
    assert.equal(await page.evaluate(() => engine.saveProgress()), true, 'the progress is saved')
    await page.goto(page.url().split('#')[0])
    await page.locator('.ui-unsolved[data-listed]').waitFor({ state: 'attached' })
    assert.equal(await page.locator('.ui-unsolved .ui-puzzle-row').count(), 1)
  })
})

describe('a shared link to a solved board', () => {
  it('opens in a fresh browser with the board uncovered, the clock stopped, no popup and the timer solved', async (t) => {
    const solver = await openSolve()
    t.after(() => solver.context.close())
    await solve(solver.page)
    // The link Penpa+'s Clone button writes: the board as entered, marked `l=solvedup`.
    const link = await solver.page.evaluate(() => { const url = pu.maketext_duplicate(); return url.slice(url.indexOf('#')) + '&l=solvedup' })
    const { context, page } = await openSolvePage(browser(), link)
    t.after(() => context.close())
    await sleep(HOLD_WATCH_MS)
    const after = await timer(page)
    assert.equal(after.paused, true, 'the clock is stopped')
    assert.equal(after.covered, false, 'the board is not covered')
    assert.equal(await swalCount(page), 0, 'no Swal element')
    assert.equal(await solvedDialog(page).isVisible(), false, 'no dialog')
    assert.match(await clockText(page), /✓/, 'the timer looks solved')
    await sleep(HOLD_WATCH_MS)
    assert.deepEqual(await timer(page), after, 'the clock holds')
  })
})

describe('a paused board', () => {
  it('disables Restart, the change of the grid\'s size, the pins, Mode and Recent; the cover\'s Resume button resumes', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await clickCell(page, DIGIT_CELL)
    await button(page, 'Pause').click()
    const cover = page.getByRole('region', { name: 'Paused' })
    await cover.waitFor()
    const isDisabled = (name) => controlButton(page, name).evaluate((node) => node.disabled)
    await settleTo(() => isDisabled('Restart'), true, 'Restart is disabled')
    assert.equal(await isDisabled('Add or remove rows and columns'), true, 'so is a change of the covered grid')
    assert.equal(await isDisabled('Open in Penpa+'), false, 'Penpa+ works')
    for (const card of ['Pinned', 'Mode', 'Recent']) {
      assert.equal(await cardIsInert(page, card), true, `${card} is disabled`)
    }
    await cover.getByRole('button', { name: 'Resume' }).click()
    await cover.waitFor({ state: 'hidden' })
    assert.equal((await timer(page)).paused, false, 'the clock runs')
    assert.equal(await isDisabled('Restart'), false, 'Restart works again')
    assert.equal(await isDisabled('Add or remove rows and columns'), false, 'and the change of the grid')
    assert.equal(await cardIsInert(page, 'Mode'), false, 'and so does Mode')
  })
})

describe('the solved dialog\'s Copy replay link when the clipboard is not allowed', () => {
  it('shows the message and the selected link inside the dialog', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await enterAnswer(page)
    await solvedDialog(page).waitFor()
    await dialogButton(page, 'Copy replay link').click()
    const field = page.getByRole('textbox', { name: 'Link to copy' })
    await field.waitFor()
    assert.match(await page.locator('.ui-solved-copy').textContent(), /^This browser did not let the page copy the replay link\. Copy it from here:/)
    await settleTo(() => field.evaluate((node) => document.activeElement === node && node.selectionEnd === node.value.length && node.value !== ''), true)

    await button(page, 'Close').first().click()
    await chooseAction(page, 'Restart')
    await button(page, 'Restart puzzle').click()
    await settleTo(async () => (await timer(page)).paused, false, 'the restart started the clock')
    await page.getByRole('dialog', { name: 'Restart the puzzle?' }).waitFor({ state: 'hidden' })
    await setTool(page, { mode: 'number', submode: '1' })
    await enterAnswer(page)
    await solvedDialog(page).waitFor()
    assert.equal(await page.locator('.ui-solved-copy').isVisible(), false, 'the old failure is gone on the next solve')
  })
})
