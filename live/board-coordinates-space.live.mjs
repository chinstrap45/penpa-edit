// Board coordinates on a grid whose cells reach past the blank space `pu.space` leaves round it: cells Box mode put back into that space and
// a saved puzzle keeps (#702). Label positions are read against the cells Penpa+ draws. The shared reads are in board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { labelsInPage, linkFromNewBoard, openSolvePage, useBrowser, flipSettingsSwitch } from './page.mjs'
import { SWITCH, SLACK_PX, readCells } from './board-coordinates.mjs'
import { BOXED_SPACE_LINK } from './boxed-space-link.mjs'

const browser = useBrowser()
describe('Board coordinates on a grid whose cells reach into its blank space (#702)', () => {
  // Runs in the page: a New Grid of `columns` x `rows` with `space` blank lines on each side ([top, bottom, left, right]), and, for
  // each side in `added`, the line of cells just past the grid put back, as Box mode does. Returns the link of it.
  function spacedBoardInPage ({ columns, rows, space, added }) {
    document.getElementById('gridtype').value = 'square'
    UserSettings.gridtype = 'square'
    document.getElementById('nb_size1').value = columns
    document.getElementById('nb_size2').value = rows
    space.forEach((n, i) => { document.getElementById(`nb_space${i + 1}`).value = n })
    create_newboard()
    const [top, bottom, left, right] = pu.space
    const [firstRow, lastRow] = [2 + top, pu.ny0 - 3 - bottom]
    const [firstColumn, lastColumn] = [2 + left, pu.nx0 - 3 - right]
    const line = { t: [firstRow - 1, firstRow - 1, firstColumn, lastColumn], b: [lastRow + 1, lastRow + 1, firstColumn, lastColumn], l: [firstRow, lastRow, firstColumn - 1, firstColumn - 1], r: [firstRow, lastRow, lastColumn + 1, lastColumn + 1] }
    for (const side of added) {
      const [fromRow, toRow, fromColumn, toColumn] = line[side]
      for (let j = fromRow; j <= toRow; j++) for (let i = fromColumn; i <= toColumn; i++) pu.centerlist.push(i + j * pu.nx0)
    }
    pu.centerlist.sort((a, b) => a - b)
    const url = pu.maketext_solve()
    return url.slice(url.indexOf('#'))
  }

  const sorted = (set) => [...set].sort((a, b) => a - b)
  const numbers = (n) => Array.from({ length: n }, (_, i) => String(i + 1))

  // Every row and column Penpa+ draws is numbered, on the start side, beside or over its cells.
  async function assertNumbersPenpasLines (page) {
    const { cells } = await readCells(page)
    const keys = Object.keys(cells).map((k) => k.split(',').map(Number))
    const rows = sorted(new Set(keys.map(([r]) => r)))
    const columns = sorted(new Set(keys.map(([, c]) => c)))
    const labels = await page.evaluate(labelsInPage)
    const own = (axis, side) => labels.filter((l) => l.axis === axis && l.side === side)
    for (const side of ['start', 'end']) {
      assert.deepEqual(own('row', side).map((l) => l.text), numbers(rows.length), `row labels on the ${side} side`)
      assert.deepEqual(own('column', side).map((l) => l.text), numbers(columns.length), `column labels on the ${side} side`)
    }
    own('row', 'start').forEach((l, j) => {
      const cell = cells[`${rows[j]},${columns[0]}`]
      assert.ok(Math.abs(l.cy - (cell.top + cell.bottom) / 2) <= SLACK_PX, `row ${j + 1} label is beside its row: ${l.cy} vs ${(cell.top + cell.bottom) / 2}`)
    })
    own('column', 'start').forEach((l, i) => {
      const cell = cells[`${rows[0]},${columns[i]}`]
      assert.ok(Math.abs(l.cx - (cell.left + cell.right) / 2) <= SLACK_PX, `column ${i + 1} label is over its column: ${l.cx} vs ${(cell.left + cell.right) / 2}`)
    })
  }

  it('numbers all 12 rows of the reported puzzle, the last on the row with the two 4 clues', async () => {
    const { context, page } = await openSolvePage(browser(), BOXED_SPACE_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertNumbersPenpasLines(page)
    const labels = await page.evaluate(labelsInPage)
    assert.deepEqual(labels.filter((l) => l.axis === 'row' && l.side === 'start').map((l) => l.text), numbers(12), 'rows 1 to 12')
    assert.deepEqual(labels.filter((l) => l.axis === 'column' && l.side === 'start').map((l) => l.text), numbers(12), 'columns 1 to 12')
    await context.close()
  })

  for (const [side, space] of [['top', [2, 0, 0, 0]], ['bottom', [0, 2, 0, 0]], ['left', [0, 0, 2, 0]], ['right', [0, 0, 0, 2]]]) {
    it(`numbers exactly Penpa+'s rows and columns on a New Grid with blank space on the ${side}`, async () => {
      const link = await linkFromNewBoard(browser(), spacedBoardInPage, { columns: 7, rows: 8, space, added: [] })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await assertNumbersPenpasLines(page)
      await context.close()
    })

    it(`numbers a line of cells Box mode put back into the blank space on the ${side}`, async () => {
      const link = await linkFromNewBoard(browser(), spacedBoardInPage, { columns: 7, rows: 8, space, added: [side[0]] })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await flipSettingsSwitch(page, 'Number the inner grid only')
      await assertNumbersPenpasLines(page)
      const labels = await page.evaluate(labelsInPage)
      const axis = side === 'top' || side === 'bottom' ? 'row' : 'column'
      assert.equal(labels.filter((l) => l.axis === axis && l.side === 'start').length, (axis === 'row' ? 8 : 7) - 1, `one line of the 2 blank ${axis}s is back`)
      await context.close()
    })
  }
})
