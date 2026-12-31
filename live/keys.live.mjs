import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import {
  AKARI_SOLVE, ANSWER_CELL, DESK_SIZE, afterChange, board, makeNumberSolveLink, openPenpa, openSolvePage, typeDigitInPage, typedDigits, useBrowser, waitForDesk
} from './page.mjs'
import { boardLink, openPhone } from './phone-page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const DIALOG_NAME = 'Test dialog'

const CELL = 12
const OTHER_CELL = 13

const openSolve = (query = AKARI_SOLVE) => openSolvePage(browser(), query)

const setMode = (page, mode) => page.evaluate((m) => pu.mode_set(m), mode)

const selected = async (page) => (await board(page)).selection.length

function addDialogInPage (label) {
  document.querySelector('.ui-root').insertAdjacentHTML('beforeend', `
    <wa-dialog label="${label}">
      <wa-dropdown><wa-button slot="trigger">Menu</wa-button><wa-dropdown-item value="a">Choice A</wa-dropdown-item></wa-dropdown>
      <wa-input label="Dialog text"></wa-input>
    </wa-dialog>`)
}

function addFieldsInPage () {
  document.querySelector('.ui-root').insertAdjacentHTML('beforeend', `
    <div style="position:absolute;right:0;bottom:0;z-index:2000;background:#fff">
      <wa-input label="Search tools"></wa-input>
      <wa-select label="Pick one"><wa-option value="1">One</wa-option><wa-option value="2">Two</wa-option></wa-select>
      <select aria-label="Native pick"><option>One</option><option>Two</option></select>
    </div>`)
}

function recordPreventionInPage () {
  window.preventedKeys = {}
  window.addEventListener('keydown', (e) => { window.preventedKeys[`${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.key}`] = e.defaultPrevented })
}

describe('browser keys', () => {
  for (const mode of ['sudoku', 'line']) {
    it(`F5 and Alt+Left are not prevented in ${mode} mode`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await setMode(page, mode)
      await page.evaluate(recordPreventionInPage)
      await page.keyboard.press('F5')
      await page.keyboard.press('Alt+ArrowLeft')
      const prevented = await page.evaluate(() => window.preventedKeys)
      assert.deepEqual([prevented.F5, prevented['Alt+ArrowLeft']], [false, false])
    })
  }

  it('Ctrl+D, Ctrl+digit outside Sudoku, PageDown, Home and a bare Alt are not prevented', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'number')
    await clickCell(page, CELL)
    const before = await board(page)
    await page.evaluate(recordPreventionInPage)
    const keys = ['Ctrl+d', 'Ctrl+1', 'Ctrl+9', 'PageDown', 'Home', 'F1', 'F11', 'F12', 'Alt+Alt']
    for (const key of keys) {
      await page.keyboard.press(key.replace('Ctrl', 'Control').replace('Alt+Alt', 'Alt'))
    }
    const prevented = await page.evaluate((names) => names.filter((k) => window.preventedKeys[k] !== false), keys)
    assert.deepEqual(prevented, [], 'each key was seen and left alone')
    assert.deepEqual(await board(page), before, 'none of them touched the board')
  })

  it('Ctrl+digit in Sudoku writes a centre mark and is prevented', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'sudoku')
    await clickCell(page, CELL)
    await page.evaluate(recordPreventionInPage)
    await page.keyboard.press('Control+5')
    assert.equal(await page.evaluate(() => window.preventedKeys['Ctrl+5']), true, 'the key is the board\'s')
    assert.deepEqual(Object.values((await board(page)).entered.number ?? {}), [['5', 9, '6']], 'one centre mark was written')
  })

  it('Ctrl+digit in Sudoku stays the browser\'s once the hold has ended, off the Centre tool', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'sudoku')
    await clickCell(page, CELL)
    const before = await board(page)
    await page.evaluate(recordPreventionInPage)
    await page.keyboard.down('Control')
    await page.evaluate(() => engine.releaseHolds())
    await page.keyboard.press('5')
    await page.keyboard.up('Control')
    assert.equal(await page.evaluate(() => window.preventedKeys['Ctrl+5']), false, 'the key is left alone')
    assert.deepEqual(await board(page), before, 'the board is untouched')
  })

  it('F2 and F3 do not open Penpa+\'s setter-mode question', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.keyboard.press('F2')
    await page.keyboard.press('F3')
    assert.equal(await page.evaluate(() => engine.getState().penpaDialogOpen), false)
  })
})

// The Phone page loads none of keys.js or pins.js, so a plugged-in keyboard's keys reach Penpa+'s own handler.
describe('a keyboard on the Phone page', () => {
  it('steps no Tab set, opens no clone and changes no layer', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 9 }))
    await page.evaluate(() => { pu.tab_set = ['Surface', 'Wall'] })
    const seen = () => page.evaluate(() => ({ mode: pu.mode[pu.mode.qa].edit_mode, layer: pu.mode.qa, dialog: engine.getState().penpaDialogOpen }))
    const before = await seen()
    const opened = []
    page.context().on('page', (other) => opened.push(other))
    for (const key of ['Enter', 'Control+d', 'F2', 'F3']) {
      await page.keyboard.press(key)
    }
    await afterChange(page)
    assert.deepEqual([await seen(), opened.length], [before, 0])
  })
})

describe('typing in a field', () => {
  let opened
  before(async () => {
    opened = await openSolve()
    await opened.page.evaluate(addFieldsInPage)
  })
  after(async () => { await opened?.context.close() })
  beforeEach(async () => {
    await setMode(opened.page, 'number')
    await clickCell(opened.page, CELL)
  })

  const fields = [
    { name: 'a text field', focus: (page) => page.getByRole('textbox', { name: 'Search tools' }).click() },
    { name: 'a Web Awesome select', focus: (page) => page.getByRole('combobox', { name: 'Pick one' }).focus() },
    { name: 'a native select', focus: (page) => page.getByRole('combobox', { name: 'Native pick' }).focus() }
  ]
  for (const { name, focus } of fields) {
    it(`does not change the board: ${name}`, async () => {
      const { page } = opened
      const before = await board(page)
      assert.equal(before.selection.length, 1, 'a cell is selected, so a digit would be entered')
      await focus(page)
      await page.keyboard.press('7')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Backspace')
      assert.deepEqual(await board(page), before)
    })
  }
})

describe('Escape', () => {
  it('closes a menu first, then the dialog, then clears the selection', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'number')
    await clickCell(page, CELL)
    assert.equal(await selected(page), 1)
    await page.evaluate(addDialogInPage, DIALOG_NAME)
    await page.evaluate((label) => { document.querySelector(`wa-dialog[label="${label}"]`).open = true }, DIALOG_NAME)
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME })
    await dialog.waitFor()
    await page.getByRole('button', { name: 'Menu' }).click()
    const menu = page.getByRole('menu')
    await menu.waitFor()

    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    assert.equal(await dialog.isVisible(), true, 'the dialog is still open')
    assert.equal(await selected(page), 1, 'the selection stays')

    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await selected(page), 1, 'the selection stays')

    await page.keyboard.press('Escape')
    await settleTo(() => selected(page), 0, 'with nothing else open Escape reaches Penpa+')
  })
})

describe('the solved dialog', () => {
  it('is the desk\'s own, not a Penpa+ popup, and a digit typed while it is open does not change the board', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    await page.evaluate(typeDigitInPage, { index: ANSWER_CELL, digit: '2' })
    await page.getByRole('dialog', { name: 'Puzzle solved' }).waitFor()
    assert.equal(await page.evaluate(() => engine.getState().penpaDialogOpen), false, 'no Penpa+ popup')
    const before = await board(page)
    await page.keyboard.press('5')
    await page.keyboard.press('Backspace')
    assert.deepEqual(await board(page), before)
  })
})

describe('Penpa+\'s own popups', () => {
  it('block the board\'s keys while one is open, and stop blocking when it closes', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'number')
    await clickCell(page, CELL)
    const before = await board(page)
    assert.equal(before.selection.length, 1, 'a cell is selected, so a digit would be entered')
    await page.evaluate(() => window.infoMsg('a popup'))
    await settleTo(() => page.evaluate(() => engine.getState().penpaDialogOpen), true)
    await page.keyboard.press('5')
    assert.deepEqual(await board(page), before)
    await page.evaluate(() => Swal.close())
    await settleTo(() => page.evaluate(() => engine.getState().penpaDialogOpen), false)
    await page.keyboard.press('5')
    assert.deepEqual(await typedDigits(page), ['5'])
  })
})

describe('?', () => {
  for (const mode of ['number', 'surface']) {
    it(`changes no cell and opens no Penpa+ dialog in ${mode} mode`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await setMode(page, mode)
      await clickCell(page, CELL)
      const before = await board(page)
      await page.keyboard.press('?')
      assert.deepEqual(await board(page), before)
      assert.equal(await page.evaluate(() => engine.getState().penpaDialogOpen), false, 'the engine opens no popup of its own')
    })
  }
})

describe('focus returns to the board', () => {
  it('after a board click', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'number')
    await page.evaluate(addFieldsInPage)
    await page.getByRole('combobox', { name: 'Native pick' }).focus()
    await clickCell(page, OTHER_CELL)
    await page.keyboard.press('4')
    assert.deepEqual(await typedDigits(page), ['4'])
  })

  it('after a dialog closes', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'number')
    await page.evaluate(addFieldsInPage)
    await page.evaluate(addDialogInPage, DIALOG_NAME)
    await clickCell(page, CELL)
    await page.getByRole('combobox', { name: 'Native pick' }).focus()
    await page.evaluate((label) => { document.querySelector(`wa-dialog[label="${label}"]`).open = true }, DIALOG_NAME)
    const dialog = page.getByRole('dialog', { name: DIALOG_NAME })
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    // The UI blurs the control Web Awesome handed focus back to in a later timeout, so a key pressed at once can land first.
    await settleTo(() => page.evaluate(() => document.activeElement === document.body), true)
    await page.keyboard.press('6')
    assert.deepEqual(await typedDigits(page), ['6'])
  })

  it('after a menu choice', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await setMode(page, 'number')
    await page.evaluate(addDialogInPage, DIALOG_NAME)
    await page.evaluate(() => {
      const menu = document.querySelector('wa-dialog wa-dropdown')
      const holder = document.createElement('div')
      holder.style.cssText = 'position:absolute;right:0;bottom:0;z-index:2000'
      holder.append(menu)
      document.querySelector('.ui-root').append(holder)
    })
    await clickCell(page, CELL)
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('menuitem', { name: 'Choice A' }).click()
    await settleTo(() => page.evaluate(() => document.querySelector('wa-dropdown').open), false)
    await page.keyboard.press('8')
    assert.deepEqual(await typedDigits(page), ['8'])
  })
})

describe('content keys', () => {
  const KEYS = ['5', 'ArrowRight', '7', 'Backspace', 'ArrowDown', '3', 'Delete', 'ArrowLeft', ' ', 'ArrowUp', '1']
  for (const mode of ['number', 'sudoku']) {
    it(`do on solve.html what they do on the old page: ${mode} mode`, async (t) => {
      const runs = []
      for (const solve of [false, true]) {
        const { context, page } = await openPenpa(browser(), AKARI_SOLVE, { solve, contextOptions: DESK_SIZE })
        t.after(() => context.close())
        if (solve) await waitForDesk(page)
        await setMode(page, mode)
        await page.evaluate((i) => { pu.selection = [pu.centerlist[i]]; pu.cursol = pu.centerlist[i] }, CELL)
        for (const key of KEYS) await page.keyboard.press(key)
        runs.push(await board(page))
      }
      assert.deepEqual(runs[1], runs[0])
      assert.notEqual(JSON.stringify(runs[0].entered.number ?? runs[0].entered), '{}', 'the keys entered something')
    })
  }
})

describe('every key the Help sheet lists for the board', () => {
  const SUDOKU = { mode: 'sudoku', submode: '1' }
  const NUMBER = { mode: 'number', submode: '1' }
  const MULTICOLOR = { mode: 'multicolor', submode: null }

  const opened = async (t, tool) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await page.evaluate((m) => engine.setTool(m), tool)
    await clickCell(page, CELL)
    return page
  }
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key)
    await afterChange(page)
  }
  const marks = (page) => page.evaluate(() => Object.values(pu.pu_a.number).map(([digit, , kind]) => `${digit}:${kind}`))
  const smallMarks = (page) => page.evaluate(() => Object.values(pu.pu_a.numberS).map(([digit]) => digit))

  it('is listed', async (t) => {
    const page = await opened(t, SUDOKU)
    const listed = await page.evaluate(() => window.uiKeys.groups.flatMap((group) => window.uiKeys.rowsOf(group)).flatMap(({ keys }) => keys.split(', ')))
    for (const key of ['Ctrl+Arrow keys', 'Shift+Arrow keys', 'Ctrl+A', 'Ctrl+C', 'Ctrl+X', 'Ctrl+V', 'Space', 'Ctrl+Space', 'Shift+Space', 'Shift+Delete', 'Ctrl+Delete', 'Alt+0', 'Alt+1', 'Alt+2', 'Ctrl+Y', 'Ctrl+Shift+Z']) {
      assert.equal(listed.includes(key), true, key)
    }
  })

  it('Ctrl+A selects every cell', async (t) => {
    const page = await opened(t, SUDOKU)
    await press(page, 'Control+a')
    await settleTo(() => selected(page), await page.evaluate(() => pu.centerlist.length))
  })

  for (const chord of ['Control+ArrowRight', 'Shift+ArrowRight']) {
    it(`${chord} adds the next cell to the selection`, async (t) => {
      const page = await opened(t, SUDOKU)
      assert.equal(await selected(page), 1)
      await press(page, chord)
      await settleTo(() => selected(page), 2)
    })
  }

  it('Ctrl+Shift+Z redoes', async (t) => {
    const page = await opened(t, SUDOKU)
    await press(page, '4', 'Control+z')
    await settleTo(() => typedDigits(page), [])
    await press(page, 'Control+Shift+Z')
    await settleTo(() => typedDigits(page), ['4'])
  })

  it('Ctrl+C and Ctrl+V copy a cell, Ctrl+X cuts it', async (t) => {
    const page = await opened(t, SUDOKU)
    await press(page, '4', 'Control+c')
    await clickCell(page, OTHER_CELL)
    await press(page, 'Control+v')
    await settleTo(() => typedDigits(page), ['4', '4'])
    await press(page, 'Control+x')
    await settleTo(() => typedDigits(page), ['4'])
  })

  it('Space clears what the current tool wrote', async (t) => {
    const page = await opened(t, SUDOKU)
    await press(page, '4')
    await settleTo(() => typedDigits(page), ['4'])
    await press(page, ' ')
    await settleTo(() => typedDigits(page), [])
  })

  it('Ctrl+Space clears the cell at the cursor in Number mode', async (t) => {
    const page = await opened(t, NUMBER)
    await press(page, '4')
    await settleTo(() => typedDigits(page), ['4'])
    await press(page, 'Control+ ')
    await settleTo(() => typedDigits(page), [])
  })

  for (const [chord, left] of [['Shift+Delete', [[], ['2:6']]], ['Control+Delete', [['1'], []]]]) {
    it(`${chord} clears the ${chord === 'Shift+Delete' ? 'corner' : 'centre'} marks in Sudoku`, async (t) => {
      const page = await opened(t, { mode: 'sudoku', submode: '2' })
      await press(page, '1')
      await page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '3' }))
      await press(page, '2')
      assert.deepEqual([await smallMarks(page), await marks(page)], [['1'], ['2:6']])
      await press(page, chord)
      await settleTo(async () => [await smallMarks(page), await marks(page)], left)
    })
  }

  for (const chord of ['Alt+0', 'Alt+1', 'Alt+2']) {
    it(`${chord} puts a second row colour in a Multicolour cell, and takes it out again`, async (t) => {
      const page = await opened(t, MULTICOLOR)
      const colours = () => page.evaluate(() => Object.values(pu.pu_a.surface).flat().length)
      await press(page, chord)
      await settleTo(colours, 1)
      await press(page, chord)
      await settleTo(colours, 0)
    })
  }
})
