import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { board, currentTool, openPenpa, openSettings, openSolvePage, typedDigits, useBrowser, setShortcuts, setTool, showSection, closeSettings, SITE_NAME, controlButton } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'
import { newBoardSolveLink } from './boards.mjs'

const browser = useBrowser()

const SHEET = 'Help'
const SHORTCUTS_BUTTON = 'Keyboard shortcuts'
const GROUPS = ['Board', 'Tools', 'Page']
const CELL = 12
const PINS = ['Line Normal', 'Sudoku Corner']
const PIN_TOOLS = [{ mode: 'line', submode: '1' }, { mode: 'sudoku', submode: '2' }]

const openSolve = async () => openSolvePage(browser(), await newBoardSolveLink(browser(), PINS))
// The host, not the role: Web Awesome's inner <dialog> does not hold the slotted rows, and `[open]` is on the host while it shows.
const sheetOf = (page) => page.locator(`wa-dialog[label="${SHEET}"][open]`)
const rowsOfGroup = (page, group) => sheetOf(page).getByRole('group', { name: group }).getByRole('listitem')
const closeSheet = async (page) => {
  await page.keyboard.press('Escape')
  await sheetOf(page).waitFor({ state: 'detached' })
}
const openWithQuestionMark = async (page) => {
  await page.keyboard.press('?')
  await sheetOf(page).waitFor({ state: 'attached' })
}

describe('the Help sheet and its keyboard shortcuts', () => {
  it('? on the board opens it, with the Board, Tools and Page groups, and Penpa+ opens no sheet of its own', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate(() => pu.mode_set('line'))
    await openWithQuestionMark(page)
    for (const group of GROUPS) {
      assert.equal(await sheetOf(page).getByRole('group', { name: group }).count(), 1, `${group} group`)
    }
    assert.equal(await page.evaluate(() => engine.getState().penpaDialogOpen), false)
  })

  it('the ? button beside the gear opens it, with the tips and the welcome', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const help = controlButton(page, 'Help')
    assert.equal(await help.evaluate((node) => node.nextElementSibling?.getAttribute('data-button')), 'settings')
    await help.click()
    await sheetOf(page).waitFor({ state: 'attached' })
    assert.deepEqual(await sheetOf(page).locator('.ui-help-tips li').allTextContents(), [
      'Cards move by their titles and fold by their arrows; all but Rules close with ×, and the Cards menu brings them back.',
      'A puzzle opened in Penpa+ keeps its own progress there.'
    ])
    // The shortcuts open the sheet; the tips and the welcome's text link are at its foot.
    const parts = await sheetOf(page).evaluate((sheet) => [...sheet.children].map((child) => child.tagName === 'FIELDSET' ? child.querySelector('legend').textContent : child.className))
    assert.deepEqual(parts, [...GROUPS, 'ui-help-tips', 'ui-help-welcome'])
    const link = await sheetOf(page).getByRole('button', { name: 'Show the welcome' }).evaluate((node) => {
      const { textDecorationLine, backgroundColor, borderTopWidth } = getComputedStyle(node)
      return { textDecorationLine, backgroundColor, borderTopWidth }
    })
    assert.deepEqual(link, { textDecorationLine: 'underline', backgroundColor: 'rgba(0, 0, 0, 0)', borderTopWidth: '0px' })
    await sheetOf(page).getByRole('button', { name: 'Show the welcome' }).click()
    await page.getByRole('dialog', { name: `Welcome to ${SITE_NAME}` }).waitFor()
    await sheetOf(page).waitFor({ state: 'detached' })
  })

  it('lists every row the key owners describe, one key column and the action beside it, the state inline', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openWithQuestionMark(page)
    const described = await page.evaluate(() => window.uiKeys.groups.flatMap((group) => window.uiKeys.rowsOf(group))
      .map(({ keys, text, state }) => ({ keys: keys.split(', '), text: state ? `${text} ${state}` : text })))
    const shown = await sheetOf(page).locator('.ui-shortcut').evaluateAll((rows) => rows.map((row) => ({
      keys: [...row.querySelectorAll('kbd')].map((key) => key.textContent),
      text: row.querySelector('.ui-shortcut-text').textContent
    })))
    assert.deepEqual(shown, described)
    // A row of the pins' own table and one of keys.js's, so an empty registry cannot pass.
    assert.equal(shown.some(({ keys }) => keys.join() === 'Z X C V B N'), true)
    assert.equal(shown.some(({ keys }) => keys.join() === 'Digits,letters'), true)
    const columns = await sheetOf(page).locator('.ui-shortcut').evaluateAll((rows) => ({
      keys: [...new Set(rows.map((row) => Math.round(row.children[0].getBoundingClientRect().left)))].length,
      text: [...new Set(rows.map((row) => Math.round(row.children[1].getBoundingClientRect().left)))].length,
      beside: rows.every((row) => row.children[0].getBoundingClientRect().right < row.children[1].getBoundingClientRect().left)
    }))
    assert.deepEqual(columns, { keys: 1, text: 1, beside: true })
  })

  it('? in a text field types a ?', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate(() => {
      document.querySelector('.ui-root').insertAdjacentHTML('beforeend', '<wa-input label="Search here"></wa-input>')
    })
    const field = page.getByRole('textbox', { name: 'Search here' })
    await field.focus()
    await page.keyboard.press('?')
    assert.equal(await field.inputValue(), '?')
    assert.equal(await sheetOf(page).count(), 0, 'no sheet')
  })

  it('? in the paste-a-link box types a ?', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { solve: true })
    t.after(() => context.close())
    const box = page.getByRole('textbox', { name: 'Puzzle link' })
    await box.click()
    await page.keyboard.press('?')
    assert.equal(await box.inputValue(), '?')
  })

  it('Settings → Keyboard has a button that opens it', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    await (await showSection(page, 'Keyboard')).getByRole('button', { name: SHORTCUTS_BUTTON }).click()
    await sheetOf(page).waitFor({ state: 'attached' })
  })

  it('the switch turned off in Settings → Keyboard stops Z–N picking pins and updates the sheet', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const pressXFromSurface = async () => {
      await setTool(page, { mode: 'surface' })
      await clickCell(page, CELL)
      await page.keyboard.press('x')
      return (await currentTool(page)).mode
    }
    assert.equal(await pressXFromSurface(), 'sudoku', 'on, X picks the second pin')
    await openSettings(page)
    const keyboard = await showSection(page, 'Keyboard')
    const toggle = keyboard.locator('wa-switch', { hasText: 'Z, X, C, V, B and N shortcuts' })
    assert.equal(await toggle.count(), 1, 'the switch sits in Keyboard')
    await toggle.click()
    await closeSettings(page)
    assert.equal(await pressXFromSurface(), 'surface', 'off, X picks nothing')
    await openWithQuestionMark(page)
    const row = rowsOfGroup(page, 'Tools').filter({ hasText: 'Z X C V B N' })
    assert.match(await row.innerText(), /Off: turn it on in Settings > Keyboard/)
  })

  it('Escape closes it and the keyboard is the board\'s again', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate(() => pu.mode_set('number'))
    await clickCell(page, CELL)
    await openWithQuestionMark(page)
    await closeSheet(page)
    await page.keyboard.press('7')
    await settleTo(() => typedDigits(page), ['7'])
  })

  for (const [on, word] of [[true, 'On'], [false, 'Off']]) {
    it(`the Z X C V B N row says ${word} with the setting ${word.toLowerCase()}`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await setShortcuts(page, on)
      await openWithQuestionMark(page)
      const row = rowsOfGroup(page, 'Tools').filter({ hasText: 'Z X C V B N' })
      assert.equal(await row.count(), 1)
      assert.match(await row.innerText(), new RegExp(`\\b${word}\\b`))
      assert.equal((await row.innerText()).includes('turn it on in Settings > Keyboard'), !on, 'off, the row says where to turn it on')
    })
  }

  for (const chord of ['Control+?', 'Alt+?']) {
    it(`${chord} opens the sheet and Penpa+ opens none of its own`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await page.evaluate(() => pu.mode_set('line'))
      await page.keyboard.press(chord)
      await sheetOf(page).waitFor({ state: 'attached' })
      assert.equal(await page.evaluate(() => engine.getState().penpaDialogOpen), false)
    })
  }

  it('with no pins the sheet lists no pin keys', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate(() => window.pinList.list.replace([]))
    await openWithQuestionMark(page)
    const texts = await rowsOfGroup(page, 'Tools').allInnerTexts()
    assert.ok(texts.length > 0, 'the Tools group has rows')
    assert.deepEqual(texts.filter((text) => /Tab|Z X C V B N/.test(text)), [])
  })

  it('the Sudoku hold rows name the tools the held keys lend', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openWithQuestionMark(page)
    const texts = await rowsOfGroup(page, 'Tools').allInnerTexts()
    assert.equal(texts.some((text) => /^Shift \(hold\)\s+Corner marks while held, in Sudoku/.test(text)), true, texts.join(' | '))
    assert.equal(texts.some((text) => /^Ctrl \(hold\)\s+Centre marks while held, in Sudoku/.test(text)), true, texts.join(' | '))
  })

  describe('every group\'s keys do what the sheet says', () => {
    it('Board: a digit goes into the selected cell', async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await page.evaluate(() => pu.mode_set('number'))
      await clickCell(page, CELL)
      await openWithQuestionMark(page)
      assert.equal(await rowsOfGroup(page, 'Board').filter({ hasText: 'Digits' }).count(), 1)
      await closeSheet(page)
      await page.keyboard.press('5')
      await settleTo(() => typedDigits(page), ['5'])
    })

    it('Tools: Tab steps to the next pin', async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await clickCell(page, CELL)
      await openWithQuestionMark(page)
      assert.equal(await rowsOfGroup(page, 'Tools').filter({ hasText: 'Next pinned tool' }).count(), 1)
      await closeSheet(page)
      const before = await currentTool(page)
      await page.keyboard.press('Tab')
      const expected = PIN_TOOLS.find((tool) => tool.mode !== before.mode)
      const after = await settle(() => currentTool(page), expected)
      assert.deepEqual({ mode: after.mode, submode: after.submode }, expected)
    })

    it('Page: Ctrl+Z undoes the last entry', async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await page.evaluate(() => pu.mode_set('number'))
      await clickCell(page, CELL)
      const blank = await board(page)
      await page.keyboard.press('3')
      assert.notDeepEqual(await settle(() => board(page), blank), blank, 'the digit is in')
      await openWithQuestionMark(page)
      assert.equal(await rowsOfGroup(page, 'Page').filter({ hasText: 'Ctrl+Z' }).count(), 1)
      await closeSheet(page)
      await page.keyboard.press('Control+z')
      await settleTo(() => board(page), blank)
    })

    // Pressed in the page, in the task the sheet closes in: a key from outside rarely lands that soon.
    it('Page: Ctrl+Z undoes the last entry at the moment the sheet closes', async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await page.evaluate(() => pu.mode_set('number'))
      await clickCell(page, CELL)
      await page.keyboard.press('3')
      await settleTo(() => typedDigits(page), ['3'])
      await openWithQuestionMark(page)
      // The sheet takes the focus a frame after it opens.
      await settleTo(() => sheetOf(page).evaluate((sheet) => sheet === document.activeElement), true)
      await sheetOf(page).evaluate((sheet) => {
        new MutationObserver(() => {
          let focused = document.activeElement
          while (focused.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement
          focused.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, composed: true, cancelable: true }))
        }).observe(sheet, { attributeFilter: ['open'] })
      })
      await closeSheet(page)
      await settleTo(() => typedDigits(page), [])
    })

    it('Page: F4 pauses', async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await openWithQuestionMark(page)
      assert.equal(await rowsOfGroup(page, 'Page').filter({ hasText: 'F4' }).count(), 1)
      await closeSheet(page)
      await page.keyboard.press('F4')
      await settleTo(() => page.evaluate(() => engine.getTimer().covered), true)
    })
  })
})
