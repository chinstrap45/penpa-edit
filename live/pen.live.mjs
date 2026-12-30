// Pen and Pen dashed on the solve, Setter and Phone pages (#1277). Live, since a mouse's press reaches the Engine through main.js,
// which picks the point under it and refuses the ring outside the frame, and the tools' names, pictures and keys are the pages' own.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DESK_SIZE, linkFromNewBoard, newBoardSolveLink, openPenpa, openSolvePage, setTool, useBrowser } from './page.mjs'
import { openPhone } from './phone-page.mjs'
import { cellPixel, pointPixel } from './replay.mjs'

/* global engine, pu, UserSettings */

const browser = useBrowser()
const PENS = [['pen', 'Pen', 3], ['pendash', 'Pen dashed', 12]]

const listedInPage = () => engine.listTools().filter(({ submode }) => ['pen', 'pendash'].includes(submode))
  .map((tool) => ({ submode: tool.submode, name: window.toolGuide.placeTool(tool).plainName, styles: tool.styles.map((s) => s.style), picture: window.toolPictures?.toolPicture(tool).innerHTML }))

// The solver's lines and symbols, each at its cells and points in cells from the first cell.
const marksInPage = () => {
  const origin = pu.point[pu.centerlist[0]]
  const nameOf = (num) => [pu.point[num].x - origin.x, pu.point[num].y - origin.y].map((px) => Math.round(px / pu.size * 2) / 2).join()
  const layer = pu[pu.mode.qa]
  return Object.fromEntries(['line', 'symbol'].map((feature) => [feature, Object.fromEntries(Object.entries(layer[feature])
    .map(([key, value]) => [key.split(',').map(nameOf).join(' '), value]))]))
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
    const corner = await pointPixel(page, await page.evaluate(() => pu.point[pu.centerlist[0]].surround[0]))
    await mouse(page, [{ x: first.x - (second.x - first.x), y: first.y }])
    assert.deepEqual(await page.evaluate(marksInPage), { line: {}, symbol: {} }, `${name}, outside the frame`)
    await mouse(page, [first, second, below])
    await mouse(page, [edge])
    await mouse(page, [corner])
    assert.deepEqual(await page.evaluate(marksInPage), {
      line: { '0,0 1,0': style, '1,0 1,1': style, '0.5,0': 98 },
      symbol: { '-0.5,-0.5': [4, 'ox_E', 2] }
    }, name)
    await mouse(page, [corner], 'right')
    await mouse(page, [edge], 'right')
    await mouse(page, [second], 'right')
    assert.deepEqual(await page.evaluate(marksInPage), { line: {}, symbol: {} }, `${name}, after the right button`)
  }
}

describe('the pen tools', () => {
  it('are on the solve page under their own names, drawing and erasing under a mouse', async (t) => {
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    t.after(() => opened.context.close())
    const { page } = opened
    const listed = await page.evaluate(listedInPage)
    assert.deepEqual(listed.map(({ submode, name }) => [submode, name]), PENS.map(([submode, name]) => [submode, name]))
    assert.deepEqual(listed.map(({ styles }) => styles.at(0)), [3, 12])
    const search = page.getByRole('region', { name: 'Mode' }).getByRole('combobox', { name: 'Tool' })
    for (const [, name] of PENS) {
      await search.click()
      await search.fill(name)
      await search.press('Enter')
      assert.equal(await page.evaluate(() => window.toolGuide.placeTool(engine.listTools().find((tool) => tool.submode === engine.getTool().submode && tool.mode === 'combi')).plainName), name)
    }
    await drawsAndErases(page)
  })

  it('are on the Setter page, drawing on the problem', async (t) => {
    const opened = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    t.after(() => opened.context.close())
    await opened.page.evaluate(() => window.engine.ready)
    await drawsAndErases(opened.page)
  })

  it('have pictures and Keypad marks on the phone page', async (t) => {
    const page = await openPhone(t, browser(), await newBoardSolveLink(browser()))
    const listed = await page.evaluate(listedInPage)
    assert.deepEqual(listed.map(({ picture }) => picture.startsWith('<svg')), [true, true])
    for (const [submode] of PENS) {
      await setTool(page, { mode: 'combi', submode })
      const marks = await page.evaluate(() => engine.listMarks(engine.getTool()).map(({ mark, picture }) => [mark, Boolean(picture)]))
      assert.deepEqual(marks, [['circle', true], ['cross', true], ['dot', true], ['combo', false]], submode)
    }
  })

  it('are not offered on a hex grid', async (t) => {
    const hex = await openSolvePage(browser(), await linkFromNewBoard(browser(), () => {
      UserSettings.gridtype = 'hex'
      create_newboard('hex', { ...newgrid_form(), size1: 3, size2: 3 })
      const url = pu.maketext_solve()
      return url.slice(url.indexOf('#'))
    }))
    t.after(() => hex.context.close())
    assert.equal(await hex.page.evaluate(() => pu.gridtype), 'hex')
    assert.deepEqual(await hex.page.evaluate(listedInPage), [])
  })
})
