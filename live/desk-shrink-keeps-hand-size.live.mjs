// A card the solver sized by hand is clamped to the room a smaller window leaves it, on both axes, live and on a reload alike,
// and the clamp only shows: the saved layout keeps the hand size, so a window grown back returns it (#528).
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { CARDS, dragFrom, handlePoint, overlaps } from './desk-layout.mjs'
import { LAYOUT_KEY, newBoardSolveLink, openSolvePage, useBrowser } from './page.mjs'
import { settleTo, stable } from './settle.mjs'

const browser = useBrowser()

const BIG = { width: 1400, height: 900 }
const SMALL = { width: 1366, height: 768 }
const SOME_RULES = 'Put a digit from 1 to 9 in every cell.'

const card = (page, name) => page.getByRole('region', { name })

async function readBoxes (page) {
  const boxes = {}
  for (const name of CARDS) {
    const box = await card(page, name).boundingBox()
    boxes[name] = { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) }
  }
  return boxes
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
    await card(page, 'Board').waitFor()
  }

  // Resizes `name` by hand at the big window, then shrinks the window; returns the card's hand box, and its saved entry.
  async function sizeThenShrink (name, handle, dx, dy) {
    await dragFrom(page, await handlePoint(page, name, handle), dx, dy)
    const hand = await readBoxes(page)
    const entry = await savedEntry(page, name.toLowerCase())
    await page.setViewportSize(SMALL)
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
        const overlapping = CARDS.filter((other) => other !== name && overlaps(shrunk[name], shrunk[other]) && !overlaps(hand[name], hand[other]))
        assert.deepEqual(overlapping, [], `${name} ${JSON.stringify(shrunk[name])} (hand ${JSON.stringify(hand[name])})`)
        assert.equal(shrunk[name].w <= hand[name].w && shrunk[name].h <= hand[name].h, true, `${name} grew: ${JSON.stringify(shrunk[name])} from ${JSON.stringify(hand[name])}`)
        await reload()
        await settleTo(() => readBoxes(page), shrunk)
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
})
