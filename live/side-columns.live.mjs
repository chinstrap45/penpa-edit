// The measured widths of solve.html's side columns: the right one as wide as the puzzle's pins need, what it gives up to
// Rules or the Board.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CARDS, LEFT_COLUMN_MIN_PX, overlappingCards, readDeskInPage, RIGHT_COLUMN_MEASURED_MIN_PX, sameBox, steady, TEXT_SCALE_MAX } from './desk-layout.mjs'
import { galleryEntries } from './gallery-puzzles.mjs'
import { cellSize, chipName, openSolvePage, resetLayoutInSettings, useBrowser, waitForDesk } from './page.mjs'
import { pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const SIZES = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1440, height: 900 },
  { width: 1920, height: 1080 }, { width: 2560, height: 1440 }]
const LAPTOP = SIZES[1]
const HUGE = SIZES[4]

// The cell size each gallery puzzle was drawn at, per size above, while the right column was never narrower than unfitted: the floor the
// fitted columns keep.
const CELLS_UNFITTED = {
  'sudoku-9x9': [53, 62, 69, 94, 130],
  'sudoku-6x6': [76, 88, 99, 135, 186],
  killer: [53, 62, 69, 94, 130],
  starbattle: [41, 47, 53, 72, 100],
  slitherlink: [89, 103, 115, 158, 218],
  'or-shading': [89, 103, 115, 158, 218],
  'long-rules': [48, 56, 63, 86, 118],
  'outside-clues': [59, 68, 77, 105, 145],
  rectangle: [35, 41, 46, 78, 120],
  hex: [133, 155, 173, 237, 240],
  triangle: [133, 155, 173, 240, 240],
  'no-rules': [76, 88, 99, 135, 186]
}
// The Rules card's width beside the unfitted right column, which it now beats by RULES_GAIN_PX at least.
const LONG_RULES_UNFITTED = [[SIZES[1], 264], [SIZES[2], 261]]
const RULES_GAIN_PX = 40
// Over a Pinned label of one line at text scale 1, its padding included, and under one of two.
const ONE_LINE_LABEL_PX = 26
// "Edge arrows, green": two chips of it need more than the least column at 2560x1440, and less than the widest.
const LONGER_NAMED_PIN = { mode: 'symbol', submode: 'arrow_fouredge_E', style: null }
// "Arrow, graphic, in a circle": two columns of it are wider than a 1280px desk has beside the grid.
const LONGEST_NAMED_PIN = { mode: 'symbol', submode: 'arrow_GP_C', style: null }

let entries = null
const galleryLink = async (id) => {
  entries ??= galleryEntries(browser())
  return (await entries).find((entry) => entry.id === id).link
}

const open = async (id, viewport) => openSolvePage(browser(), await galleryLink(id), { contextOptions: { viewport } })

const readDesk = (page) => steady(page, readDeskInPage, CARDS)

const readPinNamesInPage = () => [...document.querySelectorAll('section[aria-label="Pinned"] .ui-chip')].map((chip) => {
  const label = chip.querySelector('.ui-chip-label')
  return { chip: chip.querySelector('.ui-chip-main').getAttribute('aria-label'), shown: label.textContent, overflows: label.scrollWidth > label.clientWidth }
})

// The pins that show less than their whole name: overflowing, or shortened.
const cutPins = async (page) => (await page.evaluate(readPinNamesInPage))
  .filter(({ chip, shown, overflows }) => overflows || shown.replace(/\s+/g, '') !== chipName(chip).replace(/\s+/g, ''))
  .map(({ chip, shown }) => `${chipName(chip)}: ${shown}`)

// Gallery puzzles that open with nothing pinned.
const NOTHING_PINNED = ['hex', 'triangle', 'no-rules']

const readHintInPage = () => {
  const hint = document.querySelector('.ui-pins-hint')
  return { shown: hint.offsetWidth > 0, cutBy: Math.max(0, hint.scrollWidth - hint.clientWidth) }
}

describe('the measured side columns on the gallery puzzles', () => {
  for (const [id, cells] of Object.entries(CELLS_UNFITTED)) {
    for (const [i, size] of SIZES.entries()) {
      it(`${id} at ${size.width}x${size.height}: whole pin names, no card over another, the grid no smaller`, async () => {
        const { context, page } = await open(id, size)
        try {
          const desk = await readDesk(page)
          assert.deepEqual(await cutPins(page), [], 'no pin name is cut')
          assert.deepEqual(overlappingCards(desk.cards), [], 'no card overlaps another')
          const cell = await cellSize(page)
          assert.ok(cell >= cells[i], `the cell is ${cell}px, under the ${cells[i]}px it was`)
          if (NOTHING_PINNED.includes(id)) {
            assert.deepEqual(await page.evaluate(readHintInPage), { shown: true, cutBy: 0 }, 'the line that says how to pin is whole')
          }
        } finally {
          await context.close()
        }
      })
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
      assert.ok(after.Pinned.w > before.Pinned.w, `Pinned is ${after.Pinned.w}px, was ${before.Pinned.w}px`)
      assert.deepEqual(await cutPins(page), [], 'the fit shows the new name whole')
    } finally {
      await context.close()
    }
  })

  it('leaves the grid its size where a pin needs more than the desk has, and wraps the name', async () => {
    const { context, page } = await open('sudoku-9x9', SIZES[0])
    try {
      await page.evaluate((tool) => window.pinList.list.replace([tool]), LONGEST_NAMED_PIN)
      await settleTo(() => pinChips(page).count(), 1)
      await resetLayoutInSettings(page)
      const desk = await readDesk(page)
      assert.deepEqual(overlappingCards(desk.cards), [])
      const cell = await cellSize(page)
      assert.ok(cell >= CELLS_UNFITTED['sudoku-9x9'][0], `the cell is ${cell}px`)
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
      await page.getByRole('region', { name: 'Pinned' }).getByRole('button', { name: 'Close Pinned card' }).click()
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
