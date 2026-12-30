import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { FOOTER_GAP_PX, MODE_MIN_HEIGHT_PX, SLACK_PX, steady, CARDS } from './desk-layout.mjs'
import { LAPTOP, currentTool, openSolvePage, resetLayoutInSettings, useBrowser, useUnpinnedTool } from './page.mjs'
import { choosePreset } from './pin-card.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { LONG_RULES_PUZZLE, linkFromNewBoard, puzzleSolveLinkInPage, solveLinkOfImport } from './boards.mjs'

const browser = useBrowser()

async function tabToAnotherTool (page) {
  const before = await currentTool(page)
  await page.keyboard.press('Tab')
  assert.notDeepEqual(await currentTool(page), before, 'Tab changed the tool')
}

const FULL_HD = { width: 1920, height: 1080 }
const HUGE = { width: 2560, height: 1440 }
const LONG_RULES_PINS = ['Surface', 'Line Normal', 'Line x']
// Line Normal, and Number Normal, whose Style and Orientation rows need more than the Mode card's smallest height.
const TALL_PINS = ['Line Normal', 'Number Normal']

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
      if (step > 0) await tabToAnotherTool(page)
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
    await page.evaluate(pinByNameInPage, { names: LONG_RULES_PINS, current: 'Line Normal' })
    await resetLayoutInSettings(page)
    const reads = await stepThroughPins(page)
    assert.deepEqual(reads.map(({ mode, recentTop }) => ({ mode, recentTop })), reads.map(() => ({ mode: { ...reads[0].mode, overflow: 0 }, recentTop: reads[0].recentTop })), JSON.stringify(reads))
  })

  it('grows to its tallest pin as the pins change, and keeps that height on a shorter pin', async () => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: LAPTOP } })
    const { page } = opened
    // No Reset layout, and a Pinned card that keeps its height: the change of pins alone resizes Mode.
    await page.evaluate(pinByNameInPage, { names: ['Line Normal', 'Surface'], current: 'Line Normal' })
    const pinnedBefore = (await steady(page, readCardsInPage, CARDS)).Pinned.h
    await page.evaluate(pinByNameInPage, { names: TALL_PINS, current: 'Line Normal' })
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

describe('the side columns end at the desk\'s bottom, the left one above the footer', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const puzzles = {
    'Long rules': (b) => linkFromNewBoard(b, puzzleSolveLinkInPage, LONG_RULES_PUZZLE),
    'sudoku-9x9': (b) => solveLinkOfImport(b, IMPORTS['sudoku-9x9'])
  }
  for (const [name, linkOf] of Object.entries(puzzles)) {
    for (const viewport of [LAPTOP, FULL_HD, HUGE]) {
      it(`ends Recent on the Board card's bottom and Mouse above the footer on ${name} at ${viewport.width}x${viewport.height}`, async () => {
        opened = await openSolvePage(browser(), await linkOf(browser()), { contextOptions: { viewport } })
        await useUnpinnedTool(opened.page)
        const read = await steady(opened.page, readCardsInPage, CARDS)
        const footer = await opened.page.locator('.ui-footer').boundingBox()
        assert.deepEqual({ Mouse: Math.abs(read.Mouse.bottom - (footer.y - FOOTER_GAP_PX)) <= SLACK_PX, Recent: Math.abs(read.Recent.bottom - read.Board.bottom) <= SLACK_PX },
          { Mouse: true, Recent: true }, JSON.stringify(read))
      })
    }
  }
})

describe('the Mouse card while stepping through the pins', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function mouseAtEachPin (page) {
    const count = await page.evaluate(() => window.pinList.list.snapshot().length)
    const reads = []
    for (let step = 0; step < count; step++) {
      if (step > 0) await tabToAnotherTool(page)
      await steady(page, readCardsInPage, CARDS)
      reads.push(await page.evaluate(() => {
        const card = document.querySelector('section[aria-label="Mouse"]')
        const body = card.querySelector('.ui-body')
        return {
          h: Math.round(card.getBoundingClientRect().height),
          overflow: body.scrollHeight - body.clientHeight,
          lastRowBelow: Math.max(0, Math.round(body.querySelector('.ui-mrows').lastElementChild.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom))
        }
      }))
    }
    return reads
  }

  const cases = [
    { name: 'Long rules at 2560x1440', viewport: HUGE, link: (b) => linkFromNewBoard(b, puzzleSolveLinkInPage, LONG_RULES_PUZZLE) },
    { name: 'the Sudoku preset at 1920x1080', viewport: FULL_HD, link: (b) => solveLinkOfImport(b, IMPORTS['sudoku-9x9']), preset: 'Sudoku, Kakuro, Skyscrapers' }
  ]
  for (const { name, viewport, link, preset } of cases) {
    it(`shows every pin's rows in full, with no scrollbar and one height on ${name}`, async () => {
      opened = await openSolvePage(browser(), await link(browser()), { contextOptions: { viewport } })
      const { page } = opened
      if (preset) await choosePreset(page, preset)
      const reads = await mouseAtEachPin(page)
      assert.deepEqual(reads, reads.map(() => ({ h: reads[0].h, overflow: 0, lastRowBelow: 0 })))
    })
  }
})
