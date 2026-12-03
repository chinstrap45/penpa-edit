// The marks of a selected cell and of the cursor, read as pixels off the board's canvas.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { linkFromNewBoard, openPenpa, openSolvePage, puzzleSolveLinkInPage, setTool, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const MARK_BLUE = 'oklch(0.55 0.13 255)'
// Penpa+'s dark blue for the cursor of a Shape while its panel is shown.
const PANEL_CURSOR_BLUE = '#00008b'
// Penpa+'s surface style 4 is black.
const BLACK_SURFACE = 4
// Wide enough that the white rim round the blue covers whole pixels.
const CELL_PX = 120
// A cell clear of the frame on a 9x9 board, and its left neighbour.
const CELL = 40
const LEFT_OF_CELL = 39

// Runs in the page: puts the marks on the board as the tool in use keeps them, and redraws. `at` is the point marked.
function markInPage ({ cell, left, px, shade, at }) {
  if (typeof engine !== 'undefined') engine.setCellSize(px)
  for (const index of shade === null ? [] : [cell, left]) pu.pu_q.surface[pu.centerlist[index]] = shade
  const centre = pu.centerlist[cell]
  const point = at === 'cell' ? centre : pu.point[centre].surround[0]
  pu.cursol = point
  pu.cursolS = at === 'quarter' ? pu.point[centre].surround[0] : null
  pu.selection = [at === 'quarter' ? centre : point]
  pu.redraw()
}

// Runs in the page: how many pixels of a square round `at` are the mark's blue and how many are red or orange, and the
// pixels of a row from the left neighbour into the cell, each as 'blue', 'white' or 'other'.
function readInPage ({ cell, blue, at }) {
  const scratch = document.createElement('canvas').getContext('2d')
  scratch.fillStyle = blue
  scratch.fillRect(0, 0, 1, 1)
  const want = scratch.getImageData(0, 0, 1, 1).data
  const centre = pu.point[pu.centerlist[cell]]
  const spot = at === 'cell' ? centre : pu.point[centre.surround[0]]
  const size = pu.size * pu.resol
  const isBlue = (d, i) => [0, 1, 2].every((c) => Math.abs(d[i + c] - want[c]) <= 6)
  const kind = (d, i) => isBlue(d, i) ? 'blue' : [0, 1, 2].every((c) => d[i + c] >= 235) ? 'white' : 'other'
  const side = Math.round(size * 1.6)
  const square = pu.ctx.getImageData(Math.round(spot.x * pu.resol - side / 2), Math.round(spot.y * pu.resol - side / 2), side, side).data
  let blues = 0
  let warm = 0
  for (let i = 0; i < square.length; i += 4) {
    if (isBlue(square, i)) blues++
    if (square[i + 3] > 0 && square[i] - square[i + 2] > 12) warm++
  }
  const row = pu.ctx.getImageData(Math.round(centre.x * pu.resol - size * 0.6), Math.round(centre.y * pu.resol), Math.round(size * 0.3), 1).data
  const across = []
  for (let i = 0; i < row.length; i += 4) across.push(kind(row, i))
  return { blues, warm, across }
}

async function marked (page, { tool, shade = null, at = 'cell' }) {
  if (tool) await setTool(page, tool)
  await page.evaluate(markInPage, { cell: CELL, left: LEFT_OF_CELL, px: CELL_PX, shade, at })
  return page.evaluate(readInPage, { cell: CELL, blue: MARK_BLUE, at })
}

const SUDOKU_TOOL = { mode: 'sudoku', submode: '1' }
// Number's side sub-mode keeps one cursor, not a selection.
const NUMBER_SIDE = { mode: 'number', submode: '9' }
const NUMBER_QUARTER = { mode: 'number', submode: '3' }
const NUMBER_NORMAL = { mode: 'number', submode: '1' }

describe('the selection and cursor marks of solve.html', () => {
  let link
  before(async () => {
    link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', size: 9 })
  })

  const open = async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    return page
  }

  for (const [name, tool] of [['a selected cell, with a Sudoku tool', SUDOKU_TOOL], ['Number\'s cursor', NUMBER_SIDE]]) {
    it(`outline ${name}, in the blue with no red or orange round it`, async (t) => {
      const read = await marked(await open(t), { tool })
      assert.ok(read.blues > CELL_PX, `blue outline pixels, got ${read.blues}`)
      assert.equal(read.warm, 0, 'red or orange pixels round the cell')
    })

    it(`show white on both sides of the blue round ${name} on a dark-shaded cell`, async (t) => {
      const { across } = await marked(await open(t), { tool, shade: BLACK_SURFACE })
      const first = across.indexOf('blue')
      const last = across.lastIndexOf('blue')
      assert.notEqual(first, -1, 'the row crosses the blue outline')
      assert.ok(across.slice(0, first).includes('white'), `white outside the blue: ${across.join(' ')}`)
      assert.ok(across.slice(last + 1).includes('white'), `white inside the blue: ${across.join(' ')}`)
    })
  }

  for (const [name, tool, at] of [
    ['circle of a selected corner', NUMBER_NORMAL, 'corner'],
    ['diamond of a cursor on a corner', NUMBER_QUARTER, 'quarter']
  ]) {
    it(`draw the small ${name} in the blue with no red or orange round it`, async (t) => {
      const page = await open(t)
      const read = await marked(page, { tool, at })
      assert.ok(read.blues > 0, `blue pixels, got ${read.blues}`)
      assert.equal(read.warm, 0, 'red or orange pixels round the corner')
    })
  }
})

describe('the cursor of a Shape with the panel shown, on solve.html', () => {
  it('stays in Penpa+\'s dark blue', async (t) => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', size: 9 })
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    await setTool(page, { mode: 'symbol', submode: 'circle_L' })
    await page.evaluate(() => { UserSettings.panel_shown = true })
    await page.evaluate(markInPage, { cell: CELL, left: LEFT_OF_CELL, px: CELL_PX, shade: null, at: 'cell' })
    assert.ok((await page.evaluate(readInPage, { cell: CELL, blue: PANEL_CURSOR_BLUE, at: 'cell' })).blues > 0, 'dark blue pixels')
    assert.equal((await page.evaluate(readInPage, { cell: CELL, blue: MARK_BLUE, at: 'cell' })).blues, 0, 'pixels of the mark\'s blue')
  })
})

describe('the selection of index.html', () => {
  it('is still Penpa+\'s red', async (t) => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', size: 9 })
    const { context, page } = await openPenpa(browser(), link, { served: true })
    t.after(() => context.close())
    await settleTo(() => page.evaluate(() => pu.centerlist.length), 81, 'the board is loaded (the premise)')
    await page.evaluate(() => pu.mode_set('sudoku'))
    const read = await marked(page, {})
    assert.ok(read.warm > 0, 'red pixels round the cell')
    assert.equal(read.blues, 0, 'no pixel of the solve page\'s blue')
  })
})
