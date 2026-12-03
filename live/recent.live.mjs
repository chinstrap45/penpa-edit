// The Recent card of `solve.html`: the last five tools the solver used that are not pinned, newest first, as pin chips without a shortcut key or ×,
// outside the Tab cycle but in the page's Tab order; a click on one makes it current and gives the keys back to the board. The UI is found by role and
// accessible name, the tool by `engine.getTool()`; the keys and clicks are real.
import assert from 'node:assert/strict'
import { before, after, describe, it } from 'node:test'
import { CARDS, overlaps, readDeskInPage, steady } from './desk-layout.mjs'
import { pinChips } from './pin-card.mjs'
import { afterChange, cardBodyButtons, newBoardSolveLink, openSolvePage, setTool, useBrowser, waitForTool, recentCard, useTool, useUnpinnedTool } from './page.mjs'
import { settle, settleTo } from './settle.mjs'

const browser = useBrowser()

const openSolve = async (tabSet) => openSolvePage(browser(), await newBoardSolveLink(browser(), tabSet))

// Two tools picked inside one frame make one change, so each pick below waits for it with `afterChange`.

const recentChips = (page) => cardBodyButtons(page, 'Recent', { name: /^(?!Pin |Unpin )/ })
const recentNames = async (page) => (await recentChips(page).allInnerTexts()).map((text) => text.trim())

// Tools of the tests, with the text of each one's Recent chip: six to overflow five, and one more.
const TOOLS = [
  { tool: { mode: 'line', submode: '1' }, name: 'Line Normal' },
  { tool: { mode: 'line', submode: '2' }, name: 'Line Diagonal' },
  { tool: { mode: 'sudoku', submode: '1' }, name: 'Sudoku Normal' },
  { tool: { mode: 'number', submode: '1' }, name: 'Number Normal' },
  { tool: { mode: 'wall', submode: null }, name: 'Wall' },
  { tool: { mode: 'surface', submode: null }, name: 'Surface' },
  { tool: { mode: 'line', submode: '4' }, name: 'Line Helper (x)' }
]

describe('the Recent card', () => {
  let opened
  before(async () => { opened = await openSolve(['Sudoku Corner']) })
  after(async () => { await opened?.context.close() })

  it('leaves the five newest tools in order, newest first, when six are used', async () => {
    const { page } = opened
    for (const entry of TOOLS.slice(0, 6)) {
      await useTool(page, entry.tool)
    }
    const expected = TOOLS.slice(1, 6).map((t) => t.name).reverse()
    await settleTo(() => recentNames(page), expected)
  })

  it('puts a tool used again first and keeps it once', async () => {
    const { page } = opened
    await setTool(page, TOOLS[3].tool)
    const expected = [TOOLS[3], TOOLS[5], TOOLS[4], TOOLS[2], TOOLS[1]].map((t) => t.name)
    await settleTo(() => recentNames(page), expected)
  })

  it('with pins, Tab from the board steps them and lands on no entry; without pins, Tab reaches the entries (#377)', async () => {
    const { page } = opened
    assert.notEqual(await recentChips(page).count(), 0, 'there are entries to land on')
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Tab')
    }
    assert.equal(await recentCard(page).locator('.ui-body :focus').count(), 0, 'Tab with pins')
    const pinChipUnpins = pinChips(page).getByRole('button', { name: /^Unpin/ })
    while (await pinChipUnpins.count()) {
      await pinChipUnpins.first().click()
    }
    // With no pin the browser keeps Tab, and moves focus along the page.
    await page.evaluate(() => document.activeElement?.blur())
    let landed = 0
    for (let i = 0; i < 40 && !landed; i++) {
      await page.keyboard.press('Tab')
      landed = await recentCard(page).locator('.ui-body :focus').count()
    }
    assert.equal(landed, 1, 'Tab without pins reached an entry')
    // Tab can stop in the Mode card's picker, whose open list floats over Recent; leaving it closes the list for the next test.
    await page.evaluate(() => document.activeElement?.blur())
  })

  it('sets the tool on a click and gives focus back to the board', async () => {
    const { page } = opened
    await useTool(page, TOOLS[2].tool)
    await useTool(page, TOOLS[6].tool)
    await recentChips(page).filter({ hasText: 'Sudoku Normal' }).click()
    await waitForTool(page, { mode: 'sudoku', submode: '1' })
    const boardHasFocus = () => page.evaluate(() => document.activeElement === document.body)
    assert.equal(await boardHasFocus(), true, 'focus is on the board, not the chip')
    // The current tool's chip is not redrawn by the click, so only an explicit blur takes focus off it.
    await recentChips(page).filter({ hasText: 'Sudoku Normal' }).click()
    assert.equal(await boardHasFocus(), true, 'focus is on the board after a click on the current tool')
  })
})

describe('the Recent card and the pins', () => {
  let opened
  before(async () => { opened = await openSolve(['Sudoku Corner']) })
  after(async () => { await opened?.context.close() })

  // The names Recent lists after clicking `button`, in the same task, before the engine's next-frame `change` could redraw it.
  const recentNamesAfter = (page, button) => recentCard(page).elementHandle().then((card) => button.evaluate((node, recent) => {
    node.click()
    return [...recent.querySelectorAll('.ui-chip-main')].map((chip) => chip.textContent.trim())
  }, card))

  it('leaves out a pinned tool, fills the five from older unpinned ones, and brings it back when unpinned', async () => {
    const { page } = opened
    for (const entry of TOOLS) {
      await useTool(page, entry.tool)
    }
    const names = (list) => list.map((t) => t.name)
    const full = names([TOOLS[6], TOOLS[5], TOOLS[4], TOOLS[3], TOOLS[2]])
    await settleTo(() => recentNames(page), full)
    const withoutWall = names([TOOLS[6], TOOLS[5], TOOLS[3], TOOLS[2], TOOLS[1]])
    assert.deepEqual(await recentNamesAfter(page, recentCard(page).getByRole('button', { name: 'Pin Wall' })), withoutWall)
    // A pinned tool that is used stays out, and is still the history's newest when it is unpinned later.
    await useTool(page, TOOLS[4].tool)
    await useTool(page, TOOLS[1].tool)
    const whilePinned = names([TOOLS[1], TOOLS[6], TOOLS[5], TOOLS[3], TOOLS[2]])
    await settleTo(() => recentNames(page), whilePinned)
    const wallBack = names([TOOLS[1], TOOLS[4], TOOLS[6], TOOLS[5], TOOLS[3]])
    const unpinWall = page.getByRole('region', { name: 'Pinned' }).getByRole('button', { name: 'Unpin Wall' })
    assert.deepEqual(await recentNamesAfter(page, unpinWall), wallBack)
  })
})

describe('the Recent card with one tool', () => {
  const inPage = (body) => async () => {
    const opened = await openSolve(['Surface', 'Sudoku Corner'])
    try {
      await body(opened.page)
    } finally {
      await opened.context.close()
    }
  }
  const PINNED = { mode: 'surface', submode: null }
  const UNPINNED = TOOLS[4].tool

  it('stays hidden while the only tool it would list is the current one, then shows with a tool to switch to', inPage(async (page) => {
    assert.equal(await recentCard(page).count(), 0, 'on a first visit with the opening tool pinned')
    await useTool(page, UNPINNED)
    assert.equal(await recentCard(page).count(), 0, 'its only entry is the current tool')
    await useTool(page, PINNED)
    await settleTo(() => recentNames(page), ['Wall'])
  }))

  it('does not vanish when the solver switches back to the only tool it lists', inPage(async (page) => {
    await useTool(page, UNPINNED)
    await useTool(page, PINNED)
    await recentChips(page).filter({ hasText: 'Wall' }).click()
    await waitForTool(page, UNPINNED)
    await afterChange(page)
    assert.deepEqual(await recentNames(page), ['Wall'])
  }))

  it('goes when it has no entry, and comes back with one that is the current tool', inPage(async (page) => {
    await useTool(page, UNPINNED)
    await useTool(page, PINNED)
    await recentCard(page).getByRole('button', { name: 'Pin Wall' }).click()
    await settleTo(() => recentCard(page).count(), 0, 'no entry, no card')
    await useTool(page, UNPINNED)
    await page.getByRole('region', { name: 'Mode' }).getByRole('button', { name: 'Unpin Wall' }).click()
    await settleTo(() => recentNames(page), ['Wall'])
  }))

  it('is not shown for the tool a held key lends', inPage(async (page) => {
    await useTool(page, TOOLS[2].tool)
    assert.equal(await recentCard(page).count(), 0)
    await page.keyboard.down('Shift')
    await waitForTool(page, { mode: 'sudoku', submode: '2' })
    await afterChange(page)
    assert.equal(await recentCard(page).count(), 0, 'during the hold')
    await page.keyboard.up('Shift')
    await waitForTool(page, TOOLS[2].tool)
    await afterChange(page)
    assert.equal(await recentCard(page).count(), 0, 'after the hold')
  }))
})

describe('the desk with the Recent card, at the gallery\'s sizes', () => {
  for (const [width, height] of [[1366, 768], [1920, 1080]]) {
    it(`overlaps no card on a first visit nor when Recent appears, at ${width}x${height}`, async (t) => {
      const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: { viewport: { width, height } } })
      t.after(() => opened.context.close())
      const { page } = opened
      const overlapping = async () => {
        const { cards } = await steady(page, readDeskInPage, CARDS)
        const shown = Object.entries(cards).filter(([, box]) => box)
        return shown.flatMap(([a, boxA], i) => shown.slice(i + 1).filter(([, boxB]) => overlaps(boxA, boxB)).map(([b]) => `${a} over ${b}`))
      }
      assert.deepEqual(await overlapping(), [], 'on a first visit')
      await useUnpinnedTool(page)
      await recentCard(page).waitFor()
      assert.deepEqual(await overlapping(), [], 'with Recent')
      // Five long names are more than one row of chips, which Recent is fitted again to show.
      for (const entry of TOOLS) await useTool(page, entry.tool)
      const hiddenPx = () => recentCard(page).locator('.ui-body').evaluate((body) => body.scrollHeight - body.clientHeight)
      await settleTo(hiddenPx, 0, 'every chip of a full Recent shows')
      assert.deepEqual(await overlapping(), [], 'with a full Recent')
    })
  }
})

const HOLDS = [
  { key: 'Shift', lent: '2' },
  { key: 'Control', lent: '3' },
  { key: 'Meta', lent: '3' }
]

describe('a held key in Sudoku', () => {
  let opened
  before(async () => { opened = await openSolve(['Sudoku Corner']) })
  after(async () => { await opened?.context.close() })

  for (const { key, lent } of HOLDS) {
    it(`never enters Recent: ${key}`, async () => {
      const { page } = opened
      await setTool(page, { mode: 'line', submode: '1' })
      await afterChange(page)
      await setTool(page, { mode: 'sudoku', submode: '1' })
      // Surface, the tool the page opens on, is a tool of the link whatever its Tab set, so Recent lists it.
      const before = await settle(() => recentNames(page), ['Sudoku Normal', 'Line Normal', 'Surface'])
      assert.deepEqual(before, ['Sudoku Normal', 'Line Normal', 'Surface'], 'before the hold')
      await page.keyboard.down(key)
      await waitForTool(page, { mode: 'sudoku', submode: lent })
      // A change shows on the next frame; two frames after the hold began, a recorded hold would be drawn.
      await afterChange(page)
      assert.deepEqual(await recentNames(page), before, 'during the hold')
      await page.keyboard.up(key)
      await waitForTool(page, { mode: 'sudoku', submode: '1' })
      await afterChange(page)
      assert.deepEqual(await recentNames(page), before, 'after the hold')
    })
  }

  it('still records tools after Shift is let go while a dialog has the keys', async () => {
    const { page } = opened
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await page.keyboard.down('Shift')
    await waitForTool(page, { mode: 'sudoku', submode: '2' })
    await page.getByRole('button', { name: 'Restart', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Restart the puzzle?' })
    await dialog.waitFor()
    await page.keyboard.up('Shift')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await setTool(page, { mode: 'line', submode: '1' })
    const expected = ['Line Normal', 'Sudoku Normal', 'Surface']
    await settleTo(() => recentNames(page), expected)
  })
})
