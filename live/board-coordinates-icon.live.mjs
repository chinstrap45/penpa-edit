// The Board coordinates button's icon (#752): a 2x2 grid with 1 2 above it and 1 2 beside it, read from the pixels the top bar draws.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { openSolvePage, useBrowser, DESK_SIZE } from './page.mjs'
import { boardLinkOf, screenshotPixels } from './board-coordinates.mjs'

const browser = useBrowser()

const SCALE = 3
// A pixel is a part's ink where the part moves it at least half as far from the bare button as the part's strongest pixel.
const INK = 0.5

it('the icon\'s four digits and grid are each at least 1px apart and none touches the icon\'s edge', async (t) => {
  const { page, context } = await openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true, contextOptions: { ...DESK_SIZE, deviceScaleFactor: SCALE } })
  t.after(() => context.close())
  const svg = page.locator('.ui-coordinates-toggle svg')
  const box = await svg.boundingBox()
  const side = box.width * SCALE
  const digits = await svg.locator('text').allTextContents()
  assert.deepEqual(digits, ['1', '2', '1', '2'])

  // Draws only the shapes of `part` (the grid, or one digit by its index) and reads the icon's pixels.
  const draw = async (part) => {
    await svg.evaluate((node, shown) => {
      const texts = [...node.querySelectorAll('text')]
      for (const shape of node.querySelectorAll('rect, path, text')) {
        const own = shape.localName === 'text' ? texts.indexOf(shape) : 'grid'
        shape.style.visibility = own === shown ? '' : 'hidden'
      }
    }, part)
    return screenshotPixels(page, box)
  }
  const bare = await draw(null)
  assert.equal(bare.length, side * side)
  const inkOf = async (part) => {
    const moved = (await draw(part)).map((pixel, i) => Math.max(...pixel.map((value, c) => Math.abs(value - bare[i][c]))))
    const most = Math.max(...moved)
    assert.ok(most > 0, `part ${part} draws nothing`)
    return moved.flatMap((value, i) => value >= most * INK ? [[i % side, Math.floor(i / side)]] : [])
  }
  const parts = []
  for (const [name, part] of [['grid', 'grid'], ['top 1', 0], ['top 2', 1], ['left 1', 2], ['left 2', 3]]) parts.push({ name, ink: await inkOf(part) })

  for (const { name, ink } of parts) {
    assert.deepEqual(ink.filter(([x, y]) => x === 0 || y === 0 || x === side - 1 || y === side - 1), [], `${name} touches the icon's edge`)
  }
  // The clear space between two pixels is the distance between their centres less one pixel.
  const gap = (a, b) => a.reduce((least, [x, y]) => b.reduce((m, [u, v]) => Math.min(m, Math.hypot(x - u, y - v)), least), Infinity) - 1
  for (const [i, a] of parts.entries()) {
    for (const b of parts.slice(i + 1)) {
      const px = gap(a.ink, b.ink) / SCALE
      assert.ok(px >= 1, `${a.name} and ${b.name} are ${px.toFixed(2)}px apart`)
    }
  }
})
