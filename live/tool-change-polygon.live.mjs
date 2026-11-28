// A polygon left unfinished does not break the next tool change (#492): its click keeps `drawing` on until a closing click,
// and the Wall tool read that flag with no point behind `last`. Every route (pin key, Tab, Mode card, Recent) ends in
// `engine.setTool`, so the tests call it; the pin key's own path is the fuzz replay in the ticket.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newBoardSolveLink, openSolvePage, setTool, useBrowser } from './page.mjs'
import { pointPixel } from './replay.mjs'

const browser = useBrowser()

const polygons = (page) => page.evaluate(() => pu.pu_a.polygon.map((p) => [...p]))
const drawing = (page) => page.evaluate(() => pu.drawing)

// A polygon with two clicked corners and the pointer resting on a third, which Penpa+ keeps as the last vertex.
async function openPolygon (page) {
  await setTool(page, { mode: 'special', submode: 'polygon' })
  const corners = await page.evaluate(() => pu.point.flatMap((p, i) => (p.type === 1 && p.use === 1 ? [i] : [])).slice(20, 23))
  for (const corner of corners.slice(0, 2)) {
    const at = await pointPixel(page, corner)
    await page.mouse.click(at.x, at.y)
  }
  const hover = await pointPixel(page, corners[2])
  await page.mouse.move(hover.x, hover.y)
  assert.equal(await drawing(page), true, 'the polygon is open')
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
      assert.equal(await drawing(page), false)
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
      assert.equal(await drawing(page), false)
    } finally {
      await context.close()
    }
  })

  it('keeps it open when the tool stays the same', async () => {
    const { page, context } = await open()
    try {
      const corners = await openPolygon(page)
      await setTool(page, { mode: 'special', submode: 'polygon' })
      assert.equal(await drawing(page), true)
      assert.deepEqual(await polygons(page), [corners])
    } finally {
      await context.close()
    }
  })
})
