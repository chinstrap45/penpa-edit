// The pens, Draw, Draw dashed and Draw arrows, on the solve, Setter and Phone pages (#1277, #1278, #1335). Live, since a mouse's press reaches the Engine through main_pointer.js,
// which picks the point under it and refuses the ring outside the frame, and the tools' names, pictures and keys are the pages' own.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { inFirefox } from './firefox.mjs'
import { cellSize, DESK_SIZE, openPenpa, openSolvePage, setTool, useBrowser } from './page.mjs'
import { centreOfCell, key, openPhone, place, tapCell, touchOf, withLastPinTools } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { cellPixel } from './replay.mjs'
import { pinChipTexts } from './pin-card.mjs'
import { insetFrameBoardInPage, linkFromNewBoard, newBoardSolveLink } from './boards.mjs'

/* global engine */

const browser = useBrowser()
const PENS = [['pen', 'Draw', 3], ['pendash', 'Draw dashed', 12], ['penarrow', 'Draw arrows', 3]]
const EDGE_STYLES = { pen: 3, pendash: 13 }
const ARROWHEADS = { penarrow: [[7, 'inequality', 2], [8, 'inequality', 2]] }

const listedInPage = () => engine.listTools().filter(({ submode }) => ['pen', 'pendash', 'penarrow'].includes(submode))
  .map((tool) => ({ submode: tool.submode, name: window.toolGuide.placeTool(tool).plainName, styles: tool.styles.map((s) => s.style), picture: window.toolPictures?.toolPicture(tool).innerHTML }))

// The values of the lines and symbols on the layer being drawn on. Where each sits is test/engine-pen.test.mjs's to check.
async function marks (page) {
  const state = await page.evaluate(readEngineState)
  const { line, symbol } = state[state.mode.qa]
  return { line: Object.values(line).sort(), symbol: Object.values(symbol).sort() }
}

const edgeLines = async (page) => {
  const state = await page.evaluate(readEngineState)
  return Object.values(state[state.mode.qa].lineE)
}

async function mouse (page, path, button = 'left') {
  const [first, ...rest] = path
  await page.mouse.move(first.x, first.y)
  await page.mouse.down({ button })
  for (const { x, y } of rest) await page.mouse.move(x, y, { steps: 8 })
  await page.mouse.up({ button })
}

async function drawsAndErases (page) {
  for (const [submode, name, style] of PENS) {
    await setTool(page, { mode: 'combi', submode })
    const columns = await page.evaluate(() => engine.getGridAxes().columns.length)
    const [first, second, below] = [await cellPixel(page, 0), await cellPixel(page, 1), await cellPixel(page, columns + 1)]
    const edge = { x: (first.x + second.x) / 2, y: first.y }
    const half = (second.x - first.x) / 2
    const corner = { x: first.x - half, y: first.y - half }
    await mouse(page, [{ x: first.x - (second.x - first.x), y: first.y }])
    assert.deepEqual(await marks(page), { line: [], symbol: [] }, `${name}, outside the frame`)
    await mouse(page, [first, second, below])
    assert.deepEqual(await marks(page), { line: [style, style], symbol: ARROWHEADS[submode] ?? [] }, `${name}, dragged`)
    // Off the drawn line, so that no arrowhead is there to step on from.
    await mouse(page, [{ x: edge.x, y: below.y }])
    await mouse(page, [corner])
    assert.deepEqual(await marks(page), { line: [style, style, 98].sort(), symbol: [[4, 'ox_E', 2], ...ARROWHEADS[submode] ?? []].sort() }, name)
    await mouse(page, [corner], 'right')
    await mouse(page, [{ x: edge.x, y: below.y }], 'right')
    // Away from the edges' middles, where an arrowhead would be erased alone.
    await mouse(page, [second], 'right')
    assert.deepEqual(await marks(page), { line: [], symbol: [] }, `${name}, after the right button`)
    // Along the top of the frame, the mouse passing outside it.
    const alongFrame = [corner, { x: first.x, y: corner.y - 0.7 * half }, { x: corner.x + 4 * half, y: corner.y }]
    const drawn = submode === 'penarrow' ? [] : [EDGE_STYLES[submode], EDGE_STYLES[submode]]
    await mouse(page, alongFrame)
    assert.deepEqual(await edgeLines(page), drawn, `${name}, dragged from a corner`)
    assert.deepEqual(await marks(page), { line: [], symbol: [] }, `${name}, dragged from a corner`)
    await mouse(page, [{ x: first.x, y: corner.y }], 'right')
    assert.deepEqual(await edgeLines(page), [], `${name}, edges after the right button`)
    // Out across the frame in one move.
    await mouse(page, alongFrame)
    await page.mouse.move(first.x, first.y)
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(first.x, corner.y - 1.2 * half)
    await page.mouse.up({ button: 'right' })
    assert.deepEqual(await edgeLines(page), [], `${name}, edges after a right drag out across the frame`)
  }
}

describe('the pen tools', () => {
  it('are on the solve page under their own names, drawing and erasing under a mouse', async () => {
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    const { page } = opened
    const listed = await page.evaluate(listedInPage)
    assert.deepEqual(listed.map(({ submode, name }) => [submode, name]), PENS.map(([submode, name]) => [submode, name]))
    assert.deepEqual(listed.map(({ styles }) => styles.at(0)), [3, 12, 3])
    const search = page.getByRole('region', { name: 'Mode' }).getByRole('combobox', { name: 'Tool' })
    for (const [, name] of PENS) {
      await search.click()
      await search.fill(name)
      await search.press('Enter')
      assert.equal(await page.evaluate(() => window.toolGuide.placeTool(engine.listTools().find((tool) => tool.submode === engine.getTool().submode && tool.mode === 'combi')).plainName), name)
    }
    await search.click()
    await search.fill('pen')
    const found = page.getByRole('region', { name: 'Mode' }).getByRole('treeitem')
    for (const [, name] of PENS) {
      const row = found.filter({ has: page.getByText(name, { exact: true }) })
      assert.equal(await row.count(), 1, `"pen" finds ${name}`)
      assert.equal(await row.locator('.ui-tmatch').isVisible(), false, `${name} is given no Penpa+ name`)
    }
    await search.press('Escape')
    await drawsAndErases(page)
  })

  it('open from a pin saved under their stored name', async () => {
    const setup = withLastPinTools(PENS.map(([submode]) => ({ mode: 'combi', submode, style: null })))
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { setup })
    const { page } = opened
    await settleTo(() => pinChipTexts(page), PENS.map(([, name]) => name))
    await page.getByRole('region', { name: 'Pinned' }).locator('.ui-chip-main').nth(1).click()
    await settleTo(() => page.evaluate(() => engine.getTool().submode), 'pendash')
  })

  it('are on the Setter page, drawing on the problem', async () => {
    const opened = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    await opened.page.evaluate(() => window.engine.ready)
    await drawsAndErases(opened.page)
  })

  it('have pictures on the phone page, and Keypad keys a tap marks with', async () => {
    const page = await openPhone(browser(), await newBoardSolveLink(browser()))
    const listed = await page.evaluate(listedInPage)
    // Each pen's own picture: one with none is drawn with its group's.
    const group = await page.evaluate(() => window.toolPictures.groupPicture({ key: 'lines' }).innerHTML)
    assert.equal(new Set([group, ...listed.map(({ picture }) => picture)]).size, 4)
    for (const [submode, name] of PENS) {
      await setTool(page, { mode: 'combi', submode })
      for (const keyName of ['○', '×', 'Dot', 'All in turn']) assert.equal(await key(page, keyName).count(), 1, `${name}: ${keyName}`)
      await key(page, '×').tap()
      await tapCell(page, 1, 1)
      await settleTo(async () => (await marks(page)).symbol, [[4, 'ox_E', 2]], name)
      await tapCell(page, 1, 1)
      await settleTo(async () => (await marks(page)).symbol, [], `${name}, tapped again`)
    }
  })

  it('have a key on the phone page for what a finger draws, one for Draw and Draw dashed, kept over a reload', inFirefox('finger-drag'), async () => {
    const page = await openPhone(browser(), await newBoardSolveLink(browser()))
    const dragKey = page.getByRole('group', { name: 'Keypad' }).getByRole('button', { name: /^Drag draws: / })
    const said = async () => [await dragKey.getAttribute('aria-label'), await dragKey.innerText(), await dragKey.locator('path').count()]
    const says = (word, paths) => [`Drag draws: ${word}`, word, paths]
    const size = await cellSize(page)
    // From a cell's centre and, two rows below, from a corner.
    const drags = async (touch) => {
      for (const [row, off] of [[1, 0], [3, 0.5]]) {
        const { x, y } = await centreOfCell(page, row, 1)
        const from = { x: x + off * size, y: y + off * size }
        await touch('touchStart', from)
        for (const part of [0.5, 0.9]) await touch('touchMove', { x: from.x + part * size, y: from.y })
        await touch('touchEnd')
      }
    }
    const drawn = async () => [(await marks(page)).line.length, (await edgeLines(page)).length]

    await setTool(page, { mode: 'combi', submode: 'pen' })
    await settleTo(said, says('Both', 3))
    await dragKey.focus()
    await dragKey.tap()
    await settleTo(said, says('Lines', 2))
    assert.match(await page.evaluate(() => document.activeElement.ariaLabel), /^Drag draws: /, 'the focus stays on it')
    const touch = await touchOf(page)
    await drags(touch)
    assert.deepEqual(await drawn(), [2, 0], 'Lines')
    await place(page, 'Undo').tap()
    await place(page, 'Undo').tap()
    await settleTo(drawn, [0, 0])

    await dragKey.tap()
    await settleTo(said, says('Edges', 2))
    await setTool(page, { mode: 'combi', submode: 'pendash' })
    await settleTo(said, says('Edges', 2), 'Draw dashed too')
    await setTool(page, { mode: 'combi', submode: 'penarrow' })
    await settleTo(() => dragKey.count(), 0, 'none with Draw arrows')
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    await setTool(page, { mode: 'combi', submode: 'pendash' })
    await settleTo(said, says('Edges', 2), 'after a reload')
    const before = await drawn()
    await drags(await touchOf(page))
    const after = await drawn()
    assert.deepEqual([after[0] - before[0], after[1] - before[1]], [0, 2], 'Edges')
    await dragKey.tap()
    await settleTo(said, says('Both', 3))
    assert.match(await page.evaluate(() => { try { engine.setDragKind('line') } catch (e) { return e.message } }), /no kind "line"/)
    await settleTo(said, says('Both', 3), 'after a kind there is none of')
  })

  // The crop is the page's, so Node has none.
  it('draw into no hidden cell of a cropped ring with a finger, and along the frame from over it', inFirefox('finger-drag'), async () => {
    const page = await openPhone(browser(), await linkFromNewBoard(browser(), insetFrameBoardInPage, { columns: 8, rows: 8, ring: { top: 1, left: 1, bottom: 1, right: 1 }, clues: [] }))
    await setTool(page, { mode: 'combi', submode: 'pen' })
    const [touch, size] = [await touchOf(page), await cellSize(page)]
    const { x, y } = await centreOfCell(page, 1, 0) // counted from the first cell shown
    const drag = async (from, across, down) => {
      await touch('touchStart', from)
      for (const part of [0.4, 0.75]) await touch('touchMove', { x: from.x + part * across * size, y: from.y + part * down * size })
      await touch('touchEnd')
    }
    await drag({ x: x + 0.32 * size, y }, -1, 0)
    assert.deepEqual([await marks(page), await cellSize(page)], [{ line: [], symbol: [] }, size])
    // The grid line beside that way is one it can draw.
    await place(page, 'Undo').tap()
    await settleTo(() => edgeLines(page), [])
    await drag({ x: x - 0.55 * size, y: y - 0.45 * size }, -0.4, 1)
    await settleTo(() => edgeLines(page), [3])
    assert.deepEqual([await marks(page), await cellSize(page)], [{ line: [], symbol: [] }, size])
  })

  // The Undo button, and the board drawn once for all the places between two touch events, are the page's.
  it('take a segment back on the phone page as the finger slides back, and leave no undo step', inFirefox('finger-drag'), async () => {
    const page = await openPhone(browser(), await newBoardSolveLink(browser()))
    await setTool(page, { mode: 'combi', submode: 'pen' })
    const [touch, size, { x, y }] = [await touchOf(page), await cellSize(page), await centreOfCell(page, 1, 1)]
    const lines = async () => (await marks(page)).line.length
    await touch('touchStart', { x, y })
    await touch('touchMove', { x: x + 2 * size, y })
    await settleTo(lines, 2)
    await touch('touchMove', { x: x + size, y })
    await settleTo(lines, 1)
    await touch('touchMove', { x, y })
    await settleTo(lines, 0)
    await touch('touchEnd')
    assert.deepEqual(await marks(page), { line: [], symbol: [] })
    assert.equal(await place(page, 'Undo').isDisabled(), true)
  })

  // The places between two touch events, and the Undo button, are the page's.
  it('turn an edge into a line on the phone page as the finger goes on through cells, and draw a close call the other way after an Undo', inFirefox('finger-drag'), async () => {
    const page = await openPhone(browser(), await newBoardSolveLink(browser()))
    await setTool(page, { mode: 'combi', submode: 'pen' })
    const [touch, size, { x, y }] = [await touchOf(page), await cellSize(page), await centreOfCell(page, 1, 1)]
    const at = (across, down) => ({ x: x + across * size, y: y + down * size })
    const kinds = async () => [(await marks(page)).line.length > 0, (await edgeLines(page)).length > 0]
    await touch('touchStart', at(0.45, 0.45))
    await touch('touchMove', at(1, 1))
    await touch('touchMove', at(1.5, 1))
    await settleTo(kinds, [false, true])
    await touch('touchMove', at(6, 1))
    await settleTo(kinds, [true, false])
    await touch('touchEnd')
    await place(page, 'Undo').tap()
    await settleTo(kinds, [false, false])
    await settleTo(() => place(page, 'Undo').isDisabled(), true)

    // The first is no close call, so the Undo's lean to an edge does not turn it.
    const drag = async (off) => {
      await touch('touchStart', at(off, off))
      await touch('touchMove', at(off + 3, off))
      await touch('touchEnd')
    }
    await drag(0)
    await settleTo(kinds, [true, false])
    await drag(0)
    await settleTo(kinds, [false, false])
    await drag(0.22)
    await settleTo(kinds, [true, false])
    await place(page, 'Undo').tap()
    await settleTo(kinds, [false, false])
    await drag(0.22)
    await settleTo(kinds, [false, true])
  })

  it('draw edges on the phone page with a finger from a corner, and are found by "pen"', inFirefox('finger-drag'), async () => {
    const page = await openPhone(browser(), await newBoardSolveLink(browser()))
    const touch = await touchOf(page)
    const size = await cellSize(page)
    const { x, y } = await centreOfCell(page, 1, 1)
    const drag = async (from) => {
      await touch('touchStart', from)
      for (const part of [0.5, 1, 1.5, 2]) await touch('touchMove', { x: from.x + part * size, y: from.y })
      await touch('touchEnd')
    }
    for (const [submode, name, style] of PENS.slice(0, 2)) {
      await setTool(page, { mode: 'combi', submode })
      await drag({ x: x + 0.45 * size, y: y + 0.45 * size })
      await settleTo(() => edgeLines(page), [EDGE_STYLES[submode], EDGE_STYLES[submode]], `${name}, from a corner`)
      assert.deepEqual(await marks(page), { line: [], symbol: [] }, `${name}, from a corner`)
      await drag({ x: x + 0.45 * size, y: y + 0.45 * size })
      await settleTo(() => edgeLines(page), [], `${name}, from a corner again`)
      // Clearly a line, or it would lean to the edges just drawn.
      await drag({ x: x + 0.2 * size, y: y + 0.1 * size })
      await settleTo(async () => (await marks(page)).line, [style, style], `${name}, from off a centre`)
      await drag({ x, y })
      await settleTo(async () => (await marks(page)).line, [], `${name}, from a centre again`)
    }
    await place(page, 'Tools').tap()
    await page.getByRole('textbox', { name: 'Search tools' }).fill('pen')
    const found = page.getByRole('region', { name: 'Found' }).getByRole('button')
    await settleTo(async () => (await found.allInnerTexts()).filter((text) => text.startsWith('Draw')).sort(), PENS.map(([, name]) => name).sort())
  })
})
