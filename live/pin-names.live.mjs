// A Pinned chip's name on `solve.html`: the mode word a small line above it, never cut or shortened at any card width, and a
// chip height that one row of two-line names does not change.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CARDS, dragFrom, handlePoint, overlappingCards, PINNED_MIN_WIDTH_PX, readDeskInPage, sameBox, steady, TEXT_SCALE_MAX } from './desk-layout.mjs'
import { galleryEntries } from './gallery-puzzles.mjs'
import { LAYOUT_KEY, openSolvePage, resetLayoutInSettings, useBrowser, waitForDesk } from './page.mjs'
import { pinChips, resizePinned } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const SIZES = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 2560, height: 1440 }]
const LAPTOP = SIZES[1]
// desk.js's text scale at each of those two.
const TEXT_SCALES = [[LAPTOP, 1], [SIZES[3], TEXT_SCALE_MAX]]
// desk.css's least height of a chip, its two 1px borders outside it.
const CHIP_MIN_HEIGHT_PX = 40
const CHIP_BORDERS_PX = 2
// The words the least card breaks at each size: at 2560x1440 these are wider than the card at its text scale.
const BROKEN_AT_LEAST_WIDTH = [[LAPTOP, []], [SIZES[2], []], [SIZES[3], ['DoubleMines', 'Minesweeper']]]
const tool = (mode, submode = null) => ({ mode, submode, style: null })
// The first needs as tall a Mode card as any of the six, so pinning the rest does not resize Mode, which would re-centre it.
const SIX_WITH_MODE = [tool('number', '1'), tool('sudoku', '1'), tool('sudoku', '2'), tool('sudoku', '3'), tool('number', '7'), tool('line', '1')]
// A name with no mode word, long enough to need two lines in a narrow card.
const LONG_PLAIN = tool('symbol', 'arrow_GP_C')

let entries = null
const open = async (viewport) => {
  entries ??= galleryEntries(browser())
  const { link } = (await entries).find((entry) => entry.id === 'no-rules')
  return openSolvePage(browser(), link, { contextOptions: { viewport } })
}

const onFreshDesk = async (viewport, run) => {
  const { context, page } = await open(viewport)
  try {
    await run(page)
  } finally {
    await context.close()
  }
}

const pin = async (page, tools) => {
  await page.evaluate((list) => window.pinList.list.replace(list), tools)
  await settleTo(() => pinChips(page).count(), tools.length)
}

// Each Pinned chip as drawn: what of its name is outside it, how many lines the name itself takes under the mode word, the
// words broken across lines, and the boxes of its parts.
const readChipsInPage = () => [...document.querySelectorAll('section[aria-label="Pinned"] .ui-chip')].map((chip) => {
  const main = chip.querySelector('.ui-chip-main')
  const label = main.querySelector('.ui-chip-label')
  const mode = label.querySelector('.ui-mode')
  const full = main.getAttribute('aria-label').replace(/^[ZXCV] /, '')
  const nameNode = [...label.childNodes].at(-1)
  const rectsOf = (node, start, end) => {
    const range = document.createRange()
    if (start === undefined) {
      range.selectNodeContents(node)
    } else {
      range.setStart(node, start)
      range.setEnd(node, end)
    }
    return [...range.getClientRects()].filter((rect) => rect.width > 0.5)
  }
  const box = main.getBoundingClientRect()
  const outside = rectsOf(label).some((rect) => rect.left < box.left - 0.5 || rect.right > box.right + 0.5 ||
    rect.top < box.top - 0.5 || rect.bottom > box.bottom + 0.5)
  // A word and its hyphen are one piece, since a line may break after a hyphen.
  const wordsOf = (node) => [...node.textContent.matchAll(/[^\s-]+-?|-/g)]
    .map((match) => ({ word: match[0], rects: rectsOf(node.firstChild ?? node, match.index, match.index + match[0].length) }))
  const words = wordsOf(nameNode)
  const style = label.ownerDocument.defaultView.getComputedStyle(label)
  return {
    full,
    whole: label.textContent.replace(/\s+/g, '') === full.replace(/\s+/g, '') && !outside && style.textOverflow !== 'ellipsis',
    mode: mode?.textContent ?? null,
    nameLines: new Set(words.flatMap(({ rects }) => rects.map((rect) => Math.round(rect.top)))).size,
    split: [...(mode ? wordsOf(mode) : []), ...words].filter(({ rects }) => rects.length > 1).map(({ word }) => word),
    alone: chip.offsetWidth > chip.parentElement.clientWidth / 2,
    height: chip.offsetHeight,
    modeBottom: mode?.getBoundingClientRect().bottom ?? null,
    nameTop: words[0]?.rects[0]?.top ?? null,
    modeSize: mode && parseFloat(getComputedStyle(mode).fontSize),
    size: parseFloat(style.fontSize),
    offCentre: Math.abs((label.getBoundingClientRect().top + label.getBoundingClientRect().bottom) / 2 - (box.top + box.bottom) / 2)
  }
})

const readChips = (page) => page.evaluate(readChipsInPage)

// Every listed tool pinned in turn, four at a time, each chip read as drawn.
const readEveryTool = async (page) => {
  const count = await page.evaluate(() => engine.listTools().length)
  const chips = []
  for (let i = 0; i < count; i += 4) {
    const batch = await page.evaluate((from) => engine.listTools().slice(from, from + 4).map((t) => ({ mode: t.mode, submode: t.submode, style: null })), i)
    await pin(page, batch)
    chips.push(...await readChips(page))
  }
  assert.ok(chips.length > 100 && chips.length === count, `${chips.length} of ${count} tools read`)
  return chips
}

const splitWords = (chips) => [...new Set(chips.flatMap((c) => c.split))].sort()

describe('every tool pinned in turn in a fresh layout', () => {
  for (const size of SIZES) {
    it(`shows its whole name in its chip at ${size.width}x${size.height}, on one line under a mode word`, async () => {
      await onFreshDesk(size, async (page) => {
        const chips = await readEveryTool(page)
        assert.deepEqual(chips.filter((c) => !c.whole).map((c) => c.full), [], 'names not whole')
        assert.deepEqual(chips.filter((c) => c.mode && c.nameLines !== 1).map((c) => c.full), [], 'names on two lines under their mode')
        assert.deepEqual(splitWords(chips), [], 'words broken across lines')
        assert.equal(chips.some((c) => c.alone), false, 'two chips to a row')
      })
    })
  }

  for (const [size, broken] of BROKEN_AT_LEAST_WIDTH) {
    it(`shows its whole name, one chip to a row and its words whole, in the least Pinned card at ${size.width}x${size.height}`, async () => {
      await onFreshDesk(size, async (page) => {
        await resizePinned(page, PINNED_MIN_WIDTH_PX)
        const chips = await readEveryTool(page)
        assert.deepEqual(chips.filter((c) => !c.whole).map((c) => c.full), [], 'names not whole')
        assert.deepEqual(splitWords(chips).filter((word) => !broken.includes(word)), [], 'words broken across lines')
        assert.equal(chips.every((c) => c.alone), true, 'one chip to a row')
        assert.ok(chips.some((c) => c.full === 'Number Candidates'), 'the one tool with a short name is among them')
      })
    })
  }
})

describe('a Pinned chip', () => {
  it('puts the mode word in a smaller line above the name, and centres a name that has none', async () => {
    await onFreshDesk(LAPTOP, async (page) => {
      // Wide enough for mode and name side by side, were the mode not a line of its own.
      await resizePinned(page, 700)
      await pin(page, [SIX_WITH_MODE[1], tool('surface')])
      const [sudoku, surface] = await readChips(page)
      assert.equal(sudoku.mode, 'Sudoku')
      assert.ok(sudoku.modeBottom <= sudoku.nameTop + 1, `the mode ends at ${sudoku.modeBottom}, the name starts at ${sudoku.nameTop}`)
      assert.ok(sudoku.modeSize < sudoku.size, `${sudoku.modeSize}px against ${sudoku.size}px`)
      assert.equal(surface.mode, null)
      assert.ok(surface.offCentre <= 1, `${surface.offCentre}px off the chip's middle`)
    })
  })

  for (const [size, scale] of TEXT_SCALES) {
    it(`has the same least height as every chip and empty slot at text scale ${scale}`, async () => {
      await onFreshDesk(size, async (page) => {
        const heights = () => page.evaluate(() => [...document.querySelectorAll('.ui-pins > *')].map((node) => node.offsetHeight))
        const least = CHIP_MIN_HEIGHT_PX * scale + CHIP_BORDERS_PX
        await pin(page, [])
        assert.deepEqual(await heights(), [least, least, least, least], 'the empty slots')
        await pin(page, [tool('surface'), SIX_WITH_MODE[1]])
        assert.deepEqual(await heights(), [least, least], 'a one-line chip and a two-line one')
      })
    })
  }

  it('wraps a long name between words, its chip growing', async () => {
    await onFreshDesk(LAPTOP, async (page) => {
      await resizePinned(page, 340)
      await pin(page, [LONG_PLAIN, tool('surface')])
      const [long] = await readChips(page)
      assert.deepEqual([long.whole, long.split], [true, []])
      assert.ok(long.nameLines > 1 && long.height > CHIP_MIN_HEIGHT_PX + CHIP_BORDERS_PX, `${long.nameLines} lines in ${long.height}px`)
    })
  })
})

describe('six tools with a mode word pinned in a fresh layout', () => {
  for (const size of SIZES) {
    it(`do not put Pinned over any card, from the pins the puzzle opens with, at ${size.width}x${size.height}`, async () => {
      await onFreshDesk(size, async (page) => {
        await pin(page, SIX_WITH_MODE)
        assert.deepEqual(overlappingCards((await steady(page, readDeskInPage, CARDS)).cards), [])
      })
    })

    it(`do not move Mode or put Pinned over it at ${size.width}x${size.height}`, async () => {
      await onFreshDesk(size, async (page) => {
        await pin(page, SIX_WITH_MODE.slice(0, 1))
        const before = (await steady(page, readDeskInPage, CARDS)).cards
        await pin(page, SIX_WITH_MODE)
        const after = (await steady(page, readDeskInPage, CARDS)).cards
        assert.ok(sameBox(before.Mode, after.Mode), `Mode ${JSON.stringify(before.Mode)} then ${JSON.stringify(after.Mode)}`)
        assert.deepEqual(overlappingCards(after), [])
      })
    })
  }
})

const pinnedModes = (page) => page.evaluate(() => window.pinList.list.snapshot().map((p) => `${p.mode}/${p.submode}`))

describe('a Pinned card narrowed to one chip a row', () => {
  it('reorders by a drag onto the upper or lower half of a chip, wherever across it', async () => {
    await onFreshDesk(LAPTOP, async (page) => {
      await resizePinned(page, PINNED_MIN_WIDTH_PX)
      await pin(page, SIX_WITH_MODE.slice(1, 4))
      const [first, second, third] = await pinnedModes(page)
      const chip = (i) => pinChips(page).nth(i)
      const box = await chip(0).boundingBox()
      // Right of the middle and above it: read from x, this would drop after.
      await chip(2).dragTo(chip(0), { targetPosition: { x: box.width * 0.8, y: box.height * 0.2 } })
      await settleTo(() => pinnedModes(page), [third, first, second])
      await chip(0).dragTo(chip(2), { targetPosition: { x: box.width * 0.2, y: box.height * 0.8 } })
      await settleTo(() => pinnedModes(page), [first, second, third])
    })
  })

  // The puzzle's fitted desk with six pins, then Pinned dragged narrow by its left edge, which makes it grow over Mode's place.
  const narrowBySix = async (page) => {
    await pin(page, SIX_WITH_MODE)
    await resetLayoutInSettings(page)
    const fitted = (await steady(page, readDeskInPage, CARDS)).cards
    await dragFrom(page, await handlePoint(page, 'Pinned', 'left'), fitted.Pinned.w - PINNED_MIN_WIDTH_PX, 0)
    const narrow = (await steady(page, readDeskInPage, CARDS)).cards
    assert.ok(narrow.Pinned.y + narrow.Pinned.h > fitted.Mode.y, 'Pinned has grown past where Mode was')
    return { fitted, narrow }
  }

  for (const size of [LAPTOP, SIZES[2]]) {
    it(`moves the fitted Mode card down as it grows, and keeps it there on reload, at ${size.width}x${size.height}`, async () => {
      await onFreshDesk(size, async (page) => {
        const { narrow } = await narrowBySix(page)
        assert.deepEqual(overlappingCards(narrow), [])
        await page.reload()
        await waitForDesk(page)
        assert.deepEqual(overlappingCards((await steady(page, readDeskInPage, CARDS)).cards), [], 'after a reload')
      })
    })
  }

  it('moves the fitted Mode card down on a layout saved while the narrow card stayed two rows shorter', async () => {
    await onFreshDesk(LAPTOP, async (page) => {
      const { fitted } = await narrowBySix(page)
      const deskTop = await page.evaluate(() => document.querySelector('.ui-desk').getBoundingClientRect().top)
      // What the page saved before one chip a row: the narrow Pinned, and Mode still at its fitted place.
      await page.evaluate(([key, y, h]) => {
        const layout = JSON.parse(localStorage.getItem(key))
        Object.assign(layout.mode, { y, h })
        localStorage.setItem(key, JSON.stringify(layout))
      }, [LAYOUT_KEY, fitted.Mode.y - deskTop, fitted.Mode.h])
      await page.reload()
      await waitForDesk(page)
      assert.deepEqual(overlappingCards((await steady(page, readDeskInPage, CARDS)).cards), [])
    })
  })
})
