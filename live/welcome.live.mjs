// The solve page's welcome dialog (GLOSSARY.md **Welcome**): one dialog on a first visit. Escape or Start solving closes it, and after either it does not show again, across reloads, until Settings
// replays it. It is found by role and name, as a solver sees it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { settleTo } from './settle.mjs'
import { afterChange, dialogAtRest, DIGIT_CELL, makeNumberSolveLink, openSettings, openSolvePage, pretendHidden, setPageHidden, showSection, setTool, typedDigits, useBrowser, waitForDesk, WELCOME_KEY, WELCOME_SEEN, SITE_NAME } from './page.mjs'
import { clickCell } from './replay.mjs'

const browser = useBrowser()

const welcome = (page) => page.getByRole('dialog', { name: `Welcome to ${SITE_NAME}` })
// The dialog's own element, which holds its slotted text and buttons; the role above is its inner <dialog>, in a shadow root.
const welcomeBox = (page) => page.locator('wa-dialog.ui-welcome')
const startButton = (page) => welcomeBox(page).getByRole('button', { name: 'Start solving', exact: true })
const openFirstVisit = async () => openSolvePage(browser(), await makeNumberSolveLink(browser()), { welcome: true })
const storedWelcome = (page) => page.evaluate((key) => localStorage.getItem(key), WELCOME_KEY)

// The dialog is up once the desk is built, so after two frames past that a dialog that is not there is not coming.
async function welcomeShownAfterLoad (page) {
  await waitForDesk(page)
  await afterChange(page)
  return welcomeBox(page).count()
}

async function replayFromSettings (page) {
  await openSettings(page)
  await (await showSection(page, 'Help')).getByRole('button', { name: 'Show the welcome' }).click()
  await welcome(page).waitFor()
  await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'hidden' })
}

describe('the welcome dialog on a first visit', () => {
  it('shows three pictures, each over a heading and a line, in the approved words', async (t) => {
    const { context, page } = await openFirstVisit()
    t.after(() => context.close())
    await welcome(page).waitFor()
    await dialogAtRest(page, 'wa-dialog.ui-welcome')
    const columns = await welcomeBox(page).locator('.ui-welcome-column').evaluateAll((nodes) => nodes.map((node) => ({
      parts: [...node.children].map((child) => child.tagName.toLowerCase()),
      hidden: node.querySelector('svg').getAttribute('aria-hidden'),
      heading: node.querySelector('h3').textContent,
      line: node.querySelector('p').textContent,
      top: Math.round(node.getBoundingClientRect().top)
    })))
    assert.deepEqual(columns.map(({ top, ...column }) => column), [
      ['Pin your tools', 'Press Z, X, C, V, B or N to pick one. Tab or the mouse wheel steps through them all.'],
      ['Try a guess', 'Press Try, then keep or discard everything you entered since.'],
      ['Make it yours', 'The cards sit in three columns. Drag a title to move a card and the bars to resize; fold one with its arrow, close it with ×, and the Cards menu brings it back.']
    ].map(([heading, line]) => ({ parts: ['svg', 'h3', 'p'], hidden: 'true', heading, line })))
    assert.equal(new Set(columns.map((column) => column.top)).size, 1, 'side by side')
    assert.equal(await welcomeBox(page).evaluate((host) => Math.round(host.shadowRoot.querySelector('[part~="dialog"]').getBoundingClientRect().width)), 660)
    assert.equal(await welcomeBox(page).getByText('More tips are in Settings, under Help.').isVisible(), true)
    assert.equal(await startButton(page).count(), 1)
  })

  it('is marked seen as it opens, so a reload does not bring it back', async (t) => {
    const { context, page } = await openFirstVisit()
    t.after(() => context.close())
    await welcome(page).waitFor()
    assert.equal(await storedWelcome(page), WELCOME_SEEN)
    await page.reload()
    assert.equal(await welcomeShownAfterLoad(page), 0, 'the welcome shows on the first visit only')
  })

  it('Start solving closes it for good', async (t) => {
    const { context, page } = await openFirstVisit()
    t.after(() => context.close())
    await startButton(page).click()
    await welcomeBox(page).waitFor({ state: 'detached' })
    await page.reload()
    assert.equal(await welcomeShownAfterLoad(page), 0)
  })

  it('Escape closes it and does not reach the board: the selection stays, and a digit typed while it is up is not entered', async (t) => {
    const { context, page } = await openFirstVisit()
    t.after(() => context.close())
    await welcome(page).waitFor()
    await page.keyboard.press('Escape')
    await welcomeBox(page).waitFor({ state: 'detached' })

    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, DIGIT_CELL)
    await replayFromSettings(page)
    await page.keyboard.press('1')
    await page.keyboard.press('Escape')
    await welcomeBox(page).waitFor({ state: 'detached' })
    assert.deepEqual(await typedDigits(page), [], 'the board took no digit while the dialog was up')
    await page.keyboard.press('1')
    await settleTo(() => typedDigits(page), ['1'], 'with the dialog gone the same key enters it on the still-selected cell')
  })
})

// How long a clock that must stand still is watched: past its next once-a-second tick.
const HOLD_WATCH_MS = 1500
const timer = (page) => page.evaluate(() => engine.getTimer())
const timerText = (page) => page.getByRole('timer').textContent()
const ranFor = (page, seconds) => page.waitForFunction((s) => engine.getTimer().seconds >= s, seconds)

async function assertClockWaits (page, what) {
  await sleep(HOLD_WATCH_MS) // a "nothing happened in N ms" check
  const { seconds, covered } = await timer(page)
  assert.deepEqual({ seconds, covered, text: await timerText(page) }, { seconds: 0, covered: false, text: '00:00' }, what)
}

describe('the clock on a first visit (#639)', () => {
  const ways = {
    'Start solving': (page) => startButton(page).click(),
    'the dialog\'s ×': (page) => welcomeBox(page).getByRole('button', { name: 'Close' }).click(),
    Escape: (page) => page.keyboard.press('Escape')
  }
  for (const [way, close] of Object.entries(ways)) {
    it(`reads 00:00 until the welcome is closed by ${way}, and runs from there`, async (t) => {
      const { context, page } = await openFirstVisit()
      t.after(() => context.close())
      await dialogAtRest(page, 'wa-dialog.ui-welcome')
      await assertClockWaits(page, 'the clock waits behind the welcome')
      await close(page)
      await welcomeBox(page).waitFor({ state: 'detached' })
      const { seconds } = await timer(page)
      assert.equal(seconds < 1, true, `it started from zero, got ${seconds}`)
      await ranFor(page, 1)
    })
  }

  it('raises no pause cover when the board is redrawn behind the welcome', async (t) => {
    const { context, page } = await openFirstVisit()
    t.after(() => context.close())
    await welcome(page).waitFor()
    const size = await page.evaluate(() => engine.getState().cellSize)
    await page.setViewportSize({ width: 1000, height: 700 })
    await settleTo(() => page.evaluate((before) => engine.getState().cellSize !== before, size), true, 'the board was redrawn')
    await assertClockWaits(page, 'no cover, and still 00:00')
  })

  it('waits in a first visit that loads hidden, through its first showing', async (t) => {
    const { context, page } = await openSolvePage(browser(), await makeNumberSolveLink(browser()), { welcome: true, setup: (context) => context.addInitScript(pretendHidden, true) })
    t.after(() => context.close())
    await welcome(page).waitFor()
    await setPageHidden(page, false)
    await assertClockWaits(page, 'showing the tab does not start it')
    await setPageHidden(page, true)
    await setPageHidden(page, false)
    await assertClockWaits(page, 'nor does leaving and returning')
    await startButton(page).click()
    await ranFor(page, 1)
  })

  it('keeps the clock of a first visit that resumes saved progress', async (t) => {
    const { context, page } = await openSolvePage(browser(), await makeNumberSolveLink(browser()), { served: true, welcome: true })
    t.after(() => context.close())
    await startButton(page).click()
    await ranFor(page, 2)
    assert.equal(await page.evaluate(() => engine.saveProgress()), true, 'the progress was saved')
    await page.evaluate((key) => localStorage.removeItem(key), WELCOME_KEY)
    await page.reload()
    await waitForDesk(page)
    await welcome(page).waitFor()
    const resumed = (await timer(page)).seconds
    assert.equal(resumed >= 2, true, `the saved time came back, got ${resumed}`)
    await ranFor(page, resumed + 1)
  })

  it('leaves a clock alone when the welcome is replayed from Settings', async (t) => {
    const { context, page } = await openSolvePage(browser(), await makeNumberSolveLink(browser()))
    t.after(() => context.close())
    await ranFor(page, 1)
    await replayFromSettings(page)
    const behind = (await timer(page)).seconds
    assert.equal(behind >= 1, true, `not reset, got ${behind}`)
    await ranFor(page, behind + 1)
    await page.keyboard.press('Escape')
    await welcomeBox(page).waitFor({ state: 'detached' })
    const after = (await timer(page)).seconds
    assert.equal(after > behind, true, `and not reset as it closed: ${after} after ${behind}`)
  })

  it('does not start a clock the solver paused behind the welcome', async (t) => {
    const { context, page } = await openFirstVisit()
    t.after(() => context.close())
    await welcome(page).waitFor()
    await page.evaluate(() => engine.pauseTimer())
    await startButton(page).click()
    await welcomeBox(page).waitFor({ state: 'detached' })
    const held = await timer(page)
    await sleep(HOLD_WATCH_MS) // a "nothing happened in N ms" check
    assert.deepEqual(await timer(page), held)
    assert.equal(held.covered, true)
  })
})

describe('Settings', () => {
  it('replays the welcome for a visitor who has seen it', async (t) => {
    const { context, page } = await openSolvePage(browser(), await makeNumberSolveLink(browser()))
    t.after(() => context.close())
    // The harness closed the first visit's welcome; a visitor who has seen it is not shown it again.
    await welcomeBox(page).waitFor({ state: 'detached' })
    await page.reload()
    assert.equal(await welcomeShownAfterLoad(page), 0, 'a visitor who has seen it is not shown it')
    await replayFromSettings(page)
    await page.keyboard.press('Escape')
    await welcomeBox(page).waitFor({ state: 'detached' })
  })
})
