// solve.html's desk on a fresh load at odd window shapes: a side column keeps to SIDE_COLUMN_MAX_PX, a tall narrow window
// gives the Board the width, and the board is whole in view with the page unscrolled. Read through the cards' boxes and the
// document's scroll size. A saved layout is measured again in a window more than 20% wider or narrower than the one it was
// saved in, read through the saved layout and the cards' boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CARDS, dragCardBar, dragColumnBar, LEFT_COLUMN_MIN_PX, readDeskInPage, RIGHT_COLUMN_MIN_PX, steady } from './desk-layout.mjs'
import { LAYOUT_KEY, LONG_RULES_PUZZLE, linkFromNewBoard, openSolvePage, puzzleSolveLinkInPage, setTheme, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

// desk.js's SIDE_COLUMN_MAX_PX, and the Board card body's padding in desk.css.
const SIDE_COLUMN_MAX_PX = 640
const CARD_PADDING_PX = 8
const SLACK_PX = 1

const SIZES = [
  { width: 1024, height: 768 }, { width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
  { width: 1920, height: 600 }, { width: 1080, height: 1920 }, { width: 3440, height: 1440 }, { width: 3840, height: 2160 }
]
const SHORT_WIDE = { width: 1920, height: 600 }
const TALL_NARROW = { width: 1080, height: 1920 }

let link
function readInPage (names) {
  const box = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const body = document.querySelector('.ui-card-board .ui-body')
  return {
    desk: box(document.querySelector('.ui-desk')),
    cards: Object.fromEntries(names.map((name) => {
      const node = document.querySelector(`section[aria-label="${name}"]`)
      return [name, node.offsetParent === null ? null : box(node)]
    })),
    body: box(body),
    grid: box(body.firstElementChild),
    scroll: { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight },
    inner: { w: window.innerWidth, h: window.innerHeight }
  }
}

describe('the desk on a fresh load at set window sizes', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport) {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport } })
    return opened.page
  }
  const read = (page) => steady(page, readInPage, CARDS)

  for (const viewport of SIZES) {
    it(`shows the whole board, side columns within ${SIDE_COLUMN_MAX_PX}px and no scroll at ${viewport.width}x${viewport.height}`, async () => {
      const { cards, grid, scroll, inner } = await read(await open(viewport))
      for (const name of ['Mouse', 'Pinned']) {
        assert.ok(cards[name].w <= SIDE_COLUMN_MAX_PX + SLACK_PX, `${name} is ${cards[name].w}px wide`)
      }
      assert.ok(grid.x >= -SLACK_PX && grid.y >= -SLACK_PX, 'the grid starts in view')
      assert.ok(grid.x + grid.w <= inner.w + SLACK_PX && grid.y + grid.h <= inner.h + SLACK_PX, 'the grid ends in view')
      assert.ok(scroll.w <= inner.w && scroll.h <= inner.h, `the page scrolls: ${scroll.w}x${scroll.h} in ${inner.w}x${inner.h}`)
    })
  }

  it('leaves the width the left column cannot take blank round the grid at 1920x600', async () => {
    const { cards, body, grid } = await read(await open(SHORT_WIDE))
    assert.ok(cards.Mouse.w <= SIDE_COLUMN_MAX_PX + SLACK_PX, `the left column is ${cards.Mouse.w}px wide`)
    assert.ok(body.w - grid.w > 2 * CARD_PADDING_PX, 'there is blank beside the grid')
    assert.ok(Math.abs((grid.x - body.x) - (body.x + body.w - grid.x - grid.w)) <= SLACK_PX + 1, 'the grid is centred')
  })

  for (const theme of ['light', 'dark']) {
    it(`gives each side column its least width and the grid the top of the Board card at 1080x1920, in ${theme}`, async () => {
      const page = await open(TALL_NARROW)
      await setTheme(page, theme)
      const { cards, body, grid } = await read(page)
      assert.ok(Math.abs(cards.Mouse.w - LEFT_COLUMN_MIN_PX) <= SLACK_PX, `the left column is ${cards.Mouse.w}px wide`)
      assert.ok(cards.Pinned.w >= RIGHT_COLUMN_MIN_PX - SLACK_PX, `the right column is ${cards.Pinned.w}px wide`)
      assert.ok(cards.Pinned.w <= SIDE_COLUMN_MAX_PX, `the right column is ${cards.Pinned.w}px wide`)
      assert.ok(grid.y - body.y <= CARD_PADDING_PX + SLACK_PX, `the grid is ${grid.y - body.y}px below the body's top`)
    })
  }
})

const LAPTOP = { width: 1366, height: 768 }
const BIG = { width: 2560, height: 1440 }
// A window less than 20% wider than LAPTOP.
const NEARBY = { width: 1500, height: 840 }

const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LAYOUT_KEY)
const boxes = async (page) => {
  const { cards } = await steady(page, readDeskInPage, CARDS)
  return Object.fromEntries(Object.entries(cards).map(([name, c]) => [name, c && { w: c.w, h: c.h }]))
}

describe('a saved layout in a window much wider or narrower than it was saved in', () => {
  const contexts = []
  afterEach(async () => { await Promise.all(contexts.splice(0).map((context) => context.close())) })

  async function open (viewport) {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    const opened = await openSolvePage(browser(), link, { contextOptions: { viewport } })
    contexts.push(opened.context)
    return opened.page
  }
  async function reloadAt (page, viewport) {
    await page.setViewportSize(viewport)
    await page.reload()
    await waitForDesk(page)
  }
  async function freshBoxes (viewport) {
    return boxes(await open(viewport))
  }

  it('measures the widths and card heights again, as a fresh load does', async () => {
    const page = await open(LAPTOP)
    await boxes(page)
    await dragCardBar(page, 'Rules', 30)
    await dragCardBar(page, 'Pinned', 30)
    assert.ok(Object.keys((await saved(page)).heights).length > 0, 'a bar set a height')
    await reloadAt(page, BIG)
    const fresh = await freshBoxes(BIG)
    await settleTo(async () => JSON.stringify(await boxes(page)), JSON.stringify(fresh))
    assert.deepEqual((await saved(page)).heights, {})
  })

  it('scales a width a column bar set by the width ratio, within its least width and 640px', async () => {
    const page = await open(LAPTOP)
    await boxes(page)
    await dragColumnBar(page, 'left', -80)
    const before = await saved(page)
    assert.deepEqual(before.byHand, ['left'])
    await reloadAt(page, BIG)
    const { desk, cards } = await steady(page, readDeskInPage, CARDS)
    const want = Math.min(SIDE_COLUMN_MAX_PX, Math.max(LEFT_COLUMN_MIN_PX, Math.round(before.left * desk.w / before.deskWidth)))
    assert.ok(want < SIDE_COLUMN_MAX_PX, `the scaled width ${want}px is under the cap a measure would reach`)
    assert.ok(Math.abs(cards.Mouse.w - want) <= SLACK_PX, `the left column is ${cards.Mouse.w}px, not ${want}`)
    const fresh = await freshBoxes(BIG)
    assert.ok(Math.abs(cards.Pinned.w - fresh.Pinned.w) <= SLACK_PX, `the right column is ${cards.Pinned.w}px, a fresh load's is ${fresh.Pinned.w}px`)
    assert.equal(Math.round((await saved(page)).left), want)
  })

  it('keeps a folded card folded', async () => {
    const page = await open(LAPTOP)
    await boxes(page)
    await page.getByRole('button', { name: 'Fold Rules card' }).click()
    await reloadAt(page, BIG)
    await page.getByRole('button', { name: 'Unfold Rules card' }).waitFor()
    assert.deepEqual((await saved(page)).folded, ['rules'])
  })

  it('measures again once a resize stops, and leaves a resize under 20% alone', async () => {
    const page = await open(LAPTOP)
    await boxes(page)
    const before = await saved(page)
    await page.setViewportSize(NEARBY)
    await boxes(page)
    assert.deepEqual(await saved(page), before)
    await page.setViewportSize(BIG)
    const fresh = await freshBoxes(BIG)
    await settleTo(async () => JSON.stringify(await boxes(page)), JSON.stringify(fresh))
    assert.ok((await saved(page)).deskWidth > before.deskWidth * 1.2)
  })

  it('keeps a layout with no recorded size exactly, at any window', async () => {
    const page = await open(LAPTOP)
    const layout = { left: 500, right: 450, heights: { mouse: 220 }, folded: ['pins'] }
    await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [LAYOUT_KEY, layout])
    await reloadAt(page, BIG)
    const after = await saved(page)
    assert.deepEqual({ left: after.left, right: after.right, heights: after.heights, folded: after.folded }, layout)
  })
})
