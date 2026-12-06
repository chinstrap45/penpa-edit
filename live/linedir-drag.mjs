// The cases of Line + direction marks' one-stroke right drag (#717), run on each page by its live file with that page's
// own way to choose the tool, undo and read the answer check: Penpa+'s calls on index.html, the engine API on the solve page.
import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'
import { board, linkFromNewBoard } from './page.mjs'
import { cellPixel, pointPixel } from './replay.mjs'
import { settleTo } from './settle.mjs'

const SIZE = 4
export const at = (row, column) => (row - 1) * SIZE + (column - 1)
export const STROKE = [at(1, 1), at(1, 2), at(1, 3), at(2, 3)]
const SQUARE = [at(1, 1), at(1, 2), at(2, 2), at(2, 1), at(1, 1)]

// Penpa+'s arrowheads on an edge, by the way they point.
const RIGHT = [7, 'inequality', 2]
const LEFT = [5, 'inequality', 2]
const DOWN = [8, 'inequality', 2]

// A 4x4 board whose answer is the line round the 2x2 square at its top left, checked as a loop line.
function squareAnswerLinkInPage ({ size, square }) {
  document.getElementById('nb_size1').value = size
  document.getElementById('nb_size2').value = size
  create_newboard()
  for (const box of [...document.getElementsByClassName('solcheck'), ...document.getElementsByClassName('solcheck_or')]) box.checked = false
  document.getElementById('sol_loopline').checked = true
  for (let i = 1; i < square.length; i++) pu.pu_a.line[pu.line_key(pu.centerlist[square[i - 1]], pu.centerlist[square[i]])] = 3
  const url = pu.maketext_solve_solution()
  return url.slice(url.indexOf('#'))
}

let query
export const squareAnswerLink = async (browser) => { query ??= linkFromNewBoard(browser, squareAnswerLinkInPage, { size: SIZE, square: SQUARE }); return query }

// The point halfway between two cells' centres: the edge they share.
const edgeBetween = (page, a, b) => page.evaluate(([a, b]) => {
  const [p, q] = [pu.point[pu.centerlist[a]], pu.point[pu.centerlist[b]]]
  return pu.point.findIndex((point) => point && point.x === (p.x + q.x) / 2 && point.y === (p.y + q.y) / 2)
}, [a, b])

const lineKey = (page, a, b) => page.evaluate(([a, b]) => pu.line_key(pu.centerlist[a], pu.centerlist[b]), [a, b])

async function drag (page, cells, button) {
  const first = await cellPixel(page, cells[0])
  await page.mouse.move(first.x, first.y)
  await page.mouse.down({ button })
  for (const cell of cells.slice(1)) {
    const { x, y } = await cellPixel(page, cell)
    await page.mouse.move(x, y, { steps: 8 })
  }
  await page.mouse.up({ button })
}

async function rightClickAt (page, point) {
  const { x, y } = await pointPixel(page, point)
  await page.mouse.click(x, y, { button: 'right' })
}

// The lines and edge marks entered, keyed as Penpa+ keys them.
export async function marks (page) {
  const { entered } = await board(page)
  return { line: entered.line, symbol: entered.symbol }
}

export async function expectedStroke (page, cells, arrows) {
  const line = {}
  const symbol = {}
  for (let i = 1; i < cells.length; i++) {
    line[await lineKey(page, cells[i - 1], cells[i])] = 3
    if (arrows) symbol[await edgeBetween(page, cells[i - 1], cells[i])] = arrows[i - 1]
  }
  return { line, symbol }
}

// `driver`: `open(query)` opens the page, and `useLinedir(page)`, `undo(page)` and `solved(page)` are that page's calls.
export function linedirDragCases (name, browser, driver) {
  describe(`Line + direction marks on ${name}`, () => {
    const opened = []
    after(async () => { await Promise.all(opened.map((o) => o.context.close())) })

    async function fresh () {
      const o = await driver.open(await squareAnswerLink(browser()))
      opened.push(o)
      await driver.useLinedir(o.page)
      return o.page
    }

    it('draws the line and its arrowheads in one right-button drag', async () => {
      const page = await fresh()
      await drag(page, STROKE, 'right')
      assert.deepEqual(await marks(page), await expectedStroke(page, STROKE, [RIGHT, RIGHT, DOWN]))
    })

    it('deletes the line and arrowheads with a right drag whose first segment holds the line and a same-way arrowhead', async () => {
      const page = await fresh()
      await drag(page, STROKE, 'right')
      await drag(page, STROKE, 'right')
      assert.deepEqual(await marks(page), { line: {}, symbol: {} })
    })

    it('puts its arrowhead in place of an × and turns an arrowhead the other way', async () => {
      const page = await fresh()
      await rightClickAt(page, await edgeBetween(page, at(1, 1), at(1, 2)))
      const turned = await edgeBetween(page, at(1, 2), at(1, 3))
      await rightClickAt(page, turned)
      await rightClickAt(page, turned)
      assert.deepEqual((await marks(page)).symbol, { [turned]: LEFT }, 'an × and a left arrowhead before the drag')
      await drag(page, STROKE, 'right')
      assert.deepEqual(await marks(page), await expectedStroke(page, STROKE, [RIGHT, RIGHT, DOWN]))
    })

    it('keeps a right drag that jumps to a cell not beside it as one arrowhead from the cell it started on', async () => {
      const page = await fresh()
      await drag(page, [at(2, 2), at(3, 3)], 'right')
      assert.deepEqual(await marks(page), { line: {}, symbol: { [await edgeBetween(page, at(2, 2), at(3, 2))]: DOWN } })
    })

    it('takes back a whole right-drag stroke in one undo', async () => {
      const page = await fresh()
      await drag(page, STROKE, 'right')
      await driver.undo(page)
      assert.deepEqual(await marks(page), { line: {}, symbol: {} })
    })

    it('draws a plain line with a left-button drag', async () => {
      const page = await fresh()
      await drag(page, STROKE, 'left')
      assert.deepEqual(await marks(page), await expectedStroke(page, STROKE))
    })

    it('solves the answer with a loop drawn by a right drag, as by a left drag', async () => {
      for (const button of ['left', 'right']) {
        const page = await fresh()
        await drag(page, SQUARE, button)
        await settleTo(() => driver.solved(page), true)
      }
    })
  })
}
