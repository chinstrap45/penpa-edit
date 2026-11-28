// The board coordinates of solve.html's Settings: off by default, kept across a reload, outside the canvas (so never over an
// outside clue), following zoom and Fit. A square-cell grid gets row and column numbers 1..N aligned to the cell centres; a hex, tri,
// pyramid or truncated-square grid gets one number per row of cells; every other shape gets reference bands, letters A, B, C... across the top and numbers 1, 2, 3... down the left, equal bands over the grid's bounding
// box. Label positions are read against the cells Penpa+ draws.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { animationsDone, boardCanvasInPage, contrastHelpersInPage, WCAG_AA_TEXT, linkFromNewBoard, solveLinkOfImport, openSolvePage, useBrowser, waitForDesk, openSettings, flipSettingsSwitch, closeSettings, cellSize } from './page.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { settle } from './settle.mjs'
import { FRAMED_GRID_LINK } from './framed-grid-link.mjs'

const browser = useBrowser()
const SWITCH = 'Show board coordinates'
// Cell centres and labels may differ by rounding.
const SLACK_PX = 1.5
// The drawn box includes the grid's outer line, which is a few px thick.
const DRAWN_SLACK_PX = 4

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

function labelsInPage () {
  return [...document.querySelectorAll('.ui-grid-coordinate')].map((node) => {
    const r = node.getBoundingClientRect()
    return { text: node.textContent, band: node.classList.contains('ui-grid-band'), axis: node.dataset.axis, side: node.dataset.side, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom }
  })
}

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

  it('read at WCAG AA against their own tab in both themes, on all four sides of a framed grid', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertLabelsReadable(page)
    await context.close()
  })

  it('draw at 14 px and fit their chip in the gutter without clipping, at the default text scale and the largest', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const sizes = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate')].map((n) => getComputedStyle(n).fontSize))
    assert.deepEqual(sizes, Array(36).fill(`${LABEL_PX}px`), 'every label is 14 px at text scale 1')
    const assertClear = async (what) => {
      const { canvas } = await readCells(page)
      const view = await page.evaluate(bodyViewInPage)
      const labels = await page.evaluate(labelsInPage)
      for (const l of labels.filter((n) => n.side === 'start')) {
        const clearance = l.axis === 'column' ? canvas.top - l.bottom : canvas.left - l.right
        assert.ok(clearance >= MIN_CLEARANCE_PX, `${what}: ${l.axis} ${l.text} is ${clearance} px from the canvas edge, wanted at least ${MIN_CLEARANCE_PX}`)
      }
      for (const l of labels) assert.ok(l.left >= view.left - SLACK_PX && l.right <= view.right + SLACK_PX && l.top >= view.top - SLACK_PX && l.bottom <= view.bottom + SLACK_PX, `${what}: ${l.axis} ${l.text} on the ${l.side} side is clipped by the Board card`)
    }
    await assertClear('text scale 1')
    await page.setViewportSize({ width: 2400, height: 1500 })
    assert.equal(await settle(() => page.evaluate(() => getComputedStyle(document.querySelector('.ui-grid-coordinate')).fontSize), `${LABEL_PX * 1.5}px`), `${LABEL_PX * 1.5}px`, 'the largest text scale is 1.5')
    await page.getByRole('button', { name: 'Fit', exact: true }).click()
    await assertClear('text scale 1.5')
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
// The label's font size at text scale 1 (desk.css `.ui-grid-coordinate`), and the least gap its box leaves to the canvas: a one-digit chip is
// 25.4 px wide (1.1em min-width, 5 px padding each side) and 20 px high, centred in a 30 px gutter.
const LABEL_PX = 14
const MIN_CLEARANCE_PX = 2

// Runs in the page, given a label's screenshot as base64 and its corner radius in px, and `window.__helpers` from `contrastHelpersInPage`.
// The tab's colour is the one most pixels have; the digit's is the pixel furthest from it among those inside the rounded corners, because a
// corner shows what lies behind the chip (the white canvas, a grid line), which would stand in for a digit nobody can read.
async function contrastOfPngInPage ([base64, radius]) {
  const image = new Image()
  image.src = `data:image/png;base64,${base64}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const inChip = (x, y) => {
    const dx = Math.max(radius - (x + 0.5), x + 0.5 - (canvas.width - radius), 0)
    const dy = Math.max(radius - (y + 0.5), y + 0.5 - (canvas.height - radius), 0)
    return dx * dx + dy * dy <= (radius - 1) ** 2
  }
  const pixels = []
  for (let i = 0; i < data.length; i += 4) {
    const at = i / 4
    if (inChip(at % canvas.width, Math.floor(at / canvas.width))) pixels.push([data[i], data[i + 1], data[i + 2]])
  }
  const counts = new Map()
  for (const pixel of pixels) counts.set(pixel.join(), (counts.get(pixel.join()) ?? 0) + 1)
  const tab = [...counts].sort((x, y) => y[1] - x[1])[0][0].split(',').map(Number)
  const { ratio } = window.__helpers()
  return Math.max(...pixels.map((pixel) => ratio(tab, pixel)))
}

// The contrast of each label as drawn: a screenshot of its box.
async function drawnContrasts (page) {
  const boxes = (await page.evaluate(labelsInPage)).map((l) => ({ text: l.text, axis: l.axis, side: l.side, x: l.left, y: l.top, width: l.right - l.left, height: l.bottom - l.top }))
  const radius = parseFloat(await page.evaluate(() => getComputedStyle(document.querySelector('.ui-grid-coordinate')).borderTopLeftRadius))
  const contrasts = []
  for (const { text, axis, side, ...clip } of boxes) {
    const png = await page.screenshot({ clip })
    contrasts.push({ label: `${axis} ${text} on the ${side} side`, ratio: await page.evaluate(contrastOfPngInPage, [png.toString('base64'), radius]) })
  }
  return contrasts
}

// Every label drawn on the open page reads at WCAG AA against its own tab, in both themes.
async function assertLabelsReadable (page) {
  await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}` })
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => engine.setTheme(t), theme)
    assert.equal(await settle(() => page.evaluate(() => document.documentElement.classList.contains('wa-dark')), theme === 'dark'), theme === 'dark', `the ${theme} theme is on`)
    await animationsDone(page)
    const contrasts = await drawnContrasts(page)
    assert.ok(contrasts.length > 0, 'labels are drawn')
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
const scrollThird = (page) => page.evaluate((read) => new Promise((resolve) => {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  // eslint-disable-next-line no-new-func -- runs a function's source in the page
  body.addEventListener('scroll', () => resolve(new Function(`return (${read})()`)()), { once: true })
  body.scrollLeft = (body.scrollWidth - body.clientWidth) / 3
  body.scrollTop = (body.scrollHeight - body.clientHeight) / 3
}), stickOffsetsInPage.toString())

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

describe('"Number the grid only" on a grid inside a thick frame with outside clues around it (#348)', () => {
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

  it('numbers the whole canvas on the top and left only when the option is off', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await flipSettingsSwitch(page, 'Number the grid only')
    const labels = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate')].map((n) => ({ text: n.textContent, axis: n.dataset.axis, side: n.dataset.side })))
    assert.equal(labels.length, 24, 'twelve columns and twelve rows, one side each')
    assert.ok(labels.every((l) => l.side === 'start'), 'top and left only')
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

describe('"Number the grid only" on a thick frame inset in the grid by an unframed ring of cells (#362)', () => {
  // A columns x rows grid whose cells `ring` in from each side are the only ones in its cell list, so Penpa+ draws the thick frame round them; `clue` puts a given in the ring's top row, above the first framed column, and `hideLines` hides the grid lines of that row.
  function insetFrameBoardInPage ({ columns, rows, ring, clue = false, hideLines = false }) {
    document.getElementById('gridtype').value = 'square'
    UserSettings.gridtype = 'square'
    document.getElementById('nb_size1').value = columns
    document.getElementById('nb_size2').value = rows
    for (const side of [1, 2, 3, 4]) document.getElementById(`nb_space${side}`).value = 0
    create_newboard()
    // Penpa+ keeps two cells of canvas margin round the grid (PENPA_MARGIN_CELLS in engine_bridge.js).
    const margin = 2
    const cellId = (r, c) => (r + margin) * pu.nx0 + c + margin
    const isFramed = (r, c) => r >= ring && r < rows - ring && c >= ring && c < columns - ring
    pu.centerlist = pu.centerlist.filter((id) => isFramed(Math.floor(id / pu.nx0) - margin, (id % pu.nx0) - margin))
    pu.make_frameline()
    if (hideLines) {
      for (let c = 0; c < columns; c++) {
        const corners = pu.point[cellId(0, c)].surround
        pu.pu_q.deletelineE[corners[0] < corners[1] ? `${corners[0]},${corners[1]}` : `${corners[1]},${corners[0]}`] = 1
      }
    }
    if (clue) pu.pu_q.number[cellId(0, 1)] = ['7', 1, '1']
    const url = pu.maketext_solve()
    return url.slice(url.indexOf('#'))
  }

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

  const openBoard = async (options) => {
    const { context, page } = await openSolvePage(browser(), await linkFromNewBoard(browser(), insetFrameBoardInPage, options), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    return { context, page }
  }

  // The gaps of a 9 x 9 grid with no ring, which every inset board of that size is held to.
  let ringlessGaps = null
  const usualGaps = () => {
    ringlessGaps ??= (async () => {
      const { context, page } = await openBoard({ columns: 9, rows: 9, ring: 0 })
      try { return await gapsToFrame(page) } finally { await context.close() }
    })()
    return ringlessGaps
  }

  it('puts the labels at the framed grid\'s edge on all four sides, the gap a grid with no ring has', async () => {
    const usual = await usualGaps()
    assert.ok(Object.values(usual).every((gap) => gap >= MIN_CLEARANCE_PX), `a grid with no ring leaves a gap: ${JSON.stringify(usual)}`)
    const { context, page } = await openBoard({ columns: 9, rows: 9, ring: 1 })
    const gaps = await gapsToFrame(page)
    for (const side of Object.keys(usual)) assert.ok(Math.abs(gaps[side] - usual[side]) <= SLACK_PX, `${side} labels are ${gaps[side]} px from the frame, a grid with no ring has ${usual[side]}`)
    await context.close()
  })

  it('reads at WCAG AA in both themes on an 11 x 11 grid framed round its inner 9 x 9, with the labels over the canvas', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await assertLabelsReadable(page)
    await context.close()
  })

  it('keeps a label off a given in the ring, and still hugs the frame on the sides without one', async () => {
    const usual = await usualGaps()
    const { context, page } = await openBoard({ columns: 9, rows: 9, ring: 1, clue: true })
    const { cells } = await readCells(page)
    // The ring's cells are not in Penpa+'s cell list, so the given's cell is the first framed cell moved one cell up.
    const next = cells['3,3']
    const h = next.bottom - next.top
    const given = { left: next.left, right: next.right, top: next.top - h, bottom: next.bottom - h }
    const labels = await page.evaluate(labelsInPage)
    const gaps = await gapsToFrame(page)
    for (const l of labels) {
      const overlaps = l.left < given.right && l.right > given.left && l.top < given.bottom && l.bottom > given.top
      assert.equal(overlaps, false, `${l.axis} ${l.text} on the ${l.side} side is over the given`)
    }
    assert.ok(gaps.top >= usual.top + h, `the top labels stay outside the ring's given: ${gaps.top} px from the frame, a ring-less grid has ${usual.top} and the ring is ${h} px`)
    for (const side of ['left', 'bottom', 'right']) assert.ok(Math.abs(gaps[side] - usual[side]) <= SLACK_PX, `the ${side} labels still hug the frame: ${JSON.stringify(gaps)}`)
    await context.close()
  })

  it('hugs the frame when the ring\'s grid lines are hidden, and when the solver marks a ring cell', async () => {
    const usual = await usualGaps()
    const { context, page } = await openBoard({ columns: 9, rows: 9, ring: 1, hideLines: true })
    const hugging = async (what) => {
      const gaps = await gapsToFrame(page)
      for (const side of Object.keys(usual)) assert.ok(Math.abs(gaps[side] - usual[side]) <= SLACK_PX, `${what}: ${side} labels are ${gaps[side]} px from the frame, a grid with no ring has ${usual[side]}`)
    }
    await hugging('hidden grid lines')
    await page.evaluate(() => { pu.pu_a.number[(2 + 0) * pu.nx0 + 2 + 1] = ['5', 2, '1'] })
    // The labels are drawn again when the board is fitted.
    await page.getByRole('button', { name: 'Fit', exact: true }).click()
    await hugging('a solver mark in the ring')
    await context.close()
  })

  it('keeps the labels at the card\'s edges when the board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openBoard({ columns: 9, rows: 9, ring: 1 })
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
