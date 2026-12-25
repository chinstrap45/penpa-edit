// The reads and steps the board-coordinates live files share: the New Grid form filled in page, the cells Penpa+ draws, the card's visible area, and the
// contrast and sliding checks. Not a check itself, so `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { animationsDone, boardCanvasInPage, contrastHelpersInPage, WCAG_AA_TEXT, linkFromNewBoard, labelsInPage, setTheme, OLD_GUTTER_TINT, insetFrameBoardInPage, openSolvePage, openSettings, showSection, closeSettings, afterChange, useTool, flipSettingsSwitch } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { pointPixel } from './replay.mjs'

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
// 'l' or 'r') gets the line of cells just past the grid put back into that space, as Box mode does and a saved puzzle keeps (#702).
function newBoardInPage ({ columns, rows, space = 0, gridtype = 'square', added = [] }) {
  document.getElementById('gridtype').value = gridtype
  UserSettings.gridtype = gridtype
  document.getElementById('nb_size1').value = columns
  document.getElementById('nb_size2').value = rows
  const [top, bottom, left, right] = Array.isArray(space) ? space : [space, 0, space, 0]
  document.getElementById('nb_space1').value = top
  document.getElementById('nb_space2').value = bottom
  document.getElementById('nb_space3').value = left
  document.getElementById('nb_space4').value = right
  create_newboard()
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

// Runs in the page: the Board card's visible area (its padding box, viewport px), and how far its body scrolls. Measured here from the
// DOM, apart from the desk's own reading of the same box, so the check does not agree with the code by construction.
export function bodyViewInPage () {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  const r = body.getBoundingClientRect()
  const left = r.left + body.clientLeft
  const top = r.top + body.clientTop
  return { left, top, right: left + body.clientWidth, bottom: top + body.clientHeight, scrollsX: body.scrollWidth - body.clientWidth, scrollsY: body.scrollHeight - body.clientHeight }
}

// The width of the gutter the labels sit in, at text scale 1 (desk.css `--ui-coordinates-gutter`). A label whose centre is nearer the card's edge
// than this lies under the other axis's labels, or is clipped by the card, so only the labels beyond it are checked against the card.
export const GUTTER_PX = 30

// The light theme's coordinate gutter as the old look saved it (`OLD_COORDINATE_LOOK`), and as the pixels drawn behind a label.
export const GUTTER_TINT_CSS = OLD_GUTTER_TINT
export const GUTTER_TINT = [228, 225, 216]

// Runs in the page, given a screenshot as base64: its pixels, as [r, g, b].
async function pixelsOfPngInPage (base64) {
  const image = new Image()
  image.src = `data:image/png;base64,${base64}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const pixels = []
  for (let i = 0; i < data.length; i += 4) pixels.push([data[i], data[i + 1], data[i + 2]])
  return pixels
}

export const screenshotPixels = async (page, clip) => page.evaluate(pixelsOfPngInPage, (await page.screenshot({ clip })).toString('base64'))

// The contrast of a digit against what is drawn behind it, from the pixels of its box: the ground is the colour most
// pixels have and the digit the pixel that differs most from it.
function contrastOf (pixels) {
  const counts = new Map()
  for (const pixel of pixels) counts.set(pixel.join(), (counts.get(pixel.join()) ?? 0) + 1)
  const ground = [...counts].sort((x, y) => y[1] - x[1])[0][0].split(',').map(Number)
  const { ratio } = contrastHelpersInPage()
  return { ratio: Math.max(...pixels.map((pixel) => ratio(ground, pixel))), ground }
}

// Runs in the page: whether each label is visible, in document order.
export const isShownInPage = () => [...document.querySelectorAll('.ui-grid-coordinate')].map((node) => getComputedStyle(node).visibility === 'visible')

// Runs in the page: the gutter bands that show, by edge, and the coordinates layer's box. One evaluate, since a redraw replaces the
// bands: a locator's evaluateAll queries and measures in two round trips, so a band replaced between them measures 0,0.
export const bandsInPage = () => {
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
  const shown = [...document.querySelectorAll('.ui-gutter-band')].filter((n) => n.getClientRects().length)
  return { layer: box(document.querySelector('.ui-grid-coordinates')), bands: Object.fromEntries(shown.map((n) => [n.dataset.edge, box(n)])) }
}

// Whether `box` lies inside `view`, give or take `slack` px on each side.
export const isInside = (box, view, slack = 0) => box.left >= view.left - slack && box.top >= view.top - slack && box.right <= view.right + slack && box.bottom <= view.bottom + slack

// The visible labels that lie whole inside the Board card's visible area.
export async function shownLabels (page) {
  const view = await page.evaluate(bodyViewInPage)
  const labels = await page.evaluate(labelsInPage)
  const shown = await page.evaluate(isShownInPage)
  return labels.filter((l, i) => shown[i] && isInside(l, view))
}

// The contrast of each of `wanted`, every label unless given, as drawn: a screenshot of its box.
export async function drawnContrasts (page, wanted) {
  const labels = wanted ?? await page.evaluate(labelsInPage)
  const contrasts = []
  for (const { text, axis, side, left, top, right, bottom } of labels) {
    const pixels = await screenshotPixels(page, { x: left, y: top, width: right - left, height: bottom - top })
    contrasts.push({ label: `${axis} ${text} on the ${side} side`, ...contrastOf(pixels) })
  }
  return contrasts
}

// Turns the page to `theme` and waits until the desk shows it, and its colours have settled.
export async function showTheme (page, theme) {
  await setTheme(page, theme)
  await animationsDone(page)
}

// Every label drawn on the open page reads at WCAG AA against what is drawn behind it, in both themes.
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
  const button = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 8 && await button.isEnabled(); i++) await button.click()
  const view = await page.evaluate(bodyViewInPage)
  assert.ok(view.scrollsX > 100 && view.scrollsY > 100, `the zoomed board scrolls both ways (${view.scrollsX} x ${view.scrollsY})`)
}

// Runs in the page: how far the labels are slid to keep to the card's edges (desk.css reads these two variables).
export const stickOffsetsInPage = () => {
  const style = document.querySelector('.ui-grid-coordinates').style
  return { x: style.getPropertyValue('--ui-stick-x'), y: style.getPropertyValue('--ui-stick-y') }
}

// Scrolls the Board card's body a third of the way along each axis and returns the slide the labels had when the scroll event ended. The
// handler is added after the desk's own, so it runs second, before the next frame can redraw the labels (they are redrawn every frame
// while the coordinates are on), which would hide a missing scroll listener.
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

let framedLink
export function framedGridLink (browser) {
  framedLink ??= linkFromNewBoard(browser, insetFrameBoardInPage, FRAMED_GRID)
  return framedLink
}

// Builds each distinct `options` once per file, as `newBoardSolveLink` does: a build loads a whole Penpa+ page.
export function boardLinkOf (browser, options) {
  const key = JSON.stringify(options)
  if (!boardLinks.has(key)) boardLinks.set(key, linkFromNewBoard(browser, newBoardInPage, options))
  return boardLinks.get(key)
}

// The top bar's Board coordinates menu is shut and done animating: Web Awesome ignores an open that comes while its hide animation still runs.
export const isMenuShut = (page) => page.locator('wa-dropdown.ui-coordinates-menu').evaluate((node) => !node.open && !node.shadowRoot.querySelector('wa-popup').active)

const EDGES = ['top', 'left', 'bottom', 'right']

export async function scrollBoard (page, fx, fy) {
  await page.evaluate(([fx, fy]) => {
    const body = document.querySelector('section[aria-label="Board"] .ui-body')
    body.scrollLeft = (body.scrollWidth - body.clientWidth) * fx
    body.scrollTop = (body.scrollHeight - body.clientHeight) * fy
  }, [fx, fy])
  await afterChange(page)
}

// The bands the card's visible area calls for: one on each labelled edge the board is scrolled past, as deep as the gutter and as
// long as the visible board.
function expectedBands (view, layer, edges = EDGES) {
  const seen = { left: Math.max(view.left, layer.left), top: Math.max(view.top, layer.top), right: Math.min(view.right, layer.right), bottom: Math.min(view.bottom, layer.bottom) }
  const covers = { top: view.top > layer.top, left: view.left > layer.left, bottom: view.bottom < layer.bottom, right: view.right < layer.right }
  const boxes = {
    top: { ...seen, bottom: seen.top + GUTTER_PX },
    left: { ...seen, right: seen.left + GUTTER_PX },
    bottom: { ...seen, top: seen.bottom - GUTTER_PX },
    right: { ...seen, left: seen.right - GUTTER_PX }
  }
  return Object.fromEntries(edges.filter((edge) => covers[edge]).map((edge) => [edge, boxes[edge]]))
}

export function assertBandsMatch ({ layer, bands }, view, message, edges) {
  const expected = expectedBands(view, layer, edges)
  assert.deepEqual(Object.keys(bands).sort(), Object.keys(expected).sort(), `${message}: the edges with a band`)
  for (const [edge, box] of Object.entries(expected)) {
    for (const side of EDGES) assert.ok(Math.abs(bands[edge][side] - box[side]) <= SLACK_PX, `${message}: the ${edge} band's ${side} is ${bands[edge][side]}, wanted ${box[side]}`)
  }
}

// Scrolls on from the middle until a row of cells starts a few px under the card's top, so a cell there shows whole in the card
// and the top band covers its upper part.
export async function alignRowUnderTopBand (page) {
  await scrollBoard(page, 0.5, 0.5)
  const view = await page.evaluate(bodyViewInPage)
  const top = Math.min(...Object.values((await readCells(page)).cells).map((c) => c.top).filter((top) => top > view.top))
  await page.evaluate((by) => { document.querySelector('section[aria-label="Board"] .ui-body').scrollTop += by }, top - view.top - 5)
  await afterChange(page)
  return page.evaluate(bodyViewInPage)
}

// A point on the top band over a cell, a point on that cell's column well below the band, a point on the band two columns on,
// and the box of the cell under that last point, which a drag from `below` through `under` to `along` reaches only over the band.
export async function acrossTopBand (page) {
  const view = await alignRowUnderTopBand(page)
  const { cells } = await readCells(page)
  const under = { x: (view.left + view.right) / 2, y: view.top + GUTTER_PX / 2 }
  const cellAt = ({ x, y }) => Object.entries(cells).find(([, c]) => c.left <= x && x < c.right && c.top <= y && y < c.bottom)
  const [, cell] = cellAt(under)
  const along = { x: under.x + 2 * (cell.right - cell.left), y: under.y }
  return { under, below: { x: under.x, y: view.top + 200 }, along, target: cellAt(along)[1] }
}

// What a press can change: the history, the cursor's cell, and the rows and columns of the selection or the last press.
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
  const { canvas, cells } = await readCells(page)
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
    assert.ok(l.bottom <= canvas.top + SLACK_PX, `column ${i + 1} label is above the canvas`)
  })
  left.forEach((l, j) => {
    const cell = cells[`${firstRow + j},${firstColumn}`]
    assert.ok(Math.abs(l.cy - (cell.top + cell.bottom) / 2) <= SLACK_PX, `row ${j + 1} label is beside its cell centre: ${l.cy} vs ${(cell.top + cell.bottom) / 2}`)
    assert.ok(l.right <= canvas.left + SLACK_PX, `row ${j + 1} label is left of the canvas`)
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

export const setSize = (page, px) => page.evaluate((p) => window.boardView.setLook('size', p), px)

const sorted = (set) => [...set].sort((a, b) => a - b)

export const own = (labels, axis, side) => labels.filter((l) => l.axis === axis && l.side === side)

// Every row and column Penpa+ draws is numbered, on the start side, beside or over its cells.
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

// Runs in the page: the board's box with its gutter, what the box shows of the canvas (its content box), and the whole canvas.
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

// Every label is outside what the board paints: its box's content, which is the canvas on an uncropped board and the clipped canvas on a cropped one.
export async function assertLabelsOffTheBoard (page, what) {
  const { shown } = await page.evaluate(boardBoxesInPage)
  for (const l of await page.evaluate(labelsInPage)) {
    const over = l.left < shown.right && l.right > shown.left && l.top < shown.bottom && l.bottom > shown.top
    assert.equal(over, false, `${what}: ${l.axis} ${l.text} on the ${l.side} side is on the board`)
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

export async function openCoordinatesMenu (page) {
  await settleTo(() => isMenuShut(page), true, 'the menu is shut')
  await page.getByRole('button', { name: ARROW, exact: true }).click()
}

// Sudoku's Normal tool: it selects the cells it is pressed on.
export const SELECT_TOOL = { mode: 'sudoku', submode: '1' }

export const bandedInPage = () => [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => `${n.dataset.axis} ${n.textContent} ${n.dataset.side}`).sort()

// The names a band on these columns and rows reads, on the sides drawn: every column of `columns` and every row of `rows`.
export const labelNames = (columns, rows, sides = ['start', 'end']) => sides.flatMap((side) => [...[columns].flat().map((c) => `column ${c} ${side}`), ...[rows].flat().map((r) => `row ${r} ${side}`)]).sort()

// Viewport point at the centre of the cell in column `column` and row `row` (1-based), from the labels' own centres.
export async function cellPoint (page, column, row) {
  const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
  return { x: labels.find((l) => l.axis === 'column' && l.text === String(column)).cx, y: labels.find((l) => l.axis === 'row' && l.text === String(row)).cy }
}

export async function press (page, { x, y }) {
  await page.mouse.click(x, y)
  await afterChange(page)
}

// What the band reads once it has settled on `expected`.
export const bandedAs = (page, expected) => settle(() => page.evaluate(bandedInPage), expected)

export const nameIn = () => document.querySelector('.ui-grid-corner-name')?.textContent ?? null

export const named = (page, expected) => settleTo(() => page.evaluate(nameIn), expected, 'the corner name')

// What the first start label and the board box draw now.
export const readLook = (page) => page.evaluate(() => {
  const label = document.querySelector('.ui-grid-coordinate[data-side="start"]')
  const style = getComputedStyle(label)
  const box = getComputedStyle(document.querySelector('.ui-card-board .ui-body > .ui-coordinates-on'))
  return {
    sides: [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((l) => l.dataset.side))].sort(),
    fontSize: parseFloat(style.fontSize),
    color: style.color,
    weight: style.fontWeight,
    gutter: parseFloat(box.paddingLeft),
    ground: box.backgroundColor,
    card: getComputedStyle(document.querySelector('.ui-card-board')).backgroundColor
  }
})

export const BUTTON = 'Board coordinates'

const ARROW = 'Board coordinates options'

export const button = (page) => page.getByRole('button', { name: BUTTON, exact: true })

export const arrow = (page) => page.getByRole('button', { name: ARROW, exact: true })

export const menu = (page) => page.locator('wa-dropdown.ui-coordinates-menu')

export const isOpen = (page) => menu(page).evaluate((node) => node.open)

export const pressed = (page) => button(page).getAttribute('aria-pressed')

export const sidesOf = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((l) => l.dataset.side))].sort())

export const settingsSwitch = (page) => page.locator('wa-dialog[open] wa-switch', { hasText: SWITCH })

export const openMenuByArrow = async (page) => {
  await arrow(page).click()
  await settleTo(() => isOpen(page), true)
}

export const SURFACE = { mode: 'surface', submode: null }

export async function openNineByNine (browser) {
  const opened = await openSolvePage(browser, await boardLinkOf(browser, { columns: 9, rows: 9 }), { served: true })
  await flipSettingsSwitch(opened.page, SWITCH)
  return opened
}

// Clicks the cell with the Sudoku tool, which selects it.
export async function selectCell (page, column, row) {
  await useTool(page, SELECT_TOOL)
  const point = await cellPoint(page, column, row)
  await press(page, point)
  return point
}

export async function startPick (page) {
  await openCoordinatesMenu(page)
  await page.getByRole('button', { name: 'Pick', exact: true }).click()
}

export async function startRange (page) {
  await openCoordinatesMenu(page)
  await page.getByRole('button', { name: 'Pick range', exact: true }).click()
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
