// The board coordinates of solve.html's Settings: off by default, kept across a reload, outside the canvas (so never over an
// outside clue), following zoom and Fit. A square-cell grid gets row and column numbers 1..N aligned to the cell centres; a hex, tri,
// pyramid or truncated-square grid gets one number per row of cells; every other shape gets reference bands, letters A, B, C... across the top and numbers 1, 2, 3... down the left, equal bands over the grid's bounding
// box. Label positions are read against the cells Penpa+ draws.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { animationsDone, boardCanvasInPage, contrastHelpersInPage, WCAG_AA_TEXT, linkFromNewBoard, insetFrameBoardInPage, labelsInPage, solveLinkOfImport, openSolvePage, useBrowser, waitForDesk, openSettings, flipSwitch, flipSettingsSwitch, closeSettings, cellSize, setTool, afterChange, THEME_KEY } from './page.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { settle } from './settle.mjs'
import { FRAMED_GRID_LINK } from './framed-grid-link.mjs'

const browser = useBrowser()
const SWITCH = 'Show board coordinates'
const FAR_SWITCH = 'Labels on all four sides'
const SELECTION_SWITCH = 'Highlight the selected row and column'
// Sudoku's Normal tool: it selects the cells it is pressed on.
const SELECT_TOOL = { mode: 'sudoku', submode: '1' }
const SUB_SWITCHES = ['Number the inner grid only', FAR_SWITCH, SELECTION_SWITCH]
// Cell centres and labels may differ by rounding.
const SLACK_PX = 1.5
// The drawn box includes the grid's outer line, which is a few px thick.
const DRAWN_SLACK_PX = 4
// How far a selection band's edge may lie from the edge it is laid against: half a device pixel, since the band is meant to meet it.
const EDGE_SLACK_PX = 0.5
// What layout's 1/64 px units and float32 rects leave on an edge that is a whole pixel.
const WHOLE_PX_SLACK = 0.001
// Rounding an edge to a whole pixel moves it by up to half a pixel.
const ROUNDING_SLACK_PX = 0.5 + WHOLE_PX_SLACK

function newBoardInPage ({ columns, rows, space = 0, gridtype = 'square' }) {
  document.getElementById('gridtype').value = gridtype
  UserSettings.gridtype = gridtype
  document.getElementById('nb_size1').value = columns
  document.getElementById('nb_size2').value = rows
  document.getElementById('nb_space1').value = space
  document.getElementById('nb_space3').value = space
  create_newboard()
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}
const boardLink = (options) => linkFromNewBoard(browser(), newBoardInPage, options)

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
const readCells = async (page) => {
  const canvas = await page.evaluateHandle(boardCanvasInPage)
  try { return await page.evaluate(cellRectsInPage, canvas) } finally { await canvas.dispose() }
}

const drawnSides = async (page) => [...new Set((await page.evaluate(labelsInPage)).map((l) => l.side))]

async function assertAligned (page, columns, rows) {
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

// Runs in the page, given the board canvas: the box (viewport px) round everything drawn on it, read from its pixels (anything that is
// neither transparent nor near white), and where the canvas lies. Not Penpa+'s point list, which the engine's own reading uses.
function drawnBoxInPage (canvas) {
  const origin = canvas.getBoundingClientRect()
  const scale = canvas.width / origin.width
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 0 && Math.min(data[i], data[i + 1], data[i + 2]) < 240) {
      const x = (i / 4) % canvas.width
      const y = Math.floor(i / 4 / canvas.width)
      left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1)
    }
  }
  return {
    area: { left: origin.left + left / scale, right: origin.left + right / scale, top: origin.top + top / scale, bottom: origin.top + bottom / scale },
    canvas: { left: origin.left, top: origin.top }
  }
}

const bandNames = (n) => {
  const names = []
  for (let i = 0; i < n; i++) {
    let name = ''
    for (let k = i; k >= 0; k = Math.floor(k / 26) - 1) name = String.fromCharCode(65 + (k % 26)) + name
    names.push(name)
  }
  return names
}

async function assertBands (page, columns, rows) {
  const handle = await page.evaluateHandle(boardCanvasInPage)
  let read
  try { read = await page.evaluate(drawnBoxInPage, handle) } finally { await handle.dispose() }
  const { area, canvas } = read
  const labels = await page.evaluate(labelsInPage)
  const check = (axis, texts, centre, from, to, outside) => {
    const own = labels.filter((l) => l.axis === axis && l.side === 'start')
    assert.deepEqual(own.map((l) => l.text), texts, `${axis} bands are named in order`)
    const width = (to - from) / own.length
    own.map(centre).forEach((c, i) => assert.ok(Math.abs(c - (from + width * (i + 0.5))) <= DRAWN_SLACK_PX, `${axis} band ${i + 1} is centred at ${from + width * (i + 0.5)}, was ${c}`))
    own.forEach((l) => assert.ok(outside(l) <= SLACK_PX, `${axis} label ${l.text} is outside the canvas`))
  }
  check('column', bandNames(columns), (l) => l.cx, area.left, area.right, (l) => l.bottom - canvas.top)
  check('row', Array.from({ length: rows }, (_, i) => String(i + 1)), (l) => l.cy, area.top, area.bottom, (l) => l.right - canvas.left)
}

const switchChecked = async (page) => {
  await openSettings(page)
  const checked = await page.getByRole('switch', { name: SWITCH }).isChecked()
  await closeSettings(page)
  return checked
}

describe('board coordinates on a square-cell grid', () => {
  it('are off by default', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    assert.deepEqual(await page.evaluate(labelsInPage), [])
    assert.equal(await switchChecked(page), false, 'the switch is there, and off')
    await context.close()
  })

  it('show 1-9 on a sudoku at Fit and after zooming in twice, and the setting survives a reload', async () => {
    const { context, page } = await openSolvePage(browser(), await solveLinkOfImport(browser(), IMPORTS['sudoku-9x9']), { served: true })
    const cellWithout = await cellSize(page)
    await flipSettingsSwitch(page, SWITCH)
    assert.ok(await cellSize(page) < cellWithout, 'Fit gives the numbers their room, so the cells get smaller')
    const body = await page.evaluate(() => { const b = document.querySelector('section[aria-label="Board"] .ui-body'); return { w: b.scrollWidth - b.clientWidth, h: b.scrollHeight - b.clientHeight } })
    assert.deepEqual(body, { w: 0, h: 0 }, 'the Board card does not scroll at Fit')
    await assertAligned(page, 9, 9)
    const card = await page.evaluate(() => document.querySelector('section[aria-label="Board"]').getBoundingClientRect().toJSON())
    for (const l of await page.evaluate(labelsInPage)) {
      assert.ok(l.left >= card.left && l.right <= card.right && l.top >= card.top && l.bottom <= card.bottom, `label ${l.axis} ${l.text} is inside the Board card`)
    }
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await assertAligned(page, 9, 9)
    await page.getByRole('button', { name: 'Fit', exact: true }).click()
    await assertAligned(page, 9, 9)
    await page.reload()
    await waitForDesk(page)
    assert.equal(await settle(async () => (await page.evaluate(labelsInPage)).length, 36), 36, 'the labels are back after a reload')
    await assertAligned(page, 9, 9)
    assert.equal(await switchChecked(page), true, 'the switch is on after a reload')
    await context.close()
  })

  it('read at WCAG AA against what is behind them in both themes, on all four sides of a framed grid', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertLabelsReadable(page)
    await context.close()
  })

  it('tint the gutter only while they are on, and only in the light theme', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    const gutterColour = () => page.evaluate(() => getComputedStyle(document.querySelector('.ui-card-board .ui-body > *')).backgroundColor)
    const lightOff = await gutterColour()
    await showTheme(page, 'dark')
    const darkOff = await gutterColour()
    await showTheme(page, 'light')
    await flipSettingsSwitch(page, SWITCH)
    assert.equal(await gutterColour(), `rgb(${GUTTER_TINT.join(', ')})`, 'turning them on tints the light gutter')
    assert.notEqual(lightOff, `rgb(${GUTTER_TINT.join(', ')})`, 'the light gutter has no tint while they are off')
    await showTheme(page, 'dark')
    assert.equal(await gutterColour(), darkOff, 'the dark gutter is the one it has with them off')
    await context.close()
  })

  it('draw at 19 px and keep clear of the board by the gutter, not by Penpa+\'s canvas margin', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const sizes = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate')].map((n) => getComputedStyle(n).fontSize))
    assert.deepEqual(sizes, Array(36).fill(`${LABEL_PX}px`), 'every label is 19 px at text scale 1')
    const { canvas } = await readCells(page)
    for (const l of (await page.evaluate(labelsInPage)).filter((n) => n.side === 'start')) {
      const clearance = l.axis === 'column' ? canvas.top - l.bottom : canvas.left - l.right
      assert.ok(clearance >= MIN_CLEARANCE_PX, `${l.axis} ${l.text} is ${clearance} px from the canvas edge, wanted at least ${MIN_CLEARANCE_PX}`)
    }
    await context.close()
  })

  it('number a rectangular grid by its own rows and columns', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 6, rows: 8 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertAligned(page, 6, 8)
    await context.close()
  })

  it('keep clear of an outside-clue band', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 7, rows: 7, space: 1 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    // The band takes one column and one row of the grid's size.
    await assertAligned(page, 6, 6)
    await context.close()
  })

  it('stay on their own rows and columns when Penpa+ keeps its cell list in another order', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 6, rows: 6 }), { served: true })
    // Box mode takes a cell out with splice and puts it back at the end, and the link keeps that order.
    await page.evaluate(() => pu.centerlist.push(pu.centerlist.shift()))
    await flipSettingsSwitch(page, SWITCH)
    await assertAligned(page, 6, 6)
    await context.close()
  })

  it('keep a row and a column of the grid when Box mode took a cell out', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 6, rows: 6 }), { served: true })
    await page.evaluate(() => pu.centerlist.splice(14, 1))
    await flipSettingsSwitch(page, SWITCH)
    await assertAligned(page, 6, 6)
    await context.close()
  })
})

// Band counts for a 6 x 6 board of each shape, and a 20-side hexagon wide enough to run past Z. A band is about 1.5 cells wide, so columns is the
// width over 1.5 cells, rounded; rows counts rows of cells on a grid numbered by row, else row bands.
const SHAPES = [
  { gridtype: 'hex', size: 6, columns: 8, rows: 11, byRow: true },
  { gridtype: 'tri', size: 6, columns: 6, rows: 6, byRow: true },
  { gridtype: 'pyramid', size: 6, columns: 4, rows: 6, byRow: true },
  { gridtype: 'truncated_square', size: 6, columns: 9, rows: 12, byRow: true },
  { gridtype: 'hex', size: 20, columns: 28, rows: 39, byRow: true },
  { gridtype: 'snub_square', size: 6, columns: 12, rows: 12 },
  { gridtype: 'cairo_pentagonal', size: 6, columns: 10, rows: 10 },
  { gridtype: 'iso', size: 6, columns: 7, rows: 9 },
  { gridtype: 'tetrakis_square', size: 6, columns: 12, rows: 12 },
  { gridtype: 'rhombitrihexagonal', size: 6, columns: 10, rows: 11 },
  { gridtype: 'deltoidal_trihexagonal', size: 6, columns: 10, rows: 11 }
]

function cellRowsInPage ({ canvas, tolerance }) {
  const origin = canvas.getBoundingClientRect()
  const ys = pu.centerlist.map((id) => {
    const corners = pu.point[id].surround.map((s) => pu.point[s].y)
    return origin.top + (Math.min(...corners) + Math.max(...corners)) / 2
  }).sort((a, b) => a - b)
  return ys.filter((y, i) => i === 0 || y - ys[i - 1] > tolerance)
}

async function assertRowNumbers (page, columns, rows) {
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

describe('board coordinates on a grid that is not square', () => {
  for (const { gridtype, size, columns, rows, byRow } of SHAPES) {
    const what = byRow ? `${rows} numbers, one per row of cells, and ${columns} letters` : `${columns} letters and ${rows} numbers as equal bands in the`
    it(`show ${what} ${gridtype} grid of size ${size} at Fit and after zooming`, async () => {
      const { context, page } = await openSolvePage(browser(), await boardLink({ columns: size, rows: size, gridtype }), { served: true })
      assert.deepEqual(await page.evaluate(labelsInPage), [], 'off by default')
      const check = byRow ? () => assertRowNumbers(page, columns, rows) : () => assertBands(page, columns, rows)
      await flipSettingsSwitch(page, SWITCH)
      await check()
      await page.getByRole('button', { name: 'Zoom in' }).click()
      await page.getByRole('button', { name: 'Zoom in' }).click()
      await check()
      await page.getByRole('button', { name: 'Fit', exact: true }).click()
      await check()
      await context.close()
    })
  }

  it('turn a square puzzle opened with the setting on into row numbers and letters when the next puzzle is a hexagon grid', async () => {
    const square = await boardLink({ columns: 6, rows: 6 })
    const hex = await boardLink({ columns: 6, rows: 6, gridtype: 'hex' })
    const { context, page } = await openSolvePage(browser(), square, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    assert.equal((await page.evaluate(labelsInPage)).length, 24)
    const here = page.url().split('#')[0]
    await page.goto('about:blank')
    await page.goto(here + hex)
    await waitForDesk(page)
    await assertRowNumbers(page, 8, 11)
    await context.close()
  })
})

// Runs in the page: the Board card's visible area (its padding box, viewport px), and how far its body scrolls. Measured here from the
// DOM, apart from the desk's own reading of the same box, so the check does not agree with the code by construction.
function bodyViewInPage () {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  const r = body.getBoundingClientRect()
  const left = r.left + body.clientLeft
  const top = r.top + body.clientTop
  return { left, top, right: left + body.clientWidth, bottom: top + body.clientHeight, scrollsX: body.scrollWidth - body.clientWidth, scrollsY: body.scrollHeight - body.clientHeight }
}

// The width of the gutter the labels sit in, at text scale 1 (desk.css `--ui-coordinates-gutter`). A label whose centre is nearer the card's edge
// than this lies under the other axis's labels, or is clipped by the card, so only the labels beyond it are checked against the card.
const GUTTER_PX = 30
// The label's font size at text scale 1 (desk.css `.ui-grid-coordinate`), and the least gap its box leaves to the canvas: a 19 px label centred
// in a 30 px gutter leaves 5.5 px above a column label's box, while a 24 px gutter would leave 2.5 px.
const LABEL_PX = 19
const MIN_CLEARANCE_PX = 5

// The light theme's coordinate gutter, #e4e1d8 (desk.css), as the pixels drawn behind a label.
const GUTTER_TINT = [228, 225, 216]

// Runs in the page, given a label's screenshot as base64 and `window.__helpers` from `contrastHelpersInPage`: the contrast of the digit
// against what is drawn behind it, the ground being the colour most pixels have and the digit the pixel that differs most from it.
async function contrastOfPngInPage (base64) {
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
  const counts = new Map()
  for (const pixel of pixels) counts.set(pixel.join(), (counts.get(pixel.join()) ?? 0) + 1)
  const ground = [...counts].sort((x, y) => y[1] - x[1])[0][0].split(',').map(Number)
  const { ratio } = window.__helpers()
  return { ratio: Math.max(...pixels.map((pixel) => ratio(ground, pixel))), ground }
}

// The contrast of each label as drawn: a screenshot of its box.
async function drawnContrasts (page) {
  const labels = await page.evaluate(labelsInPage)
  const contrasts = []
  for (const { text, axis, side, left, top, right, bottom } of labels) {
    const png = await page.screenshot({ clip: { x: left, y: top, width: right - left, height: bottom - top } })
    contrasts.push({ label: `${axis} ${text} on the ${side} side`, ...await page.evaluate(contrastOfPngInPage, png.toString('base64')) })
  }
  return contrasts
}

// Turns the page to `theme` and waits until the desk shows it, and its colours have settled.
async function showTheme (page, theme) {
  await page.evaluate((t) => engine.setTheme(t), theme)
  assert.equal(await settle(() => page.evaluate(() => document.documentElement.classList.contains('wa-dark')), theme === 'dark'), theme === 'dark', `the ${theme} theme is on`)
  await animationsDone(page)
}

// Every label drawn on the open page reads at WCAG AA against what is drawn behind it, in both themes.
async function assertLabelsReadable (page) {
  await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}` })
  for (const theme of ['light', 'dark']) {
    await showTheme(page, theme)
    const contrasts = await drawnContrasts(page)
    assert.ok(contrasts.length > 0, 'labels are drawn')
    if (theme === 'light') for (const { label, ground } of contrasts) assert.deepEqual(ground, GUTTER_TINT, `light: ${label} sits on the gutter tint`)
    for (const { label, ratio } of contrasts) assert.ok(ratio >= WCAG_AA_TEXT, `${theme}: ${label} has contrast ${ratio.toFixed(2)}, wanted ${WCAG_AA_TEXT}`)
  }
}

async function zoomIn (page) {
  const button = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 8 && await button.isEnabled(); i++) await button.click()
  const view = await page.evaluate(bodyViewInPage)
  assert.ok(view.scrollsX > 100 && view.scrollsY > 100, `the zoomed board scrolls both ways (${view.scrollsX} x ${view.scrollsY})`)
}

// Runs in the page: how far the labels are slid to keep to the card's edges (desk.css reads these two variables).
const stickOffsetsInPage = () => {
  const style = document.querySelector('.ui-grid-coordinates').style
  return { x: style.getPropertyValue('--ui-stick-x'), y: style.getPropertyValue('--ui-stick-y') }
}

// Scrolls the Board card's body a third of the way along each axis and returns the slide the labels had when the scroll event ended. The
// handler is added after the desk's own, so it runs second, before the next frame can redraw the labels (they are redrawn every frame
// while the coordinates are on), which would hide a missing scroll listener.
const scrollThird = (page, read = stickOffsetsInPage) => page.evaluate((read) => new Promise((resolve) => {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  // eslint-disable-next-line no-new-func -- runs a function's source in the page
  body.addEventListener('scroll', () => resolve(new Function(`return (${read})()`)()), { once: true })
  body.scrollLeft = (body.scrollWidth - body.clientWidth) / 3
  body.scrollTop = (body.scrollHeight - body.clientHeight) / 3
}), read.toString())

async function alongBoard (page) {
  const { canvas } = await readCells(page)
  const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
  return labels.map((l) => (l.axis === 'column' ? l.cx - canvas.left : l.cy - canvas.top))
}

async function assertSticky (page, before) {
  const view = await page.evaluate(bodyViewInPage)
  const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
  const along = await alongBoard(page)
  assert.equal(labels.length, before.length, 'the same labels are drawn')
  let shown = 0
  labels.forEach((l, i) => {
    assert.ok(Math.abs(along[i] - before[i]) <= SLACK_PX, `${l.axis} ${l.text} keeps its place along the board: ${along[i]} vs ${before[i]}`)
    const isColumn = l.axis === 'column'
    const inView = isColumn ? l.cx >= view.left + GUTTER_PX && l.cx <= view.right : l.cy >= view.top + GUTTER_PX && l.cy <= view.bottom
    if (!inView) return
    shown++
    assert.ok(l.left >= view.left - SLACK_PX && l.right <= view.right + SLACK_PX && l.top >= view.top - SLACK_PX && l.bottom <= view.bottom + SLACK_PX, `${l.axis} ${l.text} is inside the card's visible area`)
    if (isColumn) assert.ok(l.top <= view.top + GUTTER_PX + SLACK_PX, `column ${l.text} sits at the card's top edge: ${l.top} vs ${view.top}`)
    else assert.ok(l.left <= view.left + GUTTER_PX + SLACK_PX, `row ${l.text} sits at the card's left edge: ${l.left} vs ${view.left}`)
  })
  assert.ok(shown >= 2, 'some labels are in view')
}

describe('board coordinates when the board is zoomed past its card and scrolled', () => {
  for (const { name, options, columns, rows } of [
    { name: 'a 9x9 square grid', options: { columns: 9, rows: 9 }, columns: 9, rows: 9 },
    { name: 'a hexagon grid', options: { columns: 6, rows: 6, gridtype: 'hex' }, columns: 8, rows: 11 }
  ]) {
    it(`stay in view at the card's top and left edges on ${name}`, async () => {
      const { context, page } = await openSolvePage(browser(), await boardLink(options), { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await zoomIn(page)
      assert.deepEqual(await page.evaluate(stickOffsetsInPage), { x: '0px', y: '0px' }, 'no slide before the board scrolls')
      if (!options.gridtype) await assertAligned(page, columns, rows)
      const home = await alongBoard(page)
      assert.equal(home.length, columns + rows)
      const slid = await scrollThird(page)
      assert.ok(parseFloat(slid.x) > 0 && parseFloat(slid.y) > 0, `the scroll itself slides the labels (${slid.x}, ${slid.y})`)
      await assertSticky(page, home)
      await context.close()
    })
  }
})

describe('"Number the inner grid only" on a grid inside a thick frame with outside clues around it (#348)', () => {
  const SIDES = ['start', 'end']
  const texts = (labels, axis, side) => labels.filter((l) => l.axis === axis && l.side === side).map((l) => l.text)
  const oneToNine = Array.from({ length: 9 }, (_, i) => String(i + 1))

  it('numbers the framed grid 1 to 9 on all four sides, with no number on the clue margin', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const labels = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate')].map((n) => ({ text: n.textContent, axis: n.dataset.axis, side: n.dataset.side })))
    for (const axis of ['column', 'row']) for (const side of SIDES) assert.deepEqual(texts(labels, axis, side), oneToNine, `${axis} labels on the ${side} side`)
    await context.close()
  })

  it('numbers the whole canvas on all four sides when the option is off, the far labels outside the clue margin', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await flipSettingsSwitch(page, 'Number the inner grid only')
    const labels = await page.evaluate(labelsInPage)
    assert.equal(labels.length, 48, 'twelve columns and twelve rows, two sides each')
    const { canvas } = await readCells(page)
    for (const l of labels.filter((x) => x.side === 'end')) {
      if (l.axis === 'column') assert.ok(l.top >= canvas.bottom - SLACK_PX, `column ${l.text} is below the canvas`)
      else assert.ok(l.left >= canvas.right - SLACK_PX, `row ${l.text} is right of the canvas`)
    }
    await context.close()
  })

  it('leaves the far labels off when "Labels on all four sides" is off, whichever way "Number the inner grid only" is set', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await flipSettingsSwitch(page, FAR_SWITCH)
    assert.deepEqual(await drawnSides(page), ['start'], 'the grid numbered only: top and left')
    await flipSettingsSwitch(page, 'Number the inner grid only')
    assert.deepEqual(await drawnSides(page), ['start'], 'the whole canvas numbered: top and left')
    await context.close()
  })

  it('hides the coordinates\' sub-options while the coordinates are off and shows them when they are on', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    const visible = async () => {
      await openSettings(page)
      const shown = await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible()))
      await closeSettings(page)
      return shown
    }
    assert.deepEqual(await visible(), [false, false, false], 'hidden while the coordinates are off')
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await visible(), [true, true, true], 'shown once they are on')
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await visible(), [false, false, false], 'hidden again when they are turned off')
    await openSettings(page)
    await flipSwitch(page, SWITCH)
    assert.deepEqual(await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible())), [true, true, true], 'shown at once in the open dialog')
    await flipSwitch(page, SWITCH)
    assert.deepEqual(await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible())), [false, false, false], 'hidden at once in the open dialog')
    await closeSettings(page)
    await context.close()
  })

  it('keeps the setting across a reload and refits the board when it is flipped', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const gutters = () => page.evaluate(() => { const box = document.querySelector('.ui-card-board .ui-body > *.ui-coordinates-on'); const s = getComputedStyle(box); return { right: parseFloat(s.paddingRight), bottom: parseFloat(s.paddingBottom), four: box.classList.contains('ui-coordinates-four-sides') } })
    const before = await gutters()
    assert.ok(before.four && before.right > 0 && before.bottom > 0, `the far gutters are there by default: ${JSON.stringify(before)}`)
    const sizeBefore = await cellSize(page)
    await flipSettingsSwitch(page, FAR_SWITCH)
    const after = await gutters()
    assert.deepEqual([after.four, after.right, after.bottom], [false, 0, 0], 'the far gutters go')
    assert.ok(await cellSize(page) > sizeBefore, 'the board refits larger into the room the far gutters gave back')
    await page.reload()
    await waitForDesk(page)
    assert.equal((await gutters()).four, false, 'the switch off survives a reload')
    assert.deepEqual(await drawnSides(page), ['start'], 'and still draws top and left only')
    await flipSettingsSwitch(page, FAR_SWITCH)
    assert.equal((await gutters()).four, true, 'flipped on again, the far gutters return')
    await context.close()
  })

  it('keeps the far labels at the card\'s right and bottom edges when the board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await zoomIn(page)
    await scrollThird(page)
    const view = await page.evaluate(bodyViewInPage)
    const far = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'end')
    assert.equal(far.length, 18)
    for (const l of far) {
      if (l.axis === 'column') assert.ok(l.bottom <= view.bottom + SLACK_PX && l.bottom >= view.bottom - GUTTER_PX - SLACK_PX, `column ${l.text} sits at the card's bottom edge: ${l.bottom} vs ${view.bottom}`)
      else assert.ok(l.right <= view.right + SLACK_PX && l.right >= view.right - GUTTER_PX - SLACK_PX, `row ${l.text} sits at the card's right edge: ${l.right} vs ${view.right}`)
    }
    await context.close()
  })
})

describe('"Number the inner grid only" on a thick frame inset in the grid by an unframed ring of cells (#362, #502)', () => {
  // Runs in the page, given the board canvas: the box (viewport px) round the thick frame's edges, read from `pu.frame` itself.
  function frameBoxInPage (canvas) {
    const origin = canvas.getBoundingClientRect()
    const ends = Object.keys(pu.frame).filter((edge) => pu.frame[edge] === 2).flatMap((edge) => edge.split(',').map((id) => pu.point[id]))
    return {
      left: origin.left + Math.min(...ends.map((p) => p.x)),
      right: origin.left + Math.max(...ends.map((p) => p.x)),
      top: origin.top + Math.min(...ends.map((p) => p.y)),
      bottom: origin.top + Math.max(...ends.map((p) => p.y))
    }
  }

  // The gap, in px, between the thick frame and the nearest label box on each side.
  async function gapsToFrame (page) {
    const handle = await page.evaluateHandle(boardCanvasInPage)
    let frame
    try { frame = await page.evaluate(frameBoxInPage, handle) } finally { await handle.dispose() }
    const labels = await page.evaluate(labelsInPage)
    const nearest = (axis, side, gap) => Math.min(...labels.filter((l) => l.axis === axis && l.side === side).map(gap))
    return {
      top: nearest('column', 'start', (l) => frame.top - l.bottom),
      bottom: nearest('column', 'end', (l) => l.top - frame.bottom),
      left: nearest('row', 'start', (l) => frame.left - l.right),
      right: nearest('row', 'end', (l) => l.left - frame.right)
    }
  }

  // Runs in the page: the board's box with its gutter, what the box shows of the canvas (its content box), and the whole canvas.
  function boardBoxesInPage () {
    const box = document.getElementById('dvique')
    const style = getComputedStyle(box)
    const r = box.getBoundingClientRect()
    const shown = { left: r.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth), top: r.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth) }
    shown.right = shown.left + parseFloat(style.width)
    shown.bottom = shown.top + parseFloat(style.height)
    const c = document.getElementById('canvas').getBoundingClientRect()
    return { shown, canvas: { left: c.left, top: c.top, right: c.right, bottom: c.bottom }, cellPx: UserSettings.displaysize }
  }

  const openBoard = async (options) => {
    const { context, page } = await openSolvePage(browser(), await linkFromNewBoard(browser(), insetFrameBoardInPage, options), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    return { context, page }
  }

  // Penpa+'s cell ids on the 11 x 11 boards below: `row * NX0 + column`, the grid proper starting two cells in (see `insetFrameBoardInPage`'s margin).
  const NX0 = 15
  const RING_TOP_CELL = 2 * NX0 + 3
  const FRAMED_CELL = { row: 5, column: 6 }
  const size = (box) => ({ width: box.right - box.left, height: box.bottom - box.top })
  const isCropped = ({ shown, canvas }) => size(canvas).width - size(shown).width > 1

  // Every label is outside what the board paints: its box's content, which is the canvas on an uncropped board and the clipped canvas on a cropped one.
  async function assertLabelsOffTheBoard (page, what) {
    const { shown } = await page.evaluate(boardBoxesInPage)
    for (const l of await page.evaluate(labelsInPage)) {
      const over = l.left < shown.right && l.right > shown.left && l.top < shown.bottom && l.bottom > shown.top
      assert.equal(over, false, `${what}: ${l.axis} ${l.text} on the ${l.side} side is on the board`)
    }
  }

  it('crops an empty ring, so the board, its cells and its label gutter match an ordinary 9 x 9 board (#502)', async () => {
    const ordinary = await openBoard({ columns: 9, rows: 9, ring: 0 })
    const want = { boxes: await ordinary.page.evaluate(boardBoxesInPage), gaps: await gapsToFrame(ordinary.page) }
    await ordinary.context.close()
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const boxes = await page.evaluate(boardBoxesInPage)
    const gaps = await gapsToFrame(page)
    assert.ok(isCropped(boxes), `the empty ring is cropped: ${JSON.stringify(boxes)}`)
    assert.ok(Math.abs(boxes.cellPx - want.boxes.cellPx) <= 1, `the cells are the size an ordinary board has: ${boxes.cellPx} vs ${want.boxes.cellPx}`)
    for (const axis of ['width', 'height']) assert.ok(Math.abs(size(boxes.shown)[axis] - size(want.boxes.shown)[axis]) <= DRAWN_SLACK_PX, `the board's ${axis} is an ordinary board's: ${JSON.stringify([boxes.shown, want.boxes.shown])}`)
    for (const side of Object.keys(gaps)) assert.ok(Math.abs(gaps[side] - want.gaps[side]) <= SLACK_PX, `${side} labels are ${gaps[side]} px from the frame, an ordinary board has ${want.gaps[side]}`)
    await assertLabelsOffTheBoard(page, 'cropped board')
    await context.close()
  })

  it('reads at WCAG AA in both themes on an 11 x 11 grid framed round its inner 9 x 9, once #502 has cropped its empty ring', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await assertLabelsReadable(page)
    await context.close()
  })

  for (const [name, options, cropped] of [['cropped', { columns: 11, rows: 11, ring: 1 }, true], ['uncropped', { columns: 11, rows: 11, ring: 1, clue: true }, false]]) {
    it(`keeps the labels in the gutter, off the ${name} board, in the dark theme (#502)`, async () => {
      const { context, page } = await openBoard(options)
      await page.evaluate((key) => localStorage.setItem(key, 'dark'), THEME_KEY)
      await page.reload()
      await waitForDesk(page)
      assert.equal(await page.evaluate(() => document.querySelector('.ui-dark') !== null), true, 'the page is dark')
      assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), cropped, `the ring is ${name}`)
      await assertLabelsOffTheBoard(page, 'dark theme')
      await context.close()
    })
  }

  it('paints no part of the canvas in the gutter round a cropped board (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const { shown } = await page.evaluate(boardBoxesInPage)
    // Just outside the board's left edge and its top edge, at the middle of each: in the gutter, where the cropped ring's canvas would reach.
    const hit = (x, y) => page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.id, [x, y])
    assert.notEqual(await hit(shown.left - 10, (shown.top + shown.bottom) / 2), 'canvas', 'left gutter')
    assert.notEqual(await hit((shown.left + shown.right) / 2, shown.top - 10), 'canvas', 'top gutter')
    await context.close()
  })

  it('numbers a cropped board 1 to 9 when "Number the inner grid only" is off (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await flipSettingsSwitch(page, 'Number the inner grid only')
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    const { shown } = await page.evaluate(boardBoxesInPage)
    const oneToNine = Array.from({ length: 9 }, (_, i) => String(i + 1))
    assert.deepEqual(labels.filter((l) => l.axis === 'column').map((l) => l.text), oneToNine, 'column labels')
    assert.deepEqual(labels.filter((l) => l.axis === 'row').map((l) => l.text), oneToNine, 'row labels')
    for (const l of labels) assert.ok((l.cx > shown.left && l.cx < shown.right) || (l.cy > shown.top && l.cy < shown.bottom), `${l.axis} ${l.text} is over a column or row the board shows`)
    await context.close()
  })

  it('crops nothing when a given is in the ring, and keeps the labels in the gutter on all four sides (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.equal(isCropped(boxes), false, `nothing is cropped: ${JSON.stringify(boxes)}`)
    await assertLabelsOffTheBoard(page, 'uncropped board')
    const labels = await page.evaluate(labelsInPage)
    for (const side of ['start', 'end']) for (const axis of ['column', 'row']) assert.ok(labels.some((l) => l.axis === axis && l.side === side), `${axis} labels on the ${side} side`)
    await context.close()
  })

  const CROP_SWITCH = 'Crop a blank border'
  const isCropSwitchChecked = (page) => page.getByRole('switch', { name: CROP_SWITCH }).isChecked()

  it('"Crop a blank border" is on at first, and turning it off shows the whole canvas with its ring and refits at once (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const cropped = await page.evaluate(boardBoxesInPage)
    assert.ok(isCropped(cropped), 'the empty ring is cropped by default')
    await openSettings(page)
    assert.equal(await isCropSwitchChecked(page), true, 'the switch is on by default')
    await flipSwitch(page, CROP_SWITCH)
    await closeSettings(page)
    const whole = await settle(async () => isCropped(await page.evaluate(boardBoxesInPage)), false)
    assert.equal(whole, false, 'the ring is shown with the switch off, with no reload')
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.ok(boxes.cellPx < cropped.cellPx, `the board is refitted: cells are ${boxes.cellPx} px, they were ${cropped.cellPx}`)
    await assertLabelsOffTheBoard(page, 'switch off')
    await context.close()
  })

  it('keeps "Crop a blank border" off across a reload, and turning it on crops again (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await flipSettingsSwitch(page, CROP_SWITCH)
    await page.reload()
    await waitForDesk(page)
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'the ring is still shown after a reload')
    await openSettings(page)
    assert.equal(await isCropSwitchChecked(page), false, 'the switch is still off after a reload')
    await flipSwitch(page, CROP_SWITCH)
    await closeSettings(page)
    assert.equal(await settle(async () => isCropped(await page.evaluate(boardBoxesInPage)), true), true, 'the ring is cropped again')
    await context.close()
  })

  it('uncrops a zoomed board at its size, and does not refit it, when "Crop a blank border" goes off (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const zoomed = await page.evaluate(boardBoxesInPage)
    assert.ok(isCropped(zoomed), 'the ring is cropped while zoomed')
    await flipSettingsSwitch(page, CROP_SWITCH)
    assert.equal(await settle(async () => isCropped(await page.evaluate(boardBoxesInPage)), false), false, 'the ring is shown')
    assert.equal((await page.evaluate(boardBoxesInPage)).cellPx, zoomed.cellPx, 'the zoom is kept')
    await context.close()
  })

  it('looks the same with "Crop a blank border" on or off when nothing can be cropped (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    const on = await page.evaluate(boardBoxesInPage)
    await flipSettingsSwitch(page, CROP_SWITCH)
    // The switch is read back, so the flip has been applied before the board is compared.
    await openSettings(page)
    assert.equal(await isCropSwitchChecked(page), false, 'the switch is off')
    await closeSettings(page)
    assert.deepEqual(await page.evaluate(boardBoxesInPage), on, 'the board is where it was')
    await context.close()
  })

  it('says the crop depth on getState().croppedCells, through an entry in the ring and the switch (#551)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const depth = () => page.evaluate(() => engine.getState().croppedCells)
    assert.equal(await settle(depth, 1), 1, 'the blank ring of 1 cell is cropped')
    await page.evaluate((id) => { pu.pu_a.number[id] = ['5', 2, '1']; pu.redraw() }, RING_TOP_CELL)
    assert.equal(await settle(depth, 0), 0, 'an entry in the ring ends the crop')
    await page.evaluate((id) => { delete pu.pu_a.number[id]; pu.redraw() }, RING_TOP_CELL)
    assert.equal(await settle(depth, 1), 1, 'the crop is back once the entry is gone')
    await flipSettingsSwitch(page, CROP_SWITCH)
    assert.equal(await settle(depth, 0), 0, 'the switch off crops nothing')
    await context.close()
  })

  // The depth is read in the same task as the call, before any change frame could crop the board (a zoomed board is never refitted).
  it('crops or grows the board back in the setCropWanted call itself (#551)', async (t) => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    t.after(() => context.close())
    assert.equal(await settle(() => page.evaluate(() => engine.getState().croppedCells), 1), 1, 'the blank ring of 1 cell is cropped')
    const depthRightAfter = (wanted) => page.evaluate((on) => { engine.setCropWanted(on); return engine.getState().croppedCells }, wanted)
    assert.equal(await depthRightAfter(false), 0, 'cropping off grows the board back at once')
    assert.equal(await depthRightAfter(true), 1, 'cropping on crops it again at once')
  })

  it('crops the same depth from every side: a given in the second row of a 2-cell ring leaves one cell cropped (#502)', async () => {
    const { context, page } = await openBoard({ columns: 13, rows: 13, ring: 2, clue: [1, 2] })
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.equal(isCropped(boxes), true, 'the ring is blank to depth 1 on every side, so a cell is cropped')
    for (const axis of ['width', 'height']) assert.equal(Math.round((size(boxes.canvas)[axis] - size(boxes.shown)[axis]) / 2 / boxes.cellPx), 1, `one cell comes off each ${axis === 'width' ? 'side' : 'end'} of the ${axis}`)
    await assertLabelsOffTheBoard(page, 'one cell cropped')
    await context.close()
  })

  it('does not crop a ring that holds a solver\'s entry, and crops it again when the entry is gone (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the empty ring is cropped at first')
    // The ring's top row, above the first framed column: the cell no framed cell is on.
    await page.evaluate((id) => { pu.pu_a.number[id] = ['5', 2, '1']; pu.redraw() }, RING_TOP_CELL)
    const grown = await settle(async () => isCropped(await page.evaluate(boardBoxesInPage)), false)
    assert.equal(grown, false, 'the entry in the ring brings the board back')
    await assertLabelsOffTheBoard(page, 'a solver entry in the ring')
    await page.evaluate((id) => { delete pu.pu_a.number[id]; pu.redraw() }, RING_TOP_CELL)
    assert.equal(await settle(async () => isCropped(await page.evaluate(boardBoxesInPage)), true), true, 'the ring is cropped again once the entry is gone')
    await context.close()
  })

  it('crops a ring whose grid lines are hidden, which is blank all the same (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, hideLines: true })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'hidden lines are not content')
    await context.close()
  })

  it('puts a digit into the framed cell that is clicked, after the crop (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
    await page.evaluate(() => pu.mode_set('number'))
    const { cells } = await readCells(page)
    const cell = cells[`${FRAMED_CELL.row},${FRAMED_CELL.column}`]
    await page.mouse.click((cell.left + cell.right) / 2, (cell.top + cell.bottom) / 2)
    await page.keyboard.press('7')
    const entered = await settle(() => page.evaluate(() => Object.entries(pu.pu_a.number).map(([id, v]) => [Number(id), v[0]])), [[FRAMED_CELL.row * NX0 + FRAMED_CELL.column, '7']])
    assert.deepEqual(entered, [[FRAMED_CELL.row * NX0 + FRAMED_CELL.column, '7']], 'the digit is in the cell that was clicked')
    await context.close()
  })

  // A click or drag in the board's white margin whose nearest point is a cropped ring cell is ignored (#507). A ring cell's inner half is
  // what shows of it: a click there reaches the canvas, and its nearest point is the hidden cell.
  // A canvas spot as a page pixel, in cells from the canvas's left and top edge (a negative number counts from its right or bottom edge).
  async function canvasSpot (page, [across, down]) {
    const cell = await cellSize(page)
    const canvas = await page.evaluateHandle(boardCanvasInPage)
    try {
      return await canvas.evaluate((node, [x, y]) => {
        const r = node.getBoundingClientRect()
        return { x: r.left + (x < 0 ? r.width + x : x), y: r.top + (y < 0 ? r.height + y : y) }
      }, [across * cell, down * cell])
    } finally { await canvas.dispose() }
  }
  // Point-grid indexes (`row * NX0 + column`): a cell's centre lies `index - 1` cells from the canvas's edge, as the ring cell's lies one.
  const centreOf = ({ row, column }) => [column - 1, row - 1]
  // The framed cell beside the margin on each side, and the spot in the inner half of the ring cell beyond it.
  const SIDES = {
    left: { framed: { row: 4, column: 3 }, margin: [1.25, 3] },
    top: { framed: { row: 3, column: 4 }, margin: [3, 1.25] },
    right: { framed: { row: 4, column: 11 }, margin: [-1.25, 3] },
    bottom: { framed: { row: 11, column: 4 }, margin: [3, -1.25] }
  }
  const entered = (page) => page.evaluate(() => Object.fromEntries(['surface', 'number', 'line'].map((kind) => [kind, Object.keys(pu.pu_a[kind])])))
  const NOTHING = { surface: [], number: [], line: [] }

  for (const [name, tool, key] of [['Surface', { mode: 'surface' }, null], ['Number', { mode: 'number', submode: '1' }, '5']]) {
    it(`ignores a ${name} click on a cropped ring cell on every side: nothing is entered and the board keeps its size (#507)`, async () => {
      const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
      assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
      await setTool(page, tool)
      const before = await page.evaluate(boardBoxesInPage)
      for (const [side, { margin }] of Object.entries(SIDES)) {
        const spot = await canvasSpot(page, margin)
        await page.mouse.click(spot.x, spot.y)
        if (key) await page.keyboard.press(key)
        await afterChange(page)
        assert.deepEqual(await entered(page), NOTHING, `nothing is entered by a click on the ${side} side`)
      }
      assert.deepEqual(await page.evaluate(boardBoxesInPage), before, 'the board keeps its size')
      await context.close()
    })
  }

  it('draws no Line segment when a drag from the grid ends in a cropped ring cell, on every side (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await setTool(page, { mode: 'line', submode: '1' })
    for (const [side, { framed, margin }] of Object.entries(SIDES)) {
      const from = await canvasSpot(page, centreOf(framed))
      const into = await canvasSpot(page, margin)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(into.x, into.y, { steps: 6 })
      await page.mouse.up()
      assert.deepEqual(await entered(page), NOTHING, `no segment is drawn into the ${side} side`)
    }
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the board is still cropped')
    await context.close()
  })

  it('reads a ring cell and its corner on the cropped side as cropped, and the frame line and the framed cell as not (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const ids = await page.evaluate((nx0) => {
      const ring = 4 * nx0 + 2
      const framed = 4 * nx0 + 3
      return {
        ring: engine.isPointCropped(ring),
        ringCorner: engine.isPointCropped(pu.point[ring].surround[0]),
        framed: engine.isPointCropped(framed),
        frameLine: engine.isPointCropped(pu.point[framed].surround[0])
      }
    }, NX0)
    assert.deepEqual(ids, { ring: true, ringCorner: true, framed: false, frameLine: false })
    await context.close()
  })

  it('still enters a Surface click on the framed cell next to the margin, on every side (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await setTool(page, { mode: 'surface' })
    for (const [side, { framed }] of Object.entries(SIDES)) {
      const spot = await canvasSpot(page, centreOf(framed))
      await page.mouse.click(spot.x, spot.y)
      const id = String(framed.row * NX0 + framed.column)
      assert.deepEqual(await settle(() => page.evaluate((want) => Object.keys(pu.pu_a.surface).includes(want), id), true), true, `the framed cell on the ${side} side is shaded`)
    }
    await context.close()
  })

  it('still enters a click on a ring cell when the ring holds a given and nothing is cropped (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'nothing is cropped')
    await setTool(page, { mode: 'surface' })
    const spot = await canvasSpot(page, centreOf({ row: 4, column: 2 }))
    await page.mouse.click(spot.x, spot.y)
    assert.deepEqual(await settle(() => page.evaluate(() => Object.keys(pu.pu_a.surface)), [String(4 * NX0 + 2)]), [String(4 * NX0 + 2)], 'the ring cell is shaded')
    await context.close()
  })

  it('keeps the labels at the card\'s edges when the cropped board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
    await zoomIn(page)
    await scrollThird(page)
    const view = await page.evaluate(bodyViewInPage)
    const labels = await page.evaluate(labelsInPage)
    const column = labels.find((l) => l.axis === 'column' && l.side === 'start' && l.cx > view.left + GUTTER_PX && l.cx < view.right)
    const row = labels.find((l) => l.axis === 'row' && l.side === 'start' && l.cy > view.top + GUTTER_PX && l.cy < view.bottom)
    assert.ok(column && row, 'a column label and a row label are in view')
    assert.ok(column.top >= view.top - SLACK_PX && column.top <= view.top + GUTTER_PX + SLACK_PX, `column ${column.text} sits at the card's top edge: ${column.top} vs ${view.top}`)
    assert.ok(row.left >= view.left - SLACK_PX && row.left <= view.left + GUTTER_PX + SLACK_PX, `row ${row.text} sits at the card's left edge: ${row.left} vs ${view.left}`)
    const farColumn = labels.find((l) => l.axis === 'column' && l.side === 'end' && l.cx > view.left + GUTTER_PX && l.cx < view.right)
    const farRow = labels.find((l) => l.axis === 'row' && l.side === 'end' && l.cy > view.top + GUTTER_PX && l.cy < view.bottom)
    assert.ok(farColumn && farRow, 'a far column label and a far row label are in view')
    assert.ok(farColumn.bottom <= view.bottom + SLACK_PX && farColumn.bottom >= view.bottom - GUTTER_PX - SLACK_PX, `column ${farColumn.text} sits at the card's bottom edge: ${farColumn.bottom} vs ${view.bottom}`)
    assert.ok(farRow.right <= view.right + SLACK_PX && farRow.right >= view.right - GUTTER_PX - SLACK_PX, `row ${farRow.text} sits at the card's right edge: ${farRow.right} vs ${view.right}`)
    await context.close()
  })
})

describe('the selection band behind the labels of the selected rows and columns (#527)', () => {
  const bandedInPage = () => [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => `${n.dataset.axis} ${n.textContent} ${n.dataset.side}`).sort()
  // The names a band on these columns and rows reads, on the sides drawn: every column of `columns` and every row of `rows`.
  const labelNames = (columns, rows, sides = ['start', 'end']) => sides.flatMap((side) => [...[columns].flat().map((c) => `column ${c} ${side}`), ...[rows].flat().map((r) => `row ${r} ${side}`)]).sort()
  // Viewport point at the centre of the cell in column `column` and row `row` (1-based), from the labels' own centres.
  async function cellPoint (page, column, row) {
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    return { x: labels.find((l) => l.axis === 'column' && l.text === String(column)).cx, y: labels.find((l) => l.axis === 'row' && l.text === String(row)).cy }
  }
  // The pitch between two cells' centres, from columns 5 and 6's start labels.
  async function columnPitch (page) {
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start' && l.axis === 'column')
    return labels.find((l) => l.text === '6').cx - labels.find((l) => l.text === '5').cx
  }
  async function useTool (page, tool) {
    await setTool(page, tool)
    await afterChange(page)
  }
  async function press (page, { x, y }) {
    await page.mouse.click(x, y)
    await afterChange(page)
  }
  // Clicks the cell with the Sudoku tool, which selects it.
  async function selectCell (page, column, row) {
    await useTool(page, SELECT_TOOL)
    const point = await cellPoint(page, column, row)
    await press(page, point)
    return point
  }
  // What the band reads once it has settled on `expected`.
  const bandedAs = (page, expected) => settle(() => page.evaluate(bandedInPage), expected)
  const openNineByNine = async () => {
    const opened = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(opened.page, SWITCH)
    return opened
  }

  it('bands the selected cell\'s column and row labels on all four sides, and moves with the selection', async () => {
    const { context, page } = await openNineByNine()
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'no band before anything is selected')
    await selectCell(page, 5, 3)
    assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
    await selectCell(page, 2, 8)
    assert.deepEqual(await bandedAs(page, labelNames(2, 8)), labelNames(2, 8))
    await context.close()
  })

  it('bands every row and column a dragged selection spans, each once', async () => {
    const { context, page } = await openNineByNine()
    await useTool(page, SELECT_TOOL)
    const from = await cellPoint(page, 2, 3)
    const to = await cellPoint(page, 4, 3)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 6 })
    await page.mouse.up()
    assert.deepEqual(await bandedAs(page, labelNames([2, 3, 4], 3)), labelNames([2, 3, 4], 3))
    await context.close()
  })

  it('bands every row and column of cells that share neither, each once', async () => {
    const { context, page } = await openNineByNine()
    await useTool(page, SELECT_TOOL)
    // (2, 3), (2, 7) and (6, 7): column 2 holds two of them and row 7 two.
    await page.evaluate(() => { pu.selection = [[2, 3], [2, 7], [6, 7]].map(([c, r]) => (r + 1) * pu.nx0 + c + 1); pu.redraw() })
    assert.deepEqual(await bandedAs(page, labelNames([2, 6], [3, 7])), labelNames([2, 6], [3, 7]))
    await context.close()
  })

  for (const [name, tool] of [['Number', { mode: 'number', submode: '1' }], ['Multicolor', { mode: 'multicolor', submode: null }], ['Number\'s corner marks', { mode: 'number', submode: '3' }]]) {
    it(`bands the selected cell in ${name}, a tool that selects`, async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, tool)
      assert.deepEqual(await bandedAs(page, []), [])
      await press(page, await cellPoint(page, 5, 3))
      assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
      await context.close()
    })
  }

  it('clears the band when the selection is cleared', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4)
    await page.keyboard.press('Escape')
    assert.deepEqual(await bandedAs(page, []), [], 'Escape clears the selection and the band')
    await context.close()
  })

  it('follows the selection when the keyboard moves it', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await bandedAs(page, labelNames(6, 3)), labelNames(6, 3))
    await page.keyboard.press('ArrowDown')
    assert.deepEqual(await bandedAs(page, labelNames(6, 4)), labelNames(6, 4))
    await context.close()
  })

  it('leaves the band where the selection is as the mouse moves over the board, and marks nothing while nothing is selected', async () => {
    const { context, page } = await openNineByNine()
    await useTool(page, SELECT_TOOL)
    const there = await cellPoint(page, 7, 7)
    await page.mouse.move(there.x, there.y)
    await afterChange(page)
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'the mouse over a cell, nothing selected')
    await selectCell(page, 5, 3)
    await page.mouse.move(there.x, there.y, { steps: 5 })
    await afterChange(page)
    assert.deepEqual(await page.evaluate(bandedInPage), labelNames(5, 3), 'the mouse over another cell, the selection\'s cell still banded')
    await context.close()
  })

  describe('in a tool that selects no cells, the last press', () => {
    // Surface paints the cell it is pressed on, so a press and a drag draw as well as mark.
    const SURFACE = { mode: 'surface', submode: null }
    // The point on the border between two cells, `at` of the way along the line between their centres.
    const between = (a, b, at = 0.5) => ({ x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at })

    it('bands the row and column of the cell pressed, until the next press moves it', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      assert.deepEqual(await page.evaluate(bandedInPage), [], 'nothing before a press')
      await press(page, await cellPoint(page, 5, 3))
      assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
      await press(page, await cellPoint(page, 2, 8))
      assert.deepEqual(await bandedAs(page, labelNames(2, 8)), labelNames(2, 8))
      await context.close()
    })

    it('stays on the cell a drag began at, and does not follow the mouse', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      const from = await cellPoint(page, 2, 3)
      const to = await cellPoint(page, 7, 3)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      for (let step = 0; step <= 10; step++) {
        await page.mouse.move(from.x + (to.x - from.x) * step / 10, from.y)
        assert.deepEqual(await page.evaluate(bandedInPage), labelNames(2, 3), `step ${step} of the drag`)
      }
      await page.mouse.up()
      await afterChange(page)
      assert.deepEqual(await page.evaluate(bandedInPage), labelNames(2, 3), 'released on another cell')
      await page.mouse.move(from.x, from.y + 60, { steps: 5 })
      await afterChange(page)
      assert.deepEqual(await page.evaluate(bandedInPage), labelNames(2, 3), 'the mouse moved on')
      await context.close()
    })

    it('clears on a press Penpa+ ignores: the board\'s outer margin, in a tool that is kept off it', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, { mode: 'line', submode: '1' })
      await press(page, await cellPoint(page, 5, 3))
      assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
      const { canvas } = await readCells(page)
      await press(page, { x: canvas.left + 3, y: canvas.top + 3 })
      assert.deepEqual(await bandedAs(page, []), [], 'a press on the canvas\'s margin')
      await context.close()
    })

    it('is replaced by the selection in a tool that selects, and comes back in one that does not until a press there selects', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      await press(page, await cellPoint(page, 5, 3))
      await useTool(page, SELECT_TOOL)
      assert.deepEqual(await bandedAs(page, []), [], 'a tool that selects, nothing selected')
      await useTool(page, SURFACE)
      assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3), 'back in a tool that selects nothing: the last press')
      await useTool(page, SELECT_TOOL)
      await press(page, await cellPoint(page, 7, 7))
      assert.deepEqual(await bandedAs(page, labelNames(7, 7)), labelNames(7, 7), 'the selection')
      await useTool(page, SURFACE)
      assert.deepEqual(await bandedAs(page, []), [], 'the press that selected replaced the last press')
      await context.close()
    })

    it('moves with the cell when Change size resizes the board', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      await press(page, await cellPoint(page, 6, 5))
      assert.deepEqual(await bandedAs(page, labelNames(6, 5)), labelNames(6, 5))
      await page.evaluate(() => engine.changeSize('right', 1))
      assert.deepEqual(await bandedAs(page, labelNames(6, 5)), labelNames(6, 5), 'a column added on the right: the cell is where it was')
      await context.close()
    })

    it('starts with none in a new puzzle', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      await press(page, await cellPoint(page, 5, 3))
      assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4)
      await page.evaluate(() => { document.getElementById('nb_size1').value = 9; document.getElementById('nb_size2').value = 9; create_newboard() })
      assert.deepEqual(await bandedAs(page, []), [])
      await context.close()
    })

    it('bands both cells of an inner edge pressed, and the one cell of an edge on the grid\'s border', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, { mode: 'lineE', submode: '4' })
      const [a, b] = [await cellPoint(page, 4, 3), await cellPoint(page, 5, 3)]
      await press(page, between(a, b))
      assert.deepEqual(await bandedAs(page, labelNames([4, 5], 3)), labelNames([4, 5], 3), 'the edge between columns 4 and 5 in row 3')
      const top = await cellPoint(page, 5, 1)
      const pitch = await columnPitch(page)
      await press(page, { x: top.x, y: top.y - pitch / 2 })
      assert.deepEqual(await bandedAs(page, labelNames(5, 1)), labelNames(5, 1), 'the grid\'s top edge over column 5')
      await context.close()
    })

    it('bands the two rows and two columns of a corner pressed', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, { mode: 'lineE', submode: '1' })
      const [first, last] = [await cellPoint(page, 4, 3), await cellPoint(page, 5, 4)]
      await press(page, between(first, last))
      assert.deepEqual(await bandedAs(page, labelNames([4, 5], [3, 4])), labelNames([4, 5], [3, 4]))
      await context.close()
    })
  })

  it('sizes a band to its label\'s cell along the axis and to the gutter across it', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    const pitch = await columnPitch(page)
    const gutter = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-card-board .ui-body > *')).paddingLeft))
    const sizes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => [`${n.dataset.axis} ${n.dataset.side}`, { radius: getComputedStyle(n, '::before').borderTopLeftRadius, zIndex: getComputedStyle(n, '::before').zIndex, width: parseFloat(getComputedStyle(n, '::before').width), height: parseFloat(getComputedStyle(n, '::before').height) }])))
    assert.equal(Object.keys(sizes).length, 4)
    for (const [name, size] of Object.entries(sizes)) {
      const isColumn = name.startsWith('column')
      assert.equal(size.radius, '0px', `${name} band has square corners`)
      assert.equal(size.zIndex, '-1', `${name} band is painted behind its label's text`)
      assert.ok(Math.abs(size.width - (isColumn ? pitch : gutter)) <= SLACK_PX, `${name} band is ${size.width} wide, pitch ${pitch}, gutter ${gutter}`)
      assert.ok(Math.abs(size.height - (isColumn ? gutter : pitch)) <= SLACK_PX, `${name} band is ${size.height} high, pitch ${pitch}, gutter ${gutter}`)
    }
    await context.close()
  })

  // Runs in the page: the coordinates layer's box, the gutter's width, and every band as drawn (the label's box moved by the band's own translate).
  const bandsInPage = () => {
    const box = document.querySelector('.ui-grid-coordinates').getBoundingClientRect()
    return {
      layer: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
      gutter: parseFloat(getComputedStyle(document.querySelector('.ui-card-board .ui-body > *')).paddingLeft),
      bands: [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => {
        const r = n.getBoundingClientRect()
        const style = getComputedStyle(n, '::before')
        const shift = new DOMMatrix(style.transform)
        const [left, top] = [r.left + shift.m41, r.top + shift.m42]
        return { axis: n.dataset.axis, side: n.dataset.side, left, top, right: left + parseFloat(style.width), bottom: top + parseFloat(style.height) }
      })
    }
  }
  const assertWithin = (actual, expected, slack, message) => assert.ok(Math.abs(actual - expected) <= slack, `${message}: ${actual}, expected ${expected}`)
  // The edge a band lies on across its axis (outer: against the layer; inner: a gutter in) and the two it spans along it.
  const bandEdges = (b) => {
    const [across, along] = b.axis === 'column' ? [['top', 'bottom'], ['left', 'right']] : [['left', 'right'], ['top', 'bottom']]
    const [outer, inner] = b.side === 'end' ? [across[1], across[0]] : [across[0], across[1]]
    return { outer, inner, along, sign: b.side === 'end' ? -1 : 1 }
  }

  it('lays each side\'s band inside the coordinates layer, against its outer edge, and over the selected cell\'s span (#521)', async () => {
    const { context, page } = await openNineByNine()
    const { x, y } = await selectCell(page, 5, 3)
    const { cells } = await readCells(page)
    const { layer, bands } = await page.evaluate(bandsInPage)
    const cell = Object.values(cells).find((c) => c.left <= x && x <= c.right && c.top <= y && y <= c.bottom)
    assert.ok(cell, 'the click landed on a cell')
    assert.equal(bands.length, 4)
    for (const b of bands) {
      const name = `${b.axis} ${b.side}`
      assert.ok(b.left >= layer.left - EDGE_SLACK_PX && b.right <= layer.right + EDGE_SLACK_PX && b.top >= layer.top - EDGE_SLACK_PX && b.bottom <= layer.bottom + EDGE_SLACK_PX, `${name} band lies inside the coordinates layer`)
      const { outer, along } = bandEdges(b)
      assertWithin(b[outer], layer[outer], EDGE_SLACK_PX, `${name} band's ${outer}, the layer's`)
      assertWithin((b[along[0]] + b[along[1]]) / 2, (cell[along[0]] + cell[along[1]]) / 2, ROUNDING_SLACK_PX, `${name} band's middle along the axis, the selected cell's`)
    }
    await context.close()
  })

  it('lands each band\'s four edges on whole pixels, filling its gutter and cell (#523)', async () => {
    const { context, page } = await openNineByNine()
    const { x, y } = await selectCell(page, 5, 3)
    const { cells } = await readCells(page)
    const { layer, gutter, bands } = await page.evaluate(bandsInPage)
    const cell = Object.values(cells).find((c) => c.left <= x && x <= c.right && c.top <= y && y <= c.bottom)
    assert.equal(bands.length, 4)
    for (const b of bands) {
      const name = `${b.axis} ${b.side}`
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        assertWithin(b[edge], Math.round(b[edge]), WHOLE_PX_SLACK, `${name} band's ${edge} is not a whole pixel`)
      }
      const { outer, inner, along, sign } = bandEdges(b)
      assertWithin(b[outer], layer[outer], ROUNDING_SLACK_PX, `${name} band's ${outer}, the layer's`)
      assertWithin(b[inner], layer[outer] + sign * gutter, ROUNDING_SLACK_PX, `${name} band's ${inner}, a gutter in from it`)
      assertWithin(b[along[0]], cell[along[0]], ROUNDING_SLACK_PX, `${name} band's ${along[0]}, the selected cell's`)
      assertWithin(b[along[1]], cell[along[1]], ROUNDING_SLACK_PX, `${name} band's ${along[1]}, the selected cell's`)
    }
    await context.close()
  })

  it('keeps each band on whole pixels, slid with its labels, once the board is scrolled (#523)', async () => {
    const { context, page } = await openNineByNine()
    await zoomIn(page)
    const view = await page.evaluate(bodyViewInPage)
    await page.mouse.click(view.left + 120, view.top + 120)
    // Read as the scroll event ends, before the next frame redraws the labels, so a scroll listener that leaves the bands alone shows.
    const { bands } = await scrollThird(page, bandsInPage)
    const slid = await page.evaluate(stickOffsetsInPage)
    assert.ok(bands.length > 0, 'the bands are drawn')
    for (const b of bands) {
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        assertWithin(b[edge], Math.round(b[edge]), WHOLE_PX_SLACK, `${b.axis} ${b.side} band's ${edge} is not a whole pixel`)
      }
    }
    const nearColumn = bands.find((b) => b.axis === 'column' && b.side === 'start')
    const nearRow = bands.find((b) => b.axis === 'row' && b.side === 'start')
    assertWithin(nearColumn.top, view.top, 1, `the column band slid down with its labels (${slid.y})`)
    assertWithin(nearRow.left, view.left, 1, `the row band slid right with its labels (${slid.x})`)
    await context.close()
  })

  // The red channel of each [x, y] of a screenshot of the page.
  const pixelsInPage = async ({ base64, points }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    return points.map(([x, y]) => context.getImageData(x, y, 1, 1).data[0])
  }

  for (const theme of ['light', 'dark']) {
    it(`paints a band over its whole gutter and leaves the board's border as it was, in the ${theme} theme (#523)`, async () => {
      const { context, page } = await openNineByNine()
      await showTheme(page, theme)
      await selectCell(page, 5, 3)
      const { layer, bands } = await page.evaluate(bandsInPage)
      const near = bands.find((b) => b.axis === 'column' && b.side === 'start')
      const bandAt = (axis, side) => bands.find((b) => b.axis === axis && b.side === side)
      const columnX = Math.round((near.left + near.right) / 2)
      const rowY = Math.round((bandAt('row', 'start').top + bandAt('row', 'start').bottom) / 2)
      // Off the band: the next column over and the next row up, whose labels carry no band.
      const [otherX, otherY] = [columnX + (near.right - near.left) * 2, rowY - (bandAt('row', 'start').bottom - bandAt('row', 'start').top) * 2]
      const [left, top, right, bottom] = [layer.left, layer.top, layer.right, layer.bottom].map(Math.round)
      // Per side: the border pixel and the gutter's first pixel, under the band and off it, and a pixel 3 deeper in the gutter, which only the band colours.
      const probes = {
        top: [[columnX, top - 1], [otherX, top - 1], [columnX, top], [otherX, top], [columnX, top + 3]],
        bottom: [[columnX, bottom], [otherX, bottom], [columnX, bottom - 1], [otherX, bottom - 1], [columnX, bottom - 4]],
        left: [[left - 1, rowY], [left - 1, otherY], [left, rowY], [left, otherY], [left + 3, rowY]],
        right: [[right, rowY], [right, otherY], [right - 1, rowY], [right - 1, otherY], [right - 4, rowY]]
      }
      const points = Object.values(probes).flat()
      const values = await page.evaluate(pixelsInPage, { base64: (await page.screenshot()).toString('base64'), points })
      Object.keys(probes).forEach((side, i) => {
        const [borderUnder, borderOff, firstUnder, firstOff, deepUnder] = values.slice(i * 5, i * 5 + 5)
        assert.equal(borderUnder, borderOff, `${side} border pixel under the band, against the same border off it`)
        assert.equal(firstUnder, deepUnder, `${side} gutter's first pixel under the band, against one 3 deeper in it (off the band the first pixel reads ${firstOff})`)
        assert.notEqual(firstUnder, firstOff, `${side} band is drawn`)
      })
      await context.close()
    })
  }

  it('leaves no band when the coordinates are turned off', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4)
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await page.evaluate(bandedInPage), [])
    assert.deepEqual(await page.evaluate(labelsInPage), [])
    await context.close()
  })

  it('bands only the sides that are drawn when "Labels on all four sides" is off (#509)', async () => {
    const { context, page } = await openNineByNine()
    await flipSettingsSwitch(page, FAR_SWITCH)
    await selectCell(page, 5, 3)
    assert.deepEqual(await bandedAs(page, labelNames(5, 3, ['start'])), labelNames(5, 3, ['start']))
    await context.close()
  })

  it('marks no label while "Highlight the selected row and column" is off, and marks again when it is on (#516)', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4, 'banded before the switch is off')
    await openSettings(page)
    // Flipped and read in one task, before the next frame redraws the labels, so a switch that waits for that redraw shows.
    const left = await page.evaluate((name) => {
      const switchNode = [...document.querySelectorAll('wa-switch')].find((node) => node.textContent.includes(name))
      switchNode.checked = false
      switchNode.dispatchEvent(new Event('change'))
      return [...document.querySelectorAll('.ui-grid-coordinate-selected')].length
    }, SELECTION_SWITCH)
    await closeSettings(page)
    assert.equal(left, 0, 'the band is cleared as the switch goes off')
    await selectCell(page, 4, 4)
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'switch off')
    await flipSettingsSwitch(page, SELECTION_SWITCH)
    assert.deepEqual(await bandedAs(page, labelNames(4, 4)), labelNames(4, 4), 'switch on again')
    await context.close()
  })

  it('keeps the selection switch across a reload (#516)', async () => {
    const { context, page } = await openNineByNine()
    await openSettings(page)
    assert.equal(await page.getByRole('switch', { name: SELECTION_SWITCH }).isChecked(), true, 'on at first')
    await closeSettings(page)
    await flipSettingsSwitch(page, SELECTION_SWITCH)
    await page.reload()
    await waitForDesk(page)
    await openSettings(page)
    assert.equal(await page.getByRole('switch', { name: SELECTION_SWITCH }).isChecked(), false, 'off after a reload')
    await closeSettings(page)
    await context.close()
  })

  it('bands a one-cell grid', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 1, rows: 1 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await selectCell(page, 1, 1)
    assert.deepEqual(await bandedAs(page, labelNames(1, 1)), labelNames(1, 1))
    const [cell] = Object.values((await readCells(page)).cells)
    const width = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-grid-coordinate-selected[data-axis="column"][data-side="start"]'), '::before').width))
    assert.ok(Math.abs(width - (cell.right - cell.left)) <= SLACK_PX, `the band is ${width} wide, its cell ${cell.right - cell.left}`)
    await context.close()
  })

  it('bands a framed cell, and only the label a clue-margin cell has under "Number the inner grid only"', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await selectCell(page, 4, 6)
    assert.deepEqual(await bandedAs(page, labelNames(4, 6)), labelNames(4, 6))
    const { x, y } = await cellPoint(page, 1, 1)
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    const pitch = labels.find((l) => l.axis === 'column' && l.text === '2').cx - x
    await press(page, { x: x - pitch, y })
    assert.deepEqual(await bandedAs(page, labelNames([], 1)), labelNames([], 1), 'the clue margin left of the grid is in row 1 and in no labelled column')
    await press(page, { x, y: y - pitch })
    assert.deepEqual(await bandedAs(page, labelNames(1, [])), labelNames(1, []), 'the clue margin above the grid is in column 1 and in no labelled row')
    await context.close()
  })

  it('draws no band on a grid that is not square', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 6, rows: 6, gridtype: 'hex' }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await useTool(page, SELECT_TOOL)
    const labels = await page.evaluate(labelsInPage)
    const first = labels.find((l) => l.axis === 'row')
    const second = labels.find((l) => l.axis === 'column')
    await press(page, { x: second.cx, y: first.cy })
    assert.deepEqual(await bandedAs(page, []), [])
    await context.close()
  })

  it('stays on the selected cell\'s labels when the board scrolls, labels slid or not', async () => {
    const { context, page } = await openNineByNine()
    await zoomIn(page)
    const view = await page.evaluate(bodyViewInPage)
    await useTool(page, SELECT_TOOL)
    await press(page, { x: view.left + 120, y: view.top + 120 })
    const before = await bandedAs(page, [])
    assert.equal(before.length, 4, 'the click selected a cell')
    await scrollThird(page)
    assert.deepEqual(await page.evaluate(bandedInPage), before, 'the same labels are banded')
    await context.close()
  })

  for (const [theme, ink] of [['light', 'rgba(17, 24, 39, 0.08)'], ['dark', 'rgba(255, 255, 255, 0.15)']]) {
    it(`inks the band ${ink} in the ${theme} theme`, async () => {
      const { context, page } = await openNineByNine()
      await showTheme(page, theme)
      await selectCell(page, 5, 3)
      const inks = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => getComputedStyle(n, '::before').backgroundColor))
      assert.deepEqual(inks, [ink, ink, ink, ink])
      await context.close()
    })
  }

  for (const theme of ['light', 'dark']) {
    it(`keeps the banded labels readable at WCAG AA in the ${theme} theme, and paints the band over the gutter`, async () => {
      const { context, page } = await openNineByNine()
      await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}` })
      await showTheme(page, theme)
      await selectCell(page, 5, 3)
      const marked = new Set(await bandedAs(page, labelNames(5, 3)))
      assert.equal(marked.size, 4)
      const contrasts = (await drawnContrasts(page)).filter((c) => marked.has(c.label.replace(/^(\w+) (\d+) on the (\w+) side$/, '$1 $2 $3')))
      assert.equal(contrasts.length, 4)
      for (const { label, ratio, ground } of contrasts) {
        assert.ok(ratio >= WCAG_AA_TEXT, `${theme}: banded ${label} has contrast ${ratio.toFixed(2)}, wanted ${WCAG_AA_TEXT}`)
        assert.notDeepEqual(ground, theme === 'light' ? GUTTER_TINT : [0, 0, 0], `${theme}: banded ${label} sits on the band, not the bare gutter`)
      }
      await context.close()
    })
  }
})
