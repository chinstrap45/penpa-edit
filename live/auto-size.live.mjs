// The cards' automatic sizes on solve.html: Mode and Mouse are as tall as the tallest of the pinned tools and the
// current tool, so stepping through the pins never changes their height; the Mouse and Recent cards end at the desk's
// bottom; and a double-click on an edge the solver dragged returns that axis to its automatic size. Read through the
// cards' bounding boxes and the bodies' scroll sizes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CARD_GAP_PX, MODE_MIN_HEIGHT_PX, MOUSE_SLACK_PX, SLACK_PX, steady, CARDS, dragFrom, handlePoint, headPoint } from './desk-layout.mjs'
import { LONG_RULES_PUZZLE, linkFromNewBoard, newBoardSolveLink, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, solveLinkOfImport, useBrowser, waitForDesk, useTool } from './page.mjs'
import { choosePreset } from './pin-card.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const FULL_HD = { width: 1920, height: 1080 }
const HUGE = { width: 2560, height: 1440 }
const LONG_RULES_PINS = ['Surface', 'Line > Normal', 'Line x']
// Line > Normal, and Number > Normal, whose Style and Orientation rows need more than the Mode card's smallest height.
const TALL_PINS = ['Line > Normal', 'Number > Normal']
// A window too short for Mode at the right column's middle once Pinned holds one row: Mode sits under where three rows
// of pins would end.
const SHORT = { width: 1366, height: 580 }
const FIT_TOOLTIP = 'Double-click to fit automatically'

function readCardsInPage (names) {
  const section = (name) => document.querySelector(`section[aria-label="${name}"]`)
  return Object.fromEntries(names.map((name) => {
    const r = section(name).getBoundingClientRect()
    const body = section(name).querySelector('.ui-body')
    return [name, { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), overflow: body.scrollHeight - body.clientHeight }]
  }))
}

function pinByNameInPage ({ names, current }) {
  const named = (name) => {
    const tool = engine.listTools().find((t) => window.toolGuide.chipLabel(t) === name)
    if (!tool) throw new Error(`no tool named ${name}`)
    return tool
  }
  window.pinList.list.replace(names.map(named))
  if (current) engine.setTool(named(current))
}

describe('the Mode card while stepping through the pins', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const cards = (page) => steady(page, readCardsInPage, CARDS)

  async function stepThroughPins (page) {
    const count = await page.evaluate(() => window.pinList.list.snapshot().length)
    const reads = []
    for (let step = 0; step <= 2 * count; step++) {
      if (step > 0) await page.keyboard.press('Tab')
      const read = await cards(page)
      reads.push({ tool: await page.evaluate(() => engine.getTool().mode), mode: { y: read.Mode.y, h: read.Mode.h, overflow: read.Mode.overflow }, recentTop: read.Recent.y })
    }
    return reads
  }

  it('keeps one height, and Recent one top, on Long rules at 1366x768', async () => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: LAPTOP } })
    const { page } = opened
    // Fitted while the pin with the fewest Mode rows is current, so a card sized for the current tool alone is too short.
    await page.evaluate(pinByNameInPage, { names: LONG_RULES_PINS, current: 'Line > Normal' })
    await resetLayoutInSettings(page)
    const reads = await stepThroughPins(page)
    assert.deepEqual(reads.map(({ mode, recentTop }) => ({ mode, recentTop })), reads.map(() => ({ mode: { ...reads[0].mode, overflow: 0 }, recentTop: reads[0].recentTop })), JSON.stringify(reads))
  })

  it('grows to its tallest pin as the pins change, and keeps that height on a shorter pin', async () => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: LAPTOP } })
    const { page } = opened
    // No Reset layout, and a Pinned card that keeps its height: the change of pins alone resizes Mode.
    await page.evaluate(pinByNameInPage, { names: ['Line > Normal', 'Surface'], current: 'Line > Normal' })
    const pinnedBefore = (await steady(page, readCardsInPage, CARDS)).Pinned.h
    await page.evaluate(pinByNameInPage, { names: TALL_PINS, current: 'Line > Normal' })
    assert.equal((await steady(page, readCardsInPage, CARDS)).Pinned.h, pinnedBefore, 'Pinned keeps its height')
    const reads = await stepThroughPins(page)
    assert.equal(reads[0].mode.h > MODE_MIN_HEIGHT_PX, true, `Mode is ${reads[0].mode.h}px, more than its smallest height`)
    assert.deepEqual(reads.map(({ mode }) => mode), reads.map(() => ({ ...reads[0].mode, overflow: 0 })), JSON.stringify(reads))
  })

  it('keeps one height, and Recent one top, with the Sudoku preset', async () => {
    opened = await openSolvePage(browser(), await solveLinkOfImport(browser(), IMPORTS['sudoku-9x9']), { contextOptions: { viewport: LAPTOP } })
    const { page } = opened
    await choosePreset(page, 'Sudoku, Kakuro, Skyscrapers')
    const reads = await stepThroughPins(page)
    assert.deepEqual(reads.map(({ mode, recentTop }) => ({ mode, recentTop })), reads.map(() => ({ mode: { ...reads[0].mode, overflow: 0 }, recentTop: reads[0].recentTop })), JSON.stringify(reads))
  })
})

describe('the side columns end at the desk\'s bottom', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const puzzles = {
    'Long rules': (b) => linkFromNewBoard(b, puzzleSolveLinkInPage, LONG_RULES_PUZZLE),
    'sudoku-9x9': (b) => solveLinkOfImport(b, IMPORTS['sudoku-9x9'])
  }
  for (const [name, linkOf] of Object.entries(puzzles)) {
    for (const viewport of [LAPTOP, FULL_HD, HUGE]) {
      it(`puts the Mouse and Recent cards' bottoms on the Board card's on ${name} at ${viewport.width}x${viewport.height}`, async () => {
        opened = await openSolvePage(browser(), await linkOf(browser()), { contextOptions: { viewport } })
        const read = await steady(opened.page, readCardsInPage, CARDS)
        assert.deepEqual({ Mouse: Math.abs(read.Mouse.bottom - read.Board.bottom) <= SLACK_PX, Recent: Math.abs(read.Recent.bottom - read.Board.bottom) <= SLACK_PX },
          { Mouse: true, Recent: true }, JSON.stringify(read))
      })
    }
  }
})

const rowsOfChips = (page) => page.evaluate(() => new Set([...document.querySelectorAll('.ui-pins > *')].map((chip) => chip.offsetTop)).size)

const pinUpTo = (page, count) => page.evaluate((count) => {
  const { toolKey } = window.toolGuide
  const pins = window.pinList.list.snapshot()
  const pinned = new Set(pins.map(toolKey))
  window.pinList.list.replace([...pins, ...engine.listTools().filter((t) => !pinned.has(toolKey(t))).slice(0, count - pins.length)])
}, count)

// Pins tools one at a time up to six, three rows of the two-column grid, and asserts Mode and Recent stay where they were.
async function assertSixPinsMoveNothing (page, before) {
  let read = before
  for (const [count, rows] of [[2, 1], [3, 2], [4, 2], [5, 3], [6, 3]]) {
    await pinUpTo(page, count)
    read = await steady(page, readCardsInPage, CARDS)
    assert.equal(await rowsOfChips(page), rows, `rows of ${count} pins`)
    assert.deepEqual({ Mode: box(read.Mode), Recent: box(read.Recent) }, { Mode: box(before.Mode), Recent: box(before.Recent) }, `with ${count} pins`)
  }
  assert.equal(read.Pinned.h > before.Pinned.h, true, `Pinned grew: ${before.Pinned.h} to ${read.Pinned.h}`)
  return read
}

const box = ({ x, y, w, h }) => ({ x, y, w, h })

const handleOf = (page, card, handle) => page.getByRole('region', { name: card }).getByTestId(`resize-${handle}`)

describe('the Mode card on a tall desk', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  it('sits at the column\'s middle, so pinning up to six tools moves neither Mode nor Recent', async () => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: HUGE } })
    const { page } = opened
    await page.evaluate(pinByNameInPage, { names: ['Surface'] })
    const before = await steady(page, readCardsInPage, CARDS)
    const columnMiddle = (before.Pinned.y + before.Recent.bottom) / 2
    assert.equal(Math.abs(before.Mode.y + before.Mode.h / 2 - columnMiddle) <= SLACK_PX, true, `Mode's middle ${before.Mode.y + before.Mode.h / 2}, the column's ${columnMiddle}`)
    await assertSixPinsMoveNothing(page, before)
  })

  it('sits under where three rows of pins would end on a short desk, so pinning up to six tools still moves nothing', async () => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: SHORT } })
    const { page } = opened
    await page.evaluate(pinByNameInPage, { names: [] })
    const unpinned = await steady(page, readCardsInPage, CARDS)
    await page.evaluate(pinByNameInPage, { names: ['Surface'] })
    const before = await steady(page, readCardsInPage, CARDS)
    // Mode alone: Recent loses the chip of the tool just pinned.
    assert.deepEqual(box(before.Mode), box(unpinned.Mode), 'with the first pin')
    const columnMiddle = (before.Pinned.y + before.Recent.bottom) / 2
    assert.equal(before.Mode.y + before.Mode.h / 2 > columnMiddle + SLACK_PX, true, `Mode's middle ${before.Mode.y + before.Mode.h / 2} is below the column's ${columnMiddle}`)
    const full = await assertSixPinsMoveNothing(page, before)
    assert.equal(Math.abs(full.Mode.y - full.Pinned.bottom - CARD_GAP_PX) <= SLACK_PX, true, `Mode's top ${full.Mode.y}, six pins end at ${full.Pinned.bottom}`)
  })
})

describe('the Mouse card while stepping through the pins', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function mouseAtEachPin (page) {
    const count = await page.evaluate(() => window.pinList.list.snapshot().length)
    const reads = []
    for (let step = 0; step < count; step++) {
      if (step > 0) await page.keyboard.press('Tab')
      await steady(page, readCardsInPage, CARDS)
      reads.push(await page.evaluate(() => {
        const card = document.querySelector('section[aria-label="Mouse"]')
        const body = card.querySelector('.ui-body')
        return {
          h: Math.round(card.getBoundingClientRect().height),
          overflow: body.scrollHeight - body.clientHeight,
          lastRowBelow: Math.max(0, Math.round(body.querySelector('.ui-mrows').lastElementChild.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom)),
          spare: body.getBoundingClientRect().bottom - body.querySelector('.ui-mrows').lastElementChild.getBoundingClientRect().bottom - parseFloat(getComputedStyle(body).paddingBottom)
        }
      }))
    }
    return reads
  }

  const cases = [
    { name: 'Long rules at 2560x1440', viewport: HUGE, link: (b) => linkFromNewBoard(b, puzzleSolveLinkInPage, LONG_RULES_PUZZLE), hasRules: true },
    { name: 'the Sudoku preset at 1920x1080', viewport: FULL_HD, link: (b) => solveLinkOfImport(b, IMPORTS['sudoku-9x9']), preset: 'Sudoku, Kakuro, Skyscrapers' }
  ]
  for (const { name, viewport, link, preset, hasRules } of cases) {
    it(`shows every pin's rows in full, with no scrollbar and one height${hasRules ? ', leaving Rules the spare room,' : ''} on ${name}`, async () => {
      opened = await openSolvePage(browser(), await link(browser()), { contextOptions: { viewport } })
      const { page } = opened
      if (preset) await choosePreset(page, preset)
      const reads = await mouseAtEachPin(page)
      assert.deepEqual(reads.map(({ spare, ...read }) => read), reads.map(() => ({ h: reads[0].h, overflow: 0, lastRowBelow: 0 })))
      // Rules takes the room the tallest pin leaves (Chris, 2026-11-17); a link with no rules keeps Rules one line tall,
      // and Mouse takes the column.
      if (!hasRules) return
      const tightest = Math.min(...reads.map((read) => read.spare))
      assert.equal(tightest <= MOUSE_SLACK_PX, true, `Mouse keeps ${tightest}px below its tallest pin's last row`)
    })
  }
})

describe('a double-click on a dragged edge', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open () {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: LAPTOP } })
    await opened.page.evaluate(pinByNameInPage, { names: LONG_RULES_PINS })
    return opened.page
  }
  const cards = (page) => steady(page, readCardsInPage, CARDS)
  const drag = async (page, card, handle, dx, dy) => dragFrom(page, await handlePoint(page, card, handle), dx, dy)

  it('names itself on every resize handle', async () => {
    const page = await open()
    const titles = await page.evaluate(() => [...document.querySelectorAll('.ui-resize')].map((handle) => handle.title))
    assert.equal(titles.length, 48, 'eight handles on each of six cards')
    assert.deepEqual(new Set(titles), new Set([FIT_TOOLTIP]))
  })

  it('returns a Mode card dragged taller to its automatic height, after it stopped following the current tool', async () => {
    const page = await open()
    const auto = (await cards(page)).Mode
    await drag(page, 'Mode', 'bottom', 0, 40)
    const dragged = (await cards(page)).Mode
    assert.equal(Math.abs(dragged.h - (auto.h + 40)) <= SLACK_PX, true, `dragged from ${auto.h} to ${dragged.h}`)
    // Number > Normal, not pinned, needs a taller card than the dragged one.
    await page.evaluate(pinByNameInPage, { names: LONG_RULES_PINS, current: 'Number > Normal' })
    assert.equal((await cards(page)).Mode.h, dragged.h, 'a hand-set height ignores the current tool')
    await handleOf(page, 'Mode', 'bottom').dblclick()
    const fitted = (await cards(page)).Mode
    assert.equal(fitted.h > dragged.h, true, `automatic, Mode follows Number to ${fitted.h}px, past the dragged ${dragged.h}px`)
    await resetLayoutInSettings(page)
    assert.deepEqual(fitted, (await cards(page)).Mode, 'the double-click gives the height Reset layout gives')
  })

  it('returns a card dragged by its header to its fitted place once no size of it is the solver\'s', async () => {
    const page = await open()
    await dragFrom(page, await headPoint(page, 'Mode'), -20, 30)
    await drag(page, 'Mode', 'bottom', 0, 40)
    await handleOf(page, 'Mode', 'bottom').dblclick()
    const fitted = await cards(page)
    await resetLayoutInSettings(page)
    assert.deepEqual(fitted, await cards(page))
  })

  it('returns only the axis of the edge: a width set at the corner stays', async () => {
    const page = await open()
    const auto = (await cards(page)).Mode
    await drag(page, 'Mode', 'bottom-right', -30, 40)
    await handleOf(page, 'Mode', 'bottom').dblclick()
    const read = (await cards(page)).Mode
    assert.deepEqual({ w: read.w, h: read.h }, { w: auto.w - 30, h: auto.h })
  })

  it('returns a Mouse card dragged by its top edge to its automatic height', async () => {
    const page = await open()
    const auto = await cards(page)
    await drag(page, 'Mouse', 'top', 0, -40)
    assert.equal(Math.abs((await cards(page)).Mouse.h - (auto.Mouse.h + 40)) <= SLACK_PX, true, 'dragged 40 px taller')
    await handleOf(page, 'Mouse', 'top').dblclick()
    const read = await cards(page)
    assert.deepEqual({ Mouse: read.Mouse, Rules: read.Rules }, { Mouse: auto.Mouse, Rules: auto.Rules })
  })
})

describe('a layout the solver changed', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  it('keeps the side columns down to the desk\'s bottom when the window grows taller', async () => {
    opened = await openSolvePage(browser(), await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE), { contextOptions: { viewport: FULL_HD } })
    const { page } = opened
    await steady(page, readCardsInPage, CARDS)
    // Only the Board card's width is the solver's.
    await dragFrom(page, await handlePoint(page, 'Board', 'right'), -40, 0)
    await page.setViewportSize({ width: FULL_HD.width, height: 1300 })
    const read = await steady(page, readCardsInPage, CARDS)
    const bottom = read.Board.bottom
    assert.deepEqual({ Mouse: read.Mouse.bottom, Recent: read.Recent.bottom }, { Mouse: bottom, Recent: bottom })
    assert.equal(read.Mouse.y - read.Rules.bottom <= CARD_GAP_PX + SLACK_PX, true, `Rules ends at ${read.Rules.bottom}, Mouse starts at ${read.Mouse.y}`)
    assert.equal(bottom > 1200, true, `the Board card follows the window down to ${bottom}`)
  })

  it('sizes a Mode card placed on another puzzle for this puzzle\'s pins', async () => {
    opened = await openSolvePage(browser(), await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE), { contextOptions: { viewport: LAPTOP } })
    // Up, into the room between Pinned and Mode, where it lies over no other card on either puzzle.
    await dragFrom(opened.page, await headPoint(opened.page, 'Mode'), 0, -20)
    // Another puzzle in the same browser, which keeps the Mode card's place.
    const page = await opened.context.newPage()
    await page.goto(opened.page.url().replace(/#.*/, '') + await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, size: 8 }))
    await waitForDesk(page)
    const opening = await steady(page, readCardsInPage, CARDS)
    const columnMiddle = (opening.Pinned.y + opening.Recent.bottom) / 2
    assert.equal(columnMiddle - (opening.Mode.y + opening.Mode.h / 2) > CARD_GAP_PX, true, `Mode kept above the column's middle: ${JSON.stringify(opening.Mode)}`)
    await page.evaluate(pinByNameInPage, { names: TALL_PINS, current: 'Number > Normal' })
    const read = await steady(page, readCardsInPage, CARDS)
    assert.deepEqual({ taller: read.Mode.h > MODE_MIN_HEIGHT_PX, overflow: read.Mode.overflow }, { taller: true, overflow: 0 }, JSON.stringify(read.Mode))
  })
})

function readRecentInPage () {
  const card = document.querySelector('section[aria-label="Recent"]')
  const body = card.querySelector('.ui-body')
  const strip = card.querySelector('.ui-recent')
  const style = getComputedStyle(body)
  const needs = card.offsetHeight - body.clientHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + strip.offsetHeight + parseFloat(getComputedStyle(strip).marginBottom)
  const box = card.getBoundingClientRect()
  return { h: Math.round(box.height), bottom: Math.round(box.bottom), needs: Math.ceil(needs), hidden: body.scrollHeight - body.clientHeight, chips: card.querySelectorAll('.ui-chip').length }
}

describe('the Recent card\'s automatic height (#306)', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const TOOLS = [{ mode: 'line', submode: '1' }, { mode: 'line', submode: '2' }, { mode: 'sudoku', submode: '1' }, { mode: 'number', submode: '1' }, { mode: 'line', submode: '5' }]
  const fitsAndFlush = (read) => ({ fits: Math.abs(read.h - read.needs) <= SLACK_PX, hidden: read.hidden <= 0, flush: Math.abs(read.bottom - read.board) <= SLACK_PX })
  const FITS = { fits: true, hidden: true, flush: true }
  const read = async (page) => ({ ...(await steady(page, readRecentInPage)), board: (await steady(page, readCardsInPage, ['Board'])).Board.bottom })

  for (const viewport of [LAPTOP, HUGE]) {
    it(`is as tall as its chips at each tool change, its bottom on the Board's, at ${viewport.width}x${viewport.height}`, async () => {
      opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: { viewport } })
      const { page } = opened
      const first = await read(page)
      assert.deepEqual(fitsAndFlush(first), FITS, JSON.stringify(first))
      let last = first
      // The first 14 tools: some change what Mode and Mouse need, some do not, and Recent must keep up with both.
      const tools = await page.evaluate(() => engine.listTools().slice(0, 14).map(({ mode, submode }) => ({ mode, submode })))
      for (const tool of tools) {
        await useTool(page, tool)
        last = await read(page)
        assert.deepEqual(fitsAndFlush(last), FITS, JSON.stringify({ tool, last }))
      }
      assert.equal(last.h > first.h, true, JSON.stringify({ first, last }))
    })

    it(`is one line of its strip tall with no chips, under the old 80 px minimum, at ${viewport.width}x${viewport.height}`, async () => {
      opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: { viewport } })
      const { page } = opened
      await page.evaluate(pinByNameInPage, { names: ['Surface'] })
      const empty = await read(page)
      assert.deepEqual({ ...fitsAndFlush(empty), chips: empty.chips, under: empty.h < 80 }, { ...FITS, chips: 0, under: true }, JSON.stringify(empty))
    })
  }

  it('keeps growing with its chips once the solver has moved Pinned', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: { viewport: LAPTOP } })
    const { page } = opened
    await dragFrom(page, await headPoint(page, 'Pinned'), 0, 20)
    const first = await read(page)
    for (const tool of TOOLS) {
      await useTool(page, tool)
    }
    const last = await read(page)
    assert.deepEqual({ taller: last.h > first.h, hidden: last.hidden <= 0, fits: Math.abs(last.h - last.needs) <= SLACK_PX }, { taller: true, hidden: true, fits: true }, JSON.stringify({ first, last }))
  })
})
