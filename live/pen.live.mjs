// The pens, Draw, Draw dashed and Draw arrows, on the solve, Setter and Phone pages (#1277, #1278, #1335). Live, since a mouse's press reaches the Engine through main_pointer.js,
// which picks the point under it and refuses the ring outside the frame, and the tools' names, pictures and keys are the pages' own.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { cellSize, DESK_SIZE, openPenpa, openSolvePage, setTool, useBrowser } from './page.mjs'
import { centreOfCell, key, openPhone, place, tapCell, touchOf, withLastPinTools } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { cellPixel } from './replay.mjs'
import { pinChipTexts } from './pin-card.mjs'
import { newBoardSolveLink } from './boards.mjs'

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
  it('are on the solve page under their own names, drawing and erasing under a mouse', async (t) => {
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    t.after(() => opened.context.close())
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

  it('open from a pin saved under their stored name', async (t) => {
    const setup = withLastPinTools(PENS.map(([submode]) => ({ mode: 'combi', submode, style: null })))
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { setup })
    t.after(() => opened.context.close())
    const { page } = opened
    await settleTo(() => pinChipTexts(page), PENS.map(([, name]) => name))
    await page.getByRole('region', { name: 'Pinned' }).locator('.ui-chip-main').nth(1).click()
    await settleTo(() => page.evaluate(() => engine.getTool().submode), 'pendash')
  })

  it('are on the Setter page, drawing on the problem', async (t) => {
    const opened = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    t.after(() => opened.context.close())
    await opened.page.evaluate(() => window.engine.ready)
    await drawsAndErases(opened.page)
  })

  it('have pictures on the phone page, and Keypad keys a tap marks with', async (t) => {
    const page = await openPhone(t, browser(), await newBoardSolveLink(browser()))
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

  it('draw edges on the phone page with a finger from a corner, and are found by "pen"', async (t) => {
    const page = await openPhone(t, browser(), await newBoardSolveLink(browser()))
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
      await drag({ x: x + 0.3 * size, y: y + 0.3 * size })
      await settleTo(() => edgeLines(page), [EDGE_STYLES[submode], EDGE_STYLES[submode]], `${name}, from a corner`)
      assert.deepEqual(await marks(page), { line: [], symbol: [] }, `${name}, from a corner`)
      await drag({ x: x + 0.3 * size, y: y + 0.3 * size })
      await settleTo(() => edgeLines(page), [], `${name}, from a corner again`)
      await drag({ x: x + 0.4 * size, y: y + 0.15 * size })
      await settleTo(async () => (await marks(page)).line, [style, style], `${name}, from beside an edge`)
      await drag({ x, y })
      await settleTo(async () => (await marks(page)).line, [], `${name}, from a centre again`)
    }
    await place(page, 'Tools').tap()
    await page.getByRole('textbox', { name: 'Search tools' }).fill('pen')
    const found = page.getByRole('region', { name: 'Found' }).getByRole('button')
    await settleTo(async () => (await found.allInnerTexts()).filter((text) => text.startsWith('Draw')).sort(), PENS.map(([, name]) => name).sort())
  })
})
