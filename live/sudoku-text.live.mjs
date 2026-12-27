// Why live: the import writes through Penpa+'s board and undo history, which only a booted page has, and the dialog is the page's.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { allowClipboard, chooseSetterItem, DESK_SIZE, linkFromNewBoard, openPenpa, readClipboard, setterMenuItem, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

// Made up, and no real puzzle: the digits of a 9x9 grid in one line, 0 and . for empty.
const NINE = '12.....4..5..8..1...9..2..3...7..1..6..........4..9..28..1..5......6..3..2....7..'.padEnd(81, '.').slice(0, 81)
const zeros = (line) => line.replaceAll('.', '0')

const dialogOf = (page) => page.locator('wa-dialog.ui-sudoku-text')
const textBox = (page) => dialogOf(page).getByRole('textbox', { name: 'Sudoku text' })
const press = (page, name) => dialogOf(page).getByRole('button', { name, exact: true }).click()

async function openGrid (form, gridtype = 'square') {
  const link = await linkFromNewBoard(browser(), ({ gridtype, form }) => {
    UserSettings.gridtype = gridtype
    create_newboard(undefined, { ...newgrid_form(), ...form })
    const url = pu.maketext()
    return url.slice(url.indexOf('#'))
  }, { gridtype, form })
  const opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
  await waitForDesk(opened.page)
  return opened
}

const openSquare = (columns, rows = columns, space) => openGrid({ size1: columns, size2: rows, ...(space ? { space } : {}) })

// In a page: the digits of a layer as rows of the drawn grid, '.' for a cell with none.
function rowsInPage (layer) {
  const rows = []
  for (let j = 2; j < pu.ny0 - 2; j++) {
    let row = ''
    for (let i = 2; i < pu.nx0 - 2; i++) row += pu[layer].number[i + j * pu.nx0]?.[0] ?? '.'
    rows.push(row)
  }
  return rows
}
const rows = (page, layer = 'pu_q') => page.evaluate(rowsInPage, layer)
const chunks = (line, size) => line.match(new RegExp(`.{${size}}`, 'g'))

async function openDialog (page) {
  await chooseSetterItem(page, 'Sudoku text')
  await textBox(page).waitFor()
}

async function importText (page, text) {
  await textBox(page).fill(text)
  await press(page, 'Import')
}

describe('Sudoku text', () => {
  for (const [size, line] of [[9, NINE], [4, '1..2..3..4......'], [6, '12....3....4.5....6....1......2...3.']]) {
    it(`imports ${size * size} digits into a ${size}x${size} grid and exports the same line`, async () => {
      const { page, context } = await openSquare(size)
      await allowClipboard(context)
      await openDialog(page)
      await importText(page, zeros(line))
      await settleTo(() => rows(page), chunks(line, size))
      await press(page, 'Export')
      assert.equal(await textBox(page).inputValue(), zeros(line))
      await press(page, 'Copy')
      await settleTo(() => readClipboard(page), zeros(line))
    })
  }

  it('lands a spreadsheet block with empty cells in the right cells, leaving the others, in one undo step', async () => {
    const { page } = await openSquare(9)
    await openDialog(page)
    await importText(page, '9999')
    await settleTo(() => rows(page).then((r) => r.slice(0, 2)), ['99.......', '99.......'])
    const before = await rows(page)
    const block = ['1\t\t\t\t\t\t\t\t2', '\t3\t\t\t\t\t\t\t', '\t\t\t\t\t\t\t\t', ...Array(5).fill('\t\t\t\t\t\t\t\t'), '\t\t\t\t4\t\t\t\t5'].join('\r\n') + '\r\n'
    await importText(page, block)
    await settleTo(() => rows(page), ['19......2', '93.......', ...Array(6).fill('.........'), '....4...5'])
    await page.evaluate(() => engine.undo())
    assert.deepEqual(await rows(page), before)
  })

  it('imports inside a blank border, from the cell the dialog names', async () => {
    const { page } = await openSquare(6, 6, [1, 1, 1, 1])
    await openDialog(page)
    const field = (name) => dialogOf(page).getByRole('spinbutton', { name })
    assert.deepEqual([await field('First row').inputValue(), await field('First column').inputValue()], ['2', '2'])
    await importText(page, '1234\n..12\n3.\n...4')
    await settleTo(() => rows(page), ['......', '.1234.', '...12.', '.3....', '....4.', '......'])
    await press(page, 'Export')
    assert.equal(await textBox(page).inputValue(), '1234001230000004')
    // A field left empty starts inside the border too.
    await field('First row').fill('')
    await field('First column').fill('')
    await importText(page, '9999')
    await settleTo(() => rows(page).then((r) => r.slice(0, 3)), ['......', '.9934.', '.9912.'])
    await page.evaluate(() => engine.undo())
    await field('First row').fill('1')
    await field('First column').fill('1')
    await importText(page, '5678')
    await settleTo(() => rows(page).then((r) => r.slice(0, 3)), ['56....', '78234.', '...12.'])
  })

  it('writes the layer being edited, and counts small marks as empty', async () => {
    const { page } = await openSquare(4)
    await openDialog(page)
    await importText(page, '1...............')
    await settleTo(() => rows(page).then((r) => r[0]), '1...')
    await page.evaluate(() => engine.setLayer('solution'))
    await importText(page, '2234............')
    await settleTo(() => rows(page, 'pu_a').then((r) => r[0]), '.234')
    await page.evaluate(() => {
      pu.pu_a.number[pu.centerlist[4]] = [[1, 0, 0, 0, 0, 0, 0, 0, 0, 0], 9, '7']
      pu.pu_a.number[pu.centerlist[5]] = ['12', 9, '5']
    })
    await press(page, 'Export')
    assert.equal(await textBox(page).inputValue(), '0234000000000000')
  })

  for (const [name, text, reason] of [
    ['a character that is no digit', '12-4............', '"-" is not a digit or a letter'],
    ['a line that makes no square', '12345', '5 characters do not make a square'],
    ['a grid too small for it', '.'.repeat(25), 'The grid is too small'],
    ['a block too wide', '12345\n1', 'The grid is too small'],
    ['no text', ' \n ', 'There is nothing to import']
  ]) {
    it(`says why and leaves the board alone for ${name}`, async () => {
      const { page } = await openSquare(4)
      await openDialog(page)
      await importText(page, text)
      await settleTo(async () => (await dialogOf(page).getByRole('alert').textContent()).includes(reason), true, `it says ${reason}`)
      assert.deepEqual(await rows(page), Array(4).fill('....'))
      assert.equal(await page.evaluate(() => engine.getState().canUndo), false)
    })
  }

  for (const [gridtype, form, offered] of [['sudoku', { sudoku_size: 9 }, 1], ['hex', { size1: 4, space: [0] }, 0]]) {
    it(`is ${offered ? '' : 'not '}offered on a ${gridtype} grid`, async () => {
      const { page } = await openGrid(form, gridtype)
      assert.equal(await setterMenuItem(page, 'Sudoku text').count(), offered)
    })
  }
})
