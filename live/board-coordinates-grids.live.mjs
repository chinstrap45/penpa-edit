import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { computedColour, boardCanvasInPage, openSolvePage, useBrowser, flipSettingsSwitch, COORDINATE_KEYS, pressInView, waitForDesk, cellSize } from './page.mjs'
import { SWITCH, MAX_CLEARANCE_PER_LABEL, SLACK_PX, DRAWN_SLACK_PX, boardLinkOf, readCells, bodyViewInPage, gutterPx, GUTTER_TINT_CSS, showTheme, zoomIn, stickOffsetsInPage, scrollThird, assertAligned, switchChecked, bandNames, assertRowNumbers, setSize, assertNumbersPenpasLines, own, labelsInPage, assertLabelsReadable } from './board-coordinates.mjs'
import { settleTo } from './settle.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { solveLinkOfImport } from './boards.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)

// Read from pixels and not Penpa+'s point list, which the engine's own reading uses.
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

// The least gap a label's box leaves to the grid, per px of its font: a gutter of 30/19 leaves 0.29 above a column label's box.
const MIN_CLEARANCE_PER_LABEL = 5 / 19

describe('board coordinates on a square-cell grid', () => {
  it('are off by default', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    assert.deepEqual(await page.evaluate(labelsInPage), [])
    assert.equal(await switchChecked(page), false, 'the switch is there, and off')
    await context.close()
  })

  it('tint the gutter while they are on in the light theme, and give it the card\'s ground in the dark', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    const gutterColour = () => page.evaluate(() => getComputedStyle(document.querySelector('.ui-card-board .ui-body > *')).backgroundColor)
    const lightOff = await gutterColour()
    await showTheme(page, 'dark')
    await showTheme(page, 'light')
    await flipSettingsSwitch(page, SWITCH)
    const tint = await computedColour(page, GUTTER_TINT_CSS)
    assert.equal(await gutterColour(), tint, 'turning them on tints the light gutter')
    assert.notEqual(lightOff, tint, 'the light gutter has no tint while they are off')
    await showTheme(page, 'dark')
    assert.notEqual(await gutterColour(), 'rgb(0, 0, 0)', 'the dark gutter is not the black it has with them off')
    await context.close()
  })

  it('draw at 0.3 of the cell, clear of the grid but close to it, whatever Penpa+\'s canvas margin (#1200)', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const sizes = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate')].map((n) => parseFloat(getComputedStyle(n).fontSize)))
    const cells = Object.values((await readCells(page)).cells)
    const font = 0.3 * (cells[0].right - cells[0].left)
    assert.equal(sizes.length, 36)
    assert.ok(sizes.every((px) => Math.abs(px - font) <= 0.1), `every label is ${font} px: ${sizes}`)
    const [gridTop, gridLeft] = [Math.min(...cells.map((c) => c.top)), Math.min(...cells.map((c) => c.left))]
    for (const l of (await page.evaluate(labelsInPage)).filter((n) => n.side === 'start')) {
      const clearance = l.axis === 'column' ? gridTop - l.bottom : gridLeft - l.right
      assert.ok(clearance >= MIN_CLEARANCE_PER_LABEL * font && clearance <= MAX_CLEARANCE_PER_LABEL * font, `${l.axis} ${l.text} is ${clearance} px from the grid at ${font} px`)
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

// A band is about 1.5 cells wide, so `columns` is the width over 1.5 cells, rounded; `rows` counts rows of cells on a grid numbered by
// row, else row bands. The 20-side hexagon is wide enough to run past Z.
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

describe('board coordinates on a grid that is not square', () => {
  for (const { gridtype, size, columns, rows, byRow } of SHAPES) {
    const what = byRow ? `${rows} numbers, one per row of cells, and ${columns} letters` : `${columns} letters and ${rows} numbers as equal bands in the`
    it(`show ${what} ${gridtype} grid of size ${size} at Fit and after zooming`, async () => {
      const { context, page } = await openSolvePage(browser(), await boardLink({ columns: size, rows: size, gridtype }), { served: true })
      assert.deepEqual(await page.evaluate(labelsInPage), [], 'off by default')
      const check = byRow ? () => assertRowNumbers(page, columns, rows) : () => assertBands(page, columns, rows)
      await flipSettingsSwitch(page, SWITCH)
      await check()
      await pressInView(page, 'Zoom in')
      await pressInView(page, 'Zoom in')
      await check()
      await pressInView(page, 'Fit')
      await check()
      await context.close()
    })
  }
})

async function alongBoard (page) {
  const { canvas } = await readCells(page)
  const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
  return labels.map((l) => (l.axis === 'column' ? l.cx - canvas.left : l.cy - canvas.top))
}

async function assertSticky (page, before) {
  const view = await page.evaluate(bodyViewInPage)
  const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
  const along = await alongBoard(page)
  const gutter = await gutterPx(page)
  assert.equal(labels.length, before.length, 'the same labels are drawn')
  let shown = 0
  labels.forEach((l, i) => {
    assert.ok(Math.abs(along[i] - before[i]) <= SLACK_PX, `${l.axis} ${l.text} keeps its place along the board: ${along[i]} vs ${before[i]}`)
    const isColumn = l.axis === 'column'
    // A label the card's far edge cuts across is part of the board scrolled past it, so only whole ones are in view along the board.
    const inView = isColumn ? l.cx >= view.left + gutter && l.right <= view.right : l.cy >= view.top + gutter && l.bottom <= view.bottom
    if (!inView) return
    shown++
    assert.ok(l.left >= view.left - SLACK_PX && l.right <= view.right + SLACK_PX && l.top >= view.top - SLACK_PX && l.bottom <= view.bottom + SLACK_PX, `${l.axis} ${l.text} is inside the card's visible area`)
    if (isColumn) assert.ok(l.top <= view.top + gutter + SLACK_PX, `column ${l.text} sits at the card's top edge: ${l.top} vs ${view.top}`)
    else assert.ok(l.left <= view.left + gutter + SLACK_PX, `row ${l.text} sits at the card's left edge: ${l.left} vs ${view.left}`)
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

const dividersInPage = () => [...document.querySelectorAll('.ui-gutter-divider')].map((node) => {
  const r = node.getBoundingClientRect()
  const style = getComputedStyle(node)
  return { axis: node.dataset.axis, side: node.dataset.side, left: r.left, right: r.right, top: r.top, bottom: r.bottom, colour: style.backgroundColor, events: style.pointerEvents }
})

describe('board coordinates dividers', () => {
  it('sit on every boundary between neighbouring labels of a 36x36, in the right colour for each theme', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await setSize(page, 140)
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
    assert.deepEqual([...new Set(lines.map((d) => d.colour))], ['oklch(0 0 0 / 0.22)'], 'black at 22% in light')
    await showTheme(page, 'dark')
    assert.deepEqual([...new Set((await page.evaluate(dividersInPage)).map((d) => d.colour))], ['oklch(1 0 0 / 0.22)'], 'white at 22% in dark')
    await context.close()
  })

  it('show on all four sides when the labels are, and not on a 9x9 at any size', async () => {
    const wide = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true, look: 'new', storage: { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.sides]: '1' } })
    await setSize(wide.page, 140)
    assert.deepEqual([...new Set((await wide.page.evaluate(dividersInPage)).map((d) => d.side))].sort(), ['end', 'start'])
    await wide.context.close()
    const hex = await openSolvePage(browser(), await boardLink({ columns: 20, rows: 20, gridtype: 'hex' }), { served: true })
    await flipSettingsSwitch(hex.page, SWITCH)
    assert.equal((await hex.page.evaluate(dividersInPage)).length, 0, 'a grid that is not square-celled has none, crowded or not')
    await hex.context.close()
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    for (const percent of [20, 60, 100, 140]) {
      await setSize(page, percent)
      assert.equal((await page.evaluate(dividersInPage)).length, 0, `a 9x9 at ${percent}% has none`)
    }
    await context.close()
  })

  it('are decided once for the board: a crowded axis divides the other axis too, on each side drawn', async () => {
    for (const storage of [{ [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.sides]: '1' }, { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.sidesV1]: 'off' }]) {
      const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 9 }), { served: true, look: 'new', storage })
      await setSize(page, 140)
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
    // Measured from the labels' boxes, not the code's own helper.
    const crowds = () => page.evaluate(() => {
      const gap = (axis) => {
        const own = [...document.querySelectorAll(`.ui-grid-coordinate[data-axis="${axis}"][data-side="start"]`)].map((n) => n.getBoundingClientRect())
        const size = parseFloat(getComputedStyle(document.querySelector('.ui-grid-coordinate')).fontSize)
        return Math.min(...own.slice(1).map((r, i) => (axis === 'column' ? r.left - own[i].right : r.top - own[i].bottom))) < size * 0.4
      }
      return { column: gap('column'), row: gap('row') }
    })
    const seen = new Set()
    for (let percent = 20; percent <= 140; percent += 5) {
      await setSize(page, percent)
      const { column, row } = await crowds()
      const lines = await page.evaluate(dividersInPage)
      const counts = ['column', 'row'].map((axis) => lines.filter((d) => d.axis === axis).length)
      seen.add(`${column}/${row}`)
      assert.equal(counts[0] > 0, column || row, `columns are divided exactly when either axis crowds, at ${percent}% (crowd ${column}/${row})`)
      assert.equal(counts[1] > 0, column || row, `rows are divided exactly when either axis crowds, at ${percent}% (crowd ${column}/${row})`)
    }
    assert.ok(seen.has('true/false'), `some size crowds only the columns (seen ${[...seen]})`)
    await context.close()
  })
})

const GRID = { columns: 7, rows: 8 }
const BLANK_LINES = 2

describe('board coordinates on a grid whose cells reach into its blank space (#702)', () => {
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

describe('the labels on the grids Penpa+ draws', () => {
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
    await pressInView(page, 'Zoom in')
    await pressInView(page, 'Zoom in')
    await assertAligned(page, 9, 9)
    await pressInView(page, 'Fit')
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

describe('the dividers between crowded labels (#706)', () => {
  it('go when the labels shrink away from each other and come back when they grow', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const count = () => page.evaluate(() => document.querySelectorAll('.ui-gutter-divider').length)
    await setSize(page, 140)
    assert.ok(await count() > 0)
    await setSize(page, 20)
    await settleTo(count, 0, 'a small size removes them')
    await setSize(page, 140)
    await settleTo(async () => (await count()) > 0, true, 'a large size brings them back')
    await context.close()
  })
})

describe('the labels of a zoomed and scrolled board', () => {
  it('keeps the far labels at the card\'s right and bottom edges when the board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await zoomIn(page)
    await scrollThird(page)
    const view = await page.evaluate(bodyViewInPage)
    const far = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'end')
    assert.equal(far.length, 18)
    const gutter = await gutterPx(page)
    for (const l of far) {
      if (l.axis === 'column') assert.ok(l.bottom <= view.bottom + SLACK_PX && l.bottom >= view.bottom - gutter - SLACK_PX, `column ${l.text} sits at the card's bottom edge: ${l.bottom} vs ${view.bottom}`)
      else assert.ok(l.right <= view.right + SLACK_PX && l.right >= view.right - gutter - SLACK_PX, `row ${l.text} sits at the card's right edge: ${l.right} vs ${view.right}`)
    }
    await context.close()
  })
})
