// The cases of Line + direction marks' one-stroke right drag (#717), run on each page by its live file with that page's
// own way to choose the tool, undo and read the answer check: Penpa+'s calls on index.html, the engine API on the solve page.
import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'
import { board, linkFromNewBoard } from './page.mjs'
import { boardLinkOf } from './board-coordinates.mjs'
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
  return pu.point.findIndex((point) => point && point.type > 1 && Math.abs(point.x - (p.x + q.x) / 2) < 1e-6 && Math.abs(point.y - (p.y + q.y) / 2) < 1e-6)
}, [a, b])

const lineKey = (page, a, b) => page.evaluate(([a, b]) => pu.line_key(pu.centerlist[a], pu.centerlist[b]), [a, b])

// A drag through the centres of `cells`, in `steps` moves to each, pressed on the first of them or on the point `from`.
async function drag (page, cells, button, { from, steps = 8 } = {}) {
  const first = from === undefined ? await cellPixel(page, cells[0]) : await pointPixel(page, from)
  await page.mouse.move(first.x, first.y)
  await page.mouse.down({ button })
  for (const cell of from === undefined ? cells.slice(1) : cells) {
    const { x, y } = await cellPixel(page, cell)
    await page.mouse.move(x, y, { steps })
  }
  await page.mouse.up({ button })
}

async function rightClickAt (page, point) {
  const { x, y } = await pointPixel(page, point)
  await page.mouse.click(x, y, { button: 'right' })
}

const ROW = [at(1, 1), at(1, 2), at(1, 3)]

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

// `driver`: `open(query)` opens the page, and `useLinedir(page)`, `useLinex(page)`, `undo(page)` and `solved(page)` are that page's calls.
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

    it('draws the line and its arrowheads with a right drag from an edge, with no ×, and takes it all back in one undo', async () => {
      const page = await fresh()
      await drag(page, ROW.slice(1), 'right', { from: await edgeBetween(page, ROW[0], ROW[1]) })
      assert.deepEqual(await marks(page), await expectedStroke(page, ROW, [RIGHT, RIGHT]))
      await driver.undo(page)
      assert.deepEqual(await marks(page), { line: {}, symbol: {} })
    })

    it('points a right drag from an edge the way it is dragged', async () => {
      const page = await fresh()
      await drag(page, [ROW[0]], 'right', { from: await edgeBetween(page, ROW[0], ROW[1]) })
      assert.deepEqual(await marks(page), await expectedStroke(page, [ROW[1], ROW[0]], [LEFT]))
    })

    for (const [held, clicks] of [['an ×', 1], ['an arrowhead pointing the other way', 2]]) {
      it(`puts its arrowhead on a starting edge that holds ${held}`, async () => {
        const page = await fresh()
        const edge = await edgeBetween(page, ROW[0], ROW[1])
        for (let i = 0; i < clicks; i++) await rightClickAt(page, edge)
        await drag(page, ROW.slice(1), 'right', { from: edge })
        assert.deepEqual(await marks(page), await expectedStroke(page, ROW, [RIGHT, RIGHT]))
      })
    }

    it('deletes along a right drag from an edge whose segment holds the line and a same-way arrowhead', async () => {
      const page = await fresh()
      const edge = await edgeBetween(page, ROW[0], ROW[1])
      await drag(page, ROW.slice(1), 'right', { from: edge })
      await drag(page, ROW.slice(1), 'right', { from: edge })
      assert.deepEqual(await marks(page), { line: {}, symbol: {} })
    })

    it('steps an edge × → arrowhead → the other way → clear on right clicks, each on the release', async () => {
      const page = await fresh()
      const edge = await edgeBetween(page, ROW[0], ROW[1])
      const { x, y } = await pointPixel(page, edge)
      await page.mouse.move(x, y)
      const steps = [{ line: {}, symbol: {} }]
      for (let i = 0; i < 4; i++) {
        await page.mouse.down({ button: 'right' })
        assert.deepEqual(await marks(page), steps.at(-1), 'nothing on the press')
        await page.mouse.up({ button: 'right' })
        steps.push(await marks(page))
      }
      assert.deepEqual(steps.slice(1), [
        { line: { [edge]: 98 }, symbol: {} },
        { line: {}, symbol: { [edge]: LEFT } },
        { line: {}, symbol: { [edge]: RIGHT } },
        { line: {}, symbol: {} }
      ])
    })

    it('steps only the starting edge on a right press that moves along it and reaches no cell centre', async () => {
      const page = await fresh()
      const edge = await edgeBetween(page, ROW[0], ROW[1])
      const { x, y } = await pointPixel(page, edge)
      const next = await pointPixel(page, await edgeBetween(page, at(2, 1), at(2, 2)))
      await page.mouse.move(x, y)
      await page.mouse.down({ button: 'right' })
      // Penpa+ reads the edge up to 0.3 of a cell from its middle, and a cell centre past that.
      await page.mouse.move(x, y + (next.y - y) * 0.15, { steps: 4 })
      await page.mouse.up({ button: 'right' })
      assert.deepEqual(await marks(page), { line: { [edge]: 98 }, symbol: {} })
    })

    it('starts no stroke at a centre that is not beside the pressed edge', async () => {
      const page = await fresh()
      const edge = await edgeBetween(page, ROW[0], ROW[1])
      await drag(page, [at(3, 3), at(3, 4)], 'right', { from: edge, steps: 1 })
      assert.deepEqual(await marks(page), { line: { [edge]: 98 }, symbol: {} })
    })

    it('only steps a frame edge on a right drag from it into the board', async () => {
      const page = await fresh()
      const top = await page.evaluate((cell) => pu.point[pu.centerlist[cell]].neighbor[0], ROW[0])
      await drag(page, ROW.slice(0, 2), 'right', { from: top })
      const made = await marks(page)
      assert.deepEqual(Object.keys(made.line).concat(Object.keys(made.symbol)), [String(top)])
    })

    // Whether Penpa+ takes a left press on an edge as the edge or as r1c1's centre turns on a pixel (its edge zone is
    // 1% of a cell), so only the segment both give is asserted.
    it('draws a plain line with a left drag from an edge, with no mark on the edge', async () => {
      const page = await fresh()
      const edge = await edgeBetween(page, ROW[0], ROW[1])
      await drag(page, ROW.slice(1), 'left', { from: edge })
      const made = await marks(page)
      assert.deepEqual(made.symbol, {})
      assert.equal(made.line[edge], undefined)
      assert.equal(made.line[await lineKey(page, ROW[1], ROW[2])], 3)
    })

    // One move to each centre, so no move lands on a second edge.
    it('steps the starting edge on a Ctrl + left drag from it', async () => {
      const page = await fresh()
      const edge = await edgeBetween(page, ROW[0], ROW[1])
      await page.keyboard.down('Control')
      await drag(page, ROW.slice(1), 'left', { from: edge, steps: 1 })
      await page.keyboard.up('Control')
      assert.deepEqual(await marks(page), { line: { [edge]: 98 }, symbol: {} })
    })

    it('keeps Line + X marks painting × along a right drag from an edge', async () => {
      const page = await fresh()
      await driver.useLinex(page)
      const edges = [await edgeBetween(page, ROW[0], ROW[1]), await edgeBetween(page, ROW[1], ROW[2])]
      const [from, to] = [await pointPixel(page, edges[0]), await pointPixel(page, edges[1])]
      await page.mouse.move(from.x, from.y)
      await page.mouse.down({ button: 'right' })
      await page.mouse.move(to.x, to.y, { steps: 8 })
      await page.mouse.up({ button: 'right' })
      assert.deepEqual(await marks(page), { line: { [edges[0]]: 98, [edges[1]]: 98 }, symbol: {} })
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

// Hex and triangle grids (#721). `inequality` 1-6 are arrowheads 60 degrees apart; number n has its tip at (n - 1) * 60 + ARROW_ZERO
// degrees before the board's rotation and flip, read off draw_inequality in class_hex.js and class_tri.js.
const ARROW_ZERO = { hex: 180, tri: 210 }

// The arrowhead that is drawn pointing from one point to another on the page as it is now: the one whose tip, turned by
// Penpa+'s own rotate_theta as drawing turns it, lies along the step. Not the engine's formula.
const drawnArrow = (page, gridtype, from, to) => page.evaluate(([zero, from, to]) => {
  const want = Math.atan2(to.y - from.y, to.x - from.x)
  for (let n = 1; n <= 6; n++) {
    const tip = pu.rotate_theta((n - 1) * 60 + zero)
    if (Math.cos(tip) * Math.cos(want) + Math.sin(tip) * Math.sin(want) > 0.99) return [n, 'inequality', 2]
  }
  return null
}, [ARROW_ZERO[gridtype], from, to])

// Three cells in a row of neighbours near the middle of the board, as indexes into the centre list: the first, one beside it,
// and one beside that which is not the first. Each cell's centre, as Penpa+ keeps it, comes with them.
export const strokeInPage = () => {
  const centres = pu.centerlist
  const near = (id) => pu.point[id].adjacent.filter((a) => centres.includes(a))
  const first = centres[Math.floor(centres.length / 2)]
  const second = near(first)[0]
  const third = near(second).find((a) => a !== first)
  const ids = [first, second, third]
  return { cells: ids.map((id) => centres.indexOf(id)), centres: ids.map((id) => ({ x: pu.point[id].x, y: pu.point[id].y })) }
}

export const angledLink = (browser, gridtype) => boardLinkOf(browser, { columns: 5, rows: 5, gridtype })

// How the board is turned or mirrored before a case, run in the page.
const VARIANTS = {
  'as made': () => {},
  'rotated 30 degrees': () => pu.rotate_grid(30),
  'rotated 90 degrees': () => pu.rotate_grid(90),
  'flipped left to right': () => pu.rotate_LR(),
  'flipped top to bottom': () => pu.rotate_UD(),
  'rotated 60 degrees and flipped left to right': () => { pu.rotate_grid(60); pu.rotate_LR() }
}

// `driver` as in linedirDragCases, but `open` takes the link of an empty board and `offered(page)` says whether Composite offers
// the tool (a yes or no read on that page's own tool list).
export function linedirAngledCases (name, browser, driver) {
  for (const gridtype of ['hex', 'tri']) {
    describe(`Line + direction marks on a ${gridtype} grid on ${name}`, () => {
      const opened = []
      after(async () => { await Promise.all(opened.map((o) => o.context.close())) })

      async function fresh (variant = 'as made') {
        const o = await driver.open(await angledLink(browser(), gridtype))
        opened.push(o)
        await o.page.evaluate(VARIANTS[variant])
        await driver.useLinedir(o.page)
        return o.page
      }

      const expected = async (page, { cells, centres }) => {
        const arrows = [await drawnArrow(page, gridtype, centres[0], centres[1]), await drawnArrow(page, gridtype, centres[1], centres[2])]
        return expectedStroke(page, cells, arrows)
      }

      it('is offered in Composite', async () => {
        const page = await fresh()
        assert.equal(await driver.offered(page), true)
        assert.equal(await page.evaluate(() => penpa_modes[pu.gridtype].combisub.includes('linedir') && penpa_modes[pu.gridtype].li.includes('linedir')), true)
      })

      for (const variant of Object.keys(VARIANTS)) {
        it(`draws the line and an arrowhead the way of the drag on each crossed edge in one right-button drag, the board ${variant}`, async () => {
          const page = await fresh(variant)
          const stroke = await page.evaluate(strokeInPage)
          await drag(page, stroke.cells, 'right')
          const made = await marks(page)
          assert.deepEqual(made, await expected(page, stroke))
          assert.ok(Object.values(made.symbol).every((arrow) => arrow[0] >= 1), 'a drawn arrowhead for each edge')
        })
      }

      // Hand-worked: a hex cell's neighbours are at 60-degree steps and number 4 points right, 5 down and right; a tri cell's
      // neighbour below it is straight down on the screen, which number 5 points at.
      if (gridtype === 'hex') {
        it('points the arrowheads right, then down and right, for a drag east then south-east', async () => {
          const page = await fresh()
          const cells = await page.evaluate(() => {
            const middle = pu.centerlist[Math.floor(pu.centerlist.length / 2)]
            const east = pu.point[middle].adjacent[3] // adjacent lists up-left, up-right, left, right, down-left, down-right
            const southeast = pu.point[east].adjacent[5]
            return [middle, east, southeast].map((id) => pu.centerlist.indexOf(id))
          })
          await drag(page, cells, 'right')
          assert.deepEqual((await marks(page)).symbol, {
            [await edgeBetween(page, cells[0], cells[1])]: [4, 'inequality', 2],
            [await edgeBetween(page, cells[1], cells[2])]: [5, 'inequality', 2]
          })
        })
      } else {
        it('points the arrowhead down for a drag to the cell below', async () => {
          const page = await fresh()
          const cells = await page.evaluate(() => {
            // the cell nearest the middle of the list whose third neighbour, adjacent[2], is on the board and straight below it
            const below = (id) => pu.point[id].adjacent[2]
            const order = pu.centerlist.slice().sort((a, b) => Math.abs(pu.centerlist.indexOf(a) - pu.centerlist.length / 2) - Math.abs(pu.centerlist.indexOf(b) - pu.centerlist.length / 2))
            const upper = order.find((id) => pu.centerlist.includes(below(id)) && pu.point[below(id)].x === pu.point[id].x && pu.point[below(id)].y > pu.point[id].y)
            return [upper, below(upper)].map((id) => pu.centerlist.indexOf(id))
          })
          await drag(page, cells, 'right')
          assert.deepEqual((await marks(page)).symbol, { [await edgeBetween(page, cells[0], cells[1])]: [5, 'inequality', 2] })
        })
      }

      it('takes back a right-drag stroke in one undo', async () => {
        const page = await fresh()
        const stroke = await page.evaluate(strokeInPage)
        await drag(page, stroke.cells, 'right')
        await driver.undo(page)
        assert.deepEqual(await marks(page), { line: {}, symbol: {} })
      })

      it('draws a plain line with a left-button drag', async () => {
        const page = await fresh()
        const stroke = await page.evaluate(strokeInPage)
        await drag(page, stroke.cells, 'left')
        assert.deepEqual(await marks(page), await expectedStroke(page, stroke.cells))
      })

      for (const variant of ['as made', 'flipped left to right', 'rotated 30 degrees']) {
        it(`cycles × → arrowhead → the other way → clear on a right click on an edge, the arrowheads across it, the board ${variant}`, async () => {
          const page = await fresh(variant)
          const stroke = await page.evaluate(strokeInPage)
          const edge = await edgeBetween(page, stroke.cells[0], stroke.cells[1])
          const across = [await drawnArrow(page, gridtype, stroke.centres[0], stroke.centres[1]), await drawnArrow(page, gridtype, stroke.centres[1], stroke.centres[0])]
          const clicks = []
          for (let i = 0; i < 4; i++) {
            await rightClickAt(page, edge)
            clicks.push(await marks(page))
          }
          assert.deepEqual(clicks[0], { line: { [edge]: 98 }, symbol: {} })
          const [first, second] = [clicks[1].symbol[edge], clicks[2].symbol[edge]]
          assert.deepEqual([first, second].sort(), across.slice().sort(), 'both ways across the edge, one after the other')
          assert.deepEqual(clicks[1].line, {})
          assert.deepEqual(clicks[3], { line: {}, symbol: {} })
        })
      }

      it('draws the line and its arrowheads with a right drag that starts on an edge', async () => {
        const page = await fresh()
        const stroke = await page.evaluate(strokeInPage)
        await drag(page, stroke.cells.slice(1), 'right', { from: await edgeBetween(page, stroke.cells[0], stroke.cells[1]) })
        assert.deepEqual(await marks(page), await expected(page, stroke))
      })

      it('puts one arrowhead on the edge a right drag from a cell centre toward it crosses', async () => {
        const page = await fresh()
        const stroke = await page.evaluate(strokeInPage)
        const edge = await edgeBetween(page, stroke.cells[0], stroke.cells[1])
        const { x, y } = await pointPixel(page, edge)
        const from = await cellPixel(page, stroke.cells[0])
        await page.mouse.move(from.x, from.y)
        await page.mouse.down({ button: 'right' })
        // Past the edge: Penpa+ reads a drag shorter than 0.3 of a cell as none, and a tri cell's centre is 0.29 from its edges.
        await page.mouse.move(from.x + (x - from.x) * 1.35, from.y + (y - from.y) * 1.35, { steps: 8 })
        await page.mouse.up({ button: 'right' })
        assert.deepEqual(await marks(page), { line: {}, symbol: { [edge]: await drawnArrow(page, gridtype, stroke.centres[0], stroke.centres[1]) } })
      })
    })
  }
}
