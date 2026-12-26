import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CARDS, dockedFaults, LONG_NAMED_PIN, outside, overlapping, readDeskInPage, readHeaderInPage, RIGHT_CARDS, RULES_SHARE, SLACK_PX, steady } from './desk-layout.mjs'
import { cellSize, LONG_RULES_PUZZLE, linkFromNewBoard, loadLink, openPenpa, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, savedSetting, setTheme, showRecent, toggleInCardsMenu, useBrowser, waitForDesk, saveSetting } from './page.mjs'
import { cutPins, pinChips } from './pin-card.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { settleTo } from './settle.mjs'

const FREE_LAYOUT_KEY = 'chinstrap-solve-layout-v1'
// The end of the key each closed card had before the settings store.
const CLOSED_KEY_SUFFIX = '-closed-v1'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const DESKTOP = { width: 1920, height: 1000 }
const OTHER_PUZZLE = { ...LONG_RULES_PUZZLE, size: 8, rules: 'Shade some cells.' }

const links = new Map()
function linkFor (puzzle) {
  const key = JSON.stringify(puzzle)
  if (!links.has(key)) links.set(key, linkFromNewBoard(browser(), puzzleSolveLinkInPage, puzzle))
  return links.get(key)
}

const readDesk = (page) => steady(page, readDeskInPage, CARDS)
const widths = ({ cards }) => ({ left: cards.Mouse.w, right: cards.Pinned.w })

async function pinAlso (page, tool) {
  const pins = await pinChips(page).count()
  await page.evaluate((added) => window.pinList.list.replace([...window.pinList.list.snapshot(), added]), tool)
  await settleTo(() => pinChips(page).count(), pins + 1)
}

const closeCard = (page, name) => page.getByRole('button', { name: `Close the ${name} card` }).click()

function readLooksInPage () {
  return {
    ground: getComputedStyle(document.querySelector('.ui-desk')).backgroundImage,
    shadows: [...document.querySelectorAll('section.ui-card')].map((card) => getComputedStyle(card).boxShadow)
  }
}

describe('the docked desk', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = LAPTOP, puzzle = LONG_RULES_PUZZLE, setup) {
    opened = await openSolvePage(browser(), await linkFor(puzzle), { contextOptions: { viewport }, setup })
    return opened.page
  }

  for (const viewport of [LAPTOP, DESKTOP]) {
    it(`opens on three columns in the default order, with no gap and no overlap, in light and dark, at ${viewport.width}x${viewport.height}`, async () => {
      const page = await open(viewport)
      await showRecent(page)
      for (const theme of ['light', 'dark']) {
        await setTheme(page, theme)
        const desk = await readDesk(page)
        assert.deepEqual(CARDS.filter((name) => !desk.cards[name]), [], 'every card shows')
        assert.deepEqual(dockedFaults(desk), [], theme)
        assert.deepEqual(await page.evaluate(readLooksInPage), { ground: 'none', shadows: CARDS.map(() => 'none') }, theme)
      }
    })
  }

  it('gives the bottom card the rest of its column while Recent is empty, and moves no card above when Recent arrives', async () => {
    const page = await open()
    const before = await readDesk(page)
    assert.equal(before.cards.Recent, null)
    assert.deepEqual(dockedFaults(before), [])
    await showRecent(page)
    const after = await readDesk(page)
    assert.deepEqual(after.cards.Pinned, before.cards.Pinned)
    assert.equal(after.cards.Mode.y, before.cards.Mode.y)
    assert.ok(after.cards.Mode.h < before.cards.Mode.h, `Mode was ${before.cards.Mode.h}px and is ${after.cards.Mode.h}px`)
  })

  it('keeps every card\'s box through a reload after a long-named tool is pinned', async () => {
    const page = await open()
    await readDesk(page)
    await pinAlso(page, LONG_NAMED_PIN)
    const pinned = await readDesk(page)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), pinned)
  })

  it('opens a second puzzle with the same column widths', async () => {
    const page = await open(DESKTOP)
    const first = widths(await readDesk(page))
    await loadLink(page, await linkFor(OTHER_PUZZLE))
    assert.deepEqual(widths(await readDesk(page)), first)
  })

  it('narrows the Board and the side columns in a window made smaller, and gives the column widths back', async () => {
    const page = await open(DESKTOP)
    const first = await readDesk(page)
    await page.setViewportSize({ width: 1600, height: 900 })
    const smaller = await readDesk(page)
    assert.ok(smaller.cards.Board.w < first.cards.Board.w, `the Board is ${smaller.cards.Board.w}px`)
    assert.ok(widths(smaller).left < widths(first).left, `the left column is ${widths(smaller).left}px`)
    assert.deepEqual(dockedFaults(smaller), [])
    await page.setViewportSize(DESKTOP)
    assert.deepEqual(widths(await readDesk(page)), widths(first))
  })

  it('measures both columns again from their content on Reset layout', async () => {
    const page = await open(DESKTOP, OTHER_PUZZLE)
    const first = widths(await readDesk(page))
    await loadLink(page, await linkFor(LONG_RULES_PUZZLE))
    await pinAlso(page, LONG_NAMED_PIN)
    assert.deepEqual(widths(await readDesk(page)), first)
    await resetLayoutInSettings(page)
    const reset = await readDesk(page)
    assert.ok(reset.cards.Pinned.w > first.right, `the right column was ${first.right}px and is ${reset.cards.Pinned.w}px`)
    assert.notEqual(reset.cards.Mouse.w, first.left)
    assert.deepEqual(dockedFaults(reset), [])
  })

  it('opens a browser holding a free-desk layout on the docked default, a card closed before still closed', async () => {
    const free = { rules: { x: 400, y: 300, w: 330, h: 222, vw: 1366, vh: 708, hw: 1, hh: 1, placed: 1 } }
    free.mode = { ...free.rules, x: 40 }
    const fresh = await readDesk(await open())
    await opened.context.close()
    const page = await open(LAPTOP, LONG_RULES_PUZZLE, (context) => context.addInitScript(([key, layout, closed]) => {
      localStorage.setItem(key, layout)
      localStorage.setItem(closed, '1')
    }, [FREE_LAYOUT_KEY, JSON.stringify({ ...free, puzzle: 'any' }), `chinstrap-solve-mouse${CLOSED_KEY_SUFFIX}`]))
    const desk = await readDesk(page)
    assert.equal(desk.cards.Mouse, null)
    assert.deepEqual(dockedFaults(desk), [])
    assert.deepEqual(desk.cards.Pinned, fresh.cards.Pinned)
    assert.equal(desk.cards.Rules.x, fresh.cards.Rules.x)
  })

  it('narrows the right side to its controls when its cards are all closed, and the Board takes the rest', async () => {
    const page = await open()
    const before = await readDesk(page)
    for (const name of ['Pinned', 'Mode']) await closeCard(page, name)
    const after = await readDesk(page)
    assert.deepEqual(RIGHT_CARDS.filter((name) => after.cards[name]), [])
    assert.ok(after.corner.w < before.corner.w, JSON.stringify(after.corner))
    assert.equal(after.cards.Board.w, before.cards.Board.w + before.corner.w - after.corner.w)
    assert.deepEqual(dockedFaults(after), [])
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), after)
  })

  it('measures the left column beside the right side\'s controls, whose room the Board does not give up', async () => {
    const page = await open(LAPTOP)
    await saveSetting(page, 'layout', undefined)
    await saveSetting(page, 'closedCards', ['pins', 'mode'])
    await page.reload()
    await waitForDesk(page)
    await readDesk(page)
    assert.equal(await cellSize(page), 64)
  })

  it('measures a column the first time it shows, when its cards were closed on the first visit', async () => {
    const page = await open(DESKTOP, OTHER_PUZZLE)
    await saveSetting(page, 'layout', undefined)
    await saveSetting(page, 'closedCards', ['pins', 'mode'])
    await page.reload()
    await waitForDesk(page)
    const left = (await readDesk(page)).cards.Mouse.w
    await toggleInCardsMenu(page, 'Pinned')
    const shown = await readDesk(page)
    assert.deepEqual(dockedFaults(shown), [])
    assert.equal(shown.cards.Mouse.w, left)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), shown)
  })

  it('lets the Rules text grow inside its column, every card still docked', async () => {
    const page = await open()
    const bigger = page.getByRole('button', { name: 'Bigger rules text' })
    while (await bigger.isEnabled()) await bigger.click()
    const desk = await readDesk(page)
    assert.deepEqual(dockedFaults(desk), [])
    const column = desk.cards.Rules.h + desk.cards.Mouse.h
    assert.ok(desk.cards.Rules.h >= RULES_SHARE * column - SLACK_PX, `Rules is ${desk.cards.Rules.h}px of ${column}px`)
  })
})

describe('the default column widths', () => {
  // How far the Board card's body may be from a square, and the least 9x9 cell, in each window.
  const SQUARE_SLACK_PX = 10
  const SQUARES = [[{ width: 1366, height: 768 }, 69], [{ width: 1440, height: 800 }, 73]]
  const NINE = { ...LONG_RULES_PUZZLE, size: 9 }
  const bodyInPage = () => {
    const { width, height } = document.querySelector('.ui-card-board .ui-body').getBoundingClientRect()
    return { width, height }
  }
  const openers = {
    solve: async (viewport) => openSolvePage(browser(), await linkFor(NINE), { contextOptions: { viewport } }),
    setter: async (viewport) => {
      const opened = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 9 }), { edit: true, contextOptions: { viewport } })
      await waitForDesk(opened.page)
      return opened
    }
  }
  const measuredAt = async (viewport, puzzle) => {
    const { context, page } = await openSolvePage(browser(), await linkFor(puzzle), { contextOptions: { viewport } })
    const measured = widths(await readDesk(page))
    await context.close()
    return measured
  }

  for (const [viewport, leastCell] of SQUARES) {
    for (const [name, open] of Object.entries(openers)) {
      it(`leave the Board's body square on the ${name} page at ${viewport.width}x${viewport.height}, no control over another and no pin's name cut`, async () => {
        const { page } = await open(viewport)
        await readDesk(page)
        const { width, height } = await page.evaluate(bodyInPage)
        assert.ok(Math.abs(width - height) <= SQUARE_SLACK_PX, `the body is ${width}x${height}`)
        const cell = await cellSize(page)
        assert.ok(cell >= leastCell, `the cell is ${cell}px`)
        const head = await steady(page, readHeaderInPage)
        assert.deepEqual([overlapping(head), outside(head)], [[], []])
        assert.deepEqual(await cutPins(page), [])
      })
    }
  }

  for (const viewport of [LAPTOP, DESKTOP]) {
    it(`are the same for a wide grid, a tall grid and one with no rules as for a 9x9 at ${viewport.width}x${viewport.height}`, async () => {
      const nine = await measuredAt(viewport, NINE)
      for (const other of [{ ...NINE, size: 20, rows: 5 }, { ...NINE, size: 5, rows: 20 }, { ...NINE, rules: '' }]) {
        assert.deepEqual(await measuredAt(viewport, other), nine, `${other.size}x${other.rows ?? other.size}, rules: ${Boolean(other.rules)}`)
      }
    })
  }

  // What the page saved before the Board was measured as a square.
  const OLD_LAYOUT = { left: 300, right: 370, board: 640, heights: {}, folded: [], deskWidth: LAPTOP.width }

  async function openWithLayout (layout) {
    const { page } = await openers.solve(LAPTOP)
    await readDesk(page)
    await saveSetting(page, 'layout', layout)
    await page.reload()
    await waitForDesk(page)
    return page
  }

  it('replace widths measured before the Board was square, once', async () => {
    const page = await openWithLayout({ ...OLD_LAYOUT, byHand: [] })
    const fresh = await measuredAt(LAPTOP, NINE)
    assert.deepEqual(widths(await readDesk(page)), fresh)
    await pinAlso(page, LONG_NAMED_PIN)
    await page.setViewportSize(SQUARES[1][0])
    await page.reload()
    await waitForDesk(page)
    await readDesk(page)
    const { left, right } = await savedSetting(page, 'layout')
    assert.deepEqual({ left, right }, fresh, 'a later load in a window under 20% wider measures nothing')
  })

  it('leave a width set by hand before the Board was square, and measure the other side', async () => {
    const page = await openWithLayout({ ...OLD_LAYOUT, lastBar: 'left', byHand: ['left'] })
    assert.deepEqual(widths(await readDesk(page)), { left: OLD_LAYOUT.left, right: (await measuredAt(LAPTOP, NINE)).right })
  })
})
