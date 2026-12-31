// Not a check itself, so `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { animationsDone, boardCanvasInPage, contrastHelpersInPage, WCAG_AA_TEXT, setTheme, OLD_GUTTER_TINT, openSolvePage, openSettings, showSection, closeSettings, afterChange, useTool, flipSettingsSwitch, closeView, openView } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { pointPixel } from './replay.mjs'
import { insetFrameBoardInPage, linkFromNewBoard } from './boards.mjs'

export const SWITCH = 'Show board coordinates'

export const FAR_SWITCH = 'Labels on all four sides'

export const SELECTION_SWITCH = 'Highlight the selected row and column'
export const CORNER_SWITCH = 'Name selected cells in the top-left corner'
export const LETTERS_SWITCH = 'Letters (A, B…) for rows and columns before 1'

// Cell centres and labels may differ by rounding.
export const SLACK_PX = 1.5

// The drawn box includes the grid's outer line, which is a few px thick.
export const DRAWN_SLACK_PX = 4

// `space` is the blank lines on every side's start (top and left) as one number, or [top, bottom, left, right]. Each side of `added` ('t', 'b',
// 'l' or 'r') gets the line of cells just past the grid put back into that space, as Box mode does and a saved puzzle keeps.
function newBoardInPage ({ columns, rows, space = 0, gridtype = 'square', added = [] }) {
  UserSettings.gridtype = gridtype
  const [top, bottom, left, right] = Array.isArray(space) ? space : [space, 0, space, 0]
  create_newboard(undefined, { ...newgrid_form(), size1: columns, size2: rows, space: [top, bottom, left, right] })
  const rowOf = (id) => Math.floor(id / pu.nx0)
  const columnOf = (id) => id % pu.nx0
  const [firstId, lastId] = [Math.min(...pu.centerlist), Math.max(...pu.centerlist)]
  const line = { t: [rowOf(firstId) - 1, rowOf(firstId) - 1, columnOf(firstId), columnOf(lastId)], b: [rowOf(lastId) + 1, rowOf(lastId) + 1, columnOf(firstId), columnOf(lastId)], l: [rowOf(firstId), rowOf(lastId), columnOf(firstId) - 1, columnOf(firstId) - 1], r: [rowOf(firstId), rowOf(lastId), columnOf(lastId) + 1, columnOf(lastId) + 1] }
  for (const side of added) {
    const [fromRow, toRow, fromColumn, toColumn] = line[side]
    for (let j = fromRow; j <= toRow; j++) for (let i = fromColumn; i <= toColumn; i++) pu.centerlist.push(i + j * pu.nx0)
  }
  pu.centerlist.sort((a, b) => a - b)
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

function cellRectsInPage (canvas) {
  const origin = canvas.getBoundingClientRect()
  const cells = {}
  for (const id of pu.centerlist) {
    const corners = pu.point[id].surround.map((s) => pu.point[s])
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    cells[`${Math.floor(id / pu.nx0)},${id % pu.nx0}`] = { left: origin.left + Math.min(...xs), right: origin.left + Math.max(...xs), top: origin.top + Math.min(...ys), bottom: origin.top + Math.max(...ys) }
  }
  return { canvas: { left: origin.left, top: origin.top, right: origin.right, bottom: origin.bottom }, cells }
}

export const readCells = async (page) => {
  const canvas = await page.evaluateHandle(boardCanvasInPage)
  try { return await page.evaluate(cellRectsInPage, canvas) } finally { await canvas.dispose() }
}

// Measured from the DOM, apart from the desk's own reading of the same box, so the check does not agree with the code by construction.
export function bodyViewInPage () {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  const r = body.getBoundingClientRect()
  const left = r.left + body.clientLeft
  const top = r.top + body.clientTop
  return { left, top, right: left + body.clientWidth, bottom: top + body.clientHeight, scrollsX: body.scrollWidth - body.clientWidth, scrollsY: body.scrollHeight - body.clientHeight }
}

// The gutter's width now. A label whose centre is nearer the card's edge than this lies under the other axis's labels, or is
// clipped by the card, so only the labels beyond it are checked against the card.
// The bands are as deep as it, shown or not.
export const gutterInPage = () => parseFloat(getComputedStyle(document.querySelector('.ui-gutter-band[data-edge="top"]')).height)
export const gutterPx = (page) => page.evaluate(gutterInPage)
// The strip of Penpa+'s margin left between the gutter and the thick frame's line.
export const RIM_PX = 4
// What the gutter should be, corner name aside: 30/19 of the label, or, over a framed square grid, the margin it lies over if that is more.
export async function expectedGutter (page) {
  const margin = await page.evaluate((frameOf) => {
    if (!engine.hasSquareCells()) return 0
    // eslint-disable-next-line no-new-func -- runs a function's source in the page
    const frame = new Function(`return (${frameOf})()`)()
    const canvas = pu.canvas.getBoundingClientRect()
    return Math.min(frame.left - canvas.left, frame.top - canvas.top, canvas.right - frame.right, canvas.bottom - frame.bottom)
  }, frameBoxInPage.toString())
  return Math.max(Math.floor(margin - RIM_PX), Math.round(await labelFontPx(page) * 30 / 19))
}

// The light theme's coordinate gutter as the old look saved it (`OLD_COORDINATE_LOOK`), and as the pixels drawn behind a label.
export const GUTTER_TINT_CSS = OLD_GUTTER_TINT
// The most a label's box leaves to the grid it stands against, per px of its font: a one-digit row label is narrower than its gutter.
export const MAX_CLEARANCE_PER_LABEL = 15 / 19
export const labelFontPx = (page) => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-grid-coordinate')).fontSize))
export const GUTTER_TINT = [228, 225, 216]
// The Board card's ground in the dark theme, which the coordinates' band takes.
export const DARK_CARD = [34, 37, 44]

// A rect's colours are counted here, since handing its pixels back takes longer than the screenshot itself (#1100).
async function pixelsOrColourCountsInPage ({ base64, rects }) {
  const image = new Image()
  image.src = `data:image/png;base64,${base64}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const pixelsOf = ({ x, y, width, height }) => {
    // getImageData answers transparent black outside the image.
    if (x < 0 || y < 0 || x + width > canvas.width || y + height > canvas.height) throw new Error(`crop ${x},${y} ${width}x${height} leaves the ${canvas.width}x${canvas.height} screenshot`)
    const { data } = context.getImageData(x, y, width, height)
    const pixels = []
    for (let i = 0; i < data.length; i += 4) pixels.push([data[i], data[i + 1], data[i + 2]])
    return pixels
  }
  if (!rects) return pixelsOf({ x: 0, y: 0, width: canvas.width, height: canvas.height })
  return rects.map((rect) => {
    const counts = new Map()
    for (const pixel of pixelsOf(rect)) {
      const key = pixel.join()
      if (!counts.has(key)) counts.set(key, [pixel, 0])
      counts.get(key)[1]++
    }
    return [...counts.values()]
  })
}

const readPng = (page, png, rects) => page.evaluate(pixelsOrColourCountsInPage, { base64: png.toString('base64'), rects })

// A clip in part pixels is rounded by the browser's own screenshot.
export const screenshotPixels = async (page, clip) => readPng(page, await page.screenshot({ clip }))

// The colours of each box, all from one screenshot, since a screenshot for each of many small boxes is slow. The boxes are in
// the viewport and in whole CSS pixels.
export async function screenshotColours (page, boxes) {
  const x = Math.min(...boxes.map((box) => box.x))
  const y = Math.min(...boxes.map((box) => box.y))
  const clip = { x, y, width: Math.max(...boxes.map((box) => box.x + box.width)) - x, height: Math.max(...boxes.map((box) => box.y + box.height)) - y }
  return readPng(page, await page.screenshot({ clip, scale: 'css' }), boxes.map((box) => ({ ...box, x: box.x - x, y: box.y - y })))
}

// The contrast of a digit against what is drawn behind it, from the colours of its box: the ground is the colour most
// pixels have and the digit the colour that differs most from it.
function contrastOf (colours) {
  const [ground] = [...colours].sort((x, y) => y[1] - x[1])[0]
  const { ratio } = contrastHelpersInPage()
  return { ratio: Math.max(...colours.map(([colour]) => ratio(ground, colour))), ground }
}

// Penpa+'s value of an X in `line` and `lineE`.
export const CROSS = 98

export function frameBoxInPage () {
  const origin = pu.canvas.getBoundingClientRect()
  const ends = Object.keys(pu.frame).filter((edge) => pu.frame[edge] === 2).flatMap((edge) => edge.split(',').map((id) => pu.point[id]))
  return {
    left: origin.left + Math.min(...ends.map((p) => p.x)),
    right: origin.left + Math.max(...ends.map((p) => p.x)),
    top: origin.top + Math.min(...ends.map((p) => p.y)),
    bottom: origin.top + Math.max(...ends.map((p) => p.y))
  }
}

// Where Penpa+'s cells, the labels and the board's box are, and the cell's size: what nothing the solver draws may change.
export const placesOf = async (page) => ({
  labels: await page.evaluate(labelsInPage),
  canvas: (await readCells(page)).canvas,
  box: await page.evaluate(() => document.querySelector('.ui-coordinates-on').getBoundingClientRect().toJSON()),
  cell: await page.evaluate(() => engine.getState().cellSize)
})

// The solver's X on the first cell's top edge, and a digit on its left one.
export async function putCrossAndDigitOnFrame (page) {
  await page.evaluate((cross) => {
    const cell = pu.point[pu.centerlist[0]]
    const on = (dx, dy) => pu.point.findIndex((p) => Math.abs(p.x - cell.x - dx * pu.size) < 1 && Math.abs(p.y - cell.y - dy * pu.size) < 1)
    pu.pu_a.lineE[on(0, -0.5)] = cross
    pu.pu_a.number[on(-0.5, 0)] = ['8', 1, '1']
    pu.redraw()
  }, CROSS)
  await afterChange(page)
}

// How far the thick frame's line is drawn past its middle, read above the middle of the first cell.
function frameLineReachInPage () {
  const cell = pu.point[pu.centerlist[0]]
  const edge = Math.round((cell.y - pu.size / 2) * pu.resol)
  const { data } = pu.ctx.getImageData(Math.round(cell.x * pu.resol), 0, 1, edge)
  let inked = 0
  while (inked < edge && data[4 * (edge - 1 - inked) + 3] > 128 && data[4 * (edge - 1 - inked)] < 128) inked++
  return inked / pu.resol
}

// The band outside the labels is as deep as the one between them and the grid, on every side that has labels.
export async function assertBandEven (page, message) {
  const frame = await page.evaluate(frameBoxInPage)
  const line = await page.evaluate(frameLineReachInPage)
  const { box, labels } = await placesOf(page)
  // The box has a border of 1 px, outside its ground.
  const gaps = {
    column: { start: (l) => [l.top - box.top - 1, frame.top - l.bottom], end: (l) => [box.bottom - 1 - l.bottom, l.top - frame.bottom] },
    row: { start: (l) => [l.left - box.left - 1, frame.left - l.right], end: (l) => [box.right - 1 - l.right, l.left - frame.right] }
  }
  for (const label of labels) {
    const [outside, toFrame] = gaps[label.axis][label.side](label)
    const inside = toFrame - line
    assert.ok(Math.abs(outside - inside) <= 4, `${message}: ${label.axis} ${label.text} on the ${label.side} side has ${outside} px of band outside it and ${inside} inside`)
  }
}

export const isShownInPage = () => [...document.querySelectorAll('.ui-grid-coordinate')].map((node) => getComputedStyle(node).visibility === 'visible')

// One evaluate, since a redraw replaces the bands: a locator's evaluateAll queries and measures in two round trips, so a band replaced between them measures 0,0.
export const bandsInPage = () => {
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
  const shown = [...document.querySelectorAll('.ui-gutter-band')].filter((n) => n.getClientRects().length)
  // Read here: this function's source is sent to the page on its own.
  const topBand = document.querySelector('.ui-gutter-band[data-edge="top"]')
  const gutter = topBand && parseFloat(getComputedStyle(topBand).height)
  return { gutter, layer: box(document.querySelector('.ui-grid-coordinates')), bands: Object.fromEntries(shown.map((n) => [n.dataset.edge, box(n)])) }
}

export const isInside = (box, view, slack = 0) => box.left >= view.left - slack && box.top >= view.top - slack && box.right <= view.right + slack && box.bottom <= view.bottom + slack

export async function shownLabels (page) {
  const view = await page.evaluate(bodyViewInPage)
  const labels = await page.evaluate(labelsInPage)
  const shown = await page.evaluate(isShownInPage)
  return labels.filter((l, i) => shown[i] && isInside(l, view))
}

// The pixels wholly inside a box in part pixels, so a crop never takes in what is drawn beside it.
const pixelsInside = ({ left, top, right, bottom }) => ({ x: Math.ceil(left), y: Math.ceil(top), width: Math.floor(right) - Math.ceil(left), height: Math.floor(bottom) - Math.ceil(top) })

export async function drawnContrasts (page, wanted) {
  const labels = wanted ?? await page.evaluate(labelsInPage)
  if (!labels.length) return []
  const colours = await screenshotColours(page, labels.map(pixelsInside))
  return labels.map(({ text, axis, side }, i) => ({ label: `${axis} ${text} on the ${side} side`, ...contrastOf(colours[i]) }))
}

export async function showTheme (page, theme) {
  await setTheme(page, theme)
  await animationsDone(page)
}

export async function assertLabelsReadable (page) {
  for (const theme of ['light', 'dark']) {
    await showTheme(page, theme)
    const contrasts = await drawnContrasts(page)
    assert.ok(contrasts.length > 0, 'labels are drawn')
    if (theme === 'light') for (const { label, ground } of contrasts) assert.deepEqual(ground, GUTTER_TINT, `light: ${label} sits on the gutter tint`)
    for (const { label, ratio } of contrasts) assert.ok(ratio >= WCAG_AA_TEXT, `${theme}: ${label} has contrast ${ratio.toFixed(2)}, wanted ${WCAG_AA_TEXT}`)
  }
}

export async function zoomIn (page) {
  await openView(page)
  const button = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 10 && await button.isEnabled(); i++) await button.click()
  await closeView(page)
  const view = await page.evaluate(bodyViewInPage)
  assert.ok(view.scrollsX > 100 && view.scrollsY > 100, `the zoomed board scrolls both ways (${view.scrollsX} x ${view.scrollsY})`)
}

export const stickOffsetsInPage = () => {
  const style = document.querySelector('.ui-grid-coordinates').style
  return { x: style.getPropertyValue('--ui-stick-x'), y: style.getPropertyValue('--ui-stick-y') }
}

// The handler is added after the desk's own, so it runs second and reads the slide the desk's scroll listener made, before a queued change can redraw the labels.
export const scrollThird = (page, read = stickOffsetsInPage) => page.evaluate((read) => new Promise((resolve) => {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  // eslint-disable-next-line no-new-func -- runs a function's source in the page
  body.addEventListener('scroll', () => resolve(new Function(`return (${read})()`)()), { once: true })
  body.scrollLeft = (body.scrollWidth - body.clientWidth) / 3
  body.scrollTop = (body.scrollHeight - body.clientHeight) / 3
}), read.toString())

const boardLinks = new Map()

// A 9 x 9 grid inside a thick frame, in a canvas of 12 x 12 cells: the three rows above and the three columns to the left hold
// outside clues, and are not in the frame.
const FRAMED_GRID = {
  columns: 12,
  rows: 12,
  ring: { top: 3, left: 3, bottom: 0, right: 0 },
  clues: [[2, 3, '4'], [1, 6, '2'], [0, 9, '7'], [2, 11, '5'], [3, 2, '6'], [6, 1, '3'], [8, 0, '1'], [11, 2, '8']]
}

export const framedGridLink = (browser) => boardLinkOf(browser, FRAMED_GRID, insetFrameBoardInPage)

// Builds each distinct `options` once per file, as `newBoardSolveLink` does: a build loads a whole Penpa+ page.
export function boardLinkOf (browser, options, build = newBoardInPage) {
  const key = JSON.stringify([build.name, options])
  if (!boardLinks.has(key)) boardLinks.set(key, linkFromNewBoard(browser, build, options))
  return boardLinks.get(key)
}

const EDGES = ['top', 'left', 'bottom', 'right']

export async function scrollBoard (page, fx, fy) {
  await page.evaluate(([fx, fy]) => {
    const body = document.querySelector('section[aria-label="Board"] .ui-body')
    body.scrollLeft = (body.scrollWidth - body.clientWidth) * fx
    body.scrollTop = (body.scrollHeight - body.clientHeight) * fy
  }, [fx, fy])
  await afterChange(page)
}

function expectedBands (view, layer, gutter, edges = EDGES) {
  const seen = { left: Math.max(view.left, layer.left), top: Math.max(view.top, layer.top), right: Math.min(view.right, layer.right), bottom: Math.min(view.bottom, layer.bottom) }
  const covers = { top: view.top > layer.top, left: view.left > layer.left, bottom: view.bottom < layer.bottom, right: view.right < layer.right }
  const boxes = {
    top: { ...seen, bottom: seen.top + gutter },
    left: { ...seen, right: seen.left + gutter },
    bottom: { ...seen, top: seen.bottom - gutter },
    right: { ...seen, left: seen.right - gutter }
  }
  return Object.fromEntries(edges.filter((edge) => covers[edge]).map((edge) => [edge, boxes[edge]]))
}

export function assertBandsMatch ({ layer, bands, gutter }, view, message, edges) {
  const expected = expectedBands(view, layer, gutter, edges)
  assert.deepEqual(Object.keys(bands).sort(), Object.keys(expected).sort(), `${message}: the edges with a band`)
  for (const [edge, box] of Object.entries(expected)) {
    for (const side of EDGES) assert.ok(Math.abs(bands[edge][side] - box[side]) <= SLACK_PX, `${message}: the ${edge} band's ${side} is ${bands[edge][side]}, wanted ${box[side]}`)
  }
}

export async function alignRowUnderTopBand (page) {
  await scrollBoard(page, 0.5, 0.5)
  const view = await page.evaluate(bodyViewInPage)
  const top = Math.min(...Object.values((await readCells(page)).cells).map((c) => c.top).filter((top) => top > view.top))
  await page.evaluate((by) => { document.querySelector('section[aria-label="Board"] .ui-body').scrollTop += by }, top - view.top - 5)
  await afterChange(page)
  return page.evaluate(bodyViewInPage)
}

// A drag from `below` through `under` to `along` reaches `target` only over the top band.
export async function acrossTopBand (page) {
  const view = await alignRowUnderTopBand(page)
  const { cells } = await readCells(page)
  const under = { x: (view.left + view.right) / 2, y: view.top + await gutterPx(page) / 2 }
  const cellAt = ({ x, y }) => Object.entries(cells).find(([, c]) => c.left <= x && x < c.right && c.top <= y && y < c.bottom)
  const [, cell] = cellAt(under)
  const along = { x: under.x + 2 * (cell.right - cell.left), y: under.y }
  return { under, below: { x: under.x, y: view.top + 200 }, along, target: cellAt(along)[1] }
}

export const boardState = (page) => page.evaluate(() => JSON.stringify({ history: engine.getState().historyLength, cursor: engine.getFocusRect()?.cell, marked: engine.getMarkedAxes() }))

export const scrollPlace = (page) => page.evaluate(() => { const body = document.querySelector('section[aria-label="Board"] .ui-body'); return [body.scrollLeft, body.scrollTop] })

// A change scrolls the card in one frame, and that scroll slides the labels in the next.
export const afterFollow = async (page) => { await afterChange(page); await afterChange(page) }

export const cursorBox = (page) => page.evaluate(() => engine.getFocusRect())

export async function assertCursorClear (page, message) {
  const cell = await cursorBox(page)
  for (const [edge, b] of Object.entries((await page.evaluate(bandsInPage)).bands)) {
    const overlap = Math.min(Math.min(cell.right, b.right) - Math.max(cell.left, b.left), Math.min(cell.bottom, b.bottom) - Math.max(cell.top, b.top))
    assert.ok(overlap <= SLACK_PX, `${message}: the cell reaches ${overlap} into the ${edge} band`)
  }
}

export async function assertAligned (page, columns, rows) {
  const { cells } = await readCells(page)
  const labels = await page.evaluate(labelsInPage)
  const top = labels.filter((l) => l.axis === 'column' && l.side === 'start')
  const left = labels.filter((l) => l.axis === 'row' && l.side === 'start')
  assert.deepEqual(top.map((l) => l.text), Array.from({ length: columns }, (_, i) => String(i + 1)), 'columns are numbered 1..N')
  assert.deepEqual(left.map((l) => l.text), Array.from({ length: rows }, (_, i) => String(i + 1)), 'rows are numbered 1..N')
  const keys = Object.keys(cells).sort((a, b) => { const [ar, ac] = a.split(',').map(Number); const [br, bc] = b.split(',').map(Number); return ar - br || ac - bc })
  const firstRow = Number(keys[0].split(',')[0])
  const firstColumn = Math.min(...keys.map((k) => Number(k.split(',')[1])))
  top.forEach((l, i) => {
    const cell = cells[`${firstRow},${firstColumn + i}`]
    assert.ok(Math.abs(l.cx - (cell.left + cell.right) / 2) <= SLACK_PX, `column ${i + 1} label is over its cell centre: ${l.cx} vs ${(cell.left + cell.right) / 2}`)
    assert.ok(l.bottom <= cell.top + SLACK_PX, `column ${i + 1} label is above its cell`)
  })
  left.forEach((l, j) => {
    const cell = cells[`${firstRow + j},${firstColumn}`]
    assert.ok(Math.abs(l.cy - (cell.top + cell.bottom) / 2) <= SLACK_PX, `row ${j + 1} label is beside its cell centre: ${l.cy} vs ${(cell.top + cell.bottom) / 2}`)
    assert.ok(l.right <= cell.left + SLACK_PX, `row ${j + 1} label is left of its cell`)
  })
}

export const switchChecked = async (page) => {
  await openSettings(page)
  await showSection(page, 'Page')
  const checked = await page.getByRole('switch', { name: SWITCH }).isChecked()
  await closeSettings(page)
  return checked
}

export const bandNames = (n) => {
  const names = []
  for (let i = 0; i < n; i++) {
    let name = ''
    for (let k = i; k >= 0; k = Math.floor(k / 26) - 1) name = String.fromCharCode(65 + (k % 26)) + name
    names.push(name)
  }
  return names
}

function cellRowsInPage ({ canvas, tolerance }) {
  const origin = canvas.getBoundingClientRect()
  const ys = pu.centerlist.map((id) => {
    const corners = pu.point[id].surround.map((s) => pu.point[s].y)
    return origin.top + (Math.min(...corners) + Math.max(...corners)) / 2
  }).sort((a, b) => a - b)
  return ys.filter((y, i) => i === 0 || y - ys[i - 1] > tolerance)
}

export async function assertRowNumbers (page, columns, rows) {
  const handle = await page.evaluateHandle(boardCanvasInPage)
  let cellRows
  try { cellRows = await page.evaluate(cellRowsInPage, { canvas: handle, tolerance: SLACK_PX }) } finally { await handle.dispose() }
  assert.equal(cellRows.length, rows, 'the grid has this many rows of cells')
  const labels = await page.evaluate(labelsInPage)
  const left = labels.filter((l) => l.axis === 'row' && l.side === 'start')
  assert.deepEqual(left.map((l) => l.text), Array.from({ length: rows }, (_, i) => String(i + 1)), 'rows are numbered 1..N from the top')
  left.forEach((l, i) => assert.ok(Math.abs(l.cy - cellRows[i]) <= SLACK_PX, `row ${l.text} is at its row's y ${cellRows[i]}, was ${l.cy}`))
  assert.deepEqual(labels.filter((l) => l.axis === 'column' && l.side === 'start').map((l) => l.text), bandNames(columns), 'columns are lettered')
  assert.equal(left.some((l) => l.band), false, 'row numbers are exact, so not drawn as bands')
  assert.equal(labels.filter((l) => l.axis === 'column' && l.side === 'start').every((l) => l.band), true, 'column letters are bands')
  const far = (axis) => labels.filter((l) => l.axis === axis && l.side === 'end').map((l) => l.text)
  assert.deepEqual(far('row'), left.map((l) => l.text), 'the row numbers repeat on the right')
  assert.deepEqual(far('column'), bandNames(columns), 'the column letters repeat at the bottom')
}

export const setSize = (page, percent) => page.evaluate((p) => window.boardView.setLook('size', p), percent)

const sorted = (set) => [...set].sort((a, b) => a - b)

export const own = (labels, axis, side) => labels.filter((l) => l.axis === axis && l.side === side)

export async function assertNumbersPenpasLines (page) {
  const { cells } = await readCells(page)
  const keys = Object.keys(cells).map((k) => k.split(',').map(Number))
  const rows = sorted(new Set(keys.map(([r]) => r)))
  const columns = sorted(new Set(keys.map(([, c]) => c)))
  const labels = await page.evaluate(labelsInPage)
  for (const side of ['start', 'end']) {
    assert.deepEqual(own(labels, 'row', side).map((l) => l.text), range(1, rows.length), `row labels on the ${side} side`)
    assert.deepEqual(own(labels, 'column', side).map((l) => l.text), range(1, columns.length), `column labels on the ${side} side`)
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

export function boardBoxesInPage () {
  const box = document.getElementById('dvique')
  const style = getComputedStyle(box)
  const r = box.getBoundingClientRect()
  const shown = { left: r.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth), top: r.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth) }
  shown.right = shown.left + parseFloat(style.width)
  shown.bottom = shown.top + parseFloat(style.height)
  const c = document.getElementById('canvas').getBoundingClientRect()
  return { shown, canvas: { left: c.left, top: c.top, right: c.right, bottom: c.bottom }, cellPx: UserSettings.displaysize }
}

export const size = (box) => ({ width: box.right - box.left, height: box.bottom - box.top })

export const isCropped = ({ shown, canvas }) => size(canvas).width - size(shown).width > 1

// A label may lie in Penpa+'s own margin of half a cell round the cells.
export async function assertLabelsOffTheCells (page, what) {
  const { shown: box, cellPx } = await page.evaluate(boardBoxesInPage)
  const shown = { left: box.left + cellPx / 2, top: box.top + cellPx / 2, right: box.right - cellPx / 2, bottom: box.bottom - cellPx / 2 }
  for (const l of await page.evaluate(labelsInPage)) {
    const over = l.left < shown.right && l.right > shown.left && l.top < shown.bottom && l.bottom > shown.top
    assert.equal(over, false, `${what}: ${l.axis} ${l.text} on the ${l.side} side is on the cells`)
  }
}

export const CROP_SWITCH = 'Crop a blank border'

export const isCropSwitchChecked = (page) => page.getByRole('switch', { name: CROP_SWITCH }).isChecked()

// A grid with a framed inner grid inset in it, opened at the quiet look.
export const openInsetBoard = async (browser, board, storage) => openSolvePage(browser, await linkFromNewBoard(browser, insetFrameBoardInPage, board), { served: true, look: 'new', storage })

// A cell by its row and column counted from 0, on a grid `columns` wide with Penpa+'s two-cell margin.
export const cellOf = (columns) => (page, row, column) => pointPixel(page, (row + 2) * (columns + 4) + column + 2)

export const pressOf = (cellAt) => async (page, row, column) => {
  const { x, y } = await cellAt(page, row, column)
  await page.mouse.click(x, y)
}

export const textsOf = async (page, axis, side = 'start') => (await page.evaluate(labelsInPage)).filter((l) => l.axis === axis && l.side === side).map((l) => l.text)

export const range = (from, count) => Array.from({ length: count }, (_, i) => String(from + i))

// Sudoku's Normal tool: it selects the cells it is pressed on.
export const SELECT_TOOL = { mode: 'sudoku', submode: '1' }

export const bandedInPage = () => [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => `${n.dataset.axis} ${n.textContent} ${n.dataset.side}`).sort()

export const labelNames = (columns, rows, sides = ['start', 'end']) => sides.flatMap((side) => [...[columns].flat().map((c) => `column ${c} ${side}`), ...[rows].flat().map((r) => `row ${r} ${side}`)]).sort()

// 1-based.
export async function cellPoint (page, column, row) {
  const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
  return { x: labels.find((l) => l.axis === 'column' && l.text === String(column)).cx, y: labels.find((l) => l.axis === 'row' && l.text === String(row)).cy }
}

export async function press (page, { x, y }) {
  await page.mouse.click(x, y)
  await afterChange(page)
}

export const bandedAs = (page, expected) => settle(() => page.evaluate(bandedInPage), expected)

export const nameIn = () => document.querySelector('.ui-grid-corner-name')?.textContent ?? null

export const named = (page, expected) => settleTo(() => page.evaluate(nameIn), expected, 'the corner name')

export async function readLook (page) {
  const look = await page.evaluate(() => {
    const label = document.querySelector('.ui-grid-coordinate[data-side="start"]')
    const style = getComputedStyle(label)
    const box = getComputedStyle(document.querySelector('.ui-card-board .ui-body > .ui-coordinates-on'))
    return {
      sides: [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((l) => l.dataset.side))].sort(),
      fontSize: parseFloat(style.fontSize),
      color: style.color,
      weight: style.fontWeight,
      ground: box.backgroundColor,
      card: getComputedStyle(document.querySelector('.ui-card-board')).backgroundColor
    }
  })
  return { ...look, gutter: await gutterPx(page) }
}

export const BUTTON = 'Board coordinates'

const ARROW = 'Board coordinates options'

// Both are in the header, or in the View menu where it has no room, which `openView` opens.
export const button = (page) => page.getByRole('button', { name: BUTTON, exact: true })

export const arrow = (page) => page.getByRole('button', { name: ARROW, exact: true })

export const menu = (page) => page.locator('.ui-coordinates-menu')

export const isOpen = (page) => menu(page).evaluate((node) => node.open)

// Read from the node, which a closed View menu hides from a role locator.
export const pressed = (page) => page.locator('.ui-coordinates-toggle').evaluate((node) => node.shadowRoot.querySelector('button').getAttribute('aria-pressed'))

export const sidesOf = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((l) => l.dataset.side))].sort())

export const settingsSwitch = (page) => page.locator('wa-dialog[open] wa-switch', { hasText: SWITCH })

export const openMenuByArrow = async (page) => {
  await openView(page)
  // The menu grows as it opens, so a press aimed before the end can miss its control.
  await menu(page).evaluate((node) => {
    window.menuShown = false
    node.addEventListener('wa-after-show', () => { window.menuShown = true }, { once: true })
  })
  await arrow(page).click()
  await settleTo(() => page.evaluate(() => window.menuShown), true)
}

export const SURFACE = { mode: 'surface', submode: null }

export async function openNineByNine (browser) {
  const opened = await openSolvePage(browser, await boardLinkOf(browser, { columns: 9, rows: 9 }), { served: true })
  await flipSettingsSwitch(opened.page, SWITCH)
  return opened
}

export async function selectCell (page, column, row) {
  await useTool(page, SELECT_TOOL)
  const point = await cellPoint(page, column, row)
  await press(page, point)
  return point
}

// The menu fades out over the Board, and a press on a cell under it before then lands on the menu.
const menuGone = (page) => page.locator('.ui-coordinates-panel').waitFor({ state: 'hidden' })

export async function startPick (page) {
  await openMenuByArrow(page)
  await page.getByRole('button', { name: 'Pick', exact: true }).click()
  await menuGone(page)
}

export async function startRange (page) {
  await openMenuByArrow(page)
  await page.getByRole('button', { name: 'Pick range', exact: true }).click()
  await menuGone(page)
}

// A new grid with a framed inner grid inset in it, with the coordinates on.
export async function openNumberedInsetBoard (browser, board) {
  const opened = await openSolvePage(browser, await linkFromNewBoard(browser, insetFrameBoardInPage, board), { served: true })
  await flipSettingsSwitch(opened.page, SWITCH)
  return opened
}

// A 9 by 9 board with the corner name on and the Sudoku tool picked.
export async function openCornerNamed (browser) {
  const opened = await openNineByNine(browser)
  await flipSettingsSwitch(opened.page, CORNER_SWITCH)
  await useTool(opened.page, SELECT_TOOL)
  return opened
}

// Selects `cells`, each [column, row], 1-based on a 9 by 9 board whose pick has not moved label 1.
export const selectCells = (page, cells) => page.evaluate((list) => { pu.selection = list.map(([c, r]) => (r + 1) * pu.nx0 + c + 1); pu.redraw() }, cells)

// Remembers the label nodes, and counts the elements added to the layer from now on.
export const keepNodes = (page) => page.evaluate(() => {
  window.keptLabels = [...document.querySelectorAll('.ui-grid-coordinate')]
  window.addedElements = 0
  window.addedWatcher?.disconnect()
  window.addedWatcher = new MutationObserver((records) => {
    window.addedElements += records.flatMap((r) => [...r.addedNodes]).filter((n) => n.nodeType === Node.ELEMENT_NODE).length
  })
  window.addedWatcher.observe(document.querySelector('.ui-grid-coordinates'), { childList: true, subtree: true })
})
export const keptNodes = (page) => page.evaluate(() => {
  const now = [...document.querySelectorAll('.ui-grid-coordinate')]
  return { labels: now.length, same: now.filter((node, i) => node === window.keptLabels[i]).length, added: window.addedElements }
})

export function labelsInPage () {
  return [...document.querySelectorAll('.ui-grid-coordinate')].map((node) => {
    const r = node.getBoundingClientRect()
    return { text: node.textContent, band: node.classList.contains('ui-grid-band'), axis: node.dataset.axis, side: node.dataset.side, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom }
  })
}
