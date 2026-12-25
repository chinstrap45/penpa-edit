// The top bar of `solve.html`: undo, redo, trial mode, Restart, Pause, the timer, and the theme it applies.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { describe, it } from 'node:test'
import { addContrastHelpers, afterChange, AKARI_SOLVE, animationsDone, ANSWER_CELL, barButton, cellSize, DIGIT_CELL, makeNumberSolveLink, openNumberBoard, openPenpa, openSolvePage, PENPA_ORIGIN, pretendHidden, SAME_ROW_CELL, setPageHidden, setTheme, typedDigits, UPSTREAM_PAGE, useBrowser, waitForDesk, WCAG_AA_TEXT, WCAG_GRAPHIC } from './page.mjs'
import { canonicalState, readEngineState } from './canonical-state.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'
import { BAR_PADDING_PX, outside, overlapping, readBarInPage, steady, TEXT_SCALE_MAX, tryTwice } from './desk-layout.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }

// How long a "the timer held" check watches a paused timer; a held clock cannot be waited for, only watched.
const HOLD_WATCH_MS = 1500

const openSolve = (options) => openNumberBoard(browser(), options)

const canUndo = (page) => page.evaluate(() => engine.getState().canUndo)
const canRedo = (page) => page.evaluate(() => engine.getState().canRedo)
const timer = (page) => page.evaluate(() => engine.getTimer())

const button = (page, name) => page.getByRole('button', { name, exact: true })
const timerText = (page) => page.getByRole('timer').textContent()
const boardCard = (page) => page.getByRole('region', { name: 'Board' })
// The drawn board alone, not the card's title bar, whose buttons show the pointer's hover. Without animations, so a
// dialog still closing over the board is not in the picture.
const boardPicture = (page) => boardCard(page).locator('canvas:visible').screenshot({ animations: 'disabled' })

async function assertDisabled (page, name, expected, message) {
  await settleTo(() => button(page, name).isDisabled(), expected, message)
}

async function enterDigit (page, digit = '1', cell = DIGIT_CELL) {
  const before = await typedDigits(page)
  await clickCell(page, cell)
  await page.keyboard.press(digit)
  const expected = [...before, digit]
  await settleTo(() => typedDigits(page), expected, 'the digit is on the board')
}

const paused = (page) => page.getByRole('region', { name: 'Paused' })
const coverWidth = (page) => page.evaluate(() => document.getElementById('pause_canvas').style.width)

// Waits on the cell size, which only the fit changes: the Board card is wider a frame before it.
async function resizeAndRefit (page) {
  const before = await cellSize(page)
  await page.setViewportSize({ width: 1700, height: 1000 })
  await settleTo(async () => (await cellSize(page)) !== before, true, 'the desk fitted the board to the new size')
}

// A solve page whose tab is hidden from before its first script: `document.hidden` is true and no visibilitychange has fired.
const openHiddenSolve = () => openSolve({ setup: (context) => context.addInitScript(pretendHidden, true) })

describe('undo and redo', () => {
  it('Undo is disabled on a fresh puzzle, enabled after an entry, and Undo and Redo change the board', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await assertDisabled(page, 'Undo', true, 'undo on a fresh puzzle')
    await assertDisabled(page, 'Redo', true, 'redo on a fresh puzzle')
    await enterDigit(page)
    await assertDisabled(page, 'Undo', false, 'undo after an entry')

    await button(page, 'Undo').click()
    await settleTo(() => typedDigits(page), [], 'undo removes the entry')
    await settleTo(() => canUndo(page), false)
    await settleTo(() => canRedo(page), true)
    await assertDisabled(page, 'Redo', false, 'redo after an undo')

    await button(page, 'Redo').click()
    await settleTo(() => typedDigits(page), ['1'], 'redo brings the entry back')
    await settleTo(() => canRedo(page), false)
  })
})

describe('Restart', () => {
  it('after confirming keeps the givens, clears the entries, disables undo and resets the timer', async (t) => {
    const fresh = await openSolve()
    const freshBoard = await boardPicture(fresh.page)
    await fresh.context.close()
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await enterDigit(page)
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)
    await button(page, 'Restart').click()
    await button(page, 'Restart puzzle').click()

    await settleTo(() => typedDigits(page), [], 'the entries are gone')
    await settleTo(() => canUndo(page), false, 'the undo history is gone')
    await assertDisabled(page, 'Undo', true, 'and the button says so')
    const { seconds, paused } = await timer(page)
    assert.equal(seconds < 1, true, `the timer restarted from zero, got ${seconds}`)
    assert.equal(paused, false, 'and runs')
    assert.deepEqual(await boardPicture(page), freshBoard, 'the board looks as a fresh one: the givens stayed')
  })

  it('after cancelling changes nothing', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await enterDigit(page)
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)
    await button(page, 'Restart').click()
    const dialog = page.getByRole('dialog', { name: 'Restart the puzzle?' })
    assert.match(await page.locator('wa-dialog[open]').textContent(), /restarts the clock\./)
    await button(page, 'Cancel').click()
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(await typedDigits(page), ['1'])
    assert.equal(await canUndo(page), true)
    const { seconds, paused } = await timer(page)
    assert.equal(seconds >= 1, true, `the timer was not reset, got ${seconds}`)
    assert.equal(paused, false, 'and runs')
  })
})

describe('Pause', () => {
  it('covers the board; a click and a digit change nothing; F4 resumes', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await clickCell(page, DIGIT_CELL)
    assert.equal(await page.evaluate(() => readEngineState().selection.length), 1)
    await button(page, 'Pause').click()
    const covered = page.getByRole('region', { name: 'Paused' })
    await covered.waitFor()
    assert.equal((await timer(page)).paused, true)

    await page.keyboard.press('1')
    await clickCell(page, DIGIT_CELL + 1)
    assert.deepEqual(await typedDigits(page), [], 'nothing was entered')
    assert.equal(await page.evaluate(() => readEngineState().selection.length), 1, 'and the click moved no selection')

    await page.keyboard.press('F4')
    await covered.waitFor({ state: 'hidden' })
    assert.equal((await timer(page)).paused, false)
    await page.keyboard.press('1')
    await settleTo(() => typedDigits(page), ['1'], 'after F4 the board takes the digit')
  })

  it('F4 resumes with the focus in a text field', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await button(page, 'Pause').click()
    await paused(page).waitFor()
    await page.getByRole('combobox', { name: 'Tool' }).focus()
    await page.keyboard.press('F4')
    await settleTo(async () => (await timer(page)).paused, false, 'F4 resumed the clock')
    await paused(page).waitFor({ state: 'hidden' })
  })

  it('disables Undo and Redo, so neither changes the board, until it resumes', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await enterDigit(page, '1', DIGIT_CELL)
    await enterDigit(page, '2', DIGIT_CELL + 1)
    await button(page, 'Undo').click()
    await settleTo(() => typedDigits(page), ['1'], 'one entry to undo and one to redo')
    await assertDisabled(page, 'Redo', false, 'redo before the pause')
    await button(page, 'Pause').click()
    await paused(page).waitFor()
    await assertDisabled(page, 'Undo', true, 'undo while paused')
    await assertDisabled(page, 'Redo', true, 'redo while paused')
    await button(page, 'Undo').click({ force: true })
    await button(page, 'Redo').click({ force: true })
    assert.deepEqual(await typedDigits(page), ['1'], 'the board did not change')
    await button(page, 'Resume').first().click() // the top bar's; the cover has one too
    await assertDisabled(page, 'Undo', false, 'undo after resuming')
    await assertDisabled(page, 'Redo', false, 'redo after resuming')
  })

  it('the pause button resumes too', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await button(page, 'Pause').click()
    await page.getByRole('region', { name: 'Paused' }).waitFor()
    await button(page, 'Resume').first().click() // the top bar's; the cover has one too
    await page.getByRole('region', { name: 'Paused' }).waitFor({ state: 'hidden' })
    assert.equal((await timer(page)).paused, false)
  })
})

describe('the timer', () => {
  it('advances while running and holds while paused', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    assert.notEqual(await settle(() => timerText(page), '00:01'), '00:00', 'the shown time advanced')
    assert.equal((await timer(page)).seconds >= 1, true, 'and so did the engine\'s')

    await button(page, 'Pause').click()
    await page.getByRole('region', { name: 'Paused' }).waitFor()
    const held = await timer(page)
    const heldText = await timerText(page)
    await sleep(HOLD_WATCH_MS) // a "nothing happened in N ms" check
    assert.deepEqual(await timer(page), held)
    assert.equal(await timerText(page), heldText)
  })
})

const clockColour = (page) => page.getByRole('timer').evaluate((node) => getComputedStyle(node).color)
const clockHas = (page, name) => page.getByRole('timer').evaluate((node, cls) => node.classList.contains(cls), name)
const clockDimmed = (page) => clockHas(page, 'is-paused')

describe('the clock while paused (#532)', () => {
  it('is dimmed while the solver has paused it, and full white again on resume', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const running = await clockColour(page)
    await button(page, 'Pause').click()
    await paused(page).waitFor()
    assert.equal(await clockDimmed(page), true, 'is-paused is on')
    assert.notEqual(await clockColour(page), running, 'the text is dimmer')
    await button(page, 'Resume').first().click()
    await paused(page).waitFor({ state: 'hidden' })
    assert.equal(await clockDimmed(page), false)
    assert.equal(await clockColour(page), running, 'full white again')
  })

  it('keeps a solved clock green, not dimmed', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await clickCell(page, ANSWER_CELL)
    await page.keyboard.press('2')
    await page.getByRole('dialog', { name: 'Puzzle solved' }).waitFor()
    await settleTo(async () => (await timer(page)).paused, true)
    assert.equal(await clockDimmed(page), false)
    assert.equal(await clockHas(page, 'is-solved'), true)
  })
})

// Upstream's own listener (`main.js`, "Pause/unpause when tab loses focus") does the stopping; these guard it on the solve page.
describe('a hidden tab (#531)', () => {
  it('stops the clock with no cover, and runs it again on return', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)
    await setPageHidden(page, true)
    const held = await timer(page)
    assert.equal(held.paused, true, 'the clock stopped')
    assert.equal(held.covered, false, 'and the board is not covered')
    assert.equal(await clockDimmed(page), false, 'and the clock is not dimmed (#532)')
    await paused(page).waitFor({ state: 'hidden' })
    await sleep(HOLD_WATCH_MS) // a "nothing happened in N ms" check
    assert.equal((await timer(page)).seconds, held.seconds, 'the hidden stretch did not count')
    await setPageHidden(page, false)
    assert.equal((await timer(page)).paused, false, 'the clock runs again on return')
    await page.waitForFunction((s) => engine.getTimer().seconds > s, held.seconds)
  })

  it('leaves a clock the solver paused paused and covered on return', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await button(page, 'Pause').click()
    await paused(page).waitFor()
    await setPageHidden(page, true)
    await setPageHidden(page, false)
    const back = await timer(page)
    assert.equal(back.paused, true, 'still paused')
    assert.equal(back.covered, true, 'and covered')
  })

  it('leaves a clock the solver paused during the hidden stretch paused and covered on return', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setPageHidden(page, true)
    await page.evaluate(() => engine.pauseTimer())
    await paused(page).waitFor()
    await setPageHidden(page, false)
    const back = await timer(page)
    assert.equal(back.paused, true, 'still paused')
    assert.equal(back.covered, true, 'and covered')
  })

  // A redraw between the two would see a shown tab with a paused clock and cover the board, which no real tab switch can.
  it('is hidden and shown by the harness in the same task as the event (#744)', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate(() => {
      const define = Object.defineProperty
      let taskRan = false
      Object.defineProperty = (target, key, descriptor) => {
        if (target === document && key === 'hidden') setTimeout(() => { taskRan = true })
        return define(target, key, descriptor)
      }
      document.addEventListener('visibilitychange', () => { window.taskRanBetween = taskRan })
    })
    await setPageHidden(page, true)
    assert.equal(await page.evaluate(() => window.taskRanBetween), false, 'no task of the page ran between')
  })

  it('runs the clock again on return after a resize while hidden, with no cover (#535)', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)
    await setPageHidden(page, true)
    await resizeAndRefit(page)
    await setPageHidden(page, false)
    const back = await timer(page)
    assert.equal(back.paused, false, 'the clock runs again')
    assert.equal(back.covered, false, 'with no cover')
    await page.waitForFunction((s) => engine.getTimer().seconds > s, back.seconds)
  })

  it('keeps a clock the solver paused paused and covered after a resize while hidden (#535)', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await button(page, 'Pause').click()
    await paused(page).waitFor()
    await setPageHidden(page, true)
    const coverBefore = await coverWidth(page)
    await resizeAndRefit(page)
    assert.notEqual(await coverWidth(page), coverBefore, 'the cover was resized to the fitted board')
    await setPageHidden(page, false)
    const back = await timer(page)
    assert.equal(back.paused, true, 'still paused')
    assert.equal(back.covered, true, 'and covered')
  })

  it('keeps the clock of a link opened while hidden at zero until the tab is first shown (#535)', async (t) => {
    const { context, page } = await openHiddenSolve()
    t.after(() => context.close())
    const held = await timer(page)
    assert.equal(held.paused, true, 'the clock is stopped')
    assert.equal(held.seconds, 0, 'at zero')
    assert.equal(held.covered, false, 'with no cover')
    await sleep(HOLD_WATCH_MS) // a "nothing happened in N ms" check
    assert.equal((await timer(page)).seconds, held.seconds, 'the hidden stretch did not count')
    await setPageHidden(page, false)
    assert.equal((await timer(page)).paused, false, 'the clock runs once shown')
    await page.waitForFunction((s) => engine.getTimer().seconds > s, held.seconds)
  })

  it('leaves a solved clock stopped on return', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await clickCell(page, ANSWER_CELL)
    await page.keyboard.press('2')
    await page.getByRole('dialog', { name: 'Puzzle solved' }).waitFor()
    await settleTo(async () => (await timer(page)).paused, true, 'the solve stopped the clock')
    await setPageHidden(page, true)
    await setPageHidden(page, false)
    const back = await timer(page)
    assert.equal(back.paused, true, 'still stopped')
    assert.equal(back.solved, true)
  })
})

describe('light and dark', () => {
  it('applies the theme to the page, with no theme button in the bar', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const desk = page.locator('.ui-desk')
    const ground = () => desk.evaluate((node) => getComputedStyle(node).backgroundColor)
    const light = await ground()
    assert.equal(await page.locator('.ui-bar').getByRole('button', { name: /theme/i }).count(), 0)

    await page.evaluate(() => engine.setTheme('dark'))
    await settleTo(async () => (await ground()) !== light, true, 'the page changed')

    await page.evaluate(() => engine.setTheme('light'))
    await settleTo(ground, light, 'and back')
  })
})

describe('Trial', () => {
  const trialShown = async (page) => {
    const label = page.getByText(/^Trial \d+$/)
    return (await label.isVisible()) ? label.textContent() : null
  }
  const expectTrial = async (page, expected, message) => {
    await settleTo(() => trialShown(page), expected, message)
  }
  const press = async (page, name) => {
    await button(page, name).click()
    await afterChange(page)
  }
  const expectDigits = async (page, expected, message) => {
    await settleTo(() => typedDigits(page), expected, message)
  }

  it('Discard takes the board back to before Try, and redo brings the discarded entries back', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await expectTrial(page, null, 'no trial on a fresh puzzle')
    await enterDigit(page, '1', DIGIT_CELL)
    await press(page, 'Try')
    await expectTrial(page, 'Trial 1', 'Try starts a trial')
    await enterDigit(page, '2', DIGIT_CELL + 1)
    await enterDigit(page, '3', DIGIT_CELL + 2)
    await press(page, 'Discard')
    await expectDigits(page, ['1'], 'the board is as it was before Try')
    await expectTrial(page, null, 'and the trial is over')
    await press(page, 'Redo')
    await press(page, 'Redo')
    await expectDigits(page, ['1', '2', '3'], 'redo brings both entries back')
  })

  it('Discard in a nested trial removes only its own entry, and Keep then ends the outer one', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await press(page, 'Try')
    for (const name of ['Keep all', 'Discard all']) {
      assert.equal(await button(page, name).isVisible(), false, `${name} is hidden with one trial on`)
    }
    await enterDigit(page, '1', DIGIT_CELL)
    await press(page, 'Try')
    await expectTrial(page, 'Trial 2', 'a Try inside a trial nests')
    for (const name of ['Keep all', 'Discard all']) {
      assert.equal(await button(page, name).isVisible(), true, `${name} shows with two trials on`)
    }
    await enterDigit(page, '2', DIGIT_CELL + 1)
    await press(page, 'Discard')
    await expectDigits(page, ['1'], 'only the inner entry is gone')
    await expectTrial(page, 'Trial 1', 'the outer trial is still on')
    await press(page, 'Keep')
    await expectDigits(page, ['1'], 'Keep leaves the entry')
    await expectTrial(page, null, 'and no trial is shown')
  })

  it('Discard all from depth 2 returns to the board before the first Try; Keep all keeps every entry', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await enterDigit(page, '1', DIGIT_CELL)
    await press(page, 'Try')
    await enterDigit(page, '2', DIGIT_CELL + 1)
    await press(page, 'Try')
    await enterDigit(page, '3', DIGIT_CELL + 2)
    await press(page, 'Discard all')
    await expectDigits(page, ['1'], 'every trial entry is gone')
    await expectTrial(page, null, 'and every trial is over')

    await press(page, 'Try')
    await enterDigit(page, '2', DIGIT_CELL + 1)
    await press(page, 'Try')
    await enterDigit(page, '3', DIGIT_CELL + 2)
    await press(page, 'Keep all')
    await expectDigits(page, ['1', '2', '3'], 'Keep all leaves every entry')
    await expectTrial(page, null, 'and ends every trial')
  })

  it('an undo by hand past a stage\'s start ends that stage', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await press(page, 'Try')
    await enterDigit(page, '1', DIGIT_CELL)
    await press(page, 'Try')
    await enterDigit(page, '2', DIGIT_CELL + 1)
    await press(page, 'Undo')
    await expectTrial(page, 'Trial 2', 'an undo back to the stage\'s start keeps it')
    await press(page, 'Undo')
    await expectTrial(page, 'Trial 1', 'an undo past it ends it')
  })

  it('a double click on Try ends with two trials on and nothing lost', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await enterDigit(page, '1', DIGIT_CELL)
    await button(page, 'Try').dblclick()
    await expectTrial(page, 'Trial 2', 'both clicks landed on Try')
    await expectDigits(page, ['1'], 'the entry is still there')
  })

  it('keeps focus on Try when a trial starts, and moves it there when the focused trial button goes away', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const focused = () => page.evaluate(() => document.activeElement.textContent.trim())
    const enterOn = async (name) => {
      await button(page, name).focus()
      await page.keyboard.press('Enter')
    }
    await enterOn('Try')
    await expectTrial(page, 'Trial 1', 'a trial starts')
    await settleTo(focused, 'Try', 'focus stays on Try')
    await enterOn('Try')
    await enterOn('Keep')
    await expectTrial(page, 'Trial 1', 'the inner trial ends')
    await settleTo(focused, 'Keep', 'a button that stays keeps focus')
    await enterOn('Discard')
    await expectTrial(page, null, 'the last trial ends')
    await settleTo(focused, 'Try', 'after Discard ends the last trial')
    await enterOn('Try')
    await enterOn('Try')
    await enterOn('Keep all')
    await expectTrial(page, null, 'every trial ends')
    await settleTo(focused, 'Try', 'after Keep all')
    await enterDigit(page, '1', DIGIT_CELL)
    await enterOn('Try')
    await button(page, 'Keep').focus()
    await page.keyboard.press('Control+z')
    await expectTrial(page, null, 'an undo past the start ends the trial')
    await settleTo(focused, 'Try', 'after an undo took the trial strip away')
  })

  it('turns every trial button off while the board is paused', async (t) => {
    const { context, page } = await openSolve()
    const names = ['Try', 'Keep', 'Discard', 'Keep all', 'Discard all']
    t.after(() => context.close())
    await press(page, 'Try')
    await enterDigit(page, '1', DIGIT_CELL)
    await press(page, 'Try')
    await button(page, 'Pause').click()
    for (const name of names) await assertDisabled(page, name, true, `${name} while paused`)
    await button(page, 'Resume').first().click() // the top bar's; the cover has one too
    for (const name of names) await assertDisabled(page, name, false, `${name} after Resume`)
  })

  it('Restart ends every stage', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await press(page, 'Try')
    await enterDigit(page, '1', DIGIT_CELL)
    await press(page, 'Try')
    await expectTrial(page, 'Trial 2', 'two trials are on (the premise)')
    await button(page, 'Restart').click()
    await button(page, 'Restart puzzle').click()
    await expectDigits(page, [], 'the restart cleared the board (the premise)')
    await expectTrial(page, null, 'no trial is left')
  })

  // A solve link carries no genre tags, so the page is tagged here for its sudoku conflict check to run.
  it('keeps the timer running, and the conflict marks and saved progress follow a Discard', async (t) => {
    const { context, page } = await openSolve({ served: true })
    t.after(() => context.close())
    await page.evaluate(() => { pu.user_tags = ['classic'] })
    const conflicts = async () => canonicalState(await page.evaluate(readEngineState)).split('\n').filter((l) => l.startsWith('conflict_cells'))
    const expectRunning = async (step) => {
      const before = (await timer(page)).seconds
      await page.waitForFunction((s) => engine.getTimer().seconds > s, before)
      assert.equal((await timer(page)).paused, false, `the timer runs after ${step}`)
    }
    await enterDigit(page, '3', DIGIT_CELL)
    const conflictsBefore = await conflicts()
    await press(page, 'Try')
    await expectRunning('Try')
    // The given 1 shares row 0 with this cell.
    await clickCell(page, SAME_ROW_CELL)
    await page.keyboard.press('1')
    await expectDigits(page, ['1', '3'], 'the trial entry is on the board')
    assert.notDeepEqual(await conflicts(), conflictsBefore, 'the trial entry is a conflict (the premise)')
    await press(page, 'Try')
    await press(page, 'Keep')
    await expectRunning('Keep')
    await press(page, 'Discard')
    await expectRunning('Discard')
    await expectDigits(page, ['3'], 'the conflicting entry is gone')
    assert.deepEqual(await conflicts(), conflictsBefore, 'and so are its conflict marks')

    assert.equal(await page.evaluate(() => engine.saveProgress()), true, 'the progress is saved (the premise)')
    await page.reload()
    await waitForDesk(page)
    await expectDigits(page, ['3'], 'the saved progress holds the board after the Discard')
    await expectTrial(page, null, 'a reload keeps the entries and drops the stages')
  })
})

// The bar's controls in DOM order, each by its accessible text, a divider as '|'.
const barOrder = () => [...document.querySelector('.ui-bar').children]
  .filter((node) => !node.matches('.ui-heading, .ui-spacer'))
  .map((node) => {
    if (node.matches('.ui-bar-divider')) return '|'
    if (node.matches('.ui-timer')) return 'clock'
    if (node.matches('.ui-answer-check')) return '[answer check]'
    const button = node.matches('wa-dropdown') ? node.querySelector('wa-button') : node
    return button.querySelector('.ui-sr-only')?.textContent ?? button.textContent.trim()
  })

// Two trials on, with an entry to undo and one to redo, so every bar button is enabled.
async function openDeepTrial (options) {
  const opened = await openSolve(options)
  const { page } = opened
  await button(page, 'Try').click()
  await enterDigit(page, '1', DIGIT_CELL)
  await button(page, 'Try').click()
  await enterDigit(page, '2', DIGIT_CELL + 1)
  await enterDigit(page, '3', DIGIT_CELL + 2)
  await button(page, 'Undo').click()
  await assertDisabled(page, 'Redo', false, 'there is an entry to redo')
  await page.getByText('Trial 2', { exact: true }).waitFor()
  return opened
}

const DEEP_TRIAL_TAB_ORDER = ['Undo', 'Redo', 'Try', 'Pause', 'Restart', 'Penpa+', 'Copy replay link', 'Set a puzzle', 'Cards', 'Board coordinates', 'Board coordinates options', 'Help', 'Settings']

// A bar button's drawn parts, each colour as the RGBA bytes it paints.
function barButtonLookInPage (node) {
  const { parse } = window.__helpers()
  const base = node.shadowRoot.querySelector('[part~="base"]')
  const style = getComputedStyle(base)
  return { fill: parse(style.backgroundColor), edge: parse(style.borderTopColor)[3], ink: parse(style.color) }
}

// desk.css's --ui-bar-lift, as the ticket gives it.
const BAR_LIFT = 'oklch(1 0 0 / .1)'

const paintOf = (page, css) => page.evaluate((c) => window.__helpers().parse(c), css)

describe('the grouped bar (#624)', () => {
  it('orders the controls in three groups, in the DOM and so for Tab, with Restart after the clock', async (t) => {
    const { context, page } = await openDeepTrial()
    t.after(() => context.close())
    assert.deepEqual(await page.evaluate(barOrder), ['Undo', 'Redo', 'Try', '|', 'clock', 'Pause', '[answer check]', '|', 'Restart', 'Penpa+', 'Copy replay link', 'Set a puzzle', 'Cards', 'Board coordinates', 'Help', 'Settings'])

    await page.getByRole('button', { name: 'Undo', exact: true }).focus()
    const visited = []
    for (let i = 0; i < DEEP_TRIAL_TAB_ORDER.length; i++) {
      visited.push(await page.evaluate(() => document.activeElement.querySelector('.ui-sr-only')?.textContent ?? document.activeElement.textContent.trim()))
      await page.keyboard.press('Tab')
    }
    assert.deepEqual(visited, DEEP_TRIAL_TAB_ORDER)
  })

  it('draws each divider 1px by 24px with 6px on each side, hidden from assistive tech, and the bar\'s gap at 2px', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await addContrastHelpers(page)
    const read = await page.locator('.ui-bar-divider').evaluateAll((dividers) => dividers.map((divider) => {
      const style = getComputedStyle(divider)
      const box = divider.getBoundingClientRect()
      return { w: box.width, h: box.height, margins: `${style.marginLeft} ${style.marginRight}`, fill: window.__helpers().parse(style.backgroundColor), hidden: divider.getAttribute('aria-hidden') }
    }))
    const divider = { w: 1, h: 24, margins: '6px 6px', fill: await paintOf(page, 'oklch(1 0 0 / .16)'), hidden: 'true' }
    assert.deepEqual(read, [divider, divider])
    assert.equal(await page.locator('.ui-bar').evaluate((bar) => getComputedStyle(bar).columnGap), '2px')
  })

  for (const theme of ['light', 'dark']) {
    it(`has no fill or border at rest, a faint fill on hover, and a dim unfilled disabled icon, in the ${theme} theme`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await setTheme(page, theme)
      await addContrastHelpers(page)
      const hosts = page.locator('.ui-bar wa-button:visible')
      for (const host of await hosts.all()) {
        const { fill, edge } = await host.evaluate(barButtonLookInPage)
        assert.deepEqual([fill[3], edge], [0, 0], `${await host.textContent()}: fill and border alpha at rest`)
      }
      const restart = page.locator('.ui-bar wa-button', { hasText: 'Restart' })
      await restart.hover()
      await settleTo(async () => (await restart.evaluate(barButtonLookInPage)).fill, await paintOf(page, BAR_LIFT), 'the hover fill')

      const undo = page.locator('.ui-bar wa-button', { hasText: 'Undo' })
      await undo.hover({ force: true })
      await animationsDone(page)
      const { fill, ink } = await undo.evaluate(barButtonLookInPage)
      assert.equal(fill[3], 0, 'a disabled button gets no hover fill')
      assert.deepEqual(ink, await paintOf(page, 'oklch(0.58 0.015 264)'), 'its icon')
    })

    it(`rings every bar button at ${WCAG_GRAPHIC}:1 or more against the bar on keyboard focus, in the ${theme} theme`, async (t) => {
      const { context, page } = await openDeepTrial()
      t.after(() => context.close())
      await setTheme(page, theme)
      await addContrastHelpers(page)
      await page.getByRole('button', { name: 'Redo', exact: true }).focus()
      await page.keyboard.press('Shift+Tab') // the ring shows for keyboard focus only
      for (const name of DEEP_TRIAL_TAB_ORDER) {
        await animationsDone(page)
        const ring = await page.evaluate(() => {
          const { parse, over, ratio } = window.__helpers()
          const host = document.activeElement
          // A Web Awesome button rings its inner base; a native control (the labels button's arrow) rings itself.
          const style = getComputedStyle(host.shadowRoot?.querySelector('[part~="base"]') ?? host)
          const ground = window.__groundOf(document.querySelector('.ui-bar'), parse, over)
          return { style: style.outlineStyle, width: parseFloat(style.outlineWidth), ratio: ratio(over(parse(style.outlineColor), ground), ground) }
        })
        assert.notEqual(ring.style, 'none', `${name} shows a ring`)
        assert.equal(ring.width >= 2, true, `${name}: ring ${ring.width}px wide`)
        assert.equal(ring.ratio >= WCAG_GRAPHIC, true, `${name}: ring ${ring.ratio.toFixed(2)}:1`)
        await page.keyboard.press('Tab')
      }
    })
  }
})

// The strip's look: its place, and what each of its parts is painted.
const stripLookInPage = () => {
  const { parse, over, ratio } = window.__helpers()
  const strip = document.querySelector('.ui-trial')
  const ground = window.__groundOf(strip, parse, over)
  const ink = (node) => parse(getComputedStyle(node.shadowRoot?.querySelector('[part~="base"]') ?? node).color)
  const shown = [...strip.querySelectorAll('.ui-trial-depth, wa-button')].filter((node) => node.offsetWidth > 0)
  return {
    inBoard: Boolean(strip.closest('.ui-card-board')),
    inBar: Boolean(strip.closest('.ui-bar')),
    belowHead: strip.getBoundingClientRect().top - strip.closest('.ui-card').querySelector('.ui-head').getBoundingClientRect().bottom,
    width: strip.getBoundingClientRect().width,
    cardWidth: strip.closest('.ui-card').clientWidth,
    inks: shown.map((node) => ({ text: node.textContent.trim(), ink: ink(node), ratio: ratio(over(ink(node), ground), ground) }))
  }
}

describe('the trial strip (#942)', () => {
  for (const [theme, amber, red] of [
    ['light', 'oklch(0.3795 0.0810 72.61)', 'oklch(0.4750 0.1737 30.85)'],
    ['dark', 'oklch(0.9006 0.1064 84.68)', 'oklch(0.7971 0.1164 27.02)']
  ]) {
    it(`stands across the top of the Board card, Discard and Discard all in red, all at ${WCAG_AA_TEXT}:1 or more, in ${theme}`, async (t) => {
      const { context, page } = await openDeepTrial()
      t.after(() => context.close())
      await setTheme(page, theme)
      await addContrastHelpers(page)
      await animationsDone(page)
      const { inks, ...place } = await page.evaluate(stripLookInPage)
      assert.deepEqual(place, { inBoard: true, inBar: false, belowHead: 0, width: place.cardWidth, cardWidth: place.cardWidth })
      const amberInk = await paintOf(page, amber)
      const redInk = await paintOf(page, red)
      assert.deepEqual(inks.map(({ text, ink }) => [text, ink]), [['Trial 2', amberInk], ['Keep', amberInk], ['Discard', redInk], ['Keep all', amberInk], ['Discard all', redInk]])
      for (const { text, ratio } of inks) assert.equal(ratio >= WCAG_AA_TEXT, true, `${text}: ${ratio.toFixed(2)}:1`)
    })
  }

  // The drawn board's height and how far the Board card's body scrolls.
  const boardInPage = () => {
    const body = document.querySelector('.ui-card-board .ui-body')
    return { height: body.firstElementChild.offsetHeight, scrolls: body.scrollHeight - body.clientHeight }
  }

  it('never makes a board fitted to the card\'s height scroll, and gives its size back when the trial ends', async (t) => {
    const { context, page } = await openSolve({ contextOptions: { viewport: LAPTOP } })
    t.after(() => context.close())
    const before = await steady(page, boardInPage)
    assert.equal(before.scrolls, 0, 'it starts with no scroll (the premise)')
    await button(page, 'Try').click()
    const during = await steady(page, boardInPage)
    assert.deepEqual([during.scrolls, during.height < before.height], [0, true])
    await button(page, 'Discard').click()
    await settleTo(async () => (await steady(page, boardInPage)).height, before.height, 'the size it had')
  })

  const NARROW_WINDOW = { width: 1024, height: 768 }

  it('only slides the grid where the board has height to spare', async (t) => {
    const { context, page } = await openSolve({ contextOptions: { viewport: NARROW_WINDOW } })
    t.after(() => context.close())
    const top = () => page.evaluate(() => document.querySelector('.ui-card-board .ui-body').firstElementChild.getBoundingClientRect().top)
    const [before, at] = [await steady(page, boardInPage), await top()]
    await button(page, 'Try').click()
    assert.deepEqual(await steady(page, boardInPage), before)
    assert.equal(await top() > at, true, 'the grid has moved down')
  })

  // Each shown control of the strip, and whether it lies inside it.
  const stripInPage = () => {
    const outer = document.querySelector('.ui-trial').getBoundingClientRect()
    return [...document.querySelectorAll('.ui-trial .ui-trial-depth, .ui-trial wa-button')].filter((node) => node.offsetWidth > 0)
      .map((node) => {
        const r = node.getBoundingClientRect()
        const fits = r.left >= outer.left && r.right <= outer.right && node.scrollWidth <= node.clientWidth
        return `${node.querySelector('.ui-sr-only')?.textContent ?? node.textContent.trim()}${fits ? '' : ' (clipped)'}`
      })
  }

  const openNarrow = async (t) => {
    const opened = await openDeepTrial({ contextOptions: { viewport: NARROW_WINDOW } })
    t.after(() => opened.context.close())
    return opened.page
  }
  const more = (page) => button(page, 'Keep all or discard all')
  const item = (page, name) => page.getByRole('menuitem', { name, exact: true })

  it('folds Keep all and Discard all into a menu at its end at 1024x768, nothing clipped', async (t) => {
    const page = await openNarrow(t)
    assert.deepEqual(await page.evaluate(stripInPage), ['Trial 2', 'Keep', 'Discard', 'Keep all or discard all'])
    await more(page).click()
    await item(page, 'Keep all').waitFor()
    await item(page, 'Discard all').waitFor()
    await item(page, 'Discard all').click()
    await page.locator('.ui-trial').waitFor({ state: 'hidden' })
    await settleTo(() => typedDigits(page), [], 'Discard all from the menu undid every trial entry')
  })

  it('turns the menu off while the board is paused', async (t) => {
    const page = await openNarrow(t)
    await button(page, 'Pause').click()
    await assertDisabled(page, 'Keep all or discard all', true, 'off while paused')
  })

  it('keeps a zoomed board at its zoom through a trial', async (t) => {
    const { context, page } = await openSolve({ contextOptions: { viewport: LAPTOP } })
    t.after(() => context.close())
    await button(page, 'Zoom in').click()
    const zoomed = await page.evaluate(() => window.boardView.zoomedCellPx())
    assert.notEqual(zoomed, null, 'zoomed (the premise)')
    for (const name of ['Try', 'Discard']) {
      await button(page, name).click()
      await steady(page, boardInPage)
      assert.equal(await page.evaluate(() => window.boardView.zoomedCellPx()), zoomed, `after ${name}`)
    }
  })

  it('cuts nothing off its strip on a narrowed Board card at 3840x2160', async (t) => {
    const { context, page } = await openDeepTrial({ contextOptions: { viewport: { width: 3840, height: 2160 } } })
    t.after(() => context.close())
    for (const width of [900, 600, 300]) {
      await page.evaluate((px) => { document.querySelector('.ui-card-board').style.flex = `0 0 ${px}px` }, width)
      await steady(page, boardInPage)
      assert.deepEqual((await page.evaluate(stripInPage)).filter((part) => part.endsWith('(clipped)')), [], `${width}px`)
    }
  })

  it('runs Keep all from the menu by keyboard, hands the keyboard back to the board, and opens again in a new trial', async (t) => {
    const page = await openNarrow(t)
    const digits = await typedDigits(page)
    await more(page).focus()
    await page.keyboard.press('Enter')
    await item(page, 'Keep all').waitFor()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await page.locator('.ui-trial').waitFor({ state: 'hidden' })
    await settleTo(() => typedDigits(page), digits, 'Keep all left the entries')
    await settleTo(() => page.evaluate(() => document.activeElement === document.body), true, 'the keyboard is the board\'s, as after any menu')

    await tryTwice(page)
    await more(page).click()
    await item(page, 'Keep all').click()
    await page.locator('.ui-trial').waitFor({ state: 'hidden' })
  })
})

describe('the top bar and the card headers on a big screen', () => {
  const UHD = { width: 3840, height: 2160 }

  const open = (viewport, theme) => openSolvePage(browser(), AKARI_SOLVE, { served: true, contextOptions: { viewport } }).then(async (opened) => {
    await setTheme(opened.page, theme)
    return opened
  })

  const sizes = (page) => page.evaluate(() => {
    const shown = (selector) => [...document.querySelectorAll(selector)].find((node) => node.offsetWidth > 0)
    const fontSize = (node) => parseFloat(getComputedStyle(node).fontSize)
    return {
      bar: document.querySelector('.ui-bar').getBoundingClientRect().height,
      title: fontSize(document.querySelector('.ui-title')),
      head: fontSize(shown('.ui-head')),
      headHeight: shown('.ui-head').getBoundingClientRect().height,
      button: shown('.ui-bar wa-button').getBoundingClientRect().height,
      titleLeft: document.querySelector('.ui-title').getBoundingClientRect().left
    }
  })

  for (const theme of ['light', 'dark']) {
    it(`grows the bar, its title and the card headers by the text scale, and leaves them at 1366x768, in the ${theme} theme`, async (t) => {
      const small = await open(LAPTOP, theme)
      t.after(() => small.context.close())
      const big = await open(UHD, theme)
      t.after(() => big.context.close())
      const at1 = await sizes(small.page)
      const atMax = await sizes(big.page)
      assert.deepEqual({ bar: at1.bar, title: at1.title, head: at1.head, headHeight: at1.headHeight, button: at1.button }, { bar: 60, title: 22, head: 11, headHeight: 28, button: 38 })
      for (const key of ['bar', 'title', 'head', 'headHeight', 'button']) {
        assert.equal(Math.abs(atMax[key] - at1[key] * TEXT_SCALE_MAX) <= 1, true, `${key} at 3840x2160 is ${TEXT_SCALE_MAX} times its size at 1366x768`)
      }
    })
  }

  for (const theme of ['light', 'dark']) {
    it(`grows the trial strip and its label with the headers, its buttons inside it, at 3840x2160, in the ${theme} theme`, async (t) => {
      const small = await open(LAPTOP, theme)
      t.after(() => small.context.close())
      const big = await open(UHD, theme)
      t.after(() => big.context.close())
      const trialSizes = async (page) => {
        await barButton(page, 'Try').click()
        await page.locator('.ui-trial').waitFor()
        return page.evaluate(() => {
          const box = (node) => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right } }
          const trial = document.querySelector('.ui-trial')
          return {
            box: box(trial),
            depth: parseFloat(getComputedStyle(trial.querySelector('.ui-trial-depth')).fontSize),
            buttons: [...trial.querySelectorAll('wa-button')].filter((node) => node.offsetWidth > 0).map((node) => ({ text: node.textContent.trim(), ...box(node) }))
          }
        })
      }
      const at1 = await trialSizes(small.page)
      const atMax = await trialSizes(big.page)
      assert.equal(atMax.box.bottom - atMax.box.top, Math.round((at1.box.bottom - at1.box.top) * TEXT_SCALE_MAX), 'the strip grows with the text scale')
      assert.equal(atMax.depth, at1.depth * TEXT_SCALE_MAX, 'and its depth label\'s text')
      assert.deepEqual(atMax.buttons.map((b) => b.text), ['Keep', 'Discard'])
      for (const button of atMax.buttons) {
        assert.ok(button.top >= atMax.box.top && button.bottom <= atMax.box.bottom && button.right <= atMax.box.right,
          `${button.text} is inside the strip: ${JSON.stringify([button, atMax.box])}`)
      }
    })
  }

  // What a card's body shows of its buttons, fields and pin icons (#745): Pinned's "Save pins…" and the pin beside Mode's search
  // were left at their 1x size. Both states of the preset row are measured: Save pins… shown, then the name row it opens.
  const bodyControlSizes = async (page) => {
    const before = await shownBodyControls(page)
    await page.getByRole('region', { name: 'Pinned' }).locator('wa-button.ui-preset-save').click()
    await page.locator('.ui-preset-name-row:not([hidden])').waitFor()
    const after = await shownBodyControls(page)
    return { controls: [...before.controls, ...after.controls], pins: before.pins }
  }
  const shownBodyControls = (page) => {
    return page.evaluate(() => {
      const visible = (selector) => [...document.querySelectorAll(selector)].filter((node) => node.offsetWidth > 0)
      const sizeOf = (node) => { const r = node.getBoundingClientRect(); return { width: r.width, height: r.height } }
      return {
        controls: visible('.ui-card .ui-body :is(wa-button, wa-input)').map((node) => ({ name: node.textContent.trim() || node.getAttribute('label') || node.className, fontSize: parseFloat(getComputedStyle(node).fontSize) })),
        pins: visible('.ui-pin-toggle').map((node) => ({ icon: node.querySelector('svg').getBoundingClientRect().width, pin: sizeOf(node) }))
      }
    })
  }

  for (const theme of ['light', 'dark']) {
    it(`grows every button and field in a card's body, and every pin icon, by the text scale, in the ${theme} theme`, async (t) => {
      const small = await open(LAPTOP, theme)
      t.after(() => small.context.close())
      const big = await open(UHD, theme)
      t.after(() => big.context.close())
      await small.page.locator('.ui-picker-row > .ui-pin-toggle').waitFor()
      const at1 = await bodyControlSizes(small.page)
      const atMax = await bodyControlSizes(big.page)
      const names = at1.controls.map((c) => c.name)
      for (const name of ['Save pins…', 'Save', 'Cancel', 'Preset name']) {
        assert.ok(names.includes(name), `${name} is among the controls measured: ${names}`)
      }
      assert.deepEqual(atMax.controls.map((c) => c.name), names, 'the same controls are on show at both sizes')
      at1.controls.forEach((control, i) => {
        assert.equal(atMax.controls[i].fontSize, control.fontSize * TEXT_SCALE_MAX, `${control.name}'s text at 3840x2160 is ${TEXT_SCALE_MAX} times its size at 1366x768`)
      })
      assert.ok(at1.pins.length >= 1, 'a pin icon is on show')
      assert.equal(atMax.pins.length, at1.pins.length, 'the same pins are on show at both sizes')
      at1.pins.forEach((pin, i) => {
        assert.equal(atMax.pins[i].icon, pin.icon * TEXT_SCALE_MAX, `pin icon ${i} is ${TEXT_SCALE_MAX} times as wide`)
        assert.ok(atMax.pins[i].pin.height > pin.pin.height, `pin button ${i} is taller`)
      })
    })
  }

  for (const viewport of [LAPTOP, { width: 1920, height: 600 }, { width: 3440, height: 1440 }]) {
    it(`draws the title's left edge at the bar's padding at ${viewport.width}x${viewport.height}`, async (t) => {
      const { context, page } = await open(viewport, 'light')
      t.after(() => context.close())
      assert.equal((await sizes(page)).titleLeft, BAR_PADDING_PX)
    })
  }
})

describe('Penpa+', () => {
  it('goes to upstream\'s site with a progress link and the mark (upstream-links.live.mjs opens it and checks the entries)', async (t) => {
    const { context, page } = await openSolve({ served: true })
    t.after(() => context.close())
    await enterDigit(page)
    await button(page, 'Penpa+').click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    assert.match(page.url(), /^https:\/\/swaroopg92\.github\.io\/penpa-edit\/#m=edit&p=[^&]+&a=[^&]+&l=solvedup&ui=penpa$/, 'upstream\'s page, a progress link, the mark last')
  })
})

describe('Penpa+ with a stray query on the address', () => {
  it('sends the link\'s data alone, so upstream\'s page does not take the query for the link', async (t) => {
    const { context, page } = await openSolvePage(browser(), `?fbclid=abc${await makeNumberSolveLink(browser())}`, { served: true })
    t.after(() => context.close())
    await button(page, 'Penpa+').click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    assert.match(page.url(), /^https:\/\/swaroopg92\.github\.io\/penpa-edit\/#m=edit&p=/)
  })
})

describe('Set a puzzle', () => {
  it('opens edit.html with no link in a new tab that cannot reach the solve, whose address and board stay', async (t) => {
    const { context, page } = await openSolve({ served: true })
    t.after(() => context.close())
    await enterDigit(page)
    const address = page.url()
    const board = await boardPicture(page)
    // Read before the new tab's scripts run: Penpa+ rewrites an address as it loads.
    await context.addInitScript(() => { window.openedAt = window.location.href })

    const [setter] = await Promise.all([context.waitForEvent('page'), button(page, 'Set a puzzle').click()])
    await waitForDesk(setter)
    assert.equal(await setter.evaluate(() => window.openedAt), `${PENPA_ORIGIN}/edit.html`)
    assert.equal(await setter.evaluate(() => window.opener), null)
    await page.bringToFront()
    assert.equal(page.url(), address)
    assert.deepEqual(await typedDigits(page), ['1'])
    assert.deepEqual(await boardPicture(page), board)
  })

  it('is not on edit.html', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true })
    t.after(() => context.close())
    await page.getByRole('radio', { name: 'Problem', exact: true }).waitFor()
    assert.equal(await barButton(page, 'Set a puzzle').count(), 0)
  })

  for (const viewport of [LAPTOP, { width: 1280, height: 720 }]) {
    it(`leaves every control inside the bar and clear of the others at ${viewport.width}x${viewport.height}, with and without a two-deep trial`, async (t) => {
      const { context, page } = await openSolve({ contextOptions: { viewport } })
      t.after(() => context.close())
      const assertFits = async (when) => {
        const read = await steady(page, readBarInPage)
        assert.equal(read.items.some((item) => item.name.startsWith('Set a puzzle')), true, `${when}: the button is in the bar`)
        assert.deepEqual([overlapping(read), outside(read)], [[], []], when)
        assert.equal(await page.locator('.ui-bar').evaluate((bar) => bar.scrollWidth - bar.clientWidth), 0, `${when}: no overflow`)
      }
      await assertFits('no trial')
      await tryTwice(page)
      await assertFits('two trials')
    })
  }
})

describe('the clock\'s width', () => {
  const clockWidth = (page) => page.getByRole('timer').evaluate((node) => node.getBoundingClientRect().width)
  const runFrom = (page, seconds) => page.evaluate((from) => {
    sw_timer.stop()
    sw_timer.start({ startValues: { seconds: from }, precision: 'secondTenths' })
    sw_timer.pause()
  }, seconds)

  it('is the same at 00:09, 10:00 and 1:00:00, so the bar does not jump', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await runFrom(page, 9)
    await settleTo(() => timerText(page), '00:09', 'the clock shows 00:09')
    const early = await clockWidth(page)
    await runFrom(page, 600)
    await settleTo(() => timerText(page), '10:00', 'the clock shows 10:00')
    assert.equal(await clockWidth(page), early, 'the width did not change')
    await runFrom(page, 3600)
    await settleTo(() => timerText(page), '1:00:00', 'the clock shows 1:00:00')
    assert.equal(await clockWidth(page), early, 'nor with an hour')
  })

  it('is the same with the check mark of a solve', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const running = await clockWidth(page)
    await clickCell(page, ANSWER_CELL)
    await page.keyboard.press('2')
    await page.getByRole('dialog', { name: 'Puzzle solved' }).waitFor()
    await settleTo(() => clockHas(page, 'is-solved'), true, 'the clock is solved')
    assert.equal(await clockWidth(page), running)
  })
})
