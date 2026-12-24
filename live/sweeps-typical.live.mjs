// The one case of each viewport, gallery and contrast sweep a PR runs (#973). The sweeps across window sizes, gallery
// puzzles and dialogs are in the nightly tier's files (`live/run-live.mjs`): `side-columns`, `desk-window-sizes`,
// `laptop-desk`, `gallery` and `axe-contrast`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it } from 'node:test'
import { contrastViolations, openIn } from './contrast.mjs'
import { assertOpensEntry, IDS, openReview } from './gallery-page.mjs'
import { GALLERY_FILE, galleryEntries, listedPuzzles, renderGalleryFile } from './gallery-puzzles.mjs'
import { LONG_RULES_PUZZLE, openSolvePage, useBrowser } from './page.mjs'
import { CELL_FLOORS, itFitsSideColumns, itKeepsControlsClearOfHeading, itShowsWholeBoard, linkFor, SIDE_SIZES, TYPICAL_LAPTOP, TYPICAL_SIDE, TYPICAL_WINDOW } from './sweep-cases.mjs'

const browser = useBrowser()

describe('a typical window', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const open = async (puzzle, viewport) => {
    opened = await openSolvePage(browser(), await linkFor(browser(), puzzle), { contextOptions: { viewport } })
    return opened.page
  }

  itFitsSideColumns(browser, TYPICAL_SIDE.id, TYPICAL_SIDE.size, CELL_FLOORS[TYPICAL_SIDE.id][SIDE_SIZES.indexOf(TYPICAL_SIDE.size)])
  itShowsWholeBoard((viewport) => open(LONG_RULES_PUZZLE, viewport), TYPICAL_WINDOW)
  itKeepsControlsClearOfHeading(open, TYPICAL_LAPTOP)
})

describe('the review page', () => {
  it('lists the puzzles the ticket names, from a file the generator writes', async () => {
    assert.deepEqual(listedPuzzles().map((p) => p.id), IDS)
    assert.equal(readFileSync(GALLERY_FILE, 'utf8'), renderGalleryFile(await galleryEntries(browser())), 'run `node live/generate-gallery.mjs`')
  })

  it('loads the first puzzle\'s own board', async () => {
    const { page } = await openReview(browser())
    await assertOpensEntry(browser(), page, listedPuzzles().find((entry) => entry.id === IDS[0]))
  })
})

for (const theme of ['light', 'dark']) {
  describe(`WCAG AA contrast, ${theme} theme`, () => {
    it('holds with a puzzle loaded', async (t) => {
      const { context, page } = await openIn(browser(), theme)
      t.after(() => context.close())
      assert.deepEqual(await contrastViolations(page), [])
    })
  })
}
