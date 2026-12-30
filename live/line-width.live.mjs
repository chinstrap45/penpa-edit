import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { boardLinkOf, SWITCH, RIM_PX } from './board-coordinates.mjs'
import { afterChange, flipSettingsSwitch, loadLink, openPenpa, openSolvePage, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'
import { linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'

const browser = useBrowser()

// Penpa+'s line style 3 is the solver's green line, 3 px wide; styles 13 (bold dash) and 17 (a wall's bold dash) are already
// `(pu.size * 0.1) | 0` wide, which is 7 px at ZOOMED px a cell.
const SOLVER_LINE = 3
const SOLVER_LINE_PX = 3
const CELL_SIZED_STYLES = [13, 17]
const CELL_SIZED_PX_AT_ZOOMED = 7
const SMALL = 24
const NORMAL = 38
const ZOOMED = 76
const MIDDLE_CELL = 40
const RIGHT_OF_MIDDLE = 41
const ROW_START = 36
// Each scan is a quarter cell off the lines that cross it.
const ACROSS_SOLVER_LINE = { cell: MIDDLE_CELL, dx: 0.25, dy: 0, scan: 'down' }
const ACROSS_GRID_LINE = { cell: MIDDLE_CELL, dx: 0.5, dy: 0.25, scan: 'right' }
const ACROSS_FRAME = { cell: ROW_START, dx: -0.5, dy: 0.25, scan: 'right' }
// Growth from NORMAL to ZOOMED px a cell (Chris, 2026-11-18): the grid and frame grow half as much as the solver's line.
const SOLVER_LINE_GROWTH = 2
const FRAME_GROWTH = 1.5
const GROWTH_TOLERANCE = 0.25

// The radius each `draw_lattice` gives its points at up to NORMAL px a cell; it grows in full past that (#1239). One grid
// type per copy of `draw_lattice`, each wrapped by name, so each can break alone.
const POINT_RADII = { square: 2.1, hex: 2.1, tri: 3, pyramid: 2.1, truncated_square: 2.1, penrose_P3: 2.1 }
const POINT_GROWTH = 2
const RADIUS_TOLERANCE = 0.2
// Cells big enough that a point reaches past the margin the phone page keeps.
const HUGE = 152
const KEPT_PX = 6
// Left beside the frame line with no points drawn.

// The radius, from the area it inks, of the grid point on a corner of the middle cell, with no grid lines drawn.
function pointRadiusInPage ({ px, points }) {
  engine.setCellSize(px)
  pu.mode.grid = ['3', points ? '1' : '2', '2']
  pu.make_frameline()
  pu.redraw()
  const vertex = pu.point[pu.point[pu.centerlist[Math.floor(pu.centerlist.length / 2)]].surround[0]]
  const half = Math.ceil(pu.size * 0.2 * pu.resol)
  const { data } = pu.ctx.getImageData(Math.round(vertex.x * pu.resol) - half, Math.round(vertex.y * pu.resol) - half, half * 2, half * 2)
  let ink = 0
  for (let i = 0; i < data.length; i += 4) ink += (255 - data[i]) * data[i + 3] / (255 * 255)
  return { cellSize: engine.getState().cellSize, radius: Math.sqrt(ink / Math.PI) / pu.resol }
}

// The canvas px between the leftmost grid point's middle and where the trimmed canvas is clipped.
function trimmedRoomInPage ({ px, kept }) {
  engine.setCellSize(px)
  pu.mode.grid[1] = '1'
  pu.redraw()
  engine.setMarginKept(kept)
  const corners = pu.centerlist.flatMap((id) => pu.point[id].surround)
  return Math.min(...corners.map((id) => pu.point[id].x)) - parseFloat(pu.canvas.style.clipPath.slice('inset('.length))
}

// Each pixel is read over white, since the canvas round the board may be transparent.
function lineWidthAtInPage ({ px, solverLine, cell, dx, dy, scan }) {
  engine.setCellSize(px)
  pu.pu_a.line = {}
  if (solverLine) {
    const [a, b] = [pu.centerlist[solverLine.from], pu.centerlist[solverLine.to]].sort((x, y) => x - y)
    pu.pu_a.line[`${a},${b}`] = solverLine.style
  }
  pu.redraw()
  const centre = pu.point[pu.centerlist[cell]]
  const x = (centre.x + pu.size * dx) * pu.resol
  const y = (centre.y + pu.size * dy) * pu.resol
  const reach = pu.size * 0.4 * pu.resol
  const length = Math.round(reach * 2)
  const { data } = scan === 'down'
    ? pu.ctx.getImageData(Math.round(x), Math.round(y - reach), 1, length)
    : pu.ctx.getImageData(Math.round(x - reach), Math.round(y), length, 1)
  const fromWhite = (i) => (255 * 3 - data[i] - data[i + 1] - data[i + 2]) * data[i + 3] / 255
  let deepest = 0
  for (let i = 0; i < data.length; i += 4) deepest = Math.max(deepest, fromWhite(i))
  let run = 0
  for (let i = 0; i < data.length; i += 4) if (fromWhite(i) >= deepest / 2) run++
  return { cellSize: engine.getState().cellSize, width: run / pu.resol }
}

function setterWidthsInPage ({ px, style }) {
  if (typeof engine !== 'undefined') engine.setCellSize(px)
  else UserSettings.displaysize = px
  const scratch = document.createElement('canvas').getContext('2d')
  set_line_style(pu.ctx, style)
  set_line_style(scratch, style)
  return { cellSize: pu.size, board: pu.ctx.lineWidth, scratch: scratch.lineWidth }
}

async function radiusAt (page, px, points = true) {
  const { cellSize, radius } = await page.evaluate(pointRadiusInPage, { px, points })
  assert.equal(cellSize, px)
  return radius
}

async function widthAt (page, px, where, solverLine = null) {
  const { cellSize, width } = await page.evaluate(lineWidthAtInPage, { px, solverLine, ...where })
  assert.equal(cellSize, px)
  return width
}

describe('line widths on solve.html', () => {
  let link
  before(async () => {
    link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', size: 9 })
  })

  it(`draw a solver's line at its own width up to ${NORMAL} px a cell and twice as wide at ${ZOOMED} px`, async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    const solverLine = { from: MIDDLE_CELL, to: RIGHT_OF_MIDDLE, style: SOLVER_LINE }
    const small = await widthAt(page, SMALL, ACROSS_SOLVER_LINE, solverLine)
    const normal = await widthAt(page, NORMAL, ACROSS_SOLVER_LINE, solverLine)
    const zoomed = await widthAt(page, ZOOMED, ACROSS_SOLVER_LINE, solverLine)
    assert.ok(Math.abs(small - SOLVER_LINE_PX) <= 0.5, `${small} px at ${SMALL} px a cell, want about ${SOLVER_LINE_PX}`)
    assert.ok(Math.abs(normal - SOLVER_LINE_PX) <= 0.5, `${normal} px at ${NORMAL} px a cell, want about ${SOLVER_LINE_PX}`)
    assert.ok(Math.abs(zoomed / normal - SOLVER_LINE_GROWTH) <= GROWTH_TOLERANCE,
      `${zoomed} px at ${ZOOMED} px a cell against ${normal} px at ${NORMAL}: want about ${SOLVER_LINE_GROWTH} times`)
  })

  it(`draw the grid and the outer frame half as much wider at ${ZOOMED} px a cell, and as before at ${SMALL}`, async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    for (const [name, where] of [['grid line', ACROSS_GRID_LINE], ['outer frame', ACROSS_FRAME]]) {
      const small = await widthAt(page, SMALL, where)
      const normal = await widthAt(page, NORMAL, where)
      const zoomed = await widthAt(page, ZOOMED, where)
      assert.equal(small, normal, `the ${name} at ${SMALL} px a cell against ${NORMAL}`)
      assert.ok(Math.abs(zoomed / normal - FRAME_GROWTH) <= GROWTH_TOLERANCE,
        `the ${name}: ${zoomed} px at ${ZOOMED} px a cell against ${normal} px at ${NORMAL}: want about ${FRAME_GROWTH} times`)
    }
  })

  it(`draw a square grid's points at their own radius up to ${NORMAL} px a cell and twice it at ${ZOOMED} px`, async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    for (const [px, want] of [[SMALL, POINT_RADII.square], [NORMAL, POINT_RADII.square], [ZOOMED, POINT_RADII.square * POINT_GROWTH]]) {
      const got = await radiusAt(page, px)
      assert.ok(Math.abs(got - want) <= RADIUS_TOLERANCE, `radius ${got} px at ${px} px a cell, want about ${want}`)
    }
    assert.equal(await radiusAt(page, ZOOMED, false), 0, 'points off')
  })

  it('grow the points of every other `draw_lattice` too', async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    const { square, ...others } = POINT_RADII
    for (const [gridtype, radius] of Object.entries(others)) {
      await loadLink(page, await boardLinkOf(browser(), { columns: 6, rows: 6, gridtype }))
      const got = await radiusAt(page, ZOOMED)
      assert.ok(Math.abs(got - radius * POINT_GROWTH) <= RADIUS_TOLERANCE,
        `${gridtype}: radius ${got} px at ${ZOOMED} px a cell, want about ${radius * POINT_GROWTH}`)
    }
  })

  it(`keep a grid's corner points whole when the margin round it is trimmed at ${HUGE} px a cell`, async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    const room = await page.evaluate(trimmedRoomInPage, { px: HUGE, kept: KEPT_PX })
    assert.ok(room >= POINT_RADII.square * HUGE / NORMAL, `${room} px of margin beside a corner point`)
  })

  it("hold the coordinate labels off a thick frame's points on a zoomed board", async (t) => {
    const link = await boardLinkOf(browser(), { columns: 5, rows: 5 })
    const { context, page } = await openSolvePage(browser(), link, { served: true, viewport: { width: 1300, height: 1000 } })
    t.after(() => context.close())
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => { pu.mode.grid[1] = '1'; pu.redraw() })
    await afterChange(page)
    await settleTo(() => page.evaluate(({ radius, normal, rim }) => {
      const reach = radius * engine.getState().cellSize / normal
      const cover = document.querySelector('.ui-margin-cover')
      const frameLine = pu.canvas.getBoundingClientRect().top + engine.getFrameGap()
      return reach > rim && frameLine - cover.getBoundingClientRect().top - parseFloat(cover.style.borderTopWidth) >= reach
    }, { radius: POINT_RADII.square, normal: NORMAL, rim: RIM_PX }), true, 'the labels stay a point\'s radius off the frame line')
  })

  it('scales only the board, and a width Penpa+ already sizes by the cell only once', async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    assert.deepEqual(await page.evaluate(setterWidthsInPage, { px: ZOOMED, style: SOLVER_LINE }),
      { cellSize: ZOOMED, board: SOLVER_LINE_PX * ZOOMED / NORMAL, scratch: SOLVER_LINE_PX })
    for (const style of CELL_SIZED_STYLES) {
      assert.deepEqual(await page.evaluate(setterWidthsInPage, { px: ZOOMED, style }),
        { cellSize: ZOOMED, board: CELL_SIZED_PX_AT_ZOOMED, scratch: CELL_SIZED_PX_AT_ZOOMED }, `style ${style}`)
    }
  })
})

describe("Penpa+'s own page", () => {
  it(`keeps the solver line at its own width at ${ZOOMED} px a cell`, async (t) => {
    const { context, page } = await openPenpa(browser())
    t.after(() => context.close())
    assert.deepEqual(await page.evaluate(setterWidthsInPage, { px: ZOOMED, style: SOLVER_LINE }),
      { cellSize: ZOOMED, board: SOLVER_LINE_PX, scratch: SOLVER_LINE_PX })
  })
})
