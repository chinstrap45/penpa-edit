// A polygon left unfinished does not break the next tool change, nor the board after a Restart: its click keeps `drawing` on until a closing click,
// and the Wall tool read that flag with no point behind `last`. Every route (pin key, Tab, Mode card, Recent) ends in
// `engine.setTool`, so the tests call it; the pin key's own path is the fuzz replay in the ticket.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newBoardSolveLink, openSolvePage, setTool, useBrowser } from './page.mjs'
import { pointPixel } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const polygons = (page) => page.evaluate(() => readEngineState().pu_a.polygon.map((p) => [...p]))

// Corner points of the new board (type 1, in use), two in a row and one beside them.
const CORNERS = [111, 112, 124]

// Whether a polygon is still open: one more click on a new corner extends it, and starts a polygon of its own when none is.
async function isOpen (page) {
  const before = (await polygons(page)).length
  const at = await pointPixel(page, 125)
  await page.mouse.click(at.x, at.y)
  return (await polygons(page)).length === before
}

async function openPolygon (page) {
  await setTool(page, { mode: 'special', submode: 'polygon' })
  const corners = CORNERS
  for (const corner of corners.slice(0, 2)) {
    const at = await pointPixel(page, corner)
    await page.mouse.click(at.x, at.y)
  }
  const hover = await pointPixel(page, corners[2])
  await page.mouse.move(hover.x, hover.y)
  assert.deepEqual(await polygons(page), [corners], 'its last vertex follows the pointer')
  return corners
}

describe('switching tools in the middle of a polygon', () => {
  const open = async () => openSolvePage(browser(), await newBoardSolveLink(browser()))

  it('ends the polygon without the vertex that followed the pointer, and the Wall tool opens', async () => {
    const { page, context } = await open()
    try {
      const corners = await openPolygon(page)
      await setTool(page, { mode: 'wall', submode: null })
      assert.equal(await page.evaluate(() => engine.getTool().mode), 'wall')
      assert.deepEqual(await polygons(page), [corners.slice(0, 2)])
    } finally {
      await context.close()
    }
  })

  it('ends it when only the sub-mode changes', async () => {
    const { page, context } = await open()
    try {
      await openPolygon(page)
      await setTool(page, { mode: 'special', submode: 'thermo' })
      await setTool(page, { mode: 'special', submode: 'polygon' })
      assert.equal(await isOpen(page), false, 'a click now starts a polygon of its own')
    } finally {
      await context.close()
    }
  })

  it('keeps it open when the tool stays the same', async () => {
    const { page, context } = await open()
    try {
      const corners = await openPolygon(page)
      await setTool(page, { mode: 'special', submode: 'polygon' })
      assert.deepEqual(await polygons(page), [corners])
      assert.equal(await isOpen(page), true, 'a click now extends it')
    } finally {
      await context.close()
    }
  })
})

describe('Restart in the middle of a polygon', () => {
  it('ends it, so the next click starts one', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    try {
      await openPolygon(page)
      // From the keyboard: a mouse that leaves the board for the button ends the polygon itself.
      await page.getByRole('button', { name: 'Restart', exact: true }).press('Enter')
      await page.getByRole('button', { name: 'Restart puzzle' }).press('Enter')
      await settleTo(() => polygons(page), [])
      await page.getByRole('dialog', { name: 'Restart the puzzle?' }).waitFor({ state: 'hidden' })
      const [first, second] = [await pointPixel(page, CORNERS[0]), await pointPixel(page, CORNERS[1])]
      await page.mouse.click(first.x, first.y)
      await page.mouse.click(second.x, second.y)
      assert.deepEqual(await polygons(page), [[CORNERS[0], CORNERS[1], CORNERS[1]]])
    } finally {
      await context.close()
    }
  })
})
