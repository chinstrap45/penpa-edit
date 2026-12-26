// The solve page through the mouse: one press, drag and release is one undo step and one redo step, for every tool that draws
// by dragging (#1067).
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { newBoardSolveLink, openSolvePage, setTool, useBrowser } from './page.mjs'
import { cellPixel, pointPixel } from './replay.mjs'

/* global pu, engine */

const browser = useBrowser()

const FIRST = [7, 8, 9]
const SECOND = [19, 20, 21]

const TOOLS = [
  { name: 'Surface', mode: 'surface' },
  { name: 'Line', mode: 'line', submode: '1' },
  { name: 'Diagonal line', mode: 'line', submode: '2' },
  { name: 'Edge line', mode: 'lineE', submode: '1', along: 'corner' },
  { name: 'Wall', mode: 'wall', along: 'edge' },
  { name: 'Star', mode: 'combi', submode: 'star' },
  { name: 'Mines', mode: 'combi', submode: 'mines' },
  { name: 'Black and white', mode: 'combi', submode: 'blwh' },
  { name: 'Black and dot', mode: 'combi', submode: 'blpo' },
  { name: 'Loop and cross', mode: 'combi', submode: 'linex' },
  { name: 'Loop and marks', mode: 'combi', submode: 'lineox' },
  { name: 'Line and arrows', mode: 'combi', submode: 'linedir' }
]

const board = (page) => page.evaluate(() => JSON.stringify(['surface', 'line', 'lineE', 'wall', 'symbol'].map((layer) => pu.pu_a[layer])))

// The point a drag goes through in cell `index`: its centre, its first corner, or its top edge, which Wall draws along.
const pointInPage = ({ index, along }) => {
  const cell = pu.centerlist[index]
  return along === 'corner' ? pu.point[cell].surround[0] : pu.point[cell].neighbor.find((edge) => pu.point[edge].type === 3)
}

async function drag (page, cells, along) {
  const pixels = []
  for (const cell of cells) {
    pixels.push(along ? await pointPixel(page, await page.evaluate(pointInPage, { index: cell, along })) : await cellPixel(page, cell))
  }
  await page.mouse.move(pixels[0].x, pixels[0].y)
  await page.mouse.down()
  for (const { x, y } of pixels.slice(1)) await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
}

describe('one undo takes back a whole drag', () => {
  let page, context
  before(async () => {
    ({ page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser())))
  })
  after(() => context.close())

  for (const { name, mode, submode, along } of TOOLS) {
    it(`with ${name}: two drags take two undos, and two redos bring them back`, async () => {
      await setTool(page, submode ? { mode, submode } : { mode })
      const empty = await board(page)
      await drag(page, FIRST, along)
      const one = await board(page)
      await drag(page, SECOND, along)
      const two = await board(page)
      assert.notEqual(one, empty)
      assert.notEqual(two, one)
      const step = async (call) => {
        assert.equal(await page.evaluate((c) => engine[c](), call), true)
        return board(page)
      }
      assert.equal(await step('undo'), one)
      assert.equal(await step('undo'), empty)
      assert.equal(await step('redo'), one)
      assert.equal(await step('redo'), two)
      await step('undo')
      await step('undo')
    })
  }
})
