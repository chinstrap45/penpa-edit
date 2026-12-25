// The measured widths of solve.html's side columns: the right one as wide as the puzzle's pins need, what it gives up to
// Rules or the Board.
// Nightly tier (#973); one puzzle at one window size is in `sweeps-typical.live.mjs`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CARDS, LEFT_COLUMN_MIN_PX, overlappingCards, RIGHT_COLUMN_MEASURED_MIN_PX, sameBox, TEXT_SCALE_MAX } from './desk-layout.mjs'
import { cellSize, resetLayoutInSettings, useBrowser, waitForDesk } from './page.mjs'
import { cutPins, pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'
import { CELL_FLOORS, HUGE, itFitsSideColumns, LAPTOP, openGallery, readDesk, SIDE_SIZES, TYPICAL_SIDE } from './sweep-cases.mjs'

const browser = useBrowser()

const open = (id, viewport) => openGallery(browser(), id, viewport)

// The Rules card's width beside the unfitted right column, which it now beats by RULES_GAIN_PX at least.
const LONG_RULES_UNFITTED = [[SIDE_SIZES[1], 264], [SIDE_SIZES[2], 261]]
const RULES_GAIN_PX = 40
// Over a Pinned label of one line at text scale 1, its padding included, and under one of two.
const ONE_LINE_LABEL_PX = 26
// "Edge arrows, green": two chips of it need more than the least column at 2560x1440, and less than the widest.
const LONGER_NAMED_PIN = { mode: 'symbol', submode: 'arrow_fouredge_E', style: null }
// "Arrow, graphic, in a circle": two columns of it are wider than a 1280px desk has beside the grid.
const LONGEST_NAMED_PIN = { mode: 'symbol', submode: 'arrow_GP_C', style: null }

describe('the measured side columns on the gallery puzzles', () => {
  for (const [id, cells] of Object.entries(CELL_FLOORS)) {
    for (const [i, size] of SIDE_SIZES.entries()) {
      // The typical file's case.
      if (id === TYPICAL_SIDE.id && size === TYPICAL_SIDE.size) continue
      itFitsSideColumns(browser, id, size, cells[i])
    }
  }
})

describe('the right column of a desk with no saved layout', () => {
  for (const [size, before] of LONG_RULES_UNFITTED) {
    it(`gives Rules what it gives up, on long rules at ${size.width}x${size.height}`, async () => {
      const { context, page } = await open('long-rules', size)
      try {
        const { cards } = await readDesk(page)
        assert.ok(cards.Rules.w >= before + RULES_GAIN_PX, `Rules is ${cards.Rules.w}px, was ${before}px`)
      } finally {
        await context.close()
      }
    })
  }

  it('is its least width with nothing pinned, and the Board takes the rest', async () => {
    const { context, page } = await open('no-rules', LAPTOP)
    try {
      await page.evaluate(() => window.pinList.list.replace([]))
      await resetLayoutInSettings(page)
      const { desk, cards } = await readDesk(page)
      assert.equal(cards.Pinned.w, RIGHT_COLUMN_MEASURED_MIN_PX)
      assert.ok(cards.Board.w > desk.w - 700, `the Board is ${cards.Board.w}px of ${desk.w}px`)
    } finally {
      await context.close()
    }
  })

  it('grows its least width with the text, so no swatch of Mode is cut with nothing pinned', async () => {
    const { context, page } = await open('no-rules', HUGE)
    try {
      await page.evaluate(() => window.pinList.list.replace([]))
      await resetLayoutInSettings(page)
      assert.equal((await readDesk(page)).cards.Pinned.w, RIGHT_COLUMN_MEASURED_MIN_PX * TEXT_SCALE_MAX)
      const cut = await page.evaluate(() => {
        const card = document.querySelector('section[aria-label="Mode"]').getBoundingClientRect()
        return [...document.querySelectorAll('section[aria-label="Mode"] .ui-stylebtn')]
          .filter((button) => button.getBoundingClientRect().right > card.right).map((button) => button.textContent)
      })
      assert.deepEqual(cut, [])
    } finally {
      await context.close()
    }
  })

  it('keeps its width when a longer name is pinned, and takes it on Reset layout', async () => {
    const { context, page } = await open('slitherlink', HUGE)
    try {
      const before = (await readDesk(page)).cards
      const pins = await pinChips(page).count()
      await page.evaluate((tool) => window.pinList.list.replace([...window.pinList.list.snapshot(), tool]), LONGER_NAMED_PIN)
      await settleTo(() => pinChips(page).count(), pins + 1)
      assert.equal((await readDesk(page)).cards.Pinned.w, before.Pinned.w, 'pinning moves no column')
      await resetLayoutInSettings(page)
      const after = (await readDesk(page)).cards
      // The names need less room now that the minus takes none (Chris, 2026-12-06, #716), so the column may keep its width.
      assert.ok(after.Pinned.w >= before.Pinned.w, `Pinned is ${after.Pinned.w}px, was ${before.Pinned.w}px`)
      assert.deepEqual(await cutPins(page), [], 'the fit shows the new name whole')
    } finally {
      await context.close()
    }
  })

  it('leaves the grid its size where a pin needs more than the desk has, and wraps the name', async () => {
    const { context, page } = await open('sudoku-9x9', SIDE_SIZES[0])
    try {
      await page.evaluate((tool) => window.pinList.list.replace([tool]), LONGEST_NAMED_PIN)
      await settleTo(() => pinChips(page).count(), 1)
      await resetLayoutInSettings(page)
      const desk = await readDesk(page)
      assert.deepEqual(overlappingCards(desk.cards), [])
      const cell = await cellSize(page)
      assert.ok(cell >= CELL_FLOORS['sudoku-9x9'][0], `the cell is ${cell}px`)
      assert.ok(desk.cards.Mouse.w >= LEFT_COLUMN_MIN_PX, `Mouse is ${desk.cards.Mouse.w}px`)
      assert.deepEqual(await cutPins(page), [], 'the name that does not fit its line is whole')
      const label = await pinChips(page).first().locator('.ui-chip-label').evaluate((node) => node.offsetHeight)
      assert.ok(label > ONE_LINE_LABEL_PX, `its label is ${label}px tall, so the name wrapped`)
    } finally {
      await context.close()
    }
  })

  it('is its least width with Pinned closed too', async () => {
    const { context, page } = await open('sudoku-9x9', LAPTOP)
    try {
      await page.getByRole('region', { name: 'Pinned' }).getByRole('button', { name: 'Close the Pinned card' }).click()
      const { cards } = await readDesk(page)
      assert.equal(cards.Mode.w, RIGHT_COLUMN_MEASURED_MIN_PX)
    } finally {
      await context.close()
    }
  })

  it('gives the same boxes when the same puzzle is opened twice', async () => {
    const { context, page } = await open('long-rules', HUGE)
    try {
      const first = (await readDesk(page)).cards
      await page.reload()
      await waitForDesk(page)
      const second = (await readDesk(page)).cards
      for (const name of CARDS.filter((card) => first[card])) {
        assert.ok(sameBox(first[name], second[name]), `${name}: ${JSON.stringify(first[name])} then ${JSON.stringify(second[name])}`)
      }
    } finally {
      await context.close()
    }
  })
})
