import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { board, currentTool, openSolvePage, setTool, useBrowser, openSettings, openView } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { NURIKABE_IMPORT, newBoardSolveLink, solveLinkOfImport } from './boards.mjs'

const browser = useBrowser()

const CELL = 12
const PINS = ['Line Normal', 'Sudoku Corner']
const TABS_PAST_THE_DIALOG = 60
// Longer than the zero-delay timeouts the key rules queue.
const AFTER_TIMEOUT_MS = 150
const MAX_SHIFT_TABS = 6
const DIALOG_CONTROL = 'wa-button, wa-select, wa-switch'
const FIRST_PIN_TOOL = { mode: 'line', submode: '1' }

const openSolve = async (link) => openSolvePage(browser(), link ?? await newBoardSolveLink(browser(), PINS))

const focusInPage = () => ({ host: document.activeElement?.tagName, label: document.activeElement?.textContent?.trim() ?? '' })
const afterTimeouts = (page) => page.evaluate((ms) => new Promise((resolve) => setTimeout(resolve, ms)), AFTER_TIMEOUT_MS)
const focus = (page) => page.evaluate(focusInPage)
const pageBodyHasFocus = async (page) => (await focus(page)).host === 'BODY'
const focusIsInDialog = (page) => page.evaluate(() => document.querySelector('wa-dialog[open]')?.contains(document.activeElement) === true)
const blurFocus = (page) => page.evaluate(() => { let f = document.activeElement; while (f?.shadowRoot?.activeElement) f = f.shadowRoot.activeElement; f.blur() })
const boardAndTool = async (page) => JSON.stringify([await board(page), await currentTool(page)])

describe('the keyboard on the solve page', () => {
  let opened
  before(async () => { opened = await openSolve() })
  after(async () => { await opened?.context.close() })

  it('Tab from a header button moves focus on and leaves the pins alone; Tab from the board steps pins', async () => {
    const { page } = opened
    // A click with this tool leaves something to undo, so Undo takes the focus.
    await setTool(page, { mode: 'surface' })
    await clickCell(page, CELL)
    await page.getByRole('button', { name: 'Undo' }).focus()
    const before = await currentTool(page)
    await page.keyboard.press('Tab')
    const next = await focus(page)
    assert.deepEqual([next.host, next.label === 'Undo'], ['WA-BUTTON', false])
    assert.deepEqual(await currentTool(page), before)
    await clickCell(page, CELL)
    assert.equal(await pageBodyHasFocus(page), true)
    await page.keyboard.press('Tab')
    assert.notDeepEqual(await currentTool(page), before)
  })

  it('a mouse click on Pause hands focus to the board, so Enter does not resume it', async () => {
    const { page } = opened
    await page.getByRole('button', { name: 'Pause' }).click()
    assert.equal(await page.evaluate(() => engine.getTimer().covered), true, 'paused')
    await settleTo(() => pageBodyHasFocus(page), true)
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => engine.getTimer().covered), true, 'still paused')
    await page.getByRole('button', { name: 'Resume' }).first().click() // the Board header's; the cover has one too
    await settleTo(() => pageBodyHasFocus(page), true)
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => engine.getTimer().covered), false, 'still running')
  })

  it('the Pause and Board zoom buttons hand focus back after a click', async () => {
    const { page } = opened
    // Pause is last: a paused board is covered, and the zoom buttons come before it.
    for (const name of ['Zoom out', 'Zoom in', 'Fit', 'Pause']) {
      if (name !== 'Pause') await openView(page)
      await page.getByRole('button', { name }).click()
      await settleTo(() => pageBodyHasFocus(page), true, `${name} hands focus back`)
    }
    await page.getByRole('button', { name: 'Resume' }).first().click()
  })

  it('a mouse click that closes a menu hands focus back to the board', async () => {
    const { page } = opened
    const cards = page.getByRole('button', { name: 'Cards', exact: true })
    await cards.click()
    await settleTo(async () => (await focus(page)).host, 'WA-DROPDOWN-ITEM')
    await cards.click()
    await settleTo(() => pageBodyHasFocus(page), true)
  })

  const MENUS = { 'Cards menu': 'Cards', 'Board coordinates menu': 'Board coordinates options' }
  for (const [menuName, trigger] of Object.entries(MENUS)) {
    it(`a press made while the ${menuName} hides after Escape keeps the focus where it put it`, async () => {
      const { page } = opened
      const presses = {
        BODY: () => clickCell(page, CELL),
        // At its right end, which the hiding menu does not cover.
        INPUT: async () => {
          const box = await page.locator('.ui-card input:visible').last().boundingBox()
          await page.mouse.click(box.x + box.width - 8, box.y + box.height / 2)
        }
      }
      for (const [host, press] of Object.entries(presses)) {
        if (trigger !== 'Cards') await openView(page)
        await page.getByRole('button', { name: trigger, exact: true }).click()
        await page.locator('wa-dropdown[open], .ui-coordinates-menu[open]').evaluate((node) => {
          // Long enough for the press to land while the menu hides.
          node.style.setProperty('--hide-duration', '1s')
          window.menuIsHidden = false
          window.menuHidden = new Promise((resolve) => node.addEventListener('wa-after-hide', () => { window.menuIsHidden = true; resolve() }, { once: true }))
        })
        await page.keyboard.press('Escape')
        await press()
        assert.equal(await page.evaluate(() => window.menuIsHidden), false, 'the press landed while the menu was hiding')
        await page.evaluate(() => window.menuHidden)
        await afterTimeouts(page)
        assert.equal((await focus(page)).host, host)
      }
    })
  }

  it('a key press that clicks a header button leaves focus on it', async () => {
    const { page } = opened
    await page.getByRole('button', { name: 'Pause' }).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => page.evaluate(() => engine.getTimer().covered), true)
    // A "nothing happened" check, so a wait: a hand-back would run as a timeout queued by the click.
    await afterTimeouts(page)
    assert.equal(await page.evaluate(() => document.activeElement.matches('.ui-card-board .ui-head wa-button') && document.activeElement.textContent.trim() === 'Resume'), true)
    await page.getByRole('button', { name: 'Resume' }).first().click()
  })

  it('Escape in the pin-name field closes the form, empties the field and gives the board the focus', async () => {
    const { page } = opened
    const open = () => page.getByRole('button', { name: 'Save pins…' }).click()
    const field = page.getByRole('textbox', { name: 'Preset name' })
    await open()
    await page.keyboard.type('abc')
    assert.deepEqual([await field.isVisible(), await field.inputValue()], [true, 'abc'], 'the form opened and took the text')
    await page.keyboard.press('Escape')
    assert.equal(await field.isVisible(), false)
    await settleTo(() => pageBodyHasFocus(page), true)
    await open()
    assert.equal(await field.inputValue(), '')
  })
})

describe('with Settings open', () => {
  let opened
  before(async () => {
    // A Sudoku, whose first Settings control is the Sudoku one the wrap test starts from.
    opened = await openSolve(await solveLinkOfImport(browser(), IMPORTS['sudoku-9x9']))
    await clickCell(opened.page, CELL)
    await openSettings(opened.page)
  })
  after(async () => { await opened?.context.close() })

  it('Tab past the last control stays in the dialog, and a typed digit and pin key change nothing on the board', async () => {
    const { page } = opened
    const before = await boardAndTool(page)
    for (let i = 0; i < TABS_PAST_THE_DIALOG; i++) await page.keyboard.press('Tab')
    // Each Tab queued a zero-delay timeout that refocuses the dialog, and one left over would refocus it after the next test blurs it. The 150 ms
    // timer always runs after them: an ordering barrier, not a duration.
    await afterTimeouts(page)
    await settleTo(() => focusIsInDialog(page), true, 'focus is still in the dialog')
    await page.keyboard.press('5')
    await page.keyboard.press('x')
    assert.equal(await boardAndTool(page), before)
  })

  it('a key typed with focus on the page body does not reach the board', async () => {
    const { page } = opened
    await setTool(page, FIRST_PIN_TOOL)
    await blurFocus(page)
    assert.equal(await pageBodyHasFocus(page), true, 'the body has focus')
    const before = await boardAndTool(page)
    await page.keyboard.press('5')
    await page.keyboard.press('x')
    assert.equal(await boardAndTool(page), before)
  })

  it('Shift+Tab past the first control moves on to another control of the dialog, not back to its start', async () => {
    const { page } = opened
    const first = page.locator('wa-dialog[open] wa-select').first()
    const firstLabel = await first.getAttribute('label')
    await first.focus()
    const focusAfterWrap = () => page.evaluate(({ selector, first }) => {
      const dialog = document.querySelector('wa-dialog[open]')
      const controls = [...dialog.querySelectorAll(`.ui-set :is(${selector})`)].filter((control) => !control.disabled)
      const at = document.activeElement
      return { onWrapTarget: controls.includes(at) && at.getAttribute('label') !== first, name: at.getAttribute('label') ?? at.tagName }
    }, { selector: DIALOG_CONTROL, first: firstLabel })
    let focus
    for (let i = 0; i < MAX_SHIFT_TABS && !focus?.onWrapTarget; i++) {
      await page.keyboard.press('Shift+Tab')
      await afterTimeouts(page)
      focus = await focusAfterWrap()
    }
    assert.equal(focus.onWrapTarget, true, `focus went to ${focus.name}, not on to a control of the dialog`)
    assert.equal(await focusIsInDialog(page), true)
  })
})

describe('with Settings open on a puzzle that hides its first Sudoku control', () => {
  let opened
  before(async () => {
    opened = await openSolve(await solveLinkOfImport(browser(), NURIKABE_IMPORT))
    await openSettings(opened.page)
  })
  after(async () => { await opened?.context.close() })

  it('Tab past the last control wraps to a control of the dialog, not to the page body', async () => {
    const { page } = opened
    await page.evaluate(() => { [...document.querySelectorAll('wa-dialog[open] wa-switch')].filter((node) => node.checkVisibility()).at(-1).focus() })
    for (let i = 0; i < TABS_PAST_THE_DIALOG; i++) {
      await page.keyboard.press('Tab')
      await afterTimeouts(page)
      assert.equal(await focusIsInDialog(page), true, `Tab ${i + 1} left focus in the dialog`)
    }
  })
})
