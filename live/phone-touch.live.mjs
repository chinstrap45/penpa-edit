// Fingers on the phone page's board. Live, since only a browser makes touch events and scrolls a zoomed board; what a press marks is
// test/engine-finger.test.mjs's.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { EDGES_ONLY, SAMPLES, tapLanding } from '../test/tap-rule.mjs'
import { afterChange, shadedCellIndices, useBrowser } from './page.mjs'
import { cellSize as cell, centreOfCell, openPhoneToTouch, pinch, place, shade, tapCell } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine, pu */

const browser = useBrowser()

const COLUMNS = 10
const ROW = Array.from({ length: COLUMNS }, (_, column) => column)

const open = (t, fields = { size: COLUMNS, rows: 14 }) => openPhoneToTouch(t, browser(), fields)
const setTool = (page, tool) => page.evaluate((wanted) => engine.setTool(wanted), tool)
const LINE_AND_CROSS = { mode: 'combi', submode: 'lineox' }
const answer = async (page) => (await page.evaluate(readEngineState)).pu_a
const lineCount = async (page) => Object.keys((await answer(page)).line).length
const cellsOfRow = (row) => ROW.map((column) => row * COLUMNS + column)

// Down on the first cell of `row`, then two moves that skip the cells between and pass `off` px below their centres.
async function dragAlong (page, touch, row, off = 0) {
  const at = async (column) => {
    const { x, y } = await centreOfCell(page, row, column)
    return { x, y: y + off }
  }
  await touch('touchStart', await centreOfCell(page, row, 0))
  await touch('touchMove', await at(5))
  await touch('touchMove', await at(9))
}

describe('one finger on the phone page', () => {
  it('shades and lines all ten cells of a drag the browser reports in three events, and one Undo takes each back', async (t) => {
    const { page, touch } = await open(t)
    await shade(page)
    await dragAlong(page, touch, 3)
    await touch('touchEnd')
    await settleTo(() => shadedCellIndices(page), cellsOfRow(3))
    await setTool(page, { mode: 'line', submode: '1' })
    await dragAlong(page, touch, 6)
    await touch('touchEnd')
    await settleTo(() => lineCount(page), 9)
    await place(page, 'Undo').tap()
    await settleTo(() => lineCount(page), 0)
    assert.deepEqual(await shadedCellIndices(page), cellsOfRow(3))
    await place(page, 'Undo').tap()
    await settleTo(() => shadedCellIndices(page), [])
    await settleTo(() => place(page, 'Undo').isDisabled(), true)
  })

  it('lines all ten cells with a tool that also marks edges, a third of a cell off their centres', async (t) => {
    const { page, touch } = await open(t)
    const { cellSize } = await page.evaluate(() => engine.getState())
    for (const mode of [{ mode: 'combi', submode: 'linex' }, LINE_AND_CROSS]) {
      await setTool(page, mode)
      const before = await lineCount(page)
      await dragAlong(page, touch, before ? 9 : 6, cellSize / 3)
      await touch('touchEnd')
      await settleTo(() => lineCount(page), before + 9, mode.submode)
    }
  })

  it('shades with one colour only: the second tap clears', async (t) => {
    const { page } = await open(t)
    await shade(page)
    const colours = []
    for (let tap = 0; tap < 2; tap++) {
      await tapCell(page, 4, 4)
      colours.push(Object.values((await answer(page)).surface))
    }
    assert.deepEqual(colours, [[1], []])
  })

  it('marks nothing beside a board narrower than the screen', async (t) => {
    const { page } = await open(t, { size: COLUMNS, rows: 20 })
    await shade(page)
    const { x, y } = await centreOfCell(page, 4, 0)
    assert.ok(x > 60, `there is room beside the board: its first column is at ${x}`)
    await page.touchscreen.tap(20, y)
    await tapCell(page, 5, 5)
    await settleTo(() => shadedCellIndices(page), [55])
  })
})

// Taps every place of `samples`, in cells from a cell's centre, with every tool, each mark it lets a finger choose, and Draw on edges off
// and on, and takes each back. Returns `[tool, mark, isOnEdges, landings]`, a landing as `x,y` in cells from that centre: on the board,
// or else the cursor; null where the tap did neither.
function tapWithEveryToolInPage (samples) {
  const { rows, columns } = engine.getGridAxes()
  const MIDDLE = 4
  const size = engine.getState().cellSize
  const tap = (row, column, [dx, dy]) => engine.tapBoard({ x: columns[column] + dx * size, y: rows[row] + dy * size })
  const { left, top } = engine.getCanvasBox()
  const fromCentre = ({ x, y }) => [left + x - columns[MIDDLE], top + y - rows[MIDDLE]].map((px) => Math.round(px / size * 100) / 100 + 0)
  const marks = () => ['symbol', 'surface', 'line', 'lineE', 'number'].flatMap((feature) => Object.keys(pu.pu_a[feature]).map(Number))
  const takeBack = () => {
    while (engine.undo()) {
      // each undo shortens the history, so the loop ends
    }
    pu.pu_a.polygon = []
    pu.drawing = false
  }
  const landingOf = (tool, at) => {
    tap(0, 0, [0, 0])
    takeBack()
    const isPart = tool.mode === 'number' && ['3', '9'].includes(tool.submode)
    const cursor = () => isPart ? pu.cursolS : pu.cursol
    const before = cursor()
    tap(MIDDLE, MIDDLE, at)
    const num = marks()[0] ?? pu.pu_a.polygon[0]?.[0] ?? (cursor() === before ? null : cursor())
    takeBack()
    return num === null ? null : fromCentre(pu.point[num]).join()
  }
  pu.redraw = () => {} // thousands of taps, and nothing looks at the board
  try {
    return [false, true].flatMap((isOnEdges) => {
      engine.setSetting('draw_edges', isOnEdges)
      return engine.listTools().flatMap((tool) => {
        engine.setTool({ mode: tool.mode, submode: tool.submode })
        const names = engine.listMarks(tool).map(({ mark }) => mark)
        return (names.length ? names : [null]).map((mark) => {
          if (mark) engine.pickMark(mark)
          return [`${tool.mode}/${tool.submode ?? ''}`, mark, isOnEdges, samples.map((at) => landingOf(tool, at))]
        })
      })
    })
  } finally {
    delete pu.redraw
  }
}

// Tools that a tap draws nothing with, on any place, and why.
const DRAWN_BY_A_DRAG = 'its mark runs from one place to another'
const TAPS_THAT_MARK_NOTHING = {
  ...Object.fromEntries(['line/1', 'line/2', 'line/3', 'line/5', 'lineE/1', 'lineE/2', 'lineE/3', 'lineE/5', 'lineE/6', 'wall/', 'cage/2',
    'combi/edgesub', 'combi/arrowS'].map((tool) => [tool, DRAWN_BY_A_DRAG])),
  ...Object.fromEntries(['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe'].map((submode) => [`special/${submode}`,
    `${DRAWN_BY_A_DRAG}; a tap only clears one that starts there (test/engine-finger.test.mjs)`])),
  ...Object.fromEntries(['1', '2', '3'].map((submode) => [`move/${submode}`, 'it only drags what is there']))
}

const [CELL, CELL_OR_EDGE, CORNER_OR_EDGE, EVERY_PLACE] = [['cell'], ['cell', 'edge'], ['corner', 'edge'], ['cell', 'edge', 'corner']]
const COMBO_PLACES = { linedir: EDGES_ONLY, tents: CELL_OR_EDGE, akari: CELL_OR_EDGE, yajilin: CELL_OR_EDGE, edgexoi: CELL_OR_EDGE, star: EVERY_PLACE, mines: EVERY_PLACE, doublemines: EVERY_PLACE }
// What a tap with the tool can mark on a square grid.
function placesOf (tool, mark, isOnEdges) {
  const [mode, submode] = tool.split('/')
  if (mark === 'combo') return COMBO_PLACES[submode] ?? CELL
  if (['edge-cross', 'arrowhead'].includes(mark) || ['line/4', 'lineE/4', 'combi/linex', 'combi/edgex'].includes(tool)) return EDGES_ONLY
  if (mark === 'dot' && COMBO_PLACES[submode] === EVERY_PLACE) return CORNER_OR_EDGE
  if (tool === 'special/polygon') return ['corner']
  if (isOnEdges && mode === 'sudoku') return CELL_OR_EDGE
  return isOnEdges && ['number', 'symbol'].includes(mode) && !['2', '3', '9'].includes(submode) ? EVERY_PLACE : CELL
}

// The quarter of a cell, or the side of it, that a digit goes in.
const PART_LANDINGS = {
  'number/3': ([x, y]) => [Math.sign(x) * 0.25, Math.sign(y) * 0.25].join(),
  'number/9': ([x, y]) => (Math.abs(x) > Math.abs(y) ? [Math.sign(x) * 0.3, 0] : [0, Math.sign(y) * 0.3]).join()
}

describe('a tap on the phone page', () => {
  it('lands by one rule with every tool, each of its marks, and Draw on edges off and on', async (t) => {
    const { page } = await open(t, { size: 9 })
    const taps = await page.evaluate(tapWithEveryToolInPage, SAMPLES)
    const names = new Set(taps.map(([tool]) => tool))
    assert.ok(names.size > 100, `${names.size} tools`)
    assert.deepEqual(Object.keys(TAPS_THAT_MARK_NOTHING).filter((tool) => !names.has(tool)), [], 'every tool left out is one the page has')
    const wrong = taps.flatMap(([tool, mark, isOnEdges, landings]) => {
      const places = placesOf(tool, mark, isOnEdges)
      const landing = TAPS_THAT_MARK_NOTHING[tool] ? () => null : PART_LANDINGS[tool] ?? ((at) => tapLanding(at, places))
      const missed = SAMPLES.filter((at, i) => landings[i] !== landing(at)).length
      return missed ? [`${tool} ${mark} ${isOnEdges ? 'on edges' : ''}: ${missed} of ${SAMPLES.length}, ${landings.slice(0, 8).join(' ')}`] : []
    })
    assert.deepEqual(wrong, [])
  })

  it('puts the × of Line + edge × on the nearest edge from near a cell\'s centre, and takes it away again', async (t) => {
    const { page } = await open(t, { size: 9 })
    await setTool(page, { mode: 'combi', submode: 'linex' })
    const { x, y } = await centreOfCell(page, 4, 4)
    const nearCentre = async () => {
      await page.touchscreen.tap(x + 5, y + 2)
      await afterChange(page)
      return page.evaluate(() => Object.entries(pu.pu_a.line).map(([edge, mark]) => [pu.point[edge].neighbor.map((cell) => pu.point[cell].x), mark]))
    }
    const { columns, left } = await page.evaluate(() => ({ ...engine.getGridAxes(), left: engine.getCanvasBox().left }))
    const marked = (await nearCentre()).map(([cells, mark]) => [cells.map((at) => Math.round(at + left)), mark])
    assert.deepEqual(marked, [[[4, 5].map((column) => Math.round(columns[column])), 98]])
    assert.deepEqual(await nearCentre(), [])
  })
})

const fitButton = (page) => place(page, 'Fit')
// Where the four corner cells are, and how much of the screen the board's box takes.
const view = (page) => page.evaluate(() => {
  const { rows, columns } = engine.getGridAxes()
  const { top, bottom } = document.querySelector('.ph-board').getBoundingClientRect()
  return { rows: [rows[0], rows.at(-1)], columns: [columns[0], columns.at(-1)], box: [top, bottom] }
})
const near = (a, b, px, message) => assert.ok(Math.abs(a - b) <= px, `${message}: ${a}, not ${b}`)

describe('two fingers on the phone page', () => {
  it('zoom round the point between them and scroll, moving no key, and Fit shows the whole board again', async (t) => {
    const { page, touch } = await open(t)
    await shade(page)
    const [fitted, before] = [await cell(page), await view(page)]
    assert.equal(await fitButton(page).count(), 0, 'no Fit on a board that fits')
    const at = await centreOfCell(page, 6, 4)
    await pinch(touch, at, { times: 2.2 })
    near(await cell(page), fitted * 2.2, 1, 'the cell size')
    const zoomed = await centreOfCell(page, 6, 4)
    near(zoomed.x, at.x, 2, 'the cell between the fingers, across')
    near(zoomed.y, at.y, 2, 'the cell between the fingers, down')
    assert.deepEqual((await view(page)).box, before.box, 'the board takes the room it took')
    await pinch(touch, at, { by: { x: -60, y: -80 } })
    const scrolled = await centreOfCell(page, 6, 4)
    near(scrolled.x, zoomed.x - 60, 2, 'scrolled across')
    near(scrolled.y, zoomed.y - 80, 2, 'scrolled down')
    assert.deepEqual(await shadedCellIndices(page), [])
    await fitButton(page).tap()
    assert.deepEqual([await cell(page), await view(page)], [fitted, before])
    assert.equal(await fitButton(page).count(), 0)
  })

  it('show Fit on the board alone, and the last cell can be scrolled out from under it', async (t) => {
    const { page, touch } = await open(t)
    const at = await centreOfCell(page, 6, 4)
    await pinch(touch, at, { times: 2 })
    for (let i = 0; i < 5; i++) await pinch(touch, at, { by: { x: -150, y: -200 } })
    const fit = await fitButton(page).boundingBox()
    const [top, bottom] = (await view(page)).box
    assert.ok(fit.y >= top && fit.y + fit.height <= bottom, `Fit is at ${fit.y} to ${fit.y + fit.height}, the board at ${top} to ${bottom}`)
    const last = await centreOfCell(page, 13, 9)
    assert.ok(last.y + await cell(page) / 2 <= fit.y, `the last row ends at ${last.y + await cell(page) / 2}, Fit starts at ${fit.y}`)
  })

  it('stop at the size that fits, with Fit gone', async (t) => {
    const { page, touch } = await open(t)
    const [fitted, before] = [await cell(page), await view(page)]
    const at = await centreOfCell(page, 6, 4)
    await pinch(touch, at, { times: 2 })
    assert.equal(await fitButton(page).isVisible(), true)
    await pinch(touch, at, { spread: 80, times: 0.2 })
    assert.deepEqual([await cell(page), await view(page)], [fitted, before])
    assert.equal(await fitButton(page).count(), 0)
  })

  it('zoom no further than an iPhone can draw', async (t) => {
    const { page, touch } = await open(t, { size: COLUMNS, rows: 20 })
    const at = await centreOfCell(page, 9, 4)
    for (let i = 0; i < 3; i++) await pinch(touch, at, { spread: 20, times: 5 })
    const { pixels } = await page.evaluate(() => engine.getCanvasBox())
    assert.ok(pixels > 3000 * 3000 && pixels <= 4096 * 4096, `the canvas has ${pixels} px`)
    assert.ok(await cell(page) >= 90, `a cell is ${await cell(page)} px`)
  })

  const TOOLS = {
    Shade: { mode: 'surface', style: 1 },
    'Line + cross': LINE_AND_CROSS,
    Digits: { mode: 'sudoku', submode: '1' },
    Cage: { mode: 'cage', submode: '1' }
  }
  for (const [name, tool] of Object.entries(TOOLS)) {
    for (const [how, isDragging] of [['while the first rests', false], ['while the first draws', true]]) {
      it(`leave board, history and selection alone when the second lands 200 ms late, ${how}, with ${name}`, async (t) => {
        const { page, touch } = await open(t)
        await setTool(page, tool)
        // A step to redo, which a mark that is taken back must not cost.
        await tapCell(page, 1, 1)
        await shade(page)
        await tapCell(page, 2, 2)
        await place(page, 'Undo').tap()
        await setTool(page, tool)
        await afterChange(page)
        const before = await page.evaluate(readEngineState)
        const size = await cell(page)
        const [first, along, other] = [await centreOfCell(page, 4, 2), await centreOfCell(page, 4, 5), await centreOfCell(page, 8, 6)]
        const now = isDragging ? along : first
        await touch('touchStart', first)
        if (isDragging) {
          await touch('touchMove', along)
          assert.notDeepEqual(await page.evaluate(readEngineState), before, 'the first finger drew')
        }
        await page.waitForTimeout(200) // the case itself: how late the second finger is
        await touch('touchStart', now, other)
        await touch('touchMove', { x: now.x - 40, y: now.y - 60 }, { x: other.x + 40, y: other.y + 60 })
        await touch('touchEnd', { x: now.x - 40, y: now.y - 60 })
        // The finger that stays draws nothing either.
        await touch('touchMove', { x: now.x + 40, y: now.y })
        await touch('touchEnd')
        await afterChange(page)
        assert.ok(await cell(page) > size, 'the board zoomed')
        assert.deepEqual(await page.evaluate(readEngineState), before)
      })
    }
  }
})

describe('one finger on a zoomed board', () => {
  it('marks no cell out of sight when it slides off the board, and a tap on a half-shown cell scrolls nothing', async (t) => {
    const { page, touch } = await open(t)
    await shade(page)
    await pinch(touch, await centreOfCell(page, 6, 4), { times: 2 })
    const { rows, columns, right } = await page.evaluate(() => ({ ...engine.getGridAxes(), right: document.querySelector('.ph-board').getBoundingClientRect().right }))
    const size = await cell(page)
    const lastShown = columns.findLastIndex((x) => x - size / 2 < right)
    const row = 5
    await page.evaluate(() => {
      const { releaseBoard } = engine
      engine.releaseBoard = (place) => {
        window.released = place
        return releaseBoard(place)
      }
    })
    await touch('touchStart', { x: columns[lastShown] - 2 * size, y: rows[row] })
    await touch('touchMove', { x: right - 1, y: rows[row] })
    await touch('touchMove', { x: right - 1, y: 740 })
    await touch('touchEnd')
    const { bottom } = await page.evaluate(() => document.querySelector('.ph-board').getBoundingClientRect().toJSON())
    assert.ok(await page.evaluate(() => window.released.y) < bottom, 'the finger lifted off the board, and the release is on it')
    const shaded = await shadedCellIndices(page)
    assert.ok(shaded.length > 3, `it shaded ${shaded}`)
    const hidden = shaded.filter((index) => columns[index % COLUMNS] - size / 2 > right || rows[Math.floor(index / COLUMNS)] - size / 2 > bottom)
    assert.deepEqual(hidden, [])

    await setTool(page, { mode: 'sudoku', submode: '1' })
    const before = await view(page)
    await page.touchscreen.tap(right - 2, rows[row])
    await afterChange(page)
    assert.equal((await page.evaluate(readEngineState)).selection.length, 1)
    assert.deepEqual(await view(page), before)
  })
})

describe('a touch on the phone page that is cut off', () => {
  const hide = (page, hidden) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value ? 'hidden' : 'visible' })
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  }, hidden)
  const CUTS = {
    'by the browser': (page, touch) => touch('touchCancel'),
    'by the page being put away': (page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))),
    'by leaving the page, with no end reported': async (page) => {
      await hide(page, true)
      await hide(page, false)
    }
  }
  for (const [how, cut] of Object.entries(CUTS)) {
    for (const [name, tool, marksOf] of [
      ['Thermometer', { mode: 'special', submode: 'thermo' }, ({ thermo }) => thermo],
      ['Line + cross', LINE_AND_CROSS, ({ line }) => Object.keys(line)]
    ]) {
      it(`${how} leaves no half-drawn mark of ${name}, and the next tap works`, async (t) => {
        const { page, touch } = await open(t)
        await setTool(page, tool)
        const before = await answer(page)
        await dragAlong(page, touch, 3)
        assert.ok(marksOf(await answer(page)).length > 0, 'it drew')
        await cut(page, touch)
        // Chromium can hand the page a cancelled touch a little after it is sent.
        await settleTo(() => answer(page), before)
        // The finger that was cut off may still be on the glass.
        if (how !== 'by the browser') await touch('touchMove', await centreOfCell(page, 5, 5))
        if (how !== 'by the browser') await touch('touchEnd')
        assert.deepEqual(await answer(page), before)
        await setTool(page, LINE_AND_CROSS)
        await tapCell(page, 7, 7)
        assert.deepEqual(Object.values((await answer(page)).symbol).map(([mark]) => mark), [1])
      })
    }
  }
})
