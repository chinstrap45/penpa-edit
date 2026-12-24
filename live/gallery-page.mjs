// What the review page's checks share: opening it, the frame it loads, and the board an entry opens. Not a check itself, so
// `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { openPenpa, openSolvePage } from './page.mjs'

const GALLERY_URL = new URL('../docs/gallery.html', import.meta.url).href

export const IDS = ['sudoku-9x9', 'sudoku-6x6', 'killer', 'starbattle', 'slitherlink', 'or-shading', 'long-rules', 'outside-clues', 'rectangle', 'hex', 'triangle', 'no-rules', 'large']
// Longer than a board takes to draw on a loaded box.
const BOARD_MS = 15000
const WINDOW = { viewport: { width: 1600, height: 900 } }

export const openReview = (browser, query = '') => openPenpa(browser, query, {
  url: GALLERY_URL,
  contextOptions: WINDOW,
  ready: () => document.querySelectorAll('#puzzle-list [data-id]').length > 0
})

export async function boardFrame (page, id) {
  const frame = await (await page.locator('#stage iframe').elementHandle()).contentFrame()
  try {
    await page.frameLocator('#stage iframe').getByRole('region', { name: 'Board' }).waitFor({ timeout: BOARD_MS })
    await frame.evaluate(() => engine.ready)
  } catch (e) {
    throw new Error(`${id}: its board did not load: ${e.message}`, { cause: e })
  }
  return frame
}

export const puzzleOf = (frame) => frame.evaluate(() => ({ nx: pu.nx, ny: pu.ny, setter: JSON.stringify(pu.pu_q) }))

// The puzzle `entry`'s link opens on `solve.html` by itself, outside the review page, so a puzzle of the same grid type
// opened in its place does not pass.
async function directPuzzle (browser, entry) {
  const { context, page } = await openSolvePage(browser, entry.link)
  try {
    return await puzzleOf(page)
  } finally {
    await context.close()
  }
}

export const selectedId = (page) => page.locator('#puzzle-list [aria-current="true"]').getAttribute('data-id')
export async function assertOpensEntry (browser, page, entry) {
  assert.equal(await selectedId(page), entry.id)
  const frame = await boardFrame(page, entry.id)
  assert.equal(await frame.evaluate(() => pu.gridtype), entry.gridtype, `${entry.id} loads a ${entry.gridtype} board`)
  assert.deepEqual(await puzzleOf(frame), await directPuzzle(browser, entry), `${entry.id} loads its own board`)
}
