// A layout saved before the `hw`, `hh` and `placed` flags existed loads to the same boxes as one that carries them: its sizes
// and places were the solver's (#541).
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { steady, CARDS } from './desk-layout.mjs'
import { DESK_SIZE, LONG_RULES_PUZZLE, LAYOUT_KEY, linkFromNewBoard, openSolvePage, puzzleSolveLinkInPage, useBrowser, waitForDesk } from './page.mjs'

const browser = useBrowser()
const SMALLER = { width: 1100, height: 700 }
const RESIZED = { width: 1250, height: 800 }

// A place and width the fit never gives the left column, so a card read as not placed or sized by the solver moves.
const COLUMN = { x: 40, w: 300 }
const entry = (desk, y, h) => ({ ...COLUMN, y, h, vw: desk.width, vh: desk.height })
const flagged = (kept) => ({ ...kept, hw: 1, hh: 1, placed: 1 })
const oldLayout = (desk) => ({ rules: entry(desk, 12, 300), mouse: entry(desk, 340, 300) })

function readCardsInPage (names) {
  return Object.fromEntries(names.map((name) => {
    const node = document.querySelector(`section[aria-label="${name}"]`)
    return [name, { x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight }]
  }))
}

describe('a layout saved before the by-hand flags existed', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  // A desk with the saved layout written over the one a drag kept, reloaded at `size`.
  async function openWith (entriesFor, size) {
    opened = await openSolvePage(browser(), await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE), { contextOptions: DESK_SIZE })
    const { page } = opened
    // A kept layout is written by the first card the solver drags.
    const head = await page.getByRole('region', { name: 'Rules' }).getByRole('heading', { name: 'Rules' }).boundingBox()
    await page.mouse.move(head.x + head.width / 2, head.y + head.height / 2)
    await page.mouse.down()
    await page.mouse.move(head.x + head.width / 2 + 30, head.y + head.height / 2 + 30, { steps: 5 })
    await page.mouse.up()
    const desk = await page.evaluate(() => ({ width: document.querySelector('.ui-desk').clientWidth, height: document.querySelector('.ui-desk').clientHeight }))
    await page.evaluate(([key, kept]) => {
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), ...kept }))
    }, [LAYOUT_KEY, entriesFor(desk)])
    const { href } = await page.evaluate(() => ({ href: location.href }))
    await page.goto('about:blank')
    await page.setViewportSize(size)
    await page.goto(href)
    await waitForDesk(page)
    await steady(page, readCardsInPage, CARDS)
    return page
  }

  // The cards after the saved layout is opened in a smaller window and the window is then resized, which fits again every
  // card the solver did not size.
  async function cardsOf (entriesFor) {
    const page = await openWith(entriesFor, SMALLER)
    await page.setViewportSize(RESIZED)
    return steady(page, readCardsInPage, CARDS)
  }

  it('loads to the boxes of the same layout with its flags', async () => {
    const old = await cardsOf(oldLayout)
    await opened.context.close()
    const withFlags = await cardsOf((desk) => Object.fromEntries(Object.entries(oldLayout(desk)).map(([id, kept]) => [id, flagged(kept)])))
    assert.deepEqual(old, withFlags)
    assert.deepEqual({ x: old.Rules.x, w: old.Rules.w, h: old.Rules.h }, { x: COLUMN.x, w: COLUMN.w, h: 300 }, 'Rules keeps the solver\'s place and size')
  })

  // A double click on a card's edge fits the desk again and puts back only what the solver set by hand: a width and a place.
  it('keeps the solver\'s width and place when another card is fitted', async () => {
    const page = await openWith(oldLayout, DESK_SIZE.viewport)
    await page.getByRole('region', { name: 'Mouse' }).getByTestId('resize-bottom').dblclick()
    const { Rules } = await steady(page, readCardsInPage, CARDS)
    assert.deepEqual({ x: Rules.x, w: Rules.w, h: Rules.h }, { x: COLUMN.x, w: COLUMN.w, h: 300 })
  })
})
