// A card the solver sized by hand is clamped to the room a smaller window leaves it, on both axes, live and on a reload alike,
// and the clamp only shows: the saved layout keeps the hand size, so a window grown back returns it (#528).
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { CARDS, dragFrom, handlePoint, headPoint, overlaps, readDeskInPage } from './desk-layout.mjs'
import { LAYOUT_KEY, newBoardSolveLink, openSolvePage, useBrowser } from './page.mjs'
import { settleTo, stable } from './settle.mjs'

const browser = useBrowser()

const BIG = { width: 1400, height: 900 }
const SMALL = { width: 1366, height: 768 }
const SOME_RULES = 'Put a digit from 1 to 9 in every cell.'

// The cards on the desk: Recent is not among them on a board no tool has been left on.
async function readBoxes (page) {
  const { cards } = await page.evaluate(readDeskInPage, CARDS)
  return Object.fromEntries(Object.entries(cards).filter(([, box]) => box).map(([name, { x, y, w, h }]) => [name, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }]))
}

const savedEntry = (page, id) => page.evaluate(([key, cardId]) => {
  const { w, h, hw, hh } = JSON.parse(localStorage.getItem(key))[cardId]
  return { w, h, hw, hh }
}, [LAYOUT_KEY, id])

describe('a card sized by hand in a window that shrinks and grows back (#528)', () => {
  let opened
  let page
  beforeEach(async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES))
    page = opened.page
  })
  afterEach(async () => { await opened?.context.close() })

  async function reload () {
    await page.reload()
    await page.getByRole('region', { name: 'Board' }).waitFor()
  }

  // Resizes `name` by hand at the big window, then shrinks the window; returns the card's hand box, and its saved entry.
  async function sizeThenShrink (name, handle, dx, dy, small = SMALL) {
    await dragFrom(page, await handlePoint(page, name, handle), dx, dy)
    const hand = await stable(() => readBoxes(page))
    const entry = await savedEntry(page, name.toLowerCase())
    await page.setViewportSize(small)
    return { hand, entry }
  }

  const SIZINGS = [
    { name: 'Board', handle: 'top-right', dx: 20, dy: -240 },
    { name: 'Mode', handle: 'bottom-left', dx: -60, dy: 400 }
  ]

  for (const { name, handle, dx, dy } of SIZINGS) {
    describe(`the ${name} card`, () => {
      it('is clamped clear of the other cards live, and a reload changes no card\'s box', async () => {
        const { hand } = await sizeThenShrink(name, handle, dx, dy)
        const shrunk = await stable(() => readBoxes(page))
        const overlapping = Object.keys(shrunk).filter((other) => other !== name && overlaps(shrunk[name], shrunk[other]))
        assert.deepEqual(overlapping, [], `${name} ${JSON.stringify(shrunk[name])} (hand ${JSON.stringify(hand[name])})`)
        assert.equal(shrunk[name].w <= hand[name].w && shrunk[name].h <= hand[name].h, true, `${name} grew: ${JSON.stringify(shrunk[name])} from ${JSON.stringify(hand[name])}`)
        await reload()
        await settleTo(() => readBoxes(page), shrunk)
      })

      it('comes back from a reload at the size it was moved at, when the solver moved it in the smaller window', async () => {
        await sizeThenShrink(name, handle, dx, dy)
        await stable(() => readBoxes(page))
        await dragFrom(page, await headPoint(page, name), 6, 0)
        const moved = await stable(() => readBoxes(page))
        await reload()
        await settleTo(() => readBoxes(page), moved)
      })

      it('keeps its hand size in the saved layout, and returns to it when the window grows back, live or after a reload', async () => {
        const { hand, entry } = await sizeThenShrink(name, handle, dx, dy)
        await settleTo(() => savedEntry(page, name.toLowerCase()), entry)
        await reload()
        assert.deepEqual(await savedEntry(page, name.toLowerCase()), entry)
        const boxOfCard = async () => (await readBoxes(page))[name]
        await page.setViewportSize(BIG)
        await settleTo(boxOfCard, hand[name])
        await page.setViewportSize(SMALL)
        await reload()
        await page.setViewportSize(BIG)
        await reload()
        await settleTo(boxOfCard, hand[name])
        assert.deepEqual(await savedEntry(page, name.toLowerCase()), entry)
      })
    })
  }

  // The fitted Board of a desk this wide sits right of its middle, so a card there is kept by its right edge.
  const WIDE = { width: 1920, height: 1000 }
  const NARROWER = { width: 1880, height: 960 }
  const DESKS = [
    { side: 'left of', big: BIG, small: SMALL },
    { side: 'right of', big: WIDE, small: NARROWER }
  ]

  const sitsRightOfMiddle = (box, desk) => box.x + box.w / 2 > desk.x + desk.w / 2

  for (const { side, big, small } of DESKS) {
    describe(`a Board sized by hand ${side} the desk's middle`, () => {
      // Sizes the Board's height alone by hand in the big window, then shrinks the window; returns the card's hand box.
      async function sizeHeightThenShrink () {
        await page.setViewportSize(big)
        await stable(() => readBoxes(page))
        const { desk } = await page.evaluate(readDeskInPage, CARDS)
        const { hand } = await sizeThenShrink('Board', 'top', 0, -240, small)
        assert.equal(sitsRightOfMiddle(hand.Board, desk), side === 'right of', `the Board is not ${side} the middle: ${JSON.stringify(hand.Board)} on ${JSON.stringify(desk)}`)
        await stable(() => readBoxes(page))
        return hand.Board
      }

      it('keeps a card the solver placed over it in the smaller window where it was, after a reload', async () => {
        await sizeHeightThenShrink()
        await dragFrom(page, await headPoint(page, 'Mouse'), 80, 80)
        const placed = await stable(() => readBoxes(page))
        assert.equal(overlaps(placed.Mouse, placed.Board), true, `Mouse was not placed over the Board: ${JSON.stringify(placed)}`)
        await reload()
        await settleTo(() => readBoxes(page), placed)
      })

      it('returns to its box when the window grows back after a reload in the smaller one', async () => {
        const hand = await sizeHeightThenShrink()
        await reload()
        await stable(() => readBoxes(page))
        await page.setViewportSize(big)
        await settleTo(async () => (await readBoxes(page)).Board, hand)
      })
    })
  }

  it('keeps a card sized over a fitted one where it was, when the window it was sized in is the window it opens in', async () => {
    await dragFrom(page, await handlePoint(page, 'Board', 'top-right'), 20, -240)
    const hand = await stable(() => readBoxes(page))
    assert.equal(overlaps(hand.Board, hand.Pinned), true, `the Board was not sized over Pinned: ${JSON.stringify(hand)}`)
    await reload()
    await settleTo(() => readBoxes(page), hand)
  })
})
