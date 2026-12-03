// The outlines of a selected cell and of the cursor, made with the mouse and read as pixels off the board's canvas.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterChange, BLACK_SURFACE, boardCanvasInPage, linkFromNewBoard, openPenpa, openSolvePage, puzzleSolveLinkInPage, setTool, shadeInPage, useBrowser } from './page.mjs'

const browser = useBrowser()

const SELECTION_BLUE = 'oklch(0.55 0.13 255)'
// Wide enough that the white rim round the blue covers whole pixels.
const CELL_PX = 120
// Penpa+'s normal cell size, which index.html draws at.
const INDEX_CELL_PX = 38
const WINDOW = { viewport: { width: 1900, height: 1500 } }
// The middle cell of a 9x9 board, whose centre is the board's, and its left neighbour.
const CELL = 40
const LEFT_OF_CELL = 39
// Where a click lands, in cells from the middle cell's centre: on the centre, on its top left corner, and in its top left quarter.
// A row of pixels read for the white rim, in cells from the middle cell's centre: where it starts, its height and its length.
const ON_CELL = 0
const ON_CORNER = -0.5
const IN_QUARTER = -0.25
const ACROSS_CELL_EDGE = { from: -0.6, down: ON_CELL, length: 0.3 }
// The cursor's diamond in a quarter is a square about 0.28 cells wide round the click.
const ACROSS_DIAMOND_EDGE = { from: IN_QUARTER - 0.22, down: IN_QUARTER, length: 0.16 }

// Runs in the page, on the board's canvas: how many pixels of a square 1.6 cells wide round the click are of the colour
// `colour` and how many are red or orange, and the pixels of the row `row`, each as 'blue' (the colour `colour`), 'white'
// or 'other'.
function readInPage (canvas, { colour, cellPx, at, row }) {
  const scratch = document.createElement('canvas').getContext('2d')
  scratch.fillStyle = colour
  scratch.fillRect(0, 0, 1, 1)
  const want = scratch.getImageData(0, 0, 1, 1).data
  const scale = canvas.width / canvas.getBoundingClientRect().width
  const size = cellPx * scale
  const middle = { x: canvas.width / 2, y: canvas.height / 2 }
  const read = (x, y, w, h) => canvas.getContext('2d').getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).data
  const isColour = (d, i) => [0, 1, 2].every((c) => Math.abs(d[i + c] - want[c]) <= 6)
  const kind = (d, i) => isColour(d, i) ? 'blue' : [0, 1, 2].every((c) => d[i + c] >= 235) ? 'white' : 'other'
  const square = read(middle.x + at * size - size * 0.8, middle.y + at * size - size * 0.8, size * 1.6, size * 1.6)
  let blues = 0
  let warm = 0
  for (let i = 0; i < square.length; i += 4) {
    if (isColour(square, i)) blues++
    if (square[i + 3] > 0 && square[i] - square[i + 2] > 12) warm++
  }
  const line = read(middle.x + row.from * size, middle.y + row.down * size, row.length * size, 1)
  const across = []
  for (let i = 0; i < line.length; i += 4) across.push(kind(line, i))
  return { blues, warm, across }
}

// Clicks the board `at` cells from its centre, both across and down.
async function clickBoard (page, canvas, { cellPx, at }) {
  const box = await canvas.asElement().boundingBox()
  await page.mouse.click(box.x + box.width / 2 + at * cellPx, box.y + box.height / 2 + at * cellPx)
  await afterChange(page)
}

const readBoard = (canvas, { cellPx, at, row = ACROSS_CELL_EDGE, colour = SELECTION_BLUE }) => canvas.evaluate(readInPage, { colour, cellPx, at, row })

async function selected (page, { tool, then, shaded = false, at = ON_CELL, row }) {
  await page.evaluate((px) => engine.setCellSize(px), CELL_PX)
  if (shaded) {
    for (const index of [CELL, LEFT_OF_CELL]) await page.evaluate(shadeInPage, { index, style: BLACK_SURFACE })
  }
  await setTool(page, tool)
  const canvas = await page.evaluateHandle(boardCanvasInPage)
  await clickBoard(page, canvas, { cellPx: CELL_PX, at })
  if (then) {
    await setTool(page, then)
    await afterChange(page)
  }
  return { ...await readBoard(canvas, { cellPx: CELL_PX, at, row }), canvas }
}

const SUDOKU_TOOL = { mode: 'sudoku', submode: '1' }
// Number's quarter sub-mode keeps one cursor, not a selection, drawn as a diamond. Shape's cursor outlines the cell the
// Sudoku tool's click before it landed on.
const NUMBER_QUARTER = { mode: 'number', submode: '3' }
const NUMBER_NORMAL = { mode: 'number', submode: '1' }
const SHAPE = { mode: 'symbol', submode: 'circle_L' }

let boardLink
const link = () => (boardLink ??= linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', size: 9 }))

const open = async (t) => {
  const { context, page } = await openSolvePage(browser(), await link(), { served: true, contextOptions: WINDOW })
  t.after(() => context.close())
  return page
}

describe('the selection and cursor outlines of solve.html', () => {
  for (const [name, tools] of [
    ['a selected cell, with a Sudoku tool', { tool: SUDOKU_TOOL }],
    ['Number\'s cursor', { tool: NUMBER_QUARTER, at: IN_QUARTER, row: ACROSS_DIAMOND_EDGE }],
    ['a Shape\'s cursor', { tool: SUDOKU_TOOL, then: SHAPE }]
  ]) {
    it(`outline ${name}, in the blue with no red or orange round it`, async (t) => {
      const read = await selected(await open(t), tools)
      assert.ok(read.blues > CELL_PX, `blue outline pixels, got ${read.blues}`)
      assert.equal(read.warm, 0, 'red or orange pixels round the cell')
    })

    it(`show white on both sides of the blue round ${name} on a dark-shaded cell`, async (t) => {
      const { across } = await selected(await open(t), { ...tools, shaded: true })
      const first = across.indexOf('blue')
      const last = across.lastIndexOf('blue')
      assert.notEqual(first, -1, 'the row crosses the blue outline')
      assert.ok(across.slice(0, first).includes('white'), `white outside the blue: ${across.join(' ')}`)
      assert.ok(across.slice(last + 1).includes('white'), `white inside the blue: ${across.join(' ')}`)
    })
  }

  it('draw the small circle of a selected corner in the blue with no red or orange round it', async (t) => {
    const page = await open(t)
    await page.evaluate(() => engine.setSetting('draw_edges', true))
    const read = await selected(page, { tool: NUMBER_NORMAL, at: ON_CORNER })
    assert.ok(read.blues > 0, `blue pixels, got ${read.blues}`)
    assert.equal(read.warm, 0, 'red or orange pixels round it')
  })
})

describe('the cursor of a Shape with the panel shown, on solve.html', () => {
  it('stays in Penpa+\'s dark blue', async (t) => {
    const page = await open(t)
    await page.evaluate(() => { UserSettings.panel_shown = true })
    const read = await selected(page, { tool: SHAPE })
    const darkBlue = await page.evaluate(() => Color.BLUE_DARK_VERY)
    assert.ok((await readBoard(read.canvas, { cellPx: CELL_PX, at: ON_CELL, colour: darkBlue })).blues > 0, 'dark blue pixels')
    assert.equal(read.blues, 0, 'pixels of the selection\'s blue')
  })
})

describe('the selection of index.html', () => {
  it('is still Penpa+\'s red', async (t) => {
    const { context, page } = await openPenpa(browser(), await link(), { served: true, contextOptions: WINDOW })
    t.after(() => context.close())
    await page.locator('#mo_sudoku_lb').click()
    const canvas = await page.evaluateHandle(() => document.getElementById('canvas'))
    await clickBoard(page, canvas, { cellPx: INDEX_CELL_PX, at: ON_CELL })
    const read = await readBoard(canvas, { cellPx: INDEX_CELL_PX, at: ON_CELL })
    assert.ok(read.warm > 0, 'red pixels round the cell')
    assert.equal(read.blues, 0, 'no pixel of the solve page\'s blue')
  })
})
