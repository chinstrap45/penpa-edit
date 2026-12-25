// A side card of the docked desk moved to another slot by its title bar. Read through the cards' boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CARDS, DESK_MARGIN_PX, dockedFaults, headPoint, liftCard, moveCard, readDeskInPage, slotPoint, steady } from './desk-layout.mjs'
import { addContrastHelpers, linkFromNewBoard, LONG_RULES_PUZZLE, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, setTheme, showRecent, toggleInCardsMenu, useBrowser, waitForDesk, WCAG_GRAPHIC } from './page.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const TALLER = { width: 1366, height: 820 }
const MOUSE_RIGHT = { left: ['Rules'], right: ['Pinned', 'Mode', 'Mouse', 'Recent'] }
const ALL_RIGHT = { left: [], right: ['Pinned', 'Mode', 'Recent', 'Rules', 'Mouse'] }

let link

const readDesk = (page) => steady(page, readDeskInPage, CARDS)

const dropLine = (page) => page.locator('.ui-drop-line')

// The drop line's contrast against what it lies on, as the desk is drawn.
const lineRatio = (page) => dropLine(page).evaluate((node) => {
  const { parse, over, ratio } = window.__helpers()
  const ground = parse(getComputedStyle(document.querySelector('.ui-desk')).backgroundColor)
  return ratio(over(parse(getComputedStyle(node).backgroundColor), ground), ground)
})

describe('moving a card on the docked desk', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open () {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: LAPTOP } })
    await showRecent(opened.page)
    return opened.page
  }

  async function reload (page) {
    await page.reload()
    await waitForDesk(page)
    await showRecent(page)
  }

  it('moves Mouse to the right column under Mode, and a reload keeps it there', async () => {
    const page = await open()
    await moveCard(page, 'Mouse', 'below', 'Mode')
    const moved = await readDesk(page)
    assert.deepEqual(dockedFaults(moved, MOUSE_RIGHT), [])
    await reload(page)
    assert.deepEqual(dockedFaults(await readDesk(page), MOUSE_RIGHT), [])
  })

  it('moves a card up within its own column', async () => {
    const page = await open()
    await moveCard(page, 'Mouse', 'above', 'Rules')
    assert.deepEqual(dockedFaults(await readDesk(page), { left: ['Mouse', 'Rules'] }), [])
  })

  it('shows a drop line in the slot, and Escape leaves every card where it was', async () => {
    const page = await open()
    const before = await readDesk(page)
    await liftCard(page, 'Mouse', await slotPoint(page, 'Mode', 'below'))
    const line = await dropLine(page).boundingBox()
    const { Mode: mode, Recent: recent } = before.cards
    assert.ok(line.y >= mode.y + mode.h - 1 && line.y + line.height <= recent.y + 1, `the line is at ${line.y}, Mode ends at ${mode.y + mode.h} and Recent starts at ${recent.y}`)
    assert.equal(line.x, mode.x)
    assert.equal(line.width, mode.w)
    await page.keyboard.press('Escape')
    await dropLine(page).waitFor({ state: 'hidden' })
    const point = await slotPoint(page, 'Pinned', 'above')
    await page.mouse.move(point.x, point.y)
    await dropLine(page).waitFor({ state: 'hidden' })
    await page.mouse.up()
    assert.deepEqual(await readDesk(page), before)
  })

  it('offers no slot over the Board, and does not move the Board', async () => {
    const page = await open()
    const before = await readDesk(page)
    const { x, y, w, h } = before.cards.Board
    await liftCard(page, 'Mouse', { x: x + w / 2, y: y + h / 2 })
    await dropLine(page).waitFor({ state: 'hidden' })
    await page.mouse.up()
    await liftCard(page, 'Board', await slotPoint(page, 'Mode', 'below'))
    await dropLine(page).waitFor({ state: 'hidden' })
    await page.mouse.up()
    assert.deepEqual(await readDesk(page), before)
  })

  it('removes the left column when Rules and Mouse leave it, and brings it back when one returns', async () => {
    const page = await open()
    // Tall enough for all five cards in one column: at 768 they are over it by a few pixels, and it scrolls.
    await page.setViewportSize(TALLER)
    const before = await readDesk(page)
    await moveCard(page, 'Rules', 'below', 'Recent')
    await moveCard(page, 'Mouse', 'below', 'Rules')
    const gone = await readDesk(page)
    assert.deepEqual(dockedFaults(gone, ALL_RIGHT), [])
    assert.equal(gone.cards.Board.w, before.cards.Board.w + before.cards.Mouse.w + DESK_MARGIN_PX)
    await liftCard(page, 'Mouse', { x: gone.cards.Board.x + 20, y: gone.cards.Board.y + gone.cards.Board.h / 2 })
    assert.equal((await dropLine(page).boundingBox()).width, before.cards.Mouse.w)
    await page.mouse.up()
    const back = await readDesk(page)
    assert.deepEqual(dockedFaults(back, { left: ['Mouse'], right: ['Pinned', 'Mode', 'Recent', 'Rules'] }), [])
    assert.equal(back.cards.Mouse.w, before.cards.Mouse.w)
  })

  it('fits every card in one column with one of them folded', async () => {
    const page = await open()
    await page.getByRole('button', { name: 'Fold the Pinned card', exact: true }).click()
    await moveCard(page, 'Rules', 'below', 'Recent')
    await moveCard(page, 'Mouse', 'below', 'Rules')
    assert.deepEqual(dockedFaults(await readDesk(page), ALL_RIGHT), [])
  })

  it('lifts no card on a move with the button up, its pointerup lost outside the page', async () => {
    const page = await open()
    const before = await readDesk(page)
    await page.evaluate(() => window.addEventListener('pointerdown', (e) => { window.pressedPointer = e.pointerId }, { capture: true, once: true }))
    const from = await headPoint(page, 'Mouse')
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    // What the page hears after the button came up outside its window: a move with no button held.
    await page.evaluate(({ x, y }) => window.dispatchEvent(new PointerEvent('pointermove', { pointerId: window.pressedPointer, isPrimary: true, buttons: 0, clientX: x, clientY: y })), await slotPoint(page, 'Mode', 'below'))
    assert.equal(await dropLine(page).isVisible(), false, 'the drop line shows')
    assert.equal(await page.locator('.ui-card.is-lifted').count(), 0, 'a card is lifted')
    await page.mouse.up()
    assert.deepEqual(await readDesk(page), before)
  })

  it('keeps a card dropped back in its own slot in its place among the hidden cards', async () => {
    const page = await open()
    await moveCard(page, 'Mode', 'below', 'Recent')
    await page.getByRole('button', { name: 'Close the Recent card' }).click()
    await moveCard(page, 'Mode', 'below', 'Pinned')
    await toggleInCardsMenu(page, 'Recent')
    assert.deepEqual(dockedFaults(await readDesk(page), { right: ['Pinned', 'Recent', 'Mode'] }), [])
  })

  it('reopens a closed card in the slot it was moved to', async () => {
    const page = await open()
    await moveCard(page, 'Mouse', 'below', 'Mode')
    const moved = await readDesk(page)
    await page.getByRole('button', { name: 'Close the Mouse card' }).click()
    await reload(page)
    await toggleInCardsMenu(page, 'Mouse')
    assert.deepEqual(await readDesk(page), moved)
  })

  it('puts every card back in its default slot on Reset layout', async () => {
    const page = await open()
    await moveCard(page, 'Mouse', 'below', 'Mode')
    await resetLayoutInSettings(page)
    assert.deepEqual(dockedFaults(await readDesk(page)), [])
  })

  it('starts no drag from a click on a title bar, even one that wavers', async () => {
    const page = await open()
    const before = await readDesk(page)
    const { x, y } = await headPoint(page, 'Mouse')
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 2, y + 1)
    await dropLine(page).waitFor({ state: 'hidden' })
    await page.mouse.up()
    assert.deepEqual(await readDesk(page), before)
  })

  it('moves a folded card, still folded, and starts no drag from the fold arrow', async () => {
    const page = await open()
    const fold = page.getByRole('button', { name: 'Fold the Mouse card', exact: true })
    const unfold = page.getByRole('button', { name: 'Unfold the Mouse card', exact: true })
    const arrow = await fold.boundingBox()
    const before = await readDesk(page)
    await page.mouse.move(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2)
    await page.mouse.down()
    const to = await slotPoint(page, 'Mode', 'below')
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await dropLine(page).waitFor({ state: 'hidden' })
    await page.mouse.up()
    assert.deepEqual(await readDesk(page), before)
    await fold.click()
    const folded = await readDesk(page)
    await moveCard(page, 'Mouse', 'above', 'Mode')
    const moved = await readDesk(page)
    assert.equal(moved.cards.Mouse.x, folded.cards.Mode.x)
    assert.equal(moved.cards.Mouse.h, folded.cards.Mouse.h)
    await reload(page)
    assert.deepEqual(await readDesk(page), moved)
    assert.equal(await unfold.count(), 1)
  })

  for (const theme of ['light', 'dark']) {
    it(`draws a drop line that stands out from the desk in ${theme}`, async () => {
      const page = await open()
      await addContrastHelpers(page)
      await setTheme(page, theme)
      await liftCard(page, 'Mouse', await slotPoint(page, 'Mode', 'below'))
      const ratio = await lineRatio(page)
      assert.ok(ratio >= WCAG_GRAPHIC, `the drop line is ${ratio.toFixed(2)}:1 on the desk`)
      await page.mouse.up()
    })
  }
})
