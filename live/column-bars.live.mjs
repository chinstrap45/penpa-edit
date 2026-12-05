// The bars between `solve.html`'s side columns and its Board: dragged or moved with the arrow keys, the width kept, and
// what a narrow window does with it. Read through the cards' boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { BOARD_MIN_PX, CARDS, columnBar, dockedFaults, dragColumnBar, LEFT_CARDS, LEFT_COLUMN_MIN_PX, readDeskInPage, RIGHT_COLUMN_MIN_PX, SLACK_PX, steady } from './desk-layout.mjs'
import { currentTool, linkFromNewBoard, LONG_RULES_PUZZLE, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, useBrowser, waitForDesk } from './page.mjs'
import { cutPins, pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const DESKTOP = { width: 1920, height: 1000 }
const LAPTOP_NARROW = { width: 1280, height: 800 }
// Narrower than `DESKTOP` by less than one side column widened to `WIDE_COLUMN_PX` can give.
const MIDDLE = { width: 1700, height: 950 }
// Narrower than both side columns and the Board at their smallest, with their gaps.
const TOO_NARROW = { width: 760, height: 700 }
const KEY_STEP_PX = 10
// Further than any desk is wide.
const FAR_PX = 3000
// Wide enough each that a 1280px desk cannot hold both beside the Board it leaves at 1920.
const WIDE_COLUMN_PX = 560
// "Arrow, graphic, in a circle": the longest name a pin has.
const LONG_NAMED_PIN = { mode: 'symbol', submode: 'arrow_GP_C', style: null }
const MAX_TABS = 40

let link = null
const readDesk = (page) => steady(page, readDeskInPage, CARDS)
const columns = ({ cards }) => ({ left: cards.Mouse.w, board: cards.Board.w, right: cards.Pinned.w })
const readColumns = async (page) => columns(await readDesk(page))
const near = (got, want, what) => assert.ok(Math.abs(got - want) <= SLACK_PX, `${what} is ${got}, not ${want}`)

async function tabTo (page, target) {
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((node) => node === document.activeElement)) return
  }
  assert.fail(`Tab did not reach the bar in ${MAX_TABS} presses`)
}

// Both side columns dragged to `WIDE_COLUMN_PX`.
async function widenBoth (page) {
  const now = await readColumns(page)
  await dragColumnBar(page, 'left', WIDE_COLUMN_PX - now.left)
  await dragColumnBar(page, 'right', now.right - WIDE_COLUMN_PX)
  const wide = await readColumns(page)
  near(wide.left, WIDE_COLUMN_PX, 'the left column')
  near(wide.right, WIDE_COLUMN_PX, 'the right column')
  return wide
}

describe('the bars between the columns', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = DESKTOP) {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport } })
    return opened.page
  }

  it('widens the right column and narrows the Board by a drag of its bar, kept through a reload', async () => {
    const page = await open()
    const before = await readColumns(page)
    await dragColumnBar(page, 'right', -60)
    const after = await readDesk(page)
    assert.deepEqual(dockedFaults(after), [])
    near(columns(after).right, before.right + 60, 'the right column')
    near(columns(after).board, before.board - 60, 'the Board')
    near(columns(after).left, before.left, 'the left column')
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), after)
  })

  it('widens the left column by a drag of its bar to the right', async () => {
    const page = await open()
    const before = await readColumns(page)
    await dragColumnBar(page, 'left', 60)
    const after = await readColumns(page)
    near(after.left, before.left + 60, 'the left column')
    near(after.board, before.board - 60, 'the Board')
    near(after.right, before.right, 'the right column')
  })

  it('stops a drag at the column\'s least width one way and the Board\'s the other', async () => {
    const page = await open()
    await dragColumnBar(page, 'right', FAR_PX)
    near((await readColumns(page)).right, RIGHT_COLUMN_MIN_PX, 'the right column')
    await dragColumnBar(page, 'left', -FAR_PX)
    near((await readColumns(page)).left, LEFT_COLUMN_MIN_PX, 'the left column')
    await dragColumnBar(page, 'right', -FAR_PX)
    const widest = await readDesk(page)
    near(columns(widest).board, BOARD_MIN_PX, 'the Board')
    assert.deepEqual(dockedFaults(widest), [])
  })

  for (const [side, grows] of [['left', -1], ['right', 1]]) {
    it(`moves the ${side} bar 10px per arrow key once Tab reaches it, the tool left alone`, async () => {
      const page = await open()
      const before = await readColumns(page)
      const tool = await currentTool(page)
      await page.getByRole('button', { name: 'Settings', exact: true }).focus()
      await tabTo(page, columnBar(page, side))
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('ArrowLeft')
      near((await readColumns(page))[side], before[side] + grows * 2 * KEY_STEP_PX, `the ${side} column`)
      await page.keyboard.press('ArrowRight')
      near((await readColumns(page))[side], before[side] + grows * KEY_STEP_PX, `the ${side} column`)
      assert.deepEqual(await currentTool(page), tool)
    })
  }

  it('shows each bar with a resize cursor, and none beside a column that is gone', async () => {
    const page = await open()
    for (const side of ['left', 'right']) {
      assert.equal(await columnBar(page, side).evaluate((node) => getComputedStyle(node).cursor), 'col-resize', side)
    }
    for (const name of LEFT_CARDS) await page.getByRole('button', { name: `Close ${name} card` }).click()
    await settleTo(() => columnBar(page, 'left').count(), 0)
    assert.equal(await columnBar(page, 'right').count(), 1)
  })

  it('shrinks the side columns before the Board in a narrower window, and gives the dragged widths back', async () => {
    const page = await open()
    const wide = await widenBoth(page)
    await page.setViewportSize(MIDDLE)
    const middle = await readDesk(page)
    assert.deepEqual(dockedFaults(middle), [])
    near(columns(middle).board, wide.board, 'the Board')
    near(columns(middle).right, wide.right, 'the column whose bar moved last')
    near(columns(middle).left, wide.left - (DESKTOP.width - MIDDLE.width), 'the other column')
    await page.setViewportSize(LAPTOP_NARROW)
    const narrow = await readDesk(page)
    assert.deepEqual(dockedFaults(narrow), [])
    near(columns(narrow).left, LEFT_COLUMN_MIN_PX, 'the left column')
    near(columns(narrow).right, RIGHT_COLUMN_MIN_PX, 'the right column')
    assert.ok(columns(narrow).board < wide.board && columns(narrow).board > BOARD_MIN_PX, JSON.stringify(columns(narrow)))
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), narrow)
    await page.setViewportSize(DESKTOP)
    assert.deepEqual(await readColumns(page), wide)
  })

  it('shrinks the measured columns before the Board, never to the Board\'s least width beside a wide Rules', async () => {
    const page = await open()
    const measured = await readColumns(page)
    await page.setViewportSize(LAPTOP_NARROW)
    const narrow = await readColumns(page)
    near(narrow.left, LEFT_COLUMN_MIN_PX, 'the left column')
    near(narrow.right, RIGHT_COLUMN_MIN_PX, 'the right column')
    assert.ok(narrow.board > 2 * BOARD_MIN_PX, `the Board is ${narrow.board}`)
    await page.setViewportSize(DESKTOP)
    assert.deepEqual(await readColumns(page), measured)
  })

  it('shrinks the other column first when the left bar moved last', async () => {
    const page = await open()
    await widenBoth(page)
    await columnBar(page, 'left').focus()
    await page.keyboard.press('ArrowRight')
    const wide = await readColumns(page)
    await page.setViewportSize(MIDDLE)
    const middle = await readColumns(page)
    near(middle.left, wide.left, 'the left column')
    near(middle.board, wide.board, 'the Board')
    assert.ok(middle.right < wide.right, JSON.stringify(middle))
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readColumns(page), middle)
  })

  it('moves a bar in a narrow window from where it is drawn, saving no other column\'s narrowed width', async () => {
    const page = await open()
    const wide = await widenBoth(page)
    await page.setViewportSize(MIDDLE)
    const middle = await readColumns(page)
    await dragColumnBar(page, 'left', 50)
    const dragged = await readColumns(page)
    near(dragged.left, middle.left + 50, 'the left column')
    near(dragged.right, middle.right, 'the right column')
    near(dragged.board, middle.board - 50, 'the Board')
    await page.setViewportSize(DESKTOP)
    const back = await readColumns(page)
    near(back.left, dragged.left, 'the left column')
    near(back.right, wide.right, 'the right column')
  })

  it('narrows no column when a hidden one comes back to the window its widths were set in', async () => {
    const page = await open()
    const before = await readColumns(page)
    for (const name of LEFT_CARDS) await page.getByRole('button', { name: `Close ${name} card` }).click()
    await dragColumnBar(page, 'right', -60)
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    for (const name of LEFT_CARDS) await page.getByRole('menuitemcheckbox', { name }).click()
    await page.keyboard.press('Escape')
    const after = await readColumns(page)
    near(after.left, before.left, 'the left column')
    near(after.right, before.right + 60, 'the right column')
  })

  it('cuts no pinned name at the columns\' smallest widths, and scrolls the desk sideways past them', async () => {
    const page = await open()
    await page.evaluate((tool) => window.pinList.list.replace([tool, ...window.pinList.list.snapshot()]), LONG_NAMED_PIN)
    await settleTo(async () => (await pinChips(page).count()) > 0, true)
    await page.setViewportSize(TOO_NARROW)
    const { cards } = await readDesk(page)
    near(cards.Mouse.w, LEFT_COLUMN_MIN_PX, 'the left column')
    near(cards.Board.w, BOARD_MIN_PX, 'the Board')
    near(cards.Pinned.w, RIGHT_COLUMN_MIN_PX, 'the right column')
    assert.deepEqual(await cutPins(page), [])
    await page.mouse.move(TOO_NARROW.width / 2, TOO_NARROW.height / 2)
    await page.mouse.wheel(TOO_NARROW.width, 0)
    await settleTo(() => page.locator('.ui-desk').evaluate((desk) => desk.scrollLeft > 0), true, 'a sideways wheel scrolls the desk')
  })

  it('drops the dragged widths on Reset layout', async () => {
    const page = await open()
    const measured = await readColumns(page)
    await widenBoth(page)
    await resetLayoutInSettings(page)
    assert.deepEqual(await readColumns(page), measured)
  })
})
