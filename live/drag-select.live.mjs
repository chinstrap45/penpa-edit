// Real mouse moves on the solve page: which cells a drag selects depends on where each `mousemove` lands, which Node cannot drive.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardLinkOf } from './board-coordinates.mjs'
import { newBoardSolveLink, openSolvePage, setTool, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'

const browser = useBrowser()

// Indices of `pu.centerlist` on the 6x6 board, row by row.
const DOWN_RIGHT = [7, 14, 21, 28]
const DOWN_LEFT = [10, 15, 20, 25]
const ROW = [12, 13, 14, 15, 16, 17]
const COLUMN = [2, 8, 14, 20, 26, 32]
// The 3x3 block with DOWN_RIGHT's first three cells on its diagonal.
const BLOCK = [7, 8, 9, 13, 14, 15, 19, 20, 21]
const SUDOKU = { mode: 'sudoku', submode: '1' }
const NUMBER = { mode: 'number', submode: '1' }
const MOVE_PX = 4

async function withBoard (tool, act, link) {
  const { context, page } = await openSolvePage(browser(), link ?? await newBoardSolveLink(browser()))
  try {
    await setTool(page, tool)
    await act(page)
  } finally {
    await context.close()
  }
}

const selected = (page) => page.evaluate(() => pu.selection.map((num) => pu.centerlist.indexOf(num)))

// `dx` and `dy` are in cells from the cell's centre.
async function at (page, cell, dx = 0, dy = 0) {
  const [zero, one, { x, y }] = [await cellPixel(page, 0), await cellPixel(page, 1), await cellPixel(page, cell)]
  const size = one.x - zero.x
  return { x: x + dx * size, y: y + dy * size }
}

async function drag (page, from, to, { key, movePx = MOVE_PX } = {}) {
  if (key) await page.keyboard.down(key)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  const steps = movePx ? Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / movePx) : 1
  await page.mouse.move(to.x, to.y, { steps })
  await page.mouse.up()
  if (key) await page.keyboard.up(key)
}

const DIAGONALS = [['down and right', DOWN_RIGHT], ['down and left', DOWN_LEFT]]

async function assertDiagonal (page, cells, shift) {
  await drag(page, await at(page, cells[0], shift), await at(page, cells.at(-1), shift))
  assert.deepEqual(await selected(page), cells)
}

async function assertLine (page, cells, dx, dy) {
  await drag(page, await at(page, cells[0], dx, dy), await at(page, cells.at(-1), dx, dy))
  assert.deepEqual(await selected(page), cells)
}

async function assertCtrlDragTakesOffTheDiagonal (page) {
  await page.keyboard.down('Control')
  for (const cell of BLOCK) {
    const { x, y } = await at(page, cell)
    await page.mouse.click(x, y)
  }
  await page.keyboard.up('Control')
  assert.deepEqual(await selected(page), BLOCK)
  await drag(page, await at(page, 7, 0.2), await at(page, 21, 0.2), { key: 'Control' })
  assert.deepEqual(await selected(page), BLOCK.filter((cell) => !DOWN_RIGHT.includes(cell)))
}

describe('a drag that selects cells, in the Sudoku tool (#1020)', () => {
  for (const [name, cells] of DIAGONALS) {
    for (const shift of [-0.2, 0.2]) {
      for (const length of [2, 4]) {
        it(`selects only the diagonal: ${length} cells ${name}, shifted ${shift} cell`, () => withBoard(SUDOKU, (page) => assertDiagonal(page, cells.slice(0, length), shift)))
      }
    }
  }

  for (const offset of [-0.45, 0.45]) {
    it(`selects every cell of a row crossed ${offset} cell off its centre line`, () => withBoard(SUDOKU, (page) => assertLine(page, ROW, 0, offset)))
    it(`selects every cell of a column crossed ${offset} cell off its centre line`, () => withBoard(SUDOKU, (page) => assertLine(page, COLUMN, offset, 0)))
  }

  it('takes off only the diagonal with Ctrl held', () => withBoard(SUDOKU, assertCtrlDragTakesOffTheDiagonal))
})

describe("a drag that selects cells, in Number's multi-cell sub-mode (#1020)", () => {
  it('selects only the diagonal, down and right', () => withBoard(NUMBER, (page) => assertDiagonal(page, DOWN_RIGHT, 0.2)))
  it('selects only the diagonal, down and left', () => withBoard(NUMBER, (page) => assertDiagonal(page, DOWN_LEFT, -0.2)))
  it('selects every cell of a row crossed near its edge', () => withBoard(NUMBER, (page) => assertLine(page, ROW, 0, 0.45)))
  it('takes off only the diagonal with Ctrl held', () => withBoard(NUMBER, assertCtrlDragTakesOffTheDiagonal))
})

// One move straight into the corner, so no earlier move reaches the last cell.
describe('a drag the corner rule leaves alone (#1020)', () => {
  it('Alt+drag takes the rectangle up to a cell entered by its corner', () => withBoard(SUDOKU, async (page) => {
    await drag(page, await at(page, 7), await at(page, 14, 0.45, 0.45), { key: 'Alt', movePx: 0 })
    assert.deepEqual((await selected(page)).sort((a, b) => a - b), [7, 8, 13, 14])
  }))

  it('a hex grid selects a cell entered far from its centre on both axes', async () => {
    const link = await boardLinkOf(browser(), { columns: 6, rows: 6, gridtype: 'hex' })
    await withBoard(SUDOKU, async (page) => {
      const [first, second] = [14, 15]
      const [a, b] = await page.evaluate((cells) => cells.map((index) => {
        const { x, y } = pu.point[pu.centerlist[index]]
        return { x, y }
      }), [first, second])
      // In the cell's lower right, inside the hexagon: 0.36 of the gap between neighbours along each axis.
      const gap = b.x - a.x
      const size = await page.evaluate(() => pu.size)
      assert.equal(2 * 0.36 * gap / size > 0.65, true, 'the point is one the square rule would ignore')
      const [from, to] = [await cellPixel(page, first), await cellPixel(page, second)]
      const pixels = 0.36 * (to.x - from.x)
      await drag(page, from, { x: to.x + pixels, y: to.y + pixels }, { movePx: 0 })
      assert.deepEqual(await selected(page), [first, second])
    }, link)
  })
})
