// The Setter page's Tab set dialog and setter settings (#733, spec #723): the Tab set the solve link carries to a solver, the middle mouse
// button's action on the board, and Penpa+'s "clear saved settings". Driven by clicks; the solve link is opened on `solve.html`.
/* global axe -- the page defines it */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { addContrastHelpers, animationsDone, setTheme, barButton, openPenpa, openSettings, closeSettings, flipSettingsSwitch, makeNumberSolveLink, openSolvePage, savedSetting, saveSetting, showSection, useBrowser, waitForDesk, DESK_SIZE, chooseSetterItem, setterMenuItem } from './page.mjs'
import { AXE_SOURCE, contrastViolations } from './contrast.mjs'
import { cellPixel } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, hashOf } from './setter-page.mjs'

const browser = useBrowser()

const CHOSEN = ['Surface', 'Number Normal', 'Sudoku Normal']
const CHOSEN_TOOLS = [{ mode: 'surface', submode: null }, { mode: 'number', submode: '1' }, { mode: 'sudoku', submode: '1' }]
const SWITCHES_LAYER = 'Switches Problem / Solution'

const tabDialog = (page) => page.locator('wa-dialog.ui-tab-set')
const tabBox = (page, name) => tabDialog(page).getByRole('checkbox', { name, exact: true })
const familyBox = (page, family) => tabBox(page, `${family}, all`)
const familyHeader = (page, family) => tabDialog(page).getByRole('button', { name: family, exact: true })
const familyBadge = (page, family) => tabDialog(page).locator(`.ui-tl1:has(.ui-tab-toggle[aria-label="${family}"]) .ui-tab-count`)
const tabSetting = (page) => page.evaluate(() => UserSettings.tab_settings)
const boxState = (box) => box.evaluate((input) => ({ checked: input.checked, indeterminate: input.indeterminate }))
const shownFamilies = (page) => tabDialog(page).locator('.ui-tab-toggle:visible').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))
const openFamilies = (page) => tabDialog(page).locator('.ui-tab-toggle[aria-expanded="true"]:visible').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))
const shownTools = (page) => tabDialog(page).locator('.ui-tab-leaf:visible input').evaluateAll((all) => all.map((i) => i.getAttribute('aria-label')))
const FAMILIES = ['Shading', 'Lines', 'Edges and walls', 'Numbers', 'Sudoku', 'Shapes and objects', 'Other']
const LINES = ['Line Normal', 'Line Diagonal', 'Line Free', 'Line Middle', 'Line Helper']

async function openTabSetDialog (page) {
  await chooseSetterItem(page, 'Tab set')
  await familyHeader(page, 'Shading').waitFor()
}

// Every family open, so a test can tick any tool.
async function openFamiliesAll (page) {
  for (const family of FAMILIES) {
    const header = familyHeader(page, family)
    if (await header.getAttribute('aria-expanded') === 'false') await header.click()
  }
}

async function openTabSet (page) {
  await openTabSetDialog(page)
  await openFamiliesAll(page)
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
    const ticked = () => tabDialog(page).locator('.ui-tab-leaf input:checked').evaluateAll((all) => all.map((i) => i.getAttribute('aria-label')))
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

  it('offers every mode once, in families that start closed, with the family word left off Lines, Edges and Sudoku rows', async () => {
    await openTabSetDialog(page)
    assert.deepEqual(await shownFamilies(page), FAMILIES)
    assert.deepEqual(await shownTools(page), [])
    await openFamiliesAll(page)
    const every = await page.evaluate(() => engine.getTabChoices().map((c) => c.label))
    assert.deepEqual((await shownTools(page)).sort(), every.sort())
    const rowText = (name) => tabDialog(page).locator(`.ui-tab-leaf:has(input[aria-label="${name}"])`).textContent()
    assert.equal(await rowText('Line Normal'), 'Normal')
    assert.equal(await rowText('Edge Erase'), 'Erase')
    assert.equal(await rowText('Sudoku Corner'), 'Corner')
    assert.equal(await rowText('Number L'), 'Number L')
  })

  it('ticks and clears a whole family from its box, and shows a part-ticked family as indeterminate with its count', async () => {
    await openTabSetDialog(page)
    await familyBox(page, 'Lines').check()
    assert.deepEqual(await tabSetting(page), LINES)
    assert.equal(await familyBadge(page, 'Lines').textContent(), '5')
    assert.equal(await familyBadge(page, 'Lines').getAttribute('title'), '5 of 5 on')
    await familyBox(page, 'Lines').uncheck()
    assert.deepEqual(await tabSetting(page), [])
    assert.equal(await familyBadge(page, 'Lines').isVisible(), false, 'no badge at 0')
    await familyHeader(page, 'Lines').click()
    await tabBox(page, 'Line Free').check()
    assert.deepEqual(await tabSetting(page), ['Line Free'])
    assert.deepEqual(await boxState(familyBox(page, 'Lines')), { checked: false, indeterminate: true })
    assert.equal(await familyBadge(page, 'Lines').textContent(), '1')
    assert.equal(await familyBadge(page, 'Lines').getAttribute('title'), '1 of 5 on')
    await tabDialog(page).getByRole('button', { name: 'Untick all' }).click()
    assert.deepEqual(await boxState(familyBox(page, 'Lines')), { checked: false, indeterminate: false })
    assert.equal(await familyBadge(page, 'Lines').isVisible(), false)
  })

  it('searches the tools by their full names, opening the families that match, and restores what was open when cleared', async () => {
    await openTabSetDialog(page)
    await familyHeader(page, 'Lines').click()
    const search = tabDialog(page).getByRole('textbox', { name: 'Search tools' })
    await search.pressSequentially('num')
    assert.deepEqual(await shownFamilies(page), ['Numbers'])
    assert.deepEqual(await openFamilies(page), ['Numbers'])
    assert.equal((await shownTools(page)).length, 7)
    await familyHeader(page, 'Numbers').click()
    assert.deepEqual(await openFamilies(page), ['Numbers'], 'a search holds its families open')
    await search.fill('line normal')
    assert.deepEqual(await shownTools(page), ['Line Normal'])
    await search.fill('zzz')
    assert.deepEqual(await shownFamilies(page), [])
    await tabDialog(page).getByText('No tool matches.').waitFor()
    await search.fill('')
    assert.deepEqual(await shownFamilies(page), FAMILIES)
    assert.deepEqual(await openFamilies(page), ['Lines'])
  })

  it('opens and closes a family with Enter or Space on its header, and Space on the family box only ticks it', async () => {
    await openTabSetDialog(page)
    await familyHeader(page, 'Numbers').focus()
    await page.keyboard.press('Enter')
    assert.deepEqual(await openFamilies(page), ['Numbers'])
    await page.keyboard.press('Space')
    assert.deepEqual(await openFamilies(page), [])
    await familyBox(page, 'Numbers').focus()
    await page.keyboard.press('Space')
    assert.equal(await familyBox(page, 'Numbers').isChecked(), true)
    assert.deepEqual(await openFamilies(page), [])
  })

  for (const theme of ['light', 'dark']) {
    it(`keeps the dialog's text and count badges at WCAG AA contrast in the ${theme} theme`, async () => {
      await setTheme(page, theme)
      await openTabSetDialog(page)
      await familyBox(page, 'Lines').check()
      await familyHeader(page, 'Lines').click()
      await page.addScriptTag({ path: AXE_SOURCE })
      await addContrastHelpers(page)
      await page.addStyleTag({ content: 'body.engine-mounted { height: 100vh; }' })
      await animationsDone(page)
      // The badge is one digit, which axe leaves unjudged unless told otherwise; `configure` replaces a check's options, so its
      // own thresholds are carried over. Axe then reports it as overlapped text, which `contrastViolations` measures.
      await page.evaluate(() => {
        const { options } = axe._audit.checks['color-contrast']
        axe.configure({ checks: [{ id: 'color-contrast', options: { ...options, ignoreLength: true } }] })
      })
      assert.deepEqual(await contrastViolations(page, 'wa-dialog.ui-tab-set'), [])
    })
  }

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

  it('has its own tips in the Help sheet, with no Try and no Penpa+ tip', async () => {
    await barButton(page, 'Help').click()
    const sheet = page.locator('wa-dialog[label="Help"][open]')
    await sheet.waitFor({ state: 'attached' })
    assert.deepEqual(await sheet.locator('.ui-help-tips li').allTextContents(), [
      'Recent keeps your last tools.',
      'Mode lists every tool this grid has.',
      'Show Solution lays the answer over the puzzle.',
      'Share also names the puzzle; Test solve opens it on the solve page.',
      'Saved puzzles keeps every puzzle you change in this browser. Load opens an edit link or a puzz.link link as a new one.'
    ])
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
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

  it('lists the seven sections with Setter and Keyboard in place, and keeps About reachable in a short window', async () => {
    await openSettings(page)
    assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Page', 'Board', 'Checking', 'Progress', 'Setter', 'Keyboard', 'About'])
    await page.setViewportSize({ width: DESK_SIZE.viewport.width, height: 360 })
    await settleTo(() => page.evaluate(() => Math.round(document.querySelector('wa-dialog[open] .ui-set').getBoundingClientRect().height)), 252, '70vh in a short window')
    const aboutTab = page.getByRole('tab', { name: 'About', exact: true })
    await aboutTab.scrollIntoViewIfNeeded()
    const visible = await page.evaluate(() => {
      const box = document.querySelector('wa-dialog[open] .ui-set').getBoundingClientRect()
      const last = [...document.querySelectorAll('wa-dialog[open] [role="tab"]')].at(-1).getBoundingClientRect()
      return last.top >= box.top - 1 && last.bottom <= box.bottom + 1
    })
    assert.equal(visible, true, 'About scrolls inside the seven-section rail')
    assert.equal(await (await showSection(page, 'About')).isVisible(), true)
  })
})

describe('the solve page beside the setter settings', () => {
  it('has no Setter section, no middle button setting and no Tab set menu item', async () => {
    const solve = await openSolvePage(browser(), await makeNumberSolveLink(browser()))
    try {
      assert.equal(await setterMenuItem(solve.page, 'Tab set').count(), 0)
      assert.equal(await solve.page.evaluate(() => 'mousemiddle_button' in engine.getSettings()), false)
      await openSettings(solve.page)
      assert.deepEqual(await solve.page.getByRole('tab').allTextContents(), ['Page', 'Board', 'Checking', 'Progress', 'Keyboard', 'About'])
    } finally {
      await solve.context.close()
    }
  })
})
