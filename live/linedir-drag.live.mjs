// Line + direction marks (combi/linedir): a right-button drag through cell centres draws the line and an arrowhead the way
// of the drag on each edge it crosses, in one stroke (zwegner's change, #717). A left-button or touch drag still draws a
// plain line, and a right click on an edge still cycles its marks.
import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'
import { board, linkFromNewBoard, openPenpa, openSolvePage, useBrowser } from './page.mjs'
import { cellPixel, pointPixel } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const SIZE = 4
const at = (row, column) => (row - 1) * SIZE + (column - 1)
const STROKE = [at(1, 1), at(1, 2), at(1, 3), at(2, 3)]
const SQUARE = [at(1, 1), at(1, 2), at(2, 2), at(2, 1), at(1, 1)]

// Penpa+'s arrowheads on an edge, by the way they point.
const RIGHT = [7, 'inequality', 2]
const LEFT = [5, 'inequality', 2]
const DOWN = [8, 'inequality', 2]
const CROSS = 98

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

// The point halfway between two cells' centres: the edge they share.
const edgeBetween = (page, a, b) => page.evaluate(([a, b]) => {
  const [p, q] = [pu.point[pu.centerlist[a]], pu.point[pu.centerlist[b]]]
  return pu.point.findIndex((point) => point && point.x === (p.x + q.x) / 2 && point.y === (p.y + q.y) / 2)
}, [a, b])

// index.html has no bridge, so the tool is chosen and undo is called as Penpa+'s own buttons do.
const useLinedir = (page) => page.evaluate(() => { pu.mode_set('combi'); pu.subcombimode('linedir') })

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
async function marks (page) {
  const { entered } = await board(page)
  return { line: entered.line, symbol: entered.symbol }
}

async function expectedStroke (page, cells, arrows) {
  const line = {}
  const symbol = {}
  for (let i = 1; i < cells.length; i++) {
    line[await lineKey(page, cells[i - 1], cells[i])] = 3
    if (arrows) symbol[await edgeBetween(page, cells[i - 1], cells[i])] = arrows[i - 1]
  }
  return { line, symbol }
}

const PAGES = {
  'index.html': (query) => openPenpa(browser(), query),
  'solve.html': (query) => openSolvePage(browser(), query)
}

let query
const queryOf = async () => { query ??= linkFromNewBoard(browser(), squareAnswerLinkInPage, { size: SIZE, square: SQUARE }); return query }

for (const [name, open] of Object.entries(PAGES)) {
  describe(`Line + direction marks on ${name}`, () => {
    const opened = []
    after(async () => { await Promise.all(opened.map((o) => o.context.close())) })

    async function fresh () {
      const o = await open(await queryOf())
      opened.push(o)
      await useLinedir(o.page)
      return o.page
    }

    it('draws the line and its arrowheads in one right-button drag', async () => {
      const page = await fresh()
      await drag(page, STROKE, 'right')
      assert.deepEqual(await marks(page), await expectedStroke(page, STROKE, [RIGHT, RIGHT, DOWN]))
    })

    it('deletes the line and arrowheads with a right drag that starts on a same-way arrowhead', async () => {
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

    it('takes back a whole right-drag stroke in one undo', async () => {
      const page = await fresh()
      await drag(page, STROKE, 'right')
      await page.evaluate(() => pu.undo())
      assert.deepEqual(await marks(page), { line: {}, symbol: {} })
    })

    it('draws a plain line with a left-button drag', async () => {
      const page = await fresh()
      await drag(page, STROKE, 'left')
      assert.deepEqual(await marks(page), await expectedStroke(page, STROKE))
    })

    it('cycles an edge × → arrowhead → the other way → clear on a right click', async () => {
      const page = await fresh()
      const edge = await edgeBetween(page, at(1, 1), at(1, 2))
      const seen = []
      for (let i = 0; i < 4; i++) {
        await rightClickAt(page, edge)
        const { line, symbol } = await marks(page)
        seen.push(line[edge] ?? symbol[edge] ?? null)
      }
      assert.deepEqual(seen, [CROSS, LEFT, RIGHT, null])
    })

    it('solves the answer with a loop drawn by a right drag, as by a left drag', async () => {
      for (const button of ['left', 'right']) {
        const page = await fresh()
        await drag(page, SQUARE, button)
        await settleTo(() => page.evaluate(() => pu.sol_flag), 1)
      }
    })
  })
}

// A phone's touch drag goes through the same handlers as on the day zwegner's change was reverted for breaking mobile
// (swaroopg92/penpa-edit#184): it must still draw a plain line. index.html is the page a phone stays on.
describe('Line + direction marks under a touch drag on index.html', () => {
  const PHONE = {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
    hasTouch: true
  }

  it('draws a plain line, no arrowheads', async (t) => {
    const { context, page } = await openPenpa(browser(), await queryOf(), { contextOptions: PHONE })
    t.after(() => context.close())
    await useLinedir(page)
    assert.equal(await page.evaluate(() => window.ondown_key), 'touchstart', 'the page takes the phone path')
    const cdp = await context.newCDPSession(page)
    const points = []
    for (const cell of STROKE) points.push(await cellPixel(page, cell))
    const touch = (type, { x, y }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    await touch('touchStart', points[0])
    for (let i = 1; i < points.length; i++) {
      for (let s = 1; s <= 8; s++) {
        const [p, q] = [points[i - 1], points[i]]
        await touch('touchMove', { x: p.x + (q.x - p.x) * s / 8, y: p.y + (q.y - p.y) * s / 8 })
      }
    }
    await touch('touchEnd', points.at(-1))
    assert.deepEqual(await marks(page), await expectedStroke(page, STROKE))
  })
})
