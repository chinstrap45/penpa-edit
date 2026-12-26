// The cases of the viewport sweeps that `sweeps-typical.live.mjs` runs on every PR, shared with the nightly tier's sweep files
// (#973): `side-columns`, `desk-window-sizes` and `laptop-desk`. Not a check itself, so `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { CARDS, outside, overlapping, overlappingCards, readDeskInPage, readHeaderInPage, RIGHT_COLUMN_WANTED_PX, SIDE_COLUMN_MAX_PX, SLACK_PX, steady, TEXT_SCALE_MAX } from './desk-layout.mjs'
import { galleryEntries } from './gallery-puzzles.mjs'
import { cellSize, linkFromNewBoard, LONG_RULES_PUZZLE, openPenpa, openSolvePage, puzzleSolveLinkInPage, waitForDesk } from './page.mjs'
import { cutPins } from './pin-card.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

export const SIDE_SIZES = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1440, height: 900 },
  { width: 1920, height: 1080 }, { width: 2560, height: 1440 }]
export const LAPTOP = SIDE_SIZES[1]
export const HUGE = SIDE_SIZES[4]

// The one window size a PR checks: the laptop's.
export const TYPICAL_WINDOW = LAPTOP
export const TYPICAL_SIDE = { id: 'sudoku-9x9', size: LAPTOP }

// The floor of each gallery puzzle's cell size, per size above: the size drawn beside side columns that leave the Board a square.
export const CELL_FLOORS = {
  'sudoku-9x9': [66, 70, 82, 101, 136],
  'sudoku-6x6': [94, 101, 117, 145, 195],
  killer: [66, 70, 82, 101, 136],
  starbattle: [50, 54, 63, 78, 105],
  slitherlink: [110, 118, 137, 169, 227],
  'or-shading': [110, 118, 137, 169, 227],
  'long-rules': [60, 64, 74, 92, 124],
  'outside-clues': [73, 78, 91, 112, 151],
  rectangle: [44, 47, 54, 67, 91],
  hex: [165, 177, 206, 240, 240],
  triangle: [165, 177, 206, 240, 240],
  'no-rules': [94, 101, 117, 145, 195],
  large: [22, 23, 27, 33, 45]
}

let entries = null
const galleryLink = async (browser, id) => {
  entries ??= galleryEntries(browser)
  return (await entries).find((entry) => entry.id === id).link
}

export const openGallery = async (browser, id, viewport) => openSolvePage(browser, await galleryLink(browser, id), { contextOptions: { viewport } })

export const readDesk = (page) => steady(page, readDeskInPage, CARDS)

const NOTHING_PINNED = ['hex', 'triangle', 'no-rules', 'large']

const readHintInPage = () => {
  const hint = document.querySelector('.ui-pins-hint')
  return { shown: hint.offsetWidth > 0, cutBy: Math.max(0, hint.scrollWidth - hint.clientWidth) }
}

// One gallery puzzle at one window size: every pin name whole, no card over another, the grid no smaller than `floor`.
export function itFitsSideColumns (browser, id, size, floor) {
  it(`${id} at ${size.width}x${size.height}: whole pin names, no card over another, the grid no smaller`, async () => {
    const { context, page } = await openGallery(browser(), id, size)
    try {
      const desk = await readDesk(page)
      assert.deepEqual(await cutPins(page), [], 'no pin name is cut')
      assert.deepEqual(overlappingCards(desk.cards), [], 'no card overlaps another')
      const cell = await cellSize(page)
      assert.ok(cell >= floor, `the cell is ${cell}px, under the ${floor}px it was`)
      if (NOTHING_PINNED.includes(id)) {
        const hint = await page.evaluate(readHintInPage)
        assert.equal(hint.shown, true, 'the line that says how to pin is shown')
        // A narrower column ends it in an ellipsis (`empty-pins.live.mjs`).
        if (desk.cards.Pinned.w >= RIGHT_COLUMN_WANTED_PX) assert.equal(hint.cutBy, 0, 'the line that says how to pin is whole')
      }
    } finally {
      await context.close()
    }
  })
}

function gridInPage () {
  const box = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const body = document.querySelector('.ui-card-board .ui-body')
  return {
    body: box(body),
    grid: box(body.firstElementChild),
    scroll: { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight },
    inner: { w: window.innerWidth, h: window.innerHeight }
  }
}

export const readBoard = async (page) => ({ ...await readDesk(page), ...await page.evaluate(gridInPage) })

// `open(viewport)` gives a solve page on a fresh load: the whole board in view, the side columns within the cap, no scroll.
export function itShowsWholeBoard (open, viewport) {
  // The right column's wanted width grows with the text scale (desk.js), and past the cap at the greatest scales.
  const scale = Math.min(TEXT_SCALE_MAX, Math.max(1, Math.min(viewport.width / 1600, viewport.height / 960)))
  const rightCap = Math.max(SIDE_COLUMN_MAX_PX, Math.round(RIGHT_COLUMN_WANTED_PX * scale))
  it(`shows the whole board, side columns within ${SIDE_COLUMN_MAX_PX}px (the right one within ${rightCap}px) and no scroll at ${viewport.width}x${viewport.height}`, async () => {
    const { cards, grid, scroll, inner } = await readBoard(await open(viewport))
    const caps = { Mouse: SIDE_COLUMN_MAX_PX, Pinned: rightCap }
    for (const [name, cap] of Object.entries(caps)) {
      assert.ok(cards[name].w <= cap + SLACK_PX, `${name} is ${cards[name].w}px wide`)
    }
    assert.ok(grid.x >= -SLACK_PX && grid.y >= -SLACK_PX, 'the grid starts in view')
    assert.ok(grid.x + grid.w <= inner.w + SLACK_PX && grid.y + grid.h <= inner.h + SLACK_PX, 'the grid ends in view')
    assert.ok(scroll.w <= inner.w && scroll.h <= inner.h, `the page scrolls: ${scroll.w}x${scroll.h} in ${inner.w}x${inner.h}`)
  })
}

const links = new Map()
export function linkFor (browser, puzzle) {
  const key = JSON.stringify(puzzle)
  if (!links.has(key)) links.set(key, linkFromNewBoard(browser, puzzleSolveLinkInPage, puzzle))
  return links.get(key)
}

export const NINE = { ...LONG_RULES_PUZZLE, size: 9 }
// How far the Board card's body may be from a square.
export const SQUARE_SLACK_PX = 10

const OPEN_NINE = {
  solve: async (browser, contextOptions) => openSolvePage(browser, await linkFor(browser, NINE), { contextOptions }),
  setter: async (browser, contextOptions) => {
    const opened = await openPenpa(browser, await editLinkOfNewBoard(browser, { columns: 9 }), { edit: true, contextOptions })
    await waitForDesk(opened.page)
    return opened
  }
}

// A 9x9 with no saved layout.
export function itLeavesASquareBoard (browser, pageName, viewport, leastCell) {
  it(`leave the Board's body square on the ${pageName} page at ${viewport.width}x${viewport.height}, no control over another and no pin's name cut`, async () => {
    const { context, page } = await OPEN_NINE[pageName](browser(), { viewport })
    try {
      const { body } = await readBoard(page)
      assert.ok(Math.abs(body.w - body.h) <= SQUARE_SLACK_PX, `the body is ${body.w}x${body.h}`)
      const cell = await cellSize(page)
      assert.ok(cell >= leastCell, `the cell is ${cell}px`)
      const head = await steady(page, readHeaderInPage)
      assert.deepEqual([overlapping(head), outside(head)], [[], []])
      assert.deepEqual(await cutPins(page), [])
    } finally {
      await context.close()
    }
  })
}

export const columnWidths = ({ cards }) => ({ left: cards.Mouse.w, right: cards.Pinned.w })

export async function columnWidthsAt (browser, viewport, puzzle) {
  const { context, page } = await openSolvePage(browser, await linkFor(browser, puzzle), { contextOptions: { viewport } })
  const measured = columnWidths(await readDesk(page))
  await context.close()
  return measured
}

export function itIgnoresTheGrid (browser, viewport) {
  it(`are the same for a wide grid, a tall grid and one with no rules as for a 9x9 at ${viewport.width}x${viewport.height}`, async () => {
    const nine = await columnWidthsAt(browser(), viewport, NINE)
    for (const other of [{ ...NINE, size: 20, rows: 5 }, { ...NINE, size: 5, rows: 20 }, { ...NINE, rules: '' }]) {
      assert.deepEqual(await columnWidthsAt(browser(), viewport, other), nine, `${other.size}x${other.rows ?? other.size}, rules: ${Boolean(other.rules)}`)
    }
  })
}
