import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { openPenpa, openSettings, setTheme, setTool, useBrowser, waitForDesk, DESK_SIZE, SITE_NAME, controlButton, chooseSetterItem, setterMenuItem, resetLayoutInSettings } from './page.mjs'
import { CARDS, outside, overlapping, readDeskInPage, readHeaderInPage, steady } from './desk-layout.mjs'
import { clickCell } from './replay.mjs'
import { pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { insetFrameBoardInPage } from './boards.mjs'

const browser = useBrowser()

const SETTER_ONLY_TOOLS = [
  { mode: 'board', submode: null },
  { mode: 'move', submode: '1' },
  { mode: 'number', submode: '2' },
  { mode: 'number', submode: '4' },
  { mode: 'number', submode: '11' }
]

const editLink = () => editLinkOfNewBoard(browser(), { columns: 6 })

async function openEditPage (query) {
  const opened = await openPenpa(browser(), query, { edit: true, contextOptions: DESK_SIZE })
  await waitForDesk(opened.page)
  return opened
}

const entries = (page, layer) => page.evaluate((name) => Object.keys(pu[name].number ?? {}).length, layer)
const switchTo = (page, name) => page.getByRole('radio', { name, exact: true }).click()

describe('the Setter page', () => {
  let opened
  let page
  beforeEach(async () => {
    opened = await openEditPage(await editLink())
    page = opened.page
    await setTool(page, { mode: 'number', submode: '1' })
  })
  afterEach(async () => { await opened?.context.close() })

  it('gives a fresh desk the same layout as Reset layout, the Answer check card included', async () => {
    const readCards = async () => (await steady(page, readDeskInPage, [...CARDS, 'Answer check'])).cards
    const fresh = await readCards()
    assert.notEqual(fresh['Answer check'], null)
    await page.getByRole('button', { name: 'Fold the Answer check card', exact: true }).click()
    assert.notDeepEqual(await readCards(), fresh)
    await resetLayoutInSettings(page)
    assert.deepEqual(await readCards(), fresh)
  })

  it('switches layer on an arrow key on the switch without moving the board\'s selection', async () => {
    await clickCell(page, 7)
    const cursor = () => page.evaluate(() => [pu.cursol, [...pu.selection]])
    const before = await cursor()
    await page.getByRole('radio', { name: 'Problem', exact: true }).focus()
    for (const [key, layer] of [['ArrowRight', 'pu_a'], ['ArrowRight', 'pu_q'], ['ArrowDown', 'pu_a'], ['ArrowUp', 'pu_q']]) {
      await page.keyboard.press(key)
      await settleTo(() => page.evaluate(() => pu.mode.qa), layer, key)
      assert.deepEqual(await cursor(), before, key)
    }
  })

  it('keeps an edit link in Edit mode on the Problem layer, a given landing in pu_q', async () => {
    assert.deepEqual(await page.evaluate(() => ({ solved: pu.mmode === 'solve', qa: pu.mode.qa, path: location.pathname.split('/').pop() })),
      { solved: false, qa: 'pu_q', path: 'edit.html' })
    await clickCell(page, 7)
    await page.keyboard.press('5')
    await settleTo(() => entries(page, 'pu_q'), 1)
    assert.equal(await entries(page, 'pu_a'), 0)
  })

  it('moves to the Solution layer with the switch, where a drawing lands in pu_a and undo undoes the shown layer', async () => {
    await clickCell(page, 7)
    await page.keyboard.press('5')
    await settleTo(() => entries(page, 'pu_q'), 1)
    await switchTo(page, 'Solution')
    assert.equal(await page.evaluate(() => pu.mode.qa), 'pu_a')
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, 8)
    await page.keyboard.press('6')
    await settleTo(() => entries(page, 'pu_a'), 1)
    await page.getByRole('button', { name: 'Undo' }).click()
    await settleTo(() => entries(page, 'pu_a'), 0)
    assert.equal(await entries(page, 'pu_q'), 1, 'the Problem layer\'s given stays')
    await switchTo(page, 'Problem')
    await page.getByRole('button', { name: 'Undo' }).click()
    await settleTo(() => entries(page, 'pu_q'), 0)
  })

  it('offers Box, Move, Number\'s Arrow, Tapa and Killer, and each can be pinned', async () => {
    const listed = await page.evaluate(() => engine.listTools().map((t) => ({ mode: t.mode, submode: t.submode })))
    for (const tool of SETTER_ONLY_TOOLS) {
      assert.ok(listed.some((t) => t.mode === tool.mode && t.submode === tool.submode), `${JSON.stringify(tool)} is on the catalog`)
    }
    const pinToggle = page.getByRole('region', { name: 'Mode' }).locator('.ui-picker-row > .ui-pin-toggle')
    await page.evaluate(() => window.pinList.list.replace([]))
    for (const [i, tool] of SETTER_ONLY_TOOLS.entries()) {
      await setTool(page, tool)
      await settleTo(() => page.evaluate(() => engine.getTool().mode), tool.mode)
      await pinToggle.click()
      await settleTo(() => pinChips(page).count(), i + 1)
    }
  })

  it('refuses to take the last cell out with Box, in words that name no control it lacks', async () => {
    // A board of one cell, then Box clicked on it as a setter clicks.
    await page.evaluate(() => { pu.centerlist = pu.centerlist.slice(0, 1) })
    await setTool(page, { mode: 'board', submode: null })
    await clickCell(page, 0)
    await page.locator('.swal2-popup').waitFor()
    assert.equal(await page.locator('.swal2-html-container').textContent(), 'Box mode cannot take out the last cell.')
    assert.equal(await page.evaluate(() => pu.centerlist.length), 1, 'the cell stays')
  })

  it('follows the theme, light and dark', async () => {
    for (const theme of ['dark', 'light']) {
      await setTheme(page, theme)
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('wa-dark')), theme === 'dark')
    }
  })

  it('has no clock and no solved state', async () => {
    assert.equal(await page.locator('.ui-timer').count(), 0)
    assert.equal(await page.evaluate(() => engine.getTimer().solved), false)
  })
})

describe('the Setter page with no link', () => {
  it('opens Penpa+\'s default blank grid on the desk', async () => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(page)
      assert.notEqual(await page.evaluate(() => pu.mmode), 'solve')
      assert.ok(await page.evaluate(() => pu.nx0 > 0 && pu.ny0 > 0))
    } finally {
      await context.close()
    }
  })

  // A board loaded from a link is never cropped here either way, so only the blank grid can show the difference.
  it('leaves the blank ring of a framed board uncropped, even when the crop is asked for', async () => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(page)
      await page.evaluate(insetFrameBoardInPage, { columns: 11, rows: 11, ring: 2 })
      await page.evaluate(() => engine.setCropWanted(true))
      assert.equal(await page.evaluate(() => engine.getState().croppedCells), 0)
    } finally {
      await context.close()
    }
  })
})

describe('the Setter page\'s welcome and settings', () => {
  it('welcomes a setter, with the answer layer in place of Try', async (t) => {
    const { context, page } = await openPenpa(browser(), await editLink(), { edit: true, welcome: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    const dialog = page.locator('wa-dialog.ui-welcome')
    await page.getByRole('dialog', { name: `Welcome to ${SITE_NAME}` }).waitFor()
    assert.deepEqual(await dialog.locator('h3').allTextContents(), ['Pin your tools', 'Draw the answer', 'Find a tool'])
    assert.equal(await dialog.getByRole('button', { name: 'Start setting', exact: true }).count(), 1)
  })

  it('has no Crop a blank border switch, since the page never crops', async (t) => {
    const { context, page } = await openEditPage(await editLink())
    t.after(() => context.close())
    const settings = await openSettings(page)
    assert.equal(await settings.locator('wa-switch', { hasText: 'Show board coordinates' }).count(), 1)
    assert.equal(await settings.locator('wa-switch', { hasText: 'Crop a blank border' }).count(), 0)
  })
})

const NARROW = { viewport: { width: 1024, height: 768 } }

// Each menu item with the name of the dialog it opens.
const MENUS = {
  Puzzle: [['New grid', 'New grid'], ['Load', 'Load a puzzle'], ['Saved puzzles', 'Saved puzzles'], ['Tab set', 'Tab set'], ['Sudoku text', 'Sudoku text'], ['Save image', 'Save image']],
  Grid: [['Transform', 'Transform'], ['Background', 'Background image'], ['Add or remove rows and columns', 'Add or remove rows and columns']]
}
// Listed last under its menu, and opens no dialog (live/erase.live.mjs).
const NO_DIALOG = { Grid: ['Erase Problem layer'] }

describe('the Setter page\'s controls', () => {
  let opened
  let page
  beforeEach(async () => {
    opened = await openPenpa(browser(), await editLink(), { edit: true, contextOptions: NARROW })
    page = opened.page
    await waitForDesk(page)
  })
  afterEach(async () => { await opened?.context.close() })

  it('are all inside their places in a 1024x768 window', async () => {
    const read = await steady(page, readHeaderInPage)
    assert.deepEqual([overlapping(read), outside(read)], [[], []])
    assert.equal(await controlButton(page, 'Share').getAttribute('variant'), 'brand')
  })

  for (const [menu, items] of Object.entries(MENUS)) {
    it(`lists ${items.map(([item]) => item).join(', ')} under ${menu}, each opening its dialog`, async () => {
      await controlButton(page, menu).click()
      assert.deepEqual(await page.locator('.ui-corner-left wa-dropdown[open] wa-dropdown-item').allTextContents(), [...items.map(([item]) => item), ...(NO_DIALOG[menu] ?? [])])
      await page.keyboard.press('Escape')
      await setterMenuItem(page, items[0][0]).waitFor({ state: 'hidden' })
      for (const [item, label] of items) {
        await chooseSetterItem(page, item)
        const dialog = page.getByRole('dialog', { name: label, exact: true })
        await dialog.waitFor()
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
      }
    })
  }
})

// The footer's buttons, left to right as drawn.
const footerOrder = (dialog) => dialog.locator(':scope > wa-button[slot="footer"]').evaluateAll((all) =>
  all.map((node) => ({ text: node.textContent.trim(), left: node.getBoundingClientRect().left })).sort((a, b) => a.left - b.left).map(({ text }) => text))

describe('the Setter page\'s dialog footers', () => {
  let opened
  let page
  beforeEach(async () => {
    opened = await openEditPage(await editLink())
    page = opened.page
  })
  afterEach(async () => { await opened?.context.close() })

  const item = (name) => (p) => chooseSetterItem(p, name)
  const DIALOGS = [
    [item('Load'), 'ui-load', ['Close', 'Load']],
    [item('New grid'), 'ui-new-grid', ['Close', 'Create']],
    [item('Background'), 'ui-background', ['Close', 'Remove image']],
    [item('Tab set'), 'ui-tab-set', ['Close', 'Untick all']],
    [item('Transform'), 'ui-transform', ['Close']],
    [item('Sudoku text'), 'ui-sudoku-text', ['Close', 'Copy', 'Export', 'Import']],
    [item('Save image'), 'ui-save-image', ['Close', 'Copy image', 'Download']],
    [(p) => controlButton(p, 'Share').click(), 'ui-share', ['Close', 'Test solve']]
  ]
  for (const [open, name, order] of DIALOGS) {
    it(`has Close on the left: ${name}`, async () => {
      await open(page)
      await settleTo(() => footerOrder(page.locator(`wa-dialog.${name}`)), order)
    })
  }
})
