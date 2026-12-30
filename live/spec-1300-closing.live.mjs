// The closing check of the clean-up spec: its user stories on the real pages.
// A green run says nothing about tablets, a real phone, a phone's screen on any page but the phone page's, or what `TESTING.md`'s links
// exercise that no test opens; a finger taken back in a pen's edge drag is checked in Node alone (test/engine-end-gesture.test.mjs).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newBoardSolveLink } from './boards.mjs'
import { readEngineState } from './canonical-state.mjs'
import { openSolvePage, setTool, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()
const answer = async (page) => (await page.evaluate(readEngineState)).pu_a
const open = async (t) => {
  const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
  t.after(() => opened.context.close())
  return opened
}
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
async function drag (page, pixels) {
  await page.mouse.move(pixels[0].x, pixels[0].y)
  await page.mouse.down()
  for (const { x, y } of pixels.slice(1)) await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
}

describe('the clean-up spec, on the real pages', () => {
  for (const [name, tool] of [['Line', { mode: 'line', submode: '1' }], ['Loop and cross', { mode: 'combi', submode: 'linex' }]]) {
    it(`an undo in the middle of a ${name} drag ends it, and the next drag draws`, async (t) => {
      const { page } = await open(t)
      await setTool(page, tool)
      await interruptedDrag(page, await places(page, [7, 8, 9, 10]))
      assert.deepEqual((await answer(page)).line, {})
      await drag(page, await places(page, [19, 20]))
      assert.equal(Object.keys((await answer(page)).line).length, 1)
    })
  }

  it('an undo in the middle of a pen\'s edge drag leaves the next drag drawing from cell to cell', async (t) => {
    const { page } = await open(t)
    await setTool(page, { mode: 'combi', submode: 'pen' })
    await interruptedDrag(page, await places(page, [7, 8, 9], true))
    assert.deepEqual((await answer(page)).lineE, {})
    await drag(page, await places(page, [19, 20, 21]))
    assert.equal(Object.keys((await answer(page)).line).length, 2)
  })

  it('a paused solve page takes no key but F4', async (t) => {
    const { page } = await open(t)
    const held = () => page.evaluate(() => {
      const { historyLength, canRedo, tool } = engine.getState()
      return { board: window.readEngineState(), historyLength, canRedo, tool }
    })
    const covered = () => page.evaluate(() => engine.getTimer().covered)
    await setTool(page, { mode: 'surface' })
    await drag(page, await places(page, [7, 8]))
    await page.keyboard.press('Control+z')
    await settleTo(async () => (await held()).canRedo, true)
    await page.keyboard.press('F4')
    await settleTo(covered, true)
    const before = await held()
    for (const pressed of ['7', 'ArrowRight', 'Delete', 'Backspace', 'Control+z', 'Control+y', 'z', 'Tab', ' ']) {
      await page.evaluate(() => document.activeElement.blur())
      await page.keyboard.press(pressed)
      assert.deepEqual(await held(), before, `'${pressed}' on the paused board`)
    }
    await page.keyboard.press('F4')
    await settleTo(covered, false, 'F4 resumes')
    await page.keyboard.press('Control+y')
    await settleTo(async () => (await held()).canRedo, false, 'after F4 the board takes keys')
  })
})
