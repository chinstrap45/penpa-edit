// Fingers on the phone page's board. Live, since only a browser makes touch events and scrolls a zoomed board; what a press marks is
// test/engine-finger.test.mjs's.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { afterChange, shadedCellIndices, useBrowser } from './page.mjs'
import { centreOfCell, openPhoneOnBoard, phoneLink, place, shade, tapCell } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

const COLUMNS = 10
const ROW = Array.from({ length: COLUMNS }, (_, column) => column)

// The page on a made-up board, 10x14 unless told, and `touch(type, ...places)`, which sends where every finger down now is.
async function open (t, fields = { size: COLUMNS, rows: 14 }) {
  const page = await openPhoneOnBoard(t, browser(), await phoneLink(browser(), fields))
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...places) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: places.map(({ x, y }, id) => ({ x, y, id })) })
  return { page, touch }
}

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

  it('goes through both marks of Line + cross and clears on the third tap, and shades with one colour only', async (t) => {
    const { page } = await open(t)
    await setTool(page, LINE_AND_CROSS)
    const marks = async () => Object.values((await answer(page)).symbol).map(([mark]) => mark)
    const seen = []
    for (let tap = 0; tap < 3; tap++) {
      await tapCell(page, 4, 4)
      seen.push(await marks())
    }
    assert.deepEqual(seen, [[1], [4], []], '○, then ×, then nothing')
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

const cell = (page) => page.evaluate(() => engine.getState().cellSize)
const fitButton = (page) => place(page, 'Fit')
// Where the four corner cells are, and how much of the screen the board's box takes.
const view = (page) => page.evaluate(() => {
  const { rows, columns } = engine.getGridAxes()
  const { top, bottom } = document.querySelector('.ph-board').getBoundingClientRect()
  return { rows: [rows[0], rows.at(-1)], columns: [columns[0], columns.at(-1)], box: [top, bottom] }
})
const near = (a, b, px, message) => assert.ok(Math.abs(a - b) <= px, `${message}: ${a}, not ${b}`)

// Two fingers land `spread` px each side of `at`, part to `times` as far and move by `by`.
async function pinch (touch, at, { spread = 40, times = 1, by = { x: 0, y: 0 } }) {
  const fingers = (half, { x, y }) => [{ x: x - half, y }, { x: x + half, y }]
  await touch('touchStart', ...fingers(spread, at))
  const steps = 4
  for (let i = 1; i <= steps; i++) {
    const part = i / steps
    await touch('touchMove', ...fingers(spread * (1 + (times - 1) * part), { x: at.x + by.x * part, y: at.y + by.y * part }))
  }
  await touch('touchEnd')
}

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
    await touch('touchStart', { x: columns[lastShown] - 2 * size, y: rows[row] })
    await touch('touchMove', { x: right - 1, y: rows[row] })
    await touch('touchMove', { x: right - 1, y: 740 })
    await touch('touchEnd')
    const { bottom } = await page.evaluate(() => document.querySelector('.ph-board').getBoundingClientRect().toJSON())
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
        assert.deepEqual(await answer(page), before)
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

describe('the phone page\'s tool buttons', () => {
  it('choose Digits, Shade and Line, and show which is on', async (t) => {
    const { page } = await open(t)
    const on = () => page.getByRole('group', { name: 'Tool' }).getByRole('button', { pressed: true }).allInnerTexts()
    for (const [name, mode] of [['Line', 'combi'], ['Digits', 'sudoku'], ['Shade', 'surface']]) {
      await place(page, name).tap()
      await settleTo(on, [name])
      assert.equal(await page.evaluate(() => engine.getTool().mode), mode)
    }
    await place(page, 'Digits').tap()
    await tapCell(page, 2, 3)
    assert.equal((await page.evaluate(readEngineState)).selection.length, 1)
  })
})
