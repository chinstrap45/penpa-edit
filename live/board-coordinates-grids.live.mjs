// Board coordinates on the grids Penpa+ draws: a square-cell grid gets row and column numbers 1..N aligned to the cell centres; a hex, tri,
// pyramid or truncated-square grid gets one number per row of cells; every other shape gets reference bands, letters A, B, C... across the top
// and numbers 1, 2, 3... down the left, equal bands over the grid's bounding box. Also the labels' contrast, and their sliding to the card's
// edges when the board is zoomed past its card and scrolled, and a grid whose cells reach into its blank space (#702). Label positions are read against the cells Penpa+ draws. The shared reads are in
// board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { computedColour, boardCanvasInPage, labelsInPage, solveLinkOfImport, openSolvePage, useBrowser, waitForDesk, openSettings, showSection, flipSettingsSwitch, closeSettings, cellSize, COORDINATE_KEYS } from './page.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { settleTo } from './settle.mjs'
import { SWITCH, SLACK_PX, DRAWN_SLACK_PX, boardLinkOf, readCells, bodyViewInPage, GUTTER_PX, GUTTER_TINT_CSS, showTheme, assertLabelsReadable, zoomIn, stickOffsetsInPage, scrollThird } from './board-coordinates.mjs'

// The solve link of "Surf/Masu-No-Mura Permaculture" (#702): a 12 x 12 grid in a canvas of 16 x 18 cells, `pu.space` [0, 3, 0, 0], whose saved
// cell list holds a 12th row inside that bottom space (Box mode put a row of cells back), the one with two 4 clues. Its path is relative.
const BOXED_SPACE_LINK = '?m=solve&p=5VZtb9s4DP6eXyEYGLBhamc7TpoYuB3St73c2nVri94SFIXqKIk628rJctKm2H77KNpJZCctbsB9OzhW5EcU+ZCiSWf/5Exx6vnUC2izQ13qwRV0A9rac2ngN/F2y+tC6JiH5DxXozcnLMt3TuXOSa4YOeMqYVEe6xyU9XI9kSokFxNO9qX8Tq4eVELpoZiJISca0LESQyJSLYmeSyIVyI9lyuL4gUQyTXmk+ZAAL5a98A+ITDmRIzKfiGhCRjKO5TxDDkTlMc8IS4eoVcKgamLvgSU5lQRZovjuC/8QfmY/eDJhQCmTCScRj+OMZDls1hOmCWcwW7MZK5lPDY3MbBmW4iIzUEnQcIDVKVAaixlPicx1Zrsckh6JBQhnfJzwVBPFp4pnMAMnjJaduRHPtGJiPNFkyvTEKAY2McRCY7TQsAmLcZuRVMKOih44g9Ss3yqWRhMMoCI8HU4lRHyXfJWaaSHTIm6Kj2JwsHhWnEzhIIUGh3fJQZyDJxFLU6nJLboGji8t8xlXD88dnSGep5VogYBmAizxexZp2GECF4EZo9QEacbgYX3WllsYW7HorwJtTJRHaZ/xtiOFLDMHChyrhzeSKinO7hkvjK+pJP69D3TGECdz5kBJKA7Chb6nYoWbRToUEdNFFmQ5WFw7gNljHlaBKmxkJM9EOsall5B28KIEr0rWQ8GWVNnwjkUmj8yLBKImlLvk5cUEKCbsAUwDUuZfSX4pZrwQmCbIEXJsKZFn4EkCr7KYxnxljaQcUvJW5gpzT2hM/RTjlacmWjKN+O4r+vn4mI5YnHH68dvk04HszQ97f886ut/33rn5B/fq7vju9dfkrw+iqbzj087ZydmJ8Me99wf7X9pHr9tneXap+exL4u3fXfYvRmdX467/cHTaDxb9z27rY3/0Zta7/KMxcCnWpevGwPEc6vhwe871TyfLh/J77vwcOE2Hdq8bj4uv4ePiJhxc/6CLy/W0s56eh48wnoaPTrPrhLjRQ23UCdwa0PLqAG5prYF2xwDuGtjDLUBwBfgGANZLoNM0QNsC2nUJtGIBXdRh8fDculbPbdURDxGLrOfVFXs+ulxBgpoDXlCPghfsGSSwEdRsI23UY1vfq4fXK2Jj2+ps7OqiF5Zm30U9FQR3WZp9DxFbxsOTWiGQAx5mwjfIBL9pXPSpEwkVxfzm/BzEzKamIbgFD4yyOg7KjlGlj+MF5BtdNHE8xNHFsYXjp8IsRROgCf4pqvVh6xEquMLxAMcAxzZu3TOJ3GgMmgH2782r9T/DvTbd8Z7/QeWA6uBkMr7J4GMAKukN9iUnLOqXveKEWuUllObJLVcVqVjKqWnsWxQslyqgGKcS+se2JQPy4fgpVWbJJlNoupVqWKM0hw5R9QS/9CpQkaoVSCtReWZKyXkFSeCjpALcMg1fhdlETKuaoDFVCWhWpci+s5q1ZB2NHw3n3sF70KTwdWoKeTdc9OjiXVGdlhWfLr5AJT8Jl4XflPOB41Af3ygUNdOj9fRqtX5QFjoX5qflHKbfYFp9vRdn4WBxQR1jbh+3m6mTyBnwLeiY50gmt+DRwLFiUqyU5FY2HOywkYwlxMTow1rR2+pJd+1Jc+2JmRaemNkWT4yDlief/mtHsL1udaQ4O+83Wy+2vLdl33TXzfdtWcQRKrrtn3aTQyG7YWw2uUK33dKKdmXrKVqupadsISvEbg+/W9f/ZQG/L+uRVM+UpPViHd5SmQB9pjhZq9vwJ+qQtVrHN6qOIbtZeADdUnsArZcfgDYrEIAbRQiwJ+qQ0VovRYZVvRoZUxsFyZiya9LguvEL&a=PZNRksMwCEPv0u9+2EY29lk6e/9rrISVzGSMSuChJPT3+/TWPl+eUSfqXHUenb10zzq3ztHrHHVWVxQhKh9FiFln9UZ1ofSsrlldsypnVc57t6asyqzKrOrNImd17SLs8naKcFQzmmpG093RRBhdrkavfK98F2HUs5TNchn6Cd2BclBuqrVclr1yV+aWaEvDUyVlKdWWurultjq2PB2VnPj8fX+8PtHON8b8ChG9U+fVzAW6dTK/rTf1sWZvtKsZI1zPGDGsBznuDfaGe6UnrMmBOYwxlzU5MIcxENbBGnPIjmUOeTH9LIyR9kNeTD8XY0z7YYx8eulh2QNjpD0szl2eK53uZe6dyzmxzU/mH6b0tk/yIp8aejhmkhf51NDDsf/N+odJjeb3QF4c+2REs89DD8c11GjuZe6dRXacp57MfuvFRrs1iujXDxqYv35KjztXOYz7bjX/mQXuz8uU9i6JhzCHDMT1IAaG6xkx7IER3hMx4O8uBqbnkoHpXu7SWy/tvQL3B96f0t4B5eAdEBveJUx6e/jSyz45B8v1ZCP9HrhXL1M6PYtseAfERvrZycNyPePLJA/eVUX4u4uH/dRwrr+7ePB+KsLfXX1vvXaDe3A1mVVz//S6/v4B'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)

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
  await showSection(page, 'Page')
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
    await settleTo(async () => (await page.evaluate(labelsInPage)).length, 36, 'the labels are back after a reload')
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
    const tint = await computedColour(page, GUTTER_TINT_CSS)
    assert.equal(await gutterColour(), tint, 'turning them on tints the light gutter')
    assert.notEqual(lightOff, tint, 'the light gutter has no tint while they are off')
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

// The label's font size at text scale 1 (desk.css `.ui-grid-coordinate`), and the least gap its box leaves to the canvas: a 19 px label centred
// in a 30 px gutter leaves 5.5 px above a column label's box, while a 24 px gutter would leave 2.5 px.
const LABEL_PX = 19
const MIN_CLEARANCE_PX = 5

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
    // A label the card's far edge cuts across is part of the board scrolled past it, so only whole ones are in view along the board.
    const inView = isColumn ? l.cx >= view.left + GUTTER_PX && l.right <= view.right : l.cy >= view.top + GUTTER_PX && l.bottom <= view.bottom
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

// The faint dividers between labels that crowd (#706): a hairline on every boundary between two neighbouring labels of an axis, square-cell grids only.
const dividersInPage = () => [...document.querySelectorAll('.ui-gutter-divider')].map((node) => {
  const r = node.getBoundingClientRect()
  const style = getComputedStyle(node)
  return { axis: node.dataset.axis, side: node.dataset.side, left: r.left, right: r.right, top: r.top, bottom: r.bottom, colour: style.backgroundColor, events: style.pointerEvents }
})

const setSize = (page, px) => page.evaluate((p) => window.boardView.setLook('size', p), px)

describe('board coordinates dividers', () => {
  it('sit on every boundary between neighbouring labels of a 36x36, in the right colour for each theme', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const lines = await page.evaluate(dividersInPage)
    const { cells } = await readCells(page)
    const keys = Object.keys(cells).map((k) => k.split(',').map(Number))
    const firstRow = Math.min(...keys.map((k) => k[0]))
    const firstColumn = Math.min(...keys.map((k) => k[1]))
    for (const [axis, side] of ['column', 'row'].flatMap((a) => ['start', 'end'].map((s) => [a, s]))) {
      const own = lines.filter((d) => d.axis === axis && d.side === side).sort((a, b) => a.left - b.left || a.top - b.top)
      assert.equal(own.length, 35, `${axis}s have a divider between each of the 36 labels on the ${side} side`)
      own.forEach((d, i) => {
        const cell = axis === 'column' ? cells[`${firstRow},${firstColumn + i}`] : cells[`${firstRow + i},${firstColumn}`]
        const at = axis === 'column' ? (d.left + d.right) / 2 : (d.top + d.bottom) / 2
        const boundary = axis === 'column' ? cell.right : cell.bottom
        assert.ok(Math.abs(at - boundary) <= SLACK_PX, `${axis} divider ${i + 1} is on the cell boundary: ${at} vs ${boundary}`)
      })
    }
    const drawnSides = (await page.evaluate(labelsInPage)).map((l) => l.side)
    assert.deepEqual([...new Set(lines.map((d) => d.side))].sort(), [...new Set(drawnSides)].sort(), 'every side drawn has dividers, and no other')
    assert.deepEqual([...new Set(lines.map((d) => d.events))], ['none'], 'a press goes through a divider')
    assert.deepEqual([...new Set(lines.map((d) => d.colour))], ['oklch(0 0 0 / 0.06)'], 'black at 6% in light')
    await showTheme(page, 'dark')
    assert.deepEqual([...new Set((await page.evaluate(dividersInPage)).map((d) => d.colour))], ['oklch(1 0 0 / 0.06)'], 'white at 6% in dark')
    await context.close()
  })

  it('show on all four sides when the labels are, and not on a 9x9 at any size', async () => {
    const wide = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true, look: 'new', storage: { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.sides]: '1' } })
    assert.deepEqual([...new Set((await wide.page.evaluate(dividersInPage)).map((d) => d.side))].sort(), ['end', 'start'])
    await wide.context.close()
    const hex = await openSolvePage(browser(), await boardLink({ columns: 20, rows: 20, gridtype: 'hex' }), { served: true })
    await flipSettingsSwitch(hex.page, SWITCH)
    assert.equal((await hex.page.evaluate(dividersInPage)).length, 0, 'a grid that is not square-celled has none, crowded or not')
    await hex.context.close()
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    for (const px of [8, 11, 15, 19, 24]) {
      await setSize(page, px)
      assert.equal((await page.evaluate(dividersInPage)).length, 0, `a 9x9 at ${px} px has none`)
    }
    await context.close()
  })

  it('are decided once for the board: a crowded axis divides the other axis too, on each side drawn', async () => {
    for (const storage of [{ [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.sides]: '1' }, { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.sidesV1]: 'off' }]) {
      const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 9 }), { served: true, look: 'new', storage })
      const lines = await page.evaluate(dividersInPage)
      const sides = storage[COORDINATE_KEYS.sides] ? ['end', 'start'] : ['start']
      for (const axis of ['column', 'row']) {
        for (const side of sides) {
          const n = lines.filter((d) => d.axis === axis && d.side === side).length
          assert.equal(n, axis === 'column' ? 35 : 8, `${axis} dividers on the ${side} side of a 36x9 (only its columns crowd)`)
        }
      }
      assert.deepEqual([...new Set(lines.map((d) => d.side))].sort(), sides)
      await context.close()
    }
  })

  it('are decided once for the board at every size, even where only the columns crowd', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    // Measured from the labels' boxes, not the code's own helper: whether the gap between two neighbours' boxes is under a quarter of the font size.
    const crowds = () => page.evaluate(() => {
      const gap = (axis) => {
        const own = [...document.querySelectorAll(`.ui-grid-coordinate[data-axis="${axis}"][data-side="start"]`)].map((n) => n.getBoundingClientRect())
        const size = parseFloat(getComputedStyle(document.querySelector('.ui-grid-coordinate')).fontSize)
        return Math.min(...own.slice(1).map((r, i) => (axis === 'column' ? r.left - own[i].right : r.top - own[i].bottom))) < size * 0.25
      }
      return { column: gap('column'), row: gap('row') }
    })
    const seen = new Set()
    for (let px = 8; px <= 24; px++) {
      await setSize(page, px)
      const { column, row } = await crowds()
      const lines = await page.evaluate(dividersInPage)
      const counts = ['column', 'row'].map((axis) => lines.filter((d) => d.axis === axis).length)
      seen.add(`${column}/${row}`)
      assert.equal(counts[0] > 0, column || row, `columns are divided exactly when either axis crowds, at ${px} px (crowd ${column}/${row})`)
      assert.equal(counts[1] > 0, column || row, `rows are divided exactly when either axis crowds, at ${px} px (crowd ${column}/${row})`)
    }
    assert.ok(seen.has('true/false'), `some size crowds only the columns (seen ${[...seen]})`)
    await context.close()
  })

  it('go when the labels shrink away from each other and come back when they grow', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const count = () => page.evaluate(() => document.querySelectorAll('.ui-gutter-divider').length)
    assert.ok(await count() > 0)
    await setSize(page, 8)
    await settleTo(count, 0, 'a small size removes them')
    await setSize(page, 24)
    await settleTo(async () => (await count()) > 0, true, 'a large size brings them back')
    await context.close()
  })
})

// Cells Box mode put back into the blank space round the grid, which a saved puzzle keeps (#702).
const GRID = { columns: 7, rows: 8 }
const BLANK_LINES = 2

describe('board coordinates on a grid whose cells reach into its blank space (#702)', () => {
  const sorted = (set) => [...set].sort((a, b) => a - b)
  const numbers = (n) => Array.from({ length: n }, (_, i) => String(i + 1))

  const own = (labels, axis, side) => labels.filter((l) => l.axis === axis && l.side === side)

  // Every row and column Penpa+ draws is numbered, on the start side, beside or over its cells.
  async function assertNumbersPenpasLines (page) {
    const { cells } = await readCells(page)
    const keys = Object.keys(cells).map((k) => k.split(',').map(Number))
    const rows = sorted(new Set(keys.map(([r]) => r)))
    const columns = sorted(new Set(keys.map(([, c]) => c)))
    const labels = await page.evaluate(labelsInPage)
    for (const side of ['start', 'end']) {
      assert.deepEqual(own(labels, 'row', side).map((l) => l.text), numbers(rows.length), `row labels on the ${side} side`)
      assert.deepEqual(own(labels, 'column', side).map((l) => l.text), numbers(columns.length), `column labels on the ${side} side`)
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

  it('numbers all 12 rows of the reported puzzle, the 12th on the row of cells with the two 4 clues', async () => {
    const { context, page } = await openSolvePage(browser(), BOXED_SPACE_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertNumbersPenpasLines(page)
    const labels = await page.evaluate(labelsInPage)
    assert.deepEqual(own(labels, 'row', 'start').map((l) => l.text), numbers(12), 'rows 1 to 12')
    assert.deepEqual(own(labels, 'column', 'start').map((l) => l.text), numbers(12), 'columns 1 to 12')
    const clues = await page.evaluate(() => {
      const lastRow = Math.floor(Math.max(...pu.centerlist) / pu.nx0)
      return Object.keys(pu.pu_q.number).filter((id) => Math.floor(id / pu.nx0) === lastRow).map((id) => pu.pu_q.number[id][0])
    })
    assert.deepEqual(clues, ['4', '4'], 'the last row of cells holds the two 4 clues')
    await context.close()
  })

  for (const [side, space] of [['top', [BLANK_LINES, 0, 0, 0]], ['bottom', [0, BLANK_LINES, 0, 0]], ['left', [0, 0, BLANK_LINES, 0]], ['right', [0, 0, 0, BLANK_LINES]]]) {
    it(`numbers exactly Penpa+'s rows and columns on a New Grid with blank space on the ${side}`, async () => {
      const link = await boardLinkOf(browser(), { ...GRID, space })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await assertNumbersPenpasLines(page)
      await context.close()
    })

    it(`numbers a line of cells Box mode put back into the blank space on the ${side}`, async () => {
      const link = await boardLinkOf(browser(), { ...GRID, space, added: [side[0]] })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await assertNumbersPenpasLines(page)
      const labels = await page.evaluate(labelsInPage)
      const [axis, size] = side === 'top' || side === 'bottom' ? ['row', GRID.rows] : ['column', GRID.columns]
      assert.equal(own(labels, axis, 'start').length, size - BLANK_LINES + 1, `one line of the blank ${axis}s is back`)
      await context.close()
    })
  }
})
