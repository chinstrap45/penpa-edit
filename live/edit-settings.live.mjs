// The Setter page's Tab set dialog and setter settings (#733, spec #723): the Tab set the solve link carries to a solver, the middle mouse
// button's action on the board, and Penpa+'s "clear saved settings". Driven by clicks; the solve link is opened on `solve.html`.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { barButton, openPenpa, openSettings, closeSettings, flipSettingsSwitch, makeNumberSolveLink, openSolvePage, savedSetting, saveSetting, showSection, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { cellPixel } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, hashOf } from './setter-page.mjs'

const browser = useBrowser()

const CHOSEN = ['Surface', 'Number Normal', 'Sudoku Normal']
const CHOSEN_TOOLS = [{ mode: 'surface', submode: null }, { mode: 'number', submode: '1' }, { mode: 'sudoku', submode: '1' }]
const SWITCHES_LAYER = 'Switches Problem / Solution'

const tabDialog = (page) => page.locator('wa-dialog.ui-tab-set')
const tabBox = (page, name) => tabDialog(page).getByRole('checkbox', { name, exact: true })

async function openTabSet (page) {
  await barButton(page, 'Tab set').click()
  await tabBox(page, 'Surface').waitFor()
}

async function reload (page) {
  await page.reload()
  await waitForDesk(page)
}

async function chooseMiddleClick (page, choice) {
  await openSettings(page)
  const panel = await showSection(page, 'Setter')
  await panel.getByRole('combobox', { name: 'Middle mouse button' }).click()
  await panel.getByRole('option', { name: choice }).click()
  await closeSettings(page)
}

async function middleClickBoard (page) {
  const { x, y } = await cellPixel(page, 0)
  await page.mouse.click(x, y, { button: 'middle' })
}

const layer = (page) => page.evaluate(() => engine.getLayer())

describe('the Setter page\'s Tab set and setter settings', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4 })
    opened = await openPenpa(browser(), link, { edit: true, served: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
  })
  afterEach(async () => { await opened?.context.close() })

  it('puts the Tab set chosen on the Setter page in the solve link a solver opens, and keeps every tool for the setter', async () => {
    const tools = await page.evaluate(() => engine.listTools().length)
    await openTabSet(page)
    for (const name of CHOSEN) {
      await tabBox(page, name).check()
    }
    assert.equal(await page.evaluate(() => engine.listTools().length), tools)
    const link = await page.evaluate(() => engine.getLinks().solve)
    const solve = await openSolvePage(browser(), hashOf(link))
    try {
      assert.deepEqual(await solve.page.evaluate(() => engine.tabSet()), CHOSEN_TOOLS)
    } finally {
      await solve.context.close()
    }
  })

  it('shows the kept Tab set after a reload, and takes a mode unticked out of the link', async () => {
    await openTabSet(page)
    for (const name of CHOSEN) {
      await tabBox(page, name).check()
    }
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await reload(page)
    await openTabSet(page)
    const ticked = () => tabDialog(page).locator('label:has(input:checked)').allTextContents()
    assert.deepEqual(await ticked(), CHOSEN)
    await tabBox(page, 'Number Normal').uncheck()
    const link = await page.evaluate(() => engine.getLinks().solve)
    const solve = await openSolvePage(browser(), hashOf(link))
    try {
      assert.deepEqual(await solve.page.evaluate(() => engine.tabSet()), [CHOSEN_TOOLS[0], CHOSEN_TOOLS[2]])
    } finally {
      await solve.context.close()
    }
  })

  it('switches Problem and Solution with a middle click on the board once Settings says so', async () => {
    await middleClickBoard(page)
    assert.equal(await layer(page), 'problem', 'off by default')
    await chooseMiddleClick(page, SWITCHES_LAYER)
    await middleClickBoard(page)
    await settleTo(() => layer(page), 'solution')
    await settleTo(() => page.getByRole('radio', { name: 'Solution', exact: true }).isChecked(), true, 'the switch follows')
    await middleClickBoard(page)
    await settleTo(() => layer(page), 'problem')
  })

  it('saves the chosen Tab set with Penpa+\'s settings, as its own Tab settings box would', async () => {
    await openTabSet(page)
    for (const name of CHOSEN) {
      await tabBox(page, name).check()
    }
    await page.keyboard.press('Escape')
    // Penpa+ saves its settings when a setting changes, the Tab set from its own box.
    await chooseMiddleClick(page, SWITCHES_LAYER)
    assert.deepEqual(await savedSetting(page, 'tab_settings'), CHOSEN)
  })

  it('keeps the setter\'s settings across a reload until the saved settings are cleared', async () => {
    await saveSetting(page, 'rulesText', 18)
    await chooseMiddleClick(page, SWITCHES_LAYER)
    await flipSettingsSwitch(page, 'Z, X, C, V, B and N shortcuts')
    await flipSettingsSwitch(page, 'Outline on text')
    const kept = () => page.evaluate(() => {
      const { mousemiddle_button: middle, shortcuts_enabled: shortcuts, outline_text: outline } = engine.getSettings()
      return { middle, shortcuts, outline }
    })
    await reload(page)
    assert.deepEqual(await kept(), { middle: 2, shortcuts: false, outline: false })
    await openSettings(page)
    const panel = await showSection(page, 'Setter')
    await panel.getByRole('button', { name: 'Clear saved settings' }).click()
    await page.getByRole('button', { name: 'Clear settings' }).click()
    await panel.getByText('Saved settings cleared.', { exact: false }).waitFor()
    await closeSettings(page)
    await reload(page)
    assert.deepEqual(await kept(), { middle: 1, shortcuts: true, outline: true })
    assert.equal(await savedSetting(page, 'rulesText'), 18, 'a setting that is not Penpa+\'s stays')
  })

  it('has its own Help list, with no Try and no Penpa+ tip', async () => {
    await openSettings(page)
    const help = await showSection(page, 'Help')
    assert.deepEqual(await help.getByRole('listitem').allTextContents(), [
      'The cards sit in three columns. Drag a title to move a card and the bars to resize; fold one with its arrow, close it with ×, and the Cards menu brings it back.',
      'Pin tools in Pinned. Z X C V B N pick the first six; Tab, Shift+Tab or the mouse wheel anywhere without a scroll bar steps through them. Recent keeps your last tools.',
      'Mode lists every tool this grid has.',
      'Problem and Solution pick the layer you draw on; Show solution lays the answer over the puzzle.',
      'Share names the puzzle and copies its links; Test solve opens it on the solve page.',
      'Saved puzzles keeps every puzzle you change in this browser. Load opens an edit link or a puzz.link link as a new one.'
    ])
    await closeSettings(page)
  })

  it('keeps only the history and leave-the-page rows in Progress', async () => {
    await openSettings(page)
    const progress = await showSection(page, 'Progress')
    assert.deepEqual(await progress.locator('wa-switch, wa-button').allTextContents(),
      ['Save a copy to the browser history on every save', 'Ask before leaving the page'])
    await closeSettings(page)
  })

  it('says what Clear saved settings leaves', async () => {
    await openSettings(page)
    const panel = await showSection(page, 'Setter')
    await panel.getByRole('button', { name: 'Clear saved settings' }).click()
    const question = page.locator('wa-dialog[label="Go back to the defaults?"]')
    await page.getByRole('button', { name: 'Cancel' }).waitFor()
    assert.equal(await question.evaluate((host) => [...host.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join('')),
      'This removes the settings saved in this browser, for this page and the solve page, the saved Tab set included. Puzzles, progress, pin presets, theme, layout and this page\'s other settings stay.')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Cancel' }).waitFor({ state: 'hidden' })
    await closeSettings(page)
  })

  it('lists the eight sections with Setter and Keyboard in place, and keeps About reachable in a short window', async () => {
    await openSettings(page)
    assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Page', 'Board', 'Checking', 'Progress', 'Setter', 'Keyboard', 'Help', 'About'])
    await page.setViewportSize({ width: DESK_SIZE.viewport.width, height: 360 })
    await settleTo(() => page.evaluate(() => Math.round(document.querySelector('wa-dialog[open] .ui-set').getBoundingClientRect().height)), 252, '70vh in a short window')
    const aboutTab = page.getByRole('tab', { name: 'About', exact: true })
    await aboutTab.scrollIntoViewIfNeeded()
    const visible = await page.evaluate(() => {
      const box = document.querySelector('wa-dialog[open] .ui-set').getBoundingClientRect()
      const last = [...document.querySelectorAll('wa-dialog[open] [role="tab"]')].at(-1).getBoundingClientRect()
      return last.top >= box.top - 1 && last.bottom <= box.bottom + 1
    })
    assert.equal(visible, true, 'About scrolls inside the eight-section rail')
    assert.equal(await (await showSection(page, 'About')).isVisible(), true)
  })
})

describe('the solve page beside the setter settings', () => {
  it('has no Setter section, no middle button setting and no Tab set button', async () => {
    const solve = await openSolvePage(browser(), await makeNumberSolveLink(browser()))
    try {
      assert.equal(await barButton(solve.page, 'Tab set').count(), 0)
      assert.equal(await solve.page.evaluate(() => 'mousemiddle_button' in engine.getSettings()), false)
      await openSettings(solve.page)
      assert.deepEqual(await solve.page.getByRole('tab').allTextContents(), ['Page', 'Board', 'Checking', 'Progress', 'Keyboard', 'Help', 'About'])
    } finally {
      await solve.context.close()
    }
  })
})
