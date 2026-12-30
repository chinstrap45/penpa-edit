// The solve page through the mouse: one press, drag and release is one undo step and one redo step, for every tool that draws
// by dragging (#1067).
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { openSolvePage, setTool, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'
import { newBoardSolveLink } from './boards.mjs'

/* global engine */

const browser = useBrowser()

const FIRST = [7, 8, 9]
const SECOND = [19, 20, 21]

const TOOLS = [
  { name: 'Surface', mode: 'surface' },
  { name: 'Line', mode: 'line', submode: '1' },
  { name: 'Diagonal line', mode: 'line', submode: '2' },
  { name: 'Edge line', mode: 'lineE', submode: '1', along: 'corner' },
  { name: 'Wall', mode: 'wall', along: 'edge' },
  // A left drag of Star, Mines and Double mines places one mark, so only the right button makes a drag of several edits.
  { name: 'Star', mode: 'combi', submode: 'star', button: 'right' },
  { name: 'Mines', mode: 'combi', submode: 'mines', button: 'right' },
  { name: 'Black and white', mode: 'combi', submode: 'blwh' },
  { name: 'Black and dot', mode: 'combi', submode: 'blpo' },
  { name: 'Loop and cross', mode: 'combi', submode: 'linex' },
  { name: 'Loop and marks', mode: 'combi', submode: 'lineox' },
  { name: 'Line and arrows', mode: 'combi', submode: 'linedir' },
  { name: 'Line Middle', mode: 'line', submode: '5' },
  { name: 'Free line', mode: 'line', submode: '3' },
  { name: 'Free edge line', mode: 'lineE', submode: '3', along: 'corner' },
  { name: 'Cage', mode: 'cage', submode: '1' },
  { name: 'Thermometer', mode: 'special', submode: 'thermo' },
  { name: 'Arrow', mode: 'special', submode: 'arrows' },
  { name: 'Edge and cross', mode: 'combi', submode: 'edgex', along: 'corner' },
  { name: 'Edge and marks', mode: 'combi', submode: 'edgexoi', along: 'corner' },
  { name: 'Tents', mode: 'combi', submode: 'tents' },
  { name: 'Hashi', mode: 'combi', submode: 'hashi' },
  { name: 'Yajilin', mode: 'combi', submode: 'yajilin' },
  { name: 'Akari', mode: 'combi', submode: 'akari' },
  { name: 'Magnets', mode: 'combi', submode: 'magnets' },
  { name: 'Battleship', mode: 'combi', submode: 'battleship' },
  { name: 'Double mines', mode: 'combi', submode: 'doublemines', button: 'right' }
]

const LAYERS = ['surface', 'line', 'lineE', 'wall', 'symbol', 'number', 'cage', 'freeline', 'freelineE', 'thermo', 'arrows']
const board = async (page) => {
  const { pu_a: answer } = await page.evaluate(readEngineState)
  return JSON.stringify(LAYERS.map((layer) => answer[layer]))
}

// Where a drag goes through a cell, in cells from its centre: Edge line draws along corners and Wall across left edges.
const OFFSET = { corner: { x: -0.5, y: -0.5 }, edge: { x: -0.5, y: 0 } }

async function drag (page, cells, along, button = 'left') {
  const centres = []
  for (const cell of cells) centres.push(await cellPixel(page, cell))
  const pitch = centres[1].x - centres[0].x
  const { x: dx, y: dy } = OFFSET[along] ?? { x: 0, y: 0 }
  const pixels = centres.map(({ x, y }) => ({ x: x + dx * pitch, y: y + dy * pitch }))
  await page.mouse.move(pixels[0].x, pixels[0].y)
  await page.mouse.down({ button })
  for (const { x, y } of pixels.slice(1)) await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up({ button })
}

describe('one undo takes back a whole drag', () => {
  let page, context
  before(async () => {
    ({ page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser())))
  })
  after(() => context.close())

  for (const { name, mode, submode, along, button } of TOOLS) {
    it(`with ${name}: two drags take two undos, and two redos bring them back`, async () => {
      await setTool(page, submode ? { mode, submode } : { mode })
      const empty = await board(page)
      await drag(page, FIRST, along, button)
      const one = await board(page)
      await drag(page, SECOND, along, button)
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

// The pixels of cells' centres, or of their top left corners.
const places = async (page, cells, corner = false) => {
  const pitch = (await cellPixel(page, 1)).x - (await cellPixel(page, 0)).x
  const found = []
  for (const cell of cells) {
    const { x, y } = await cellPixel(page, cell)
    found.push(corner ? { x: x - pitch / 2, y: y - pitch / 2 } : { x, y })
  }
  return found
}
// A mouse drag that Ctrl+Z interrupts after its second place, and that goes on to the rest.
async function interruptedDrag (page, pixels) {
  const [first, second, ...rest] = pixels
  await page.mouse.move(first.x, first.y)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y, { steps: 4 })
  await page.keyboard.press('Control+z')
  for (const { x, y } of rest) await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
}
async function dragPixels (page, pixels) {
  await page.mouse.move(pixels[0].x, pixels[0].y)
  await page.mouse.down()
  for (const { x, y } of pixels.slice(1)) await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
}

describe('an undo in the middle of a mouse drag ends it', () => {
  const open = async (t) => {
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    t.after(() => opened.context.close())
    return opened
  }
  const answer = async (page) => (await page.evaluate(readEngineState)).pu_a

  for (const [name, tool] of [['Line', { mode: 'line', submode: '1' }], ['Loop and cross', { mode: 'combi', submode: 'linex' }]]) {
    it(`an undo in the middle of a ${name} drag ends it, and the next drag draws`, async (t) => {
      const { page } = await open(t)
      await setTool(page, tool)
      await interruptedDrag(page, await places(page, [7, 8, 9, 10]))
      assert.deepEqual((await answer(page)).line, {})
      await dragPixels(page, await places(page, [19, 20]))
      assert.equal(Object.keys((await answer(page)).line).length, 1)
    })
  }

  it('an undo in the middle of a pen\'s edge drag leaves the next drag drawing from cell to cell', async (t) => {
    const { page } = await open(t)
    await setTool(page, { mode: 'combi', submode: 'pen' })
    await interruptedDrag(page, await places(page, [7, 8, 9], true))
    assert.deepEqual((await answer(page)).lineE, {})
    await dragPixels(page, await places(page, [19, 20, 21]))
    assert.equal(Object.keys((await answer(page)).line).length, 2)
  })
})
