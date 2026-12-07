// `edit.html`, the Setter page: an edit link stays in Edit mode, a Problem / Solution switch picks the layer a drawing lands in, and the
// setter-only tools are on the Mode card. Driven by clicks and read against `pu`;
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { insetFrameBoardInPage, linkFromNewBoard, openPenpa, openSettings, setTheme, setTool, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { clickCell } from './replay.mjs'
import { pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const SETTER_ONLY_TOOLS = [
  { mode: 'board', submode: null },
  { mode: 'move', submode: '1' },
  { mode: 'number', submode: '2' },
  { mode: 'number', submode: '4' },
  { mode: 'number', submode: '11' }
]

function newBoardEditLinkInPage () {
  document.getElementById('nb_size1').value = 6
  document.getElementById('nb_size2').value = 6
  create_newboard()
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

const editLink = () => linkFromNewBoard(browser(), newBoardEditLinkInPage)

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

  // On the blank grid: a board loaded from a link is never cropped here either way, so only this one can show the difference.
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
    await page.getByRole('dialog', { name: 'Welcome to chinstrap45' }).waitFor()
    assert.deepEqual(await dialog.locator('h3').allTextContents(), ['Pin your tools', 'Draw the answer', 'Make it yours'])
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
