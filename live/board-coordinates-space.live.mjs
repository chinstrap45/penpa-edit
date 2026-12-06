// Board coordinates on a grid whose cells reach past the blank space `pu.space` leaves round it: cells Box mode put back into that space and
// a saved puzzle keeps (#702). Label positions are read against the cells Penpa+ draws. The shared reads are in board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { labelsInPage, openSolvePage, useBrowser, flipSettingsSwitch } from './page.mjs'
import { SWITCH, SLACK_PX, boardLinkOf, readCells } from './board-coordinates.mjs'
import { BOXED_SPACE_LINK } from './boxed-space-link.mjs'

const browser = useBrowser()
const GRID = { columns: 7, rows: 8 }
const BLANK_LINES = 2

describe('Board coordinates on a grid whose cells reach into its blank space (#702)', () => {
  const sorted = (set) => [...set].sort((a, b) => a - b)
  const numbers = (n) => Array.from({ length: n }, (_, i) => String(i + 1))

  const own = (labels, axis, side) => labels.filter((l) => l.axis === axis && l.side === side)

  // Every row and column Penpa+ draws is numbered, on the start side, beside or over its cells.
  async function assertNumbersPenpasLines (page) {
    const { cells } = await readCells(page)
    const keys = Object.keys(cells).map((k) => k.split(',').map(Number))
    const rows = sorted(new Set(keys.map(([r]) => r)))
    const columns = sorted(new Set(keys.map(([, c]) => c)))
    const labels = await page.evaluate(labelsInPage)
    for (const side of ['start', 'end']) {
      assert.deepEqual(own(labels, 'row', side).map((l) => l.text), numbers(rows.length), `row labels on the ${side} side`)
      assert.deepEqual(own(labels, 'column', side).map((l) => l.text), numbers(columns.length), `column labels on the ${side} side`)
    }
    own(labels, 'row', 'start').forEach((l, j) => {
      const cell = cells[`${rows[j]},${columns[0]}`]
      assert.ok(Math.abs(l.cy - (cell.top + cell.bottom) / 2) <= SLACK_PX, `row ${j + 1} label is beside its row: ${l.cy} vs ${(cell.top + cell.bottom) / 2}`)
    })
    own(labels, 'column', 'start').forEach((l, i) => {
      const cell = cells[`${rows[0]},${columns[i]}`]
      assert.ok(Math.abs(l.cx - (cell.left + cell.right) / 2) <= SLACK_PX, `column ${i + 1} label is over its column: ${l.cx} vs ${(cell.left + cell.right) / 2}`)
    })
  }

  it('numbers all 12 rows of the reported puzzle, the 12th on the row of cells with the two 4 clues', async () => {
    const { context, page } = await openSolvePage(browser(), BOXED_SPACE_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertNumbersPenpasLines(page)
    const labels = await page.evaluate(labelsInPage)
    assert.deepEqual(own(labels, 'row', 'start').map((l) => l.text), numbers(12), 'rows 1 to 12')
    assert.deepEqual(own(labels, 'column', 'start').map((l) => l.text), numbers(12), 'columns 1 to 12')
    const clues = await page.evaluate(() => {
      const lastRow = Math.floor(Math.max(...pu.centerlist) / pu.nx0)
      return Object.keys(pu.pu_q.number).filter((id) => Math.floor(id / pu.nx0) === lastRow).map((id) => pu.pu_q.number[id][0])
    })
    assert.deepEqual(clues, ['4', '4'], 'the last row of cells holds the two 4 clues')
    await context.close()
  })

  for (const [side, space] of [['top', [BLANK_LINES, 0, 0, 0]], ['bottom', [0, BLANK_LINES, 0, 0]], ['left', [0, 0, BLANK_LINES, 0]], ['right', [0, 0, 0, BLANK_LINES]]]) {
    it(`numbers exactly Penpa+'s rows and columns on a New Grid with blank space on the ${side}`, async () => {
      const link = await boardLinkOf(browser(), { ...GRID, space })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await assertNumbersPenpasLines(page)
      await context.close()
    })

    it(`numbers a line of cells Box mode put back into the blank space on the ${side}`, async () => {
      const link = await boardLinkOf(browser(), { ...GRID, space, added: [side[0]] })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await assertNumbersPenpasLines(page)
      const labels = await page.evaluate(labelsInPage)
      const [axis, size] = side === 'top' || side === 'bottom' ? ['row', GRID.rows] : ['column', GRID.columns]
      assert.equal(own(labels, axis, 'start').length, size - BLANK_LINES + 1, `one line of the blank ${axis}s is back`)
      await context.close()
    })
  }
})
