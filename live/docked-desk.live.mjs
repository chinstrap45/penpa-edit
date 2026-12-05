// The docked desk of `solve.html`: a side column, the Board and a side column filling the window, one layout for every
// puzzle, its column widths measured only on a first visit and on Reset layout. Read through the cards' boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CARDS, dockedFaults, dragFrom, headPoint, LEFT_CARDS, readDeskInPage, RIGHT_CARDS, steady } from './desk-layout.mjs'
import { CLOSED_KEY_SUFFIX, FREE_LAYOUT_KEY, LAYOUT_KEY, LONG_RULES_PUZZLE, linkFromNewBoard, loadLink, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, setTheme, showRecent, useBrowser, waitForDesk } from './page.mjs'
import { pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const DESKTOP = { width: 1920, height: 1000 }
const OTHER_PUZZLE = { ...LONG_RULES_PUZZLE, size: 8, rules: 'Shade some cells.' }
// "Arrow, graphic, in a circle": two columns of it are wider than the least right column.
const LONG_NAMED_PIN = { mode: 'symbol', submode: 'arrow_GP_C', style: null }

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

const closeCard = (page, name) => page.getByRole('button', { name: `Close ${name} card` }).click()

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

  it('does not move a card dragged by its title bar', async () => {
    const page = await open()
    const before = await readDesk(page)
    for (const name of ['Rules', 'Board', 'Mode']) await dragFrom(page, await headPoint(page, name), 120, 90)
    assert.deepEqual(await readDesk(page), before)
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

  it('keeps the column widths through a window made smaller and back', async () => {
    const page = await open(DESKTOP)
    const first = await readDesk(page)
    await page.setViewportSize({ width: 1600, height: 900 })
    const smaller = await readDesk(page)
    assert.deepEqual(widths(smaller), widths(first))
    assert.deepEqual(dockedFaults(smaller), [])
    await page.setViewportSize(DESKTOP)
    assert.deepEqual(widths(await readDesk(page)), widths(first))
  })

  it('measures both columns again from their content on Reset layout', async () => {
    const page = await open(DESKTOP, OTHER_PUZZLE)
    const first = widths(await readDesk(page))
    // Long rules and a long-named pin, which both columns were not measured for.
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

  for (const [side, names] of [['left', LEFT_CARDS], ['right', ['Pinned', 'Mode']]]) {
    it(`removes the ${side} column when its cards are all closed, and the Board takes its width`, async () => {
      const page = await open()
      const before = await readDesk(page)
      for (const name of names) await closeCard(page, name)
      const after = await readDesk(page)
      assert.deepEqual([...LEFT_CARDS, ...RIGHT_CARDS].filter((name) => names.includes(name) && after.cards[name]), [])
      assert.equal(after.cards.Board.w, before.cards.Board.w + before.cards[names[0]].w + 14)
      assert.deepEqual(dockedFaults(after), [])
      await page.reload()
      await waitForDesk(page)
      assert.deepEqual(await readDesk(page), after)
    })
  }

  it('measures a column the first time it shows, when its cards were closed on the first visit', async () => {
    const page = await open(DESKTOP, OTHER_PUZZLE)
    // As a first visit with both cards closed: no saved layout.
    await page.evaluate(([layout, closed]) => {
      localStorage.removeItem(layout)
      closed.forEach((key) => localStorage.setItem(key, '1'))
    }, [LAYOUT_KEY, [`chinstrap-solve-rules${CLOSED_KEY_SUFFIX}`, `chinstrap-solve-mouse${CLOSED_KEY_SUFFIX}`]])
    await page.reload()
    await waitForDesk(page)
    const right = (await readDesk(page)).cards.Pinned.w
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Mouse' }).click()
    await page.keyboard.press('Escape')
    const shown = await readDesk(page)
    assert.deepEqual(dockedFaults(shown), [])
    assert.equal(shown.cards.Pinned.w, right)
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
    assert.ok(desk.cards.Rules.h >= 0.54 * column, `Rules is ${desk.cards.Rules.h}px of ${column}px`)
  })
})
