import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { assertNear as near, BAR_KEY_STEP_PX, BOARD_MIN_PX, cardsOutside, columnBar, DESK_MARGIN_PX, dockedFaults, dragColumnBar, FAR_PX, LEFT_COLUMN_MIN_PX, LEFT_COLUMN_NARROW_MIN_PX, liftCard, LONG_NAMED_PIN, RIGHT_COLUMN_MIN_PX, RIGHT_COLUMN_SQUEEZED_PX, SLACK_PX, steady, tabTo, TEXT_SCALE_FROM, readDesk } from './desk-layout.mjs'
import { currentTool, openPenpa, openSolvePage, resetLayoutInSettings, showRecent, useBrowser, waitForDesk, savedSetting, saveSetting, pressInView, useTool } from './page.mjs'
import { cutPins, modeCard, openList, pinChips, pinChipTexts, saveButton } from './pin-card.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { settleTo } from './settle.mjs'
import { LONG_RULES_PUZZLE, linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'
import { toggleInCardsMenu } from './cards-menu.mjs'

const browser = useBrowser()

const DESKTOP = { width: 1920, height: 1000 }
const LARGEST = { width: 3840, height: 2160 }
const LAPTOP_NARROW = { width: 1280, height: 800 }
// Narrower than `DESKTOP` by less than one side column widened to `WIDE_COLUMN_PX` can give.
const MIDDLE = { width: 1700, height: 950 }
const SAVED_AT = { width: 1920, height: 950 }
const LAPTOP_WIDE = { width: 1600, height: 900 }
const LAPTOP = { width: 1366, height: 768 }
// A window the narrower ones above are less than 20% narrower than, so a layout saved in it is squeezed there, not measured again.
// Low enough that a square Board leaves the right column more than its pins' names need.
const SAVED_WIDE = { width: 1500, height: 800 }
const SQUARE_ISH = { width: 1280, height: 1000 }
const SEEDED = { width: 900, height: 700 }
// The side columns' widths at 1600×900 when the Board keeps its blank band beside the grid: each must be wider than this.
const SQUEEZED = { left: 356, right: 280 }
// More than a step of the fitted grid: a whole cell pixel across this puzzle.
const GRID_STEP_PX = 12
// Narrower than both side columns and the Board at their smallest, with their gaps.
const TOO_NARROW = { width: 760, height: 700 }
// Wide enough each that a 1280px desk cannot hold both beside the Board it leaves at 1920.
const WIDE_COLUMN_PX = 560
// A pin with a long name that makes neither tool card taller, so nothing but the pins lays the desk out again.
const SHORT_CARDS_PIN = { mode: 'special', submode: 'nobulbthermo', style: null }

// The text scale here is the height's.
const SQUEEZED_AT_DESKTOP = Math.round(RIGHT_COLUMN_SQUEEZED_PX * DESKTOP.height / TEXT_SCALE_FROM.height)

let link = null
const columns = ({ cards }) => ({ left: cards.Mouse.w, board: cards.Board.w, right: cards.Pinned.w })
const readColumns = async (page) => columns(await readDesk(page))

const readGridInPage = () => {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  const style = getComputedStyle(body)
  const room = body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const grid = body.firstElementChild.getBoundingClientRect().width
  return { blank: room - grid, cut: Math.max(0, body.scrollWidth - body.clientWidth, body.scrollHeight - body.clientHeight) }
}
const readGrid = (page) => steady(page, readGridInPage)
const assertNoBlank = async (page) => {
  const grid = await readGrid(page)
  assert.ok(grid.blank < GRID_STEP_PX && grid.cut === 0, JSON.stringify(grid))
}
const uncutPinned = async (page) => {
  const uncut = await page.evaluate(() => window.deskReady.then((desk) => desk.fit.pinsCardWidthUncut()))
  assert.ok(uncut > RIGHT_COLUMN_MIN_PX, `the uncut Pinned width is ${uncut}`)
  return uncut
}

async function widenBoth (page) {
  const now = await readColumns(page)
  await dragColumnBar(page, 'left', WIDE_COLUMN_PX - now.left)
  await dragColumnBar(page, 'right', now.right - WIDE_COLUMN_PX)
  const wide = await readColumns(page)
  near(wide.left, WIDE_COLUMN_PX, 'the left column')
  near(wide.right, WIDE_COLUMN_PX, 'the right column')
  return wide
}

// The desk scales or measures its widths again a moment after a resize this large, and saves the width it did it at.
const waitForAdapted = (page, width) => settleTo(async () => (await savedSetting(page, 'layout')).deskWidth, width)

async function pinLongName (page) {
  await page.evaluate((tool) => window.pinList.list.replace([tool, ...window.pinList.list.snapshot()]), LONG_NAMED_PIN)
  await settleTo(async () => (await pinChips(page).count()) > 0, true)
}

describe('the bars between the columns', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = DESKTOP) {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport } })
    // The default pins' names fit in less than the column's least width (Chris, 2026-12-06), so one name longer than them
    // is pinned for the fit to measure.
    await opened.page.evaluate(() => {
      const tool = engine.listTools().find((t) => window.toolGuide.chipLabel(t) === 'Minesweeper')
      window.pinList.list.replace([...window.pinList.list.snapshot(), { mode: tool.mode, submode: tool.submode, style: null }])
    })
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
    const least = await readDesk(page)
    near(columns(least).right, SQUEEZED_AT_DESKTOP, 'the right column')
    // A width saved past the drag's end would draw the desk otherwise once it is read back.
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), least)
    await dragColumnBar(page, 'left', -FAR_PX)
    near((await readColumns(page)).left, LEFT_COLUMN_MIN_PX, 'the left column')
    await dragColumnBar(page, 'right', -FAR_PX)
    const widest = await readDesk(page)
    near(columns(widest).board, BOARD_MIN_PX * DESKTOP.height / TEXT_SCALE_FROM.height, 'the Board')
    assert.deepEqual(dockedFaults(widest), [])
  })

  it('keeps a column dragged to its least width that wide where a card dropped under its controls brings it back', async () => {
    const page = await open()
    await dragColumnBar(page, 'right', FAR_PX)
    for (const name of ['Pinned', 'Mode']) await page.getByRole('button', { name: `Close the ${name} card` }).click()
    const { corner, cards } = await readDesk(page)
    await liftCard(page, 'Mouse', { x: corner.x + corner.w / 2, y: cards.Board.y + cards.Board.h / 2 })
    await page.mouse.up()
    assert.deepEqual(dockedFaults(await readDesk(page), { left: ['Rules'], right: ['Mouse'] }), [])
    near((await readDesk(page)).cards.Mouse.w, SQUEEZED_AT_DESKTOP, 'the column brought back')
  })

  for (const [side, grows] of [['left', -1], ['right', 1]]) {
    it(`moves the ${side} bar 10px per arrow key once Tab reaches it, the tool left alone`, async () => {
      const page = await open()
      const before = await readColumns(page)
      const tool = await currentTool(page)
      await page.getByRole('button', { name: 'Fold the Rules card', exact: true }).focus()
      await tabTo(page, columnBar(page, side))
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('ArrowLeft')
      near((await readColumns(page))[side], before[side] + grows * 2 * BAR_KEY_STEP_PX, `the ${side} column`)
      await page.keyboard.press('ArrowRight')
      near((await readColumns(page))[side], before[side] + grows * BAR_KEY_STEP_PX, `the ${side} column`)
      assert.deepEqual(await currentTool(page), tool)
    })
  }

  it('shows each bar with a resize cursor, and none beside a column that is gone', async () => {
    const page = await open()
    for (const side of ['left', 'right']) {
      assert.equal(await columnBar(page, side).evaluate((node) => getComputedStyle(node).cursor), 'col-resize', side)
    }
    for (const name of ['Pinned', 'Mode']) await page.getByRole('button', { name: `Close the ${name} card` }).click()
    await settleTo(() => columnBar(page, 'right').count(), 0)
    assert.equal(await columnBar(page, 'left').count(), 1)
  })

  it('narrows the Board to its grid, then the column whose bar did not move last, in a narrower window, and gives the dragged widths back', async () => {
    const page = await open()
    const wide = await widenBoth(page)
    await page.setViewportSize(MIDDLE)
    const middle = await readDesk(page)
    assert.deepEqual(dockedFaults(middle), [])
    await assertNoBlank(page)
    near(columns(middle).right, wide.right, 'the column whose bar moved last')
    const boardGave = wide.board - columns(middle).board
    near(columns(middle).left, wide.left - (DESKTOP.width - MIDDLE.width - boardGave), 'the other column')
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), middle)
    await page.setViewportSize(DESKTOP)
    assert.deepEqual(await readColumns(page), wide)
  })

  it('narrows the measured columns to their least widths, never the Board to its least beside a wide Rules', async () => {
    const page = await open(SAVED_WIDE)
    const measured = await readColumns(page)
    await page.setViewportSize(LAPTOP_NARROW)
    const narrow = await readColumns(page)
    near(narrow.left, LEFT_COLUMN_MIN_PX, 'the left column')
    near(narrow.right, await uncutPinned(page), 'the right column')
    assert.ok(narrow.board > 2 * BOARD_MIN_PX, `the Board is ${narrow.board}`)
    await page.setViewportSize(SAVED_WIDE)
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
    await assertNoBlank(page)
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
    // The right bar moved last, so the left column is the one narrowed.
    assert.ok(middle.left < wide.left - GRID_STEP_PX, JSON.stringify({ wide, middle }))
    await dragColumnBar(page, 'right', -50)
    const dragged = await readColumns(page)
    near(dragged.right, middle.right + 50, 'the right column')
    await page.setViewportSize(DESKTOP)
    const back = await readColumns(page)
    near(back.right, dragged.right, 'the right column')
    near(back.left, wide.left, 'the left column, given its saved width back')
  })

  it('lets the column of a folded Pinned card narrow past the uncut Pinned width, and holds that width again on unfold', async () => {
    const page = await open(SAVED_WIDE)
    await page.setViewportSize(LAPTOP_NARROW)
    // Read once the desk has settled at this size: the uncut width follows the text scale, which the window sets.
    const narrow = await readColumns(page)
    const uncut = await uncutPinned(page)
    near(narrow.right, uncut, 'the right column')
    await page.getByRole('button', { name: 'Fold the Pinned card', exact: true }).click()
    const folded = await readColumns(page)
    assert.ok(folded.right < uncut - GRID_STEP_PX, `the right column is ${folded.right}, the uncut Pinned width ${uncut}`)
    await page.getByRole('button', { name: 'Unfold the Pinned card', exact: true }).click()
    near((await readColumns(page)).right, uncut, 'the right column unfolded')
  })

  it('narrows no column when a hidden one comes back to the window its widths were set in', async () => {
    const page = await open()
    const before = await readColumns(page)
    for (const name of ['Pinned', 'Mode']) await page.getByRole('button', { name: `Close the ${name} card` }).click()
    await dragColumnBar(page, 'left', 60)
    for (const name of ['Pinned', 'Mode']) await toggleInCardsMenu(page, name)
    const after = await readColumns(page)
    near(after.left, before.left + 60, 'the left column')
    near(after.right, before.right, 'the right column')
  })

  it('narrows the Board to its grid before the side columns, saved at 1920 and shown at 1600x900', async () => {
    const page = await open(SAVED_AT)
    // The left bar there and back: its column then gives room last.
    await columnBar(page, 'left').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    const saved = await readColumns(page)
    await page.setViewportSize(LAPTOP_WIDE)
    const narrow = await readDesk(page)
    assert.deepEqual(dockedFaults(narrow), [])
    assert.ok(columns(narrow).left > SQUEEZED.left && columns(narrow).right > SQUEEZED.right, JSON.stringify(columns(narrow)))
    await assertNoBlank(page)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), narrow)
    await page.setViewportSize(SAVED_AT)
    assert.deepEqual(await readColumns(page), saved)
  })

  for (const viewport of [LAPTOP, SQUARE_ISH]) {
    it(`cuts no pinned name and no part of the grid at ${viewport.width}x${viewport.height}`, async () => {
      const page = await open(SAVED_WIDE)
      await pinLongName(page)
      await resetLayoutInSettings(page)
      const saved = await readColumns(page)
      await page.setViewportSize(viewport)
      assert.deepEqual(dockedFaults(await readDesk(page)), [])
      assert.equal((await readGrid(page)).cut, 0)
      assert.deepEqual(await cutPins(page), [])
      assert.ok((await readColumns(page)).right >= Math.min(saved.right, await uncutPinned(page)) - SLACK_PX, 'the right column still wraps no pin\'s name')
      await page.setViewportSize(SAVED_WIDE)
      assert.deepEqual(await readColumns(page), saved)
    })
  }

  it('narrows to the smallest widths and the uncut Pinned width, no name cut, and scrolls the desk sideways past them', async () => {
    const page = await open(SEEDED)
    await pinLongName(page)
    // Wide columns saved in this window, which the narrower one squeezes (a window under 20% narrower is not measured again).
    await saveSetting(page, 'layout', { left: 500, right: 560, board: 240, deskWidth: SEEDED.width, byHand: ['left', 'right'] })
    await page.reload()
    await waitForDesk(page)
    await page.setViewportSize(TOO_NARROW)
    const { cards } = await readDesk(page)
    const uncut = await uncutPinned(page)
    near(cards.Mouse.w, LEFT_COLUMN_NARROW_MIN_PX, 'the left column')
    near(cards.Board.w, BOARD_MIN_PX, 'the Board')
    near(cards.Pinned.w, uncut, 'the right column')
    assert.deepEqual(await cutPins(page), [])
    await page.mouse.move(TOO_NARROW.width / 2, TOO_NARROW.height / 2)
    await page.mouse.wheel(TOO_NARROW.width, 0)
    await settleTo(() => page.locator('.ui-desk').evaluate((desk) => desk.scrollLeft > 0), true, 'a sideways wheel scrolls the desk')
  })

  it('widens a narrowed right column back toward its saved width for a longer pinned name', async () => {
    const page = await open(SAVED_WIDE)
    const saved = await readColumns(page)
    await page.setViewportSize(SQUARE_ISH)
    // Loaded narrow, so the tool cards were sized at these widths and ask for no layout of their own.
    await page.reload()
    await waitForDesk(page)
    near((await readColumns(page)).right, await uncutPinned(page), 'the right column')
    await page.evaluate((tool) => window.pinList.list.replace([...window.pinList.list.snapshot(), tool]), SHORT_CARDS_PIN)
    near((await readColumns(page)).right, Math.min(saved.right, await uncutPinned(page)), 'the right column')
  })

  it('gives the side columns the room a zoomed-out grid leaves, and takes it back on Fit', async () => {
    const page = await open(SAVED_AT)
    await page.setViewportSize(LAPTOP_WIDE)
    const fitted = await readColumns(page)
    await pressInView(page, 'Zoom out')
    await pressInView(page, 'Zoom out')
    const zoomed = await readColumns(page)
    assert.ok(zoomed.board < fitted.board && zoomed.left + zoomed.right > fitted.left + fitted.right, JSON.stringify({ fitted, zoomed }))
    await assertNoBlank(page)
    await pressInView(page, 'Fit')
    assert.deepEqual(await readColumns(page), fitted)
  })

  it('fits a zoomed-out grid beside wide columns into a narrower window whose text is large', async () => {
    const page = await open(LARGEST)
    const [left, board] = [1400, 700]
    await saveSetting(page, 'layout', { left, right: LARGEST.width - 4 * DESK_MARGIN_PX - left - board, board, deskWidth: LARGEST.width, byHand: ['left', 'right'] })
    await page.reload()
    await waitForDesk(page)
    // A grid narrower than the Board's least width.
    await page.evaluate(() => window.boardView.zoomBoardTo(16))
    const width = 3400
    await page.setViewportSize({ width, height: LARGEST.height })
    const desk = await readDesk(page)
    near(desk.cards.Board.w, BOARD_MIN_PX * width / TEXT_SCALE_FROM.width, 'the Board')
    assert.deepEqual(cardsOutside(desk), [])
  })

  it('drops the dragged widths on Reset layout', async () => {
    const page = await open()
    const measured = await readColumns(page)
    await widenBoth(page)
    await resetLayoutInSettings(page)
    assert.deepEqual(await readColumns(page), measured)
  })
})

describe('a right column squeezed under its least automatic width', () => {
  const PLAIN = { width: 1600, height: 960 }
  const HALF_AGAIN = { width: 2400, height: 1440 }
  const NARROWER = { width: 1100, height: 960 }
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = PLAIN) {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport } })
    return opened.page
  }
  const squeezeTo = async (page, width) => {
    await dragColumnBar(page, 'right', (await readColumns(page)).right - width)
    near((await readColumns(page)).right, width, 'the right column')
  }

  it('goes down to 170 px by a drag, the Board taking the room, and by the arrow keys', async () => {
    const page = await open()
    const before = await readColumns(page)
    await dragColumnBar(page, 'right', FAR_PX)
    const least = await readDesk(page)
    assert.deepEqual(dockedFaults(least), [])
    near(columns(least).right, RIGHT_COLUMN_SQUEEZED_PX, 'the right column')
    near(columns(least).board, before.board + before.right - RIGHT_COLUMN_SQUEEZED_PX, 'the Board')
    const bar = columnBar(page, 'right')
    assert.equal(await bar.getAttribute('aria-valuemin'), String(RIGHT_COLUMN_SQUEEZED_PX))
    await bar.focus()
    await page.keyboard.press('ArrowLeft')
    near((await readColumns(page)).right, RIGHT_COLUMN_SQUEEZED_PX + BAR_KEY_STEP_PX, 'the right column')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    near((await readColumns(page)).right, RIGHT_COLUMN_SQUEEZED_PX, 'the right column')
  })

  it('stays that narrow through a reload and a window resize there and back, and grows with the text', async () => {
    const page = await open()
    await pinLongName(page)
    const SQUEEZED_WIDTH = 220
    await squeezeTo(page, SQUEEZED_WIDTH)
    const squeezed = await readDesk(page)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await readDesk(page), squeezed)
    for (const [viewport, want] of [[NARROWER, SQUEEZED_WIDTH], [HALF_AGAIN, SQUEEZED_WIDTH * 1.5], [PLAIN, SQUEEZED_WIDTH]]) {
      await page.setViewportSize(viewport)
      await waitForAdapted(page, viewport.width)
      near((await readColumns(page)).right, want, `the right column at ${viewport.width}`)
      await page.reload()
      await waitForDesk(page)
      near((await readColumns(page)).right, want, `the right column at ${viewport.width} after a reload`)
    }
    await resetLayoutInSettings(page)
    assert.ok((await readColumns(page)).right > RIGHT_COLUMN_MIN_PX)
  })

  it('is squeezed at large text too, and gives no room to a wide left column in a narrower window', async () => {
    const page = await open(HALF_AGAIN)
    // Over the least automatic width of a window whose text scale is 1.
    const WIDTH = 390
    await squeezeTo(page, WIDTH)
    await dragColumnBar(page, 'left', FAR_PX)
    near((await readColumns(page)).right, WIDTH, 'the right column')
    const width = 2200
    await page.setViewportSize({ width, height: HALF_AGAIN.height })
    near((await readColumns(page)).right, WIDTH * width / HALF_AGAIN.width, 'the right column in the narrower window')
    await page.setViewportSize(PLAIN)
    await waitForAdapted(page, PLAIN.width)
    near((await readColumns(page)).right, WIDTH / 1.5, 'the right column at text scale 1')
  })

  it('gives each pin a row of its own, and a pin still drags to another place', async () => {
    const page = await open()
    const rows = () => pinChips(page).evaluateAll((chips) => new Set(chips.map((chip) => chip.getBoundingClientRect().top)).size)
    const count = await pinChips(page).count()
    assert.ok(await rows() < count, 'two pins share a row before')
    await squeezeTo(page, RIGHT_COLUMN_SQUEEZED_PX)
    assert.equal(await rows(), count)
    assert.deepEqual(await cutPins(page), [])
    const [first, second, ...rest] = await pinChipTexts(page)
    const box = await pinChips(page).nth(1).boundingBox()
    await pinChips(page).first().dragTo(pinChips(page).nth(1), { targetPosition: { x: box.width / 2, y: box.height - 4 } })
    await settleTo(() => pinChipTexts(page), [second, first, ...rest])
  })

  const TOOLS = {
    'the colours': { mode: 'surface', submode: null },
    'the Shape picker': { mode: 'symbol', submode: 'circle_L' },
    'a shape made of parts': { mode: 'symbol', submode: 'degital_f' },
    'the digits': { mode: 'sudoku', submode: '1' },
    'the Character picker': { mode: 'number', submode: '1' },
    'a line': { mode: 'line', submode: '1' },
    'a pen': { mode: 'combi', submode: 'edgexoi' }
  }
  // About eight letters: a longer word of a name is broken, a shorter one never.
  const READABLE_NAME_PX = 64
  // A control past its card's side, or past the side of the list it is in: a scroll down reaches what is under the edge.
  const pastTheSideInPage = () => ['Pinned', 'Mode', 'Recent'].flatMap((name) => {
    const body = document.querySelector(`section[aria-label="${name}"] .ui-body`)
    return [...body.querySelectorAll('button, input, wa-button, wa-input, .ui-mousemark')].filter((node) => node.checkVisibility()).filter((node) => {
      const holder = node.closest('.ui-list, .ui-characters') ?? body
      const [box, room] = [node, holder].map((n) => n.getBoundingClientRect())
      return box.width < 8 || box.left < room.left - 0.5 || box.right > room.left + holder.clientLeft + holder.clientWidth + 0.5
    }).map((node) => `${name}: ${node.getAttribute('aria-label') ?? (node.textContent || node.getAttribute('class'))}`)
  })
  const nothingPastTheSide = async (page, what) => assert.deepEqual(await steady(page, pastTheSideInPage), [], what)

  const pages = {
    'solve page': () => open(),
    'Setter page': async () => {
      opened = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 6 }), { edit: true, contextOptions: { viewport: PLAIN } })
      await waitForDesk(opened.page)
      // With no pin there is nothing to save as a set.
      await pinLongName(opened.page)
      return opened.page
    }
  }
  for (const [name, openIt] of Object.entries(pages)) {
    it(`cuts no control of the cards on the ${name} at 170 px, their open lists included`, async () => {
      const page = await openIt()
      await squeezeTo(page, RIGHT_COLUMN_SQUEEZED_PX)
      await showRecent(page)
      for (const [what, tool] of Object.entries(TOOLS)) {
        await useTool(page, tool)
        await nothingPastTheSide(page, what)
      }
      const field = await page.getByRole('combobox', { name: 'Pin presets' }).boundingBox()
      assert.ok((await saveButton(page).boundingBox()).y >= field.y + field.height, 'Save pins… is under the preset box')
      await openList(page)
      await nothingPastTheSide(page, 'the presets')
      await page.keyboard.press('Escape')
      await saveButton(page).click()
      await nothingPastTheSide(page, 'the name of a pin set')
      await page.keyboard.press('Escape')
      await modeCard(page).getByRole('combobox', { name: 'Tool' }).click()
      await modeCard(page).getByRole('button', { name: 'Everything' }).click()
      await nothingPastTheSide(page, 'the tool search')
      const names = await modeCard(page).getByRole('treeitem').locator('.ui-tname').evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).map((node) => node.offsetWidth))
      assert.ok(Math.min(...names) >= READABLE_NAME_PX, `a tool's name has ${Math.min(...names)}px`)
      await page.keyboard.press('Escape')
      await useTool(page, TOOLS['the Character picker'])
      // Low enough that the sets alone fill the panel.
      await page.setViewportSize({ width: PLAIN.width, height: 640 })
      await modeCard(page).getByRole('button', { name: 'Characters…' }).click()
      await nothingPastTheSide(page, 'the characters')
      const panel = await modeCard(page).getByRole('group', { name: 'Characters' }).boundingBox()
      await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height - 10)
      await page.mouse.wheel(0, FAR_PX)
      await settleTo(async () => {
        const last = await modeCard(page).getByRole('group', { name: 'Signs' }).getByRole('button').last().boundingBox()
        return last.y + last.height <= panel.y + panel.height
      }, true, 'the wheel reaches the last character')
    })
  }
})
