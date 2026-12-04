// The solve page's welcome dialog (GLOSSARY.md **Welcome**): one dialog on a first visit. Escape or Start solving closes it, and after either it does not show again, across reloads, until Settings
// replays it. It is found by role and name, as a solver sees it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { settleTo } from './settle.mjs'
import { afterChange, dialogAtRest, DIGIT_CELL, makeNumberSolveLink, openSettings, openSolvePage, showSection, setTool, typedDigits, useBrowser, waitForDesk, WELCOME_KEY, WELCOME_SEEN } from './page.mjs'
import { clickCell } from './replay.mjs'

const browser = useBrowser()

const welcome = (page) => page.getByRole('dialog', { name: 'Welcome to chinstrap45' })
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
      ['Pin your tools', 'Press Z, X, C or V to pick one. Tab or the mouse wheel steps through them all.'],
      ['Try a guess', 'Press Try, then keep or discard everything you entered since.'],
      ['Make it yours', 'Drag a card by its title, resize it from any edge, close it with ×.']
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
