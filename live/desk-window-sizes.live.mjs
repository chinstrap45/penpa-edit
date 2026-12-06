// solve.html's desk on a fresh load at odd window shapes: a side column keeps to SIDE_COLUMN_MAX_PX, a tall narrow window
// gives the Board the width, and the board is whole in view with the page unscrolled. Read through the cards' boxes and the
// document's scroll size. A saved layout is measured again in a window more than 20% wider or narrower than the one it was
// measured or last saved in, read through the saved layout and the cards' boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CARD_PADDING_PX, CARDS, dragCardBar, dragColumnBar, LEFT_COLUMN_MIN_PX, readDeskInPage, RIGHT_COLUMN_MEASURED_MIN_PX, SIDE_COLUMN_MAX_PX, SLACK_PX, steady } from './desk-layout.mjs'
import { LAYOUT_KEY, LONG_RULES_PUZZLE, linkFromNewBoard, openSolvePage, puzzleSolveLinkInPage, setTheme, useBrowser, waitForDesk } from './page.mjs'
import { settleTo, stable } from './settle.mjs'

const browser = useBrowser()

const SIZES = [
  { width: 1024, height: 768 }, { width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
  { width: 1920, height: 600 }, { width: 1080, height: 1920 }, { width: 3440, height: 1440 }, { width: 3840, height: 2160 }
]
const SHORT_WIDE = { width: 1920, height: 600 }
const TALL_NARROW = { width: 1080, height: 1920 }

// LONG_RULES_PUZZLE on a grid so much taller than wide that a tall narrow window's Board, fitted to its height, leaves
// width beside it, which a desk that is not tall would share out to the side columns.
function tallGridLinkInPage ({ title, author, rules, tabs }) {
  document.getElementById('nb_size1').value = 3
  document.getElementById('nb_size2').value = 20
  for (const side of [1, 2, 3, 4]) document.getElementById(`nb_space${side}`).value = 0
  create_newboard()
  document.getElementById('saveinfotitle').value = title
  document.getElementById('saveinfoauthor').value = author
  document.getElementById('saveinforules').value = rules
  UserSettings.tab_settings = tabs
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

// Runs in the page: the Board card body's box and its grid's, the document's scroll size and the window's.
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

const uncutPinned = (page) => page.evaluate(() => window.deskReady.then((desk) => desk.fit.pinsCardWidthUncut()))

let link
let tallLink
const linkOf = async (inPage) => inPage === tallGridLinkInPage
  ? (tallLink ??= await linkFromNewBoard(browser(), inPage, LONG_RULES_PUZZLE))
  : (link ??= await linkFromNewBoard(browser(), inPage, LONG_RULES_PUZZLE))

describe('the desk on a fresh load at set window sizes', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport, inPage = puzzleSolveLinkInPage) {
    opened = await openSolvePage(browser(), await linkOf(inPage), { contextOptions: { viewport } })
    return opened.page
  }
  // Read once the desk has settled; the grid's box is read after it.
  const read = async (page) => ({ ...await steady(page, readDeskInPage, CARDS), ...await page.evaluate(gridInPage) })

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
    it(`puts the grid at the top of the Board card at 1080x1920, in ${theme}`, async () => {
      const page = await open(TALL_NARROW)
      await setTheme(page, theme)
      const { body, grid } = await read(page)
      assert.ok(grid.y - body.y <= CARD_PADDING_PX + SLACK_PX, `the grid is ${grid.y - body.y}px below the body's top`)
    })
  }

  it('keeps each side column at its least width, the right one at the uncut Pinned width, beside a grid that leaves blank at 1080x1920', async () => {
    const page = await open(TALL_NARROW, tallGridLinkInPage)
    const { cards, body, grid } = await read(page)
    assert.ok(Math.abs(cards.Mouse.w - LEFT_COLUMN_MIN_PX) <= SLACK_PX, `the left column is ${cards.Mouse.w}px wide`)
    const least = Math.max(RIGHT_COLUMN_MEASURED_MIN_PX, await uncutPinned(page))
    assert.ok(Math.abs(cards.Pinned.w - least) <= SLACK_PX, `the right column is ${cards.Pinned.w}px wide, not ${least}`)
    assert.ok(body.w - grid.w > 2 * CARD_PADDING_PX + 2 * SLACK_PX, `the Board keeps the width its grid cannot use: ${JSON.stringify([body, grid])}`)
  })
})

const LAPTOP = { width: 1366, height: 768 }
const BIG = { width: 2560, height: 1440 }
// A window less than 20% wider than LAPTOP.
const NEARBY = { width: 1500, height: 840 }
// Each less than 20% wider than the one before, the second over 20% wider than LAPTOP.
const STEP_WIDER = { width: 1570, height: 880 }
const STEP_WIDER_AGAIN = { width: 1800, height: 1000 }

const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LAYOUT_KEY)
const boxes = async (page) => {
  const { cards } = await steady(page, readDeskInPage, CARDS)
  return Object.fromEntries(Object.entries(cards).map(([name, c]) => [name, c && { w: c.w, h: c.h }]))
}
// A width a column bar set, scaled from the layout's desk width to `deskWidth` within its least width and the cap.
const scaled = (layout, side, deskWidth) =>
  Math.min(SIDE_COLUMN_MAX_PX, Math.max(LEFT_COLUMN_MIN_PX, Math.round(layout[side] * deskWidth / layout.deskWidth)))

describe('a saved layout in a window much wider or narrower than it was measured or saved in', () => {
  const contexts = []
  afterEach(async () => { await Promise.all(contexts.splice(0).map((context) => context.close())) })

  async function open (viewport) {
    const opened = await openSolvePage(browser(), await linkOf(puzzleSolveLinkInPage), { contextOptions: { viewport } })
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
  const store = (page, layout) => page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [LAYOUT_KEY, layout])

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
    const want = scaled(before, 'left', desk.w)
    assert.ok(want < SIDE_COLUMN_MAX_PX, `the scaled width ${want}px is under the cap a measure would reach`)
    assert.ok(Math.abs(cards.Mouse.w - want) <= SLACK_PX, `the left column is ${cards.Mouse.w}px, not ${want}`)
    const fresh = await freshBoxes(BIG)
    assert.ok(Math.abs(cards.Pinned.w - fresh.Pinned.w) <= SLACK_PX, `the right column is ${cards.Pinned.w}px, a fresh load's is ${fresh.Pinned.w}px`)
    assert.equal(Math.round((await saved(page)).left), want)
  })

  it('compares with the window of the last save: a drag in a window under 20% wider, reloaded under 20% wider again, measures nothing', async () => {
    const page = await open(LAPTOP)
    await boxes(page)
    const measured = await saved(page)
    await page.setViewportSize(STEP_WIDER)
    await boxes(page)
    await dragColumnBar(page, 'left', -40)
    const dragged = await saved(page)
    assert.ok(STEP_WIDER_AGAIN.width > measured.deskWidth * 1.2, 'the last window is over 20% wider than the first measure (the premise)')
    await reloadAt(page, STEP_WIDER_AGAIN)
    const { cards } = await steady(page, readDeskInPage, CARDS)
    assert.deepEqual(await saved(page), dragged)
    assert.ok(Math.abs(cards.Mouse.w - dragged.left) <= SLACK_PX, `the left column is ${cards.Mouse.w}px, not ${dragged.left}`)
  })

  it('keeps a folded card folded', async () => {
    const page = await open(LAPTOP)
    await boxes(page)
    await page.getByRole('button', { name: 'Fold Rules card' }).click()
    await reloadAt(page, BIG)
    await page.getByRole('button', { name: 'Unfold Rules card' }).waitFor()
    assert.deepEqual((await saved(page)).folded, ['rules'])
  })

  it('leaves a resize under 20% alone, and measures again once a resize over 20% stops', async () => {
    const page = await open(LAPTOP)
    await boxes(page)
    await dragCardBar(page, 'Rules', 30)
    const before = await saved(page)
    await page.setViewportSize(NEARBY)
    // The page acts on a resize only once it has been still a while; `stable` reads until the layout has stayed the same
    // for far longer than that.
    assert.deepEqual(await stable(() => saved(page)), before)
    await page.setViewportSize(BIG)
    const fresh = await freshBoxes(BIG)
    await settleTo(async () => JSON.stringify(await boxes(page)), JSON.stringify(fresh))
    assert.ok((await saved(page)).deskWidth > before.deskWidth * 1.2)
  })

  const LAYOUT = { left: 500, right: 450, heights: { mouse: 220 }, folded: ['pins'] }
  for (const deskWidth of [undefined, 0, -5, 'wide']) {
    it(`keeps a layout whose recorded size is ${JSON.stringify(deskWidth) ?? 'missing'} exactly on its first load, records that window, and measures it again in one over 20% wider`, async () => {
      const page = await open(LAPTOP)
      await store(page, { ...LAYOUT, deskWidth })
      await reloadAt(page, LAPTOP)
      const { desk } = await steady(page, readDeskInPage, CARDS)
      const first = await saved(page)
      assert.deepEqual({ left: first.left, right: first.right, heights: first.heights, folded: first.folded }, LAYOUT)
      assert.equal(first.deskWidth, desk.w, 'the window it loaded in is recorded')
      await reloadAt(page, BIG)
      const fresh = await freshBoxes(BIG)
      await settleTo(async () => JSON.stringify((await boxes(page)).Mouse), JSON.stringify(fresh.Mouse))
      assert.deepEqual((await saved(page)).heights, {})
    })
  }

  it('takes the side whose bar moved last as set by hand in a layout saved before that was recorded', async () => {
    const page = await open(LAPTOP)
    await store(page, { left: 300, right: 450, lastBar: 'left' })
    await reloadAt(page, LAPTOP)
    await boxes(page)
    const first = await saved(page)
    assert.deepEqual(first.byHand, ['left'])
    await reloadAt(page, BIG)
    const { desk, cards } = await steady(page, readDeskInPage, CARDS)
    const want = scaled(first, 'left', desk.w)
    assert.ok(Math.abs(cards.Mouse.w - want) <= SLACK_PX, `the left column is ${cards.Mouse.w}px, not ${want}`)
    const fresh = await freshBoxes(BIG)
    assert.ok(Math.abs(cards.Pinned.w - fresh.Pinned.w) <= SLACK_PX, `the right column is ${cards.Pinned.w}px, a fresh load's is ${fresh.Pinned.w}px`)
  })
})
