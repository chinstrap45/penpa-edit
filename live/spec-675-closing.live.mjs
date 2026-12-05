// The closing check of spec #675 (docked desk): one pass over the spec's acceptance criteria on `solve.html`, as a solver
// drives the page, read through the cards' boxes. Run once for the closing check, then sorted into the ordinary files.
//
// Blind to: phones and tablets, and anything `TESTING.md`'s links exercise that no test opens; upstream's in-browser Mocha page
// (`npm run test:browser`), `npm run time:solve`, `npm run measure` and `npm run fuzz:ui` (so #681's 10-minute focused fuzz
// run and the #673 replay path are not run here; the fuzz's own rules and actions are in `live/ui-fuzz.live.mjs`). Also
// blind to the look: the bars, fold arrows and drop line judged on screenshots in light and dark at 1366x768 and
// 1920x1000 against the picked mock, and a real browser profile that used the free desk.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  assertNear, BAR_KEY_STEP_PX, CARDS, cardBar, columnBar, DESK_MARGIN_PX, dockedFaults, dragCardBar, dragColumnBar, FAR_PX, liftCard,
  LONG_NAMED_PIN, moveCard, MOUSE_MIN_HEIGHT_PX, readDeskInPage, RULES_MIN_HEIGHT_PX, slotPoint, steady, tabTo
} from './desk-layout.mjs'
import {
  CLOSED_KEY_SUFFIX, FREE_LAYOUT_KEY, linkFromNewBoard, loadLink, LONG_RULES_PUZZLE, openSolvePage, puzzleSolveLinkInPage,
  resetLayoutInSettings, setTheme, showRecent, toggleInCardsMenu, useBrowser, waitForDesk
} from './page.mjs'
import { cutPins, pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const DESKTOP = { width: 1920, height: 1000 }
const SAVED_AT = { width: 1920, height: 950 }
const LAPTOP_WIDE = { width: 1600, height: 900 }
const SQUARE_ISH = { width: 1280, height: 1000 }
const NARROW = { width: 1280, height: 800 }
const TOO_NARROW = { width: 760, height: 700 }
// #689's widths at 1600x900 with a blank band beside the grid: each side column must keep more.
const SQUEEZED = { left: 426, right: 280 }
const GRID_STEP_PX = 12
const OTHER_PUZZLE = { ...LONG_RULES_PUZZLE, size: 8, rules: 'Shade some cells.' }
const ONE_COLUMN = { left: ['Rules', 'Pinned', 'Mode', 'Mouse'], right: ['Recent'] }

const links = new Map()
const linkFor = (puzzle) => {
  const key = JSON.stringify(puzzle)
  if (!links.has(key)) links.set(key, linkFromNewBoard(browser(), puzzleSolveLinkInPage, puzzle))
  return links.get(key)
}
const readDesk = (page) => steady(page, readDeskInPage, CARDS)
const columns = ({ cards }) => ({ left: cards.Mouse.w, board: cards.Board.w, right: cards.Pinned.w })
const readColumns = async (page) => columns(await readDesk(page))
const close = (page, name) => page.getByRole('button', { name: `Close ${name} card` }).click()
const reload = async (page) => { await page.reload(); await waitForDesk(page) }

function readGridInPage () {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  const style = getComputedStyle(body)
  const room = body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  return { blank: room - body.firstElementChild.getBoundingClientRect().width, cut: Math.max(0, body.scrollWidth - body.clientWidth, body.scrollHeight - body.clientHeight) }
}
const assertGridWhole = async (page) => {
  const grid = await steady(page, readGridInPage)
  assert.ok(grid.blank < GRID_STEP_PX && grid.cut === 0, JSON.stringify(grid))
}
const cutChips = (page) => page.getByRole('region', { name: 'Pinned', exact: true }).evaluate((card) => {
  const view = card.querySelector('.ui-body').getBoundingClientRect()
  return [...card.querySelectorAll('.ui-chip')].filter((chip) => {
    const box = chip.getBoundingClientRect()
    return box.top < view.top - 1 || box.bottom > view.bottom + 1
  }).map((chip) => chip.textContent)
})

async function pinLongName (page) {
  const pins = await pinChips(page).count()
  await page.evaluate((tool) => window.pinList.list.replace([...window.pinList.list.snapshot(), tool]), LONG_NAMED_PIN)
  await settleTo(() => pinChips(page).count(), pins + 1)
}

describe('spec #675: the docked desk', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = LAPTOP, puzzle = LONG_RULES_PUZZLE, setup) {
    opened = await openSolvePage(browser(), await linkFor(puzzle), { contextOptions: { viewport }, setup })
    return opened.page
  }

  it('#676: opens docked in both themes at both sizes, keeps its boxes through a pin and a reload, and one layout for every puzzle', async () => {
    for (const viewport of [LAPTOP, DESKTOP]) {
      const page = await open(viewport)
      await showRecent(page)
      for (const theme of ['light', 'dark']) {
        await setTheme(page, theme)
        assert.deepEqual(dockedFaults(await readDesk(page)), [], `${theme} at ${viewport.width}x${viewport.height}`)
      }
      await opened.context.close()
    }
    const page = await open(DESKTOP)
    const first = await readDesk(page)
    await pinLongName(page)
    const pinned = await readDesk(page)
    await reload(page)
    assert.deepEqual(await readDesk(page), pinned)
    await loadLink(page, await linkFor(OTHER_PUZZLE))
    const other = await readColumns(page)
    assert.deepEqual({ left: other.left, right: other.right }, { left: columns(first).left, right: columns(first).right })
    await resetLayoutInSettings(page)
    assert.notDeepEqual(await readColumns(page), other, 'Reset layout measures both columns again')
    const before = await readDesk(page)
    for (const name of ['Rules', 'Mouse']) await close(page, name)
    const gone = await readDesk(page)
    assert.equal(gone.cards.Board.w, before.cards.Board.w + before.cards.Mouse.w + DESK_MARGIN_PX)
  })

  it('#676: opens a browser holding a free-desk layout on the docked default, a closed card still closed', async () => {
    const fresh = await readDesk(await open())
    await opened.context.close()
    const free = { rules: { x: 400, y: 300, w: 330, h: 222, vw: 1366, vh: 708, hw: 1, hh: 1, placed: 1 }, puzzle: 'any' }
    const page = await open(LAPTOP, LONG_RULES_PUZZLE, (context) => context.addInitScript(([key, layout, closed]) => {
      localStorage.setItem(key, layout)
      localStorage.setItem(closed, '1')
    }, [FREE_LAYOUT_KEY, JSON.stringify(free), `chinstrap-solve-mouse${CLOSED_KEY_SUFFIX}`]))
    const desk = await readDesk(page)
    assert.equal(desk.cards.Mouse, null)
    assert.deepEqual(dockedFaults(desk), [])
    assert.deepEqual(desk.cards.Pinned, fresh.cards.Pinned)
  })

  it('#677 and #689: column bars drag, step by key, keep through a reload, and a narrow window gives the Board\'s blank first', async () => {
    const page = await open(SAVED_AT)
    const before = await readColumns(page)
    await dragColumnBar(page, 'right', -60)
    const dragged = await readDesk(page)
    assertNear(columns(dragged).right, before.right + 60, 'the right column')
    assertNear(columns(dragged).board, before.board - 60, 'the Board')
    await reload(page)
    assert.deepEqual(await readDesk(page), dragged)
    await page.getByRole('button', { name: 'Settings', exact: true }).focus()
    await tabTo(page, columnBar(page, 'left'))
    const keyed = await readColumns(page)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    assertNear((await readColumns(page)).left, keyed.left - 2 * BAR_KEY_STEP_PX, 'the left column')
    const saved = await readColumns(page)
    await page.setViewportSize(NARROW)
    await page.setViewportSize(SAVED_AT)
    assert.deepEqual(await readColumns(page), saved)
    await page.setViewportSize(LAPTOP_WIDE)
    const narrowed = await readDesk(page)
    assert.deepEqual(dockedFaults(narrowed), [])
    assert.ok(columns(narrowed).left > SQUEEZED.left && columns(narrowed).right > SQUEEZED.right, JSON.stringify(columns(narrowed)))
    await assertGridWhole(page)
    for (const viewport of [LAPTOP, SQUARE_ISH]) {
      await page.setViewportSize(viewport)
      assert.deepEqual(await cutPins(page), [], `${viewport.width}x${viewport.height}`)
      await assertGridWhole(page)
    }
    await page.setViewportSize(SAVED_AT)
    assert.deepEqual(await readColumns(page), saved)
    await page.setViewportSize(TOO_NARROW)
    assert.deepEqual(await cutPins(page), [])
    await page.mouse.move(TOO_NARROW.width / 2, TOO_NARROW.height / 2)
    await page.mouse.wheel(TOO_NARROW.width, 0)
    await settleTo(() => page.locator('.ui-desk').evaluate((desk) => desk.scrollLeft > 0), true, 'a sideways wheel scrolls the desk')
  })

  it('#678: card bars drag and step by key, stop at the least heights, keep through a reload and go on Reset layout', async () => {
    const page = await open(DESKTOP)
    const content = await readDesk(page)
    await dragCardBar(page, 'Rules', 80)
    const dragged = await readDesk(page)
    assertNear(dragged.cards.Rules.h, content.cards.Rules.h + 80, 'Rules')
    assertNear(dragged.cards.Mouse.h, content.cards.Mouse.h - 80, 'Mouse')
    await reload(page)
    assert.deepEqual(await readDesk(page), dragged)
    await cardBar(page, 'Rules').focus()
    await page.keyboard.press('ArrowUp')
    assertNear((await readDesk(page)).cards.Rules.h, dragged.cards.Rules.h - BAR_KEY_STEP_PX, 'Rules after ArrowUp')
    await dragCardBar(page, 'Rules', -FAR_PX)
    assertNear((await readDesk(page)).cards.Rules.h, RULES_MIN_HEIGHT_PX, 'Rules at its least')
    await dragCardBar(page, 'Rules', FAR_PX)
    assertNear((await readDesk(page)).cards.Mouse.h, MOUSE_MIN_HEIGHT_PX, 'Mouse at its least')
    await resetLayoutInSettings(page)
    assert.deepEqual(await readDesk(page), content)
  })

  it('#678: an over-full column cuts no chip, and a folded card hides its body buttons', async () => {
    const page = await open(LAPTOP)
    await moveCard(page, 'Pinned', 'below', 'Rules')
    await moveCard(page, 'Mode', 'below', 'Pinned')
    assert.deepEqual(dockedFaults(await readDesk(page), ONE_COLUMN), [])
    assert.deepEqual(await cutChips(page), [])
    for (const [name, button] of [['Rules', 'Bigger rules text'], ['Pinned', 'Unpin all']]) {
      const body = page.getByRole('button', { name: button, exact: true })
      await page.getByRole('button', { name: `Fold ${name} card`, exact: true }).click()
      await settleTo(() => body.isVisible(), false, `${button} hidden`)
      await page.getByRole('button', { name: `Unfold ${name} card`, exact: true }).click()
      await settleTo(() => body.isVisible(), true, `${button} back`)
    }
  })

  it('#679: moves a card by its title bar, cancels on Escape, empties and refills a column, and reopens a card in its slot', async () => {
    const page = await open(LAPTOP)
    await showRecent(page)
    const start = await readDesk(page)
    await liftCard(page, 'Mouse', await slotPoint(page, 'Mode', 'below'))
    assert.equal(await page.locator('.ui-drop-line').isVisible(), true, 'the drop line shows')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    assert.deepEqual(await readDesk(page), start)
    await moveCard(page, 'Mouse', 'below', 'Mode')
    const mouseRight = { left: ['Rules'], right: ['Pinned', 'Mode', 'Mouse', 'Recent'] }
    assert.deepEqual(dockedFaults(await readDesk(page), mouseRight), [])
    await reload(page)
    await showRecent(page)
    const moved = await readDesk(page)
    assert.deepEqual(dockedFaults(moved, mouseRight), [])
    await close(page, 'Mouse')
    await toggleInCardsMenu(page, 'Mouse')
    assert.deepEqual(await readDesk(page), moved)
    await moveCard(page, 'Rules', 'below', 'Recent')
    const empty = await readDesk(page)
    // Five cards are taller than this column, so it scrolls; Rules is in it.
    assert.equal(empty.cards.Rules.x, empty.cards.Pinned.x)
    assert.ok(empty.cards.Board.w > moved.cards.Board.w, 'the Board takes the left column\'s width')
    const board = empty.cards.Board
    await liftCard(page, 'Rules', { x: board.x + 20, y: board.y + board.h / 2 })
    await page.mouse.up()
    assert.deepEqual(dockedFaults(await readDesk(page), { left: ['Rules'], right: ['Pinned', 'Mode', 'Mouse', 'Recent'] }), [])
    await resetLayoutInSettings(page)
    assert.deepEqual(dockedFaults(await readDesk(page)), [])
  })

  it('#680: folds by the arrow and by a double-click, keeps it through a reload, works from the keyboard, and Reset layout unfolds', async () => {
    const page = await open(LAPTOP)
    await showRecent(page)
    const before = await readDesk(page)
    await page.getByRole('button', { name: 'Fold Mode card', exact: true }).click()
    const folded = await readDesk(page)
    assertNear(folded.cards.Recent.h - before.cards.Recent.h, before.cards.Mode.h - folded.cards.Mode.h, 'what Recent grew by')
    await reload(page)
    await showRecent(page)
    assert.deepEqual(await readDesk(page), folded)
    const title = page.getByRole('region', { name: 'Pinned', exact: true }).getByRole('heading', { name: 'Pinned' })
    await title.dblclick()
    await settleTo(() => page.getByRole('button', { name: 'Unfold Pinned card', exact: true }).count(), 1, 'Pinned folds')
    await title.dblclick()
    await settleTo(() => page.getByRole('button', { name: 'Fold Pinned card', exact: true }).count(), 1, 'Pinned unfolds')
    await page.getByRole('button', { name: 'Fold Rules card', exact: true }).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => page.getByRole('button', { name: 'Unfold Rules card', exact: true }).count(), 1, 'Rules folds from the keyboard')
    await resetLayoutInSettings(page)
    await showRecent(page)
    assert.deepEqual(await readDesk(page), before)
  })
})
