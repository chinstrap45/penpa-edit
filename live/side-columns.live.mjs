// Nightly tier (#973); one puzzle at one window size is in `sweeps-typical.live.mjs`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CARDS, columnBar, DESK_MARGIN_PX, FOLDED_COLUMN_PX, LEFT_COLUMN_MIN_PX, LEFT_COLUMN_NARROW_MIN_PX, NARROW_WINDOW_PX, overlappingCards, RIGHT_COLUMN_MIN_PX, RIGHT_COLUMN_NARROW_MIN_PX, RIGHT_COLUMN_NARROW_WANTED_PX, RIGHT_COLUMN_WANTED_PX, sameBox, SIDE_COLUMN_MAX_PX, TEXT_SCALE_MAX } from './desk-layout.mjs'
import { cellSize, openPenpa, resetLayoutInSettings, useBrowser, waitForDesk, pointerAway } from './page.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { cutPins, pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'
import { CELL_FLOORS, HUGE, itFitsSideColumns, itIgnoresTheGrid, itLeavesASquareBoard, LAPTOP, openGallery, readBoard, readDesk, SIDE_SIZES, TYPICAL_SIDE } from './sweep-cases.mjs'

const UHD = { width: 3840, height: 2160 }
const browser = useBrowser()

const open = (id, viewport) => openGallery(browser(), id, viewport)

// Windows where a square Board leaves the right column its wanted width, each with the least 9x9 cell.
const ROOMY = [[{ width: 1536, height: 730 }, 67], [{ width: 1920, height: 950 }, 89], [{ width: 2560, height: 1300 }, 123]]
const [[ROOMY_LAPTOP]] = ROOMY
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

describe('the default column widths', () => {
  for (const page of ['solve', 'setter']) itLeavesASquareBoard(browser, page, { width: 1440, height: 800 }, 73)
  itIgnoresTheGrid(browser, { width: 1920, height: 1000 })
})

describe('the right column of a desk with no saved layout', () => {
  for (const [size, leastCell] of ROOMY) {
    it(`is its wanted width, the left one has the rest up to ${SIDE_COLUMN_MAX_PX}px, and the grid is no smaller, at ${size.width}x${size.height}`, async () => {
      const { context, page } = await open('sudoku-9x9', size)
      try {
        const { desk, cards, body } = await readBoard(page)
        const scale = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-root')).getPropertyValue('--ui-text-scale')))
        assert.equal(cards.Pinned.w, Math.round(RIGHT_COLUMN_WANTED_PX * scale))
        const square = body.h + cards.Board.w - body.w
        assert.ok(Math.abs(cards.Mouse.w - Math.min(SIDE_COLUMN_MAX_PX, desk.w - 4 * DESK_MARGIN_PX - square - cards.Pinned.w)) <= 1, `the left column is ${cards.Mouse.w}px`)
        const cell = await cellSize(page)
        assert.ok(cell >= leastCell, `the cell is ${cell}px`)
      } finally {
        await context.close()
      }
    })
  }

  it('is its wanted width with nothing pinned', async () => {
    const { context, page } = await open('no-rules', ROOMY_LAPTOP)
    try {
      await page.evaluate(() => window.pinList.list.replace([]))
      await resetLayoutInSettings(page)
      assert.equal((await readDesk(page)).cards.Pinned.w, RIGHT_COLUMN_WANTED_PX)
    } finally {
      await context.close()
    }
  })

  it('grows its wanted width with the text, so no swatch of Mode is cut with nothing pinned', async () => {
    const { context, page } = await open('no-rules', UHD)
    try {
      await page.evaluate(() => window.pinList.list.replace([]))
      await resetLayoutInSettings(page)
      assert.equal((await readDesk(page)).cards.Pinned.w, Math.round(RIGHT_COLUMN_WANTED_PX * TEXT_SCALE_MAX))
      const cut = await page.evaluate(() => {
        const card = document.querySelector('section[aria-label="Mode"]').getBoundingClientRect()
        const swatches = [...document.querySelectorAll('section[aria-label="Mode"] .ui-stylebtn')]
        return { drawn: swatches.length > 0, cut: swatches.filter((button) => button.getBoundingClientRect().right > card.right).map((button) => button.textContent) }
      })
      assert.deepEqual(cut, { drawn: true, cut: [] })
    } finally {
      await context.close()
    }
  })

  it('moves no column when a longer name is pinned, and Reset layout shows the name whole', async () => {
    const { context, page } = await open('slitherlink', HUGE)
    try {
      const before = (await readDesk(page)).cards
      const pins = await pinChips(page).count()
      await page.evaluate((tool) => window.pinList.list.replace([...window.pinList.list.snapshot(), tool]), LONGER_NAMED_PIN)
      await settleTo(() => pinChips(page).count(), pins + 1)
      assert.equal((await readDesk(page)).cards.Pinned.w, before.Pinned.w, 'pinning moves no column')
      await resetLayoutInSettings(page)
      const after = (await readDesk(page)).cards
      // The names need less room now that the minus takes none (Chris, 2026-12-06), so the column may keep its width.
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

  it('is its wanted width with Pinned closed too', async () => {
    const { context, page } = await open('sudoku-9x9', ROOMY_LAPTOP)
    try {
      await page.getByRole('region', { name: 'Pinned' }).getByRole('button', { name: 'Close the Pinned card' }).click()
      const { cards } = await readDesk(page)
      assert.equal(cards.Mode.w, RIGHT_COLUMN_WANTED_PX)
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

describe('the desk at the small and large ends (#946)', () => {
  const SMALL = { width: 1024, height: 768 }
  // So low that a square Board leaves the right column its wanted width on both sides of the narrow line.
  const LOW_PX = 560
  const region = (page, name) => page.getByRole('region', { name, exact: true })
  const press = (page, name) => page.getByRole('button', { name, exact: true }).click()
  // The Board's width beside two side columns this wide.
  const boardBeside = (desk, left, right) => desk.w - 4 * DESK_MARGIN_PX - left - right

  it(`lets the side columns under ${NARROW_WINDOW_PX}px go below their wide least widths, so the Board grows`, async () => {
    const { context, page } = await open('no-rules', SMALL)
    try {
      await page.evaluate(() => window.pinList.list.replace([]))
      await resetLayoutInSettings(page)
      const { desk, cards } = await readDesk(page)
      assert.equal(cards.Pinned.w, RIGHT_COLUMN_NARROW_MIN_PX)
      const besideWideLeasts = boardBeside(desk, LEFT_COLUMN_MIN_PX, RIGHT_COLUMN_MIN_PX)
      assert.equal(cards.Board.w > besideWideLeasts, true, `the Board is ${cards.Board.w}px, ${besideWideLeasts}px beside the wide least widths`)

      await columnBar(page, 'left').focus()
      for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft')
      assert.equal((await readDesk(page)).cards.Mouse.w, LEFT_COLUMN_NARROW_MIN_PX, 'the left column goes down to its narrow least')

      await page.setViewportSize({ width: NARROW_WINDOW_PX, height: 768 })
      assert.equal((await readDesk(page)).cards.Mouse.w, LEFT_COLUMN_MIN_PX, 'and has the wide one back at the line')
    } finally {
      await context.close()
    }
  })

  it('scales the text to 2.25 at 3840x2160, the icons and the Board header\'s tool pill with it', async () => {
    const sizes = async (viewport) => {
      const { context, page } = await open('no-rules', viewport)
      try {
        await page.evaluate(() => window.pinList.list.replace([]))
        await resetLayoutInSettings(page)
        const { desk, cards } = await readDesk(page)
        const parts = await page.evaluate(() => {
          const height = (selector) => document.querySelector(selector).getBoundingClientRect().height
          return { toolMark: height('.ui-tool-mark > *'), barIcon: height('.ui-corner .ui-icon-button svg'), foldIcon: height('.ui-head .ui-fold svg'), headButton: height('.ui-card-board .ui-try'), pill: height('.ui-tool-name') }
        })
        return { desk, cards, parts }
      } finally {
        await context.close()
      }
    }
    const [at1, big] = [await sizes(LAPTOP), await sizes(UHD)]
    for (const [name, size] of Object.entries(at1.parts)) {
      assert.equal(Math.abs(big.parts[name] - size * TEXT_SCALE_MAX) <= 1, true, `${name} is ${big.parts[name]}px, ${size}px at 1366x768`)
    }
    const right = Math.round(RIGHT_COLUMN_WANTED_PX * TEXT_SCALE_MAX)
    assert.equal(big.cards.Pinned.w, right)
    // Before #946 the text scale stopped at 1.5, which left the Board this much.
    const before = boardBeside(big.desk, big.cards.Mouse.w, RIGHT_COLUMN_WANTED_PX * 1.5)
    assert.equal(big.cards.Board.w < before, true, `the Board is ${big.cards.Board.w}px, and was ${before}px`)
    assert.equal(Math.abs(big.cards.Board.w - boardBeside(big.desk, big.cards.Mouse.w, right)) <= 1, true, `the Board is ${big.cards.Board.w}px`)
  })

  it('measures the columns again when the window crosses the narrow line', async () => {
    const { context, page } = await open('no-rules', { width: 1240, height: LOW_PX })
    try {
      await page.evaluate(() => window.pinList.list.replace([]))
      await resetLayoutInSettings(page)
      for (const [width, right] of [[1150, RIGHT_COLUMN_NARROW_WANTED_PX], [1240, RIGHT_COLUMN_WANTED_PX]]) {
        await page.setViewportSize({ width, height: LOW_PX })
        await settleTo(async () => (await readDesk(page)).cards.Pinned.w, right, `the right column at ${width}px`)
      }
    } finally {
      await context.close()
    }
  })

  it('keeps a folded column\'s width while the other column\'s bar moves', async () => {
    const { context, page } = await open('long-rules', LAPTOP)
    try {
      const before = (await readDesk(page)).cards
      for (const card of ['Pinned', 'Mode', 'Recent']) {
        const fold = page.getByRole('button', { name: `Fold the ${card} card`, exact: true })
        if (await fold.isVisible()) await fold.click()
      }
      await columnBar(page, 'left').focus()
      await page.keyboard.press('ArrowRight')
      await press(page, 'Unfold the Pinned card')
      assert.equal((await readDesk(page)).cards.Pinned.w, before.Pinned.w)
    } finally {
      await context.close()
    }
  })

  it('holds every title bar of a folded column on the Setter page', async () => {
    const { context, page } = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 6 }), { edit: true, contextOptions: { viewport: LAPTOP } })
    try {
      await waitForDesk(page)
      await press(page, 'Fold the Mouse card')
      await press(page, 'Fold the Answer check card')
      await readDesk(page)
      const out = await page.locator('.ui-column-left .ui-head wa-button:visible').evaluateAll((buttons) => buttons
        .filter((button) => button.getBoundingClientRect().right > button.closest('.ui-card').getBoundingClientRect().right)
        .map((button) => button.textContent))
      assert.deepEqual(out, [])
    } finally {
      await context.close()
    }
  })

  it('narrows a column whose cards are all folded to their headers, and the Board takes the room', async () => {
    const { context, page } = await open('long-rules', LAPTOP)
    try {
      const before = (await readDesk(page)).cards
      await press(page, 'Fold the Rules card')
      const one = (await readDesk(page)).cards
      assert.deepEqual([one.Rules.w, one.Board.w], [before.Rules.w, before.Board.w], 'one folded card of two narrows nothing')

      await press(page, 'Fold the Mouse card')
      const folded = (await readDesk(page)).cards
      assert.ok(folded.Rules.w >= FOLDED_COLUMN_PX && folded.Rules.w < LEFT_COLUMN_MIN_PX, `Rules is ${folded.Rules.w}px`)
      assert.equal(folded.Board.w, before.Board.w + before.Rules.w - folded.Rules.w)
      assert.equal(await columnBar(page, 'left').count(), 0, 'its width is not the solver\'s to set while it is folded')
      const titles = await region(page, 'Rules').locator('.ui-head, .ui-head h1, .ui-author, .ui-head wa-button:visible').evaluateAll(([head, ...parts]) =>
        parts.filter((part) => part.getBoundingClientRect().right > head.getBoundingClientRect().right).map((part) => part.textContent))
      assert.deepEqual(titles, [], 'the title bar holds its title and buttons')

      await page.reload()
      await waitForDesk(page)
      assert.equal((await readDesk(page)).cards.Rules.w, folded.Rules.w, 'a reload keeps it narrow')
      await pointerAway(page)
      await press(page, 'Unfold the Rules card')
      const back = (await readDesk(page)).cards
      assert.deepEqual([back.Rules.w, back.Board.w], [before.Rules.w, before.Board.w], 'unfolding gives the widths back')
    } finally {
      await context.close()
    }
  })
})
