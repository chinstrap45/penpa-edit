// The desk of `solve.html`: every card stays inside the window, a saved layout the desk did not write is read as none, the
// Rules text has its own size, and the board refits its card or zooms inside it. The UI is found by role and accessible
// name; the board's size is what its canvas draws.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { boardAgainstCard, LAYOUT_KEY, newBoardSolveLink, openSolvePage, resetLayoutInSettings, useBrowser, useUnpinnedTool } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { CARDS } from './desk-layout.mjs'

const browser = useBrowser()

// The desk's link carries rules: with none there is no Rules card.
const SOME_RULES = 'Put a digit from 1 to 9 in every cell.'

const card = (page, name) => page.getByRole('region', { name })

async function boxOf (page, name) {
  const box = await card(page, name).boundingBox()
  return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) }
}

async function cardsOutside (page) {
  const size = page.viewportSize()
  const outside = []
  for (const name of CARDS) {
    // A column whose tool cards are taller than the window scrolls (Chris, 2026-12-05): each card is read scrolled to.
    await card(page, name).evaluate((node) => {
      const column = node.closest('.ui-column')
      if (column) column.scrollTop = node.offsetTop - column.offsetTop
    })
    const box = await boxOf(page, name)
    if (box.x < 0 || box.y < 0 || box.x + box.width > size.width || box.y + box.height > size.height) outside.push(name)
  }
  return outside
}

// Runs in the page. Each named card's box, or null for one not on the page.
function readCardsInPage (names) {
  return Object.fromEntries(names.map((name) => {
    const node = document.querySelector(`section[aria-label="${name}"]`)
    if (!node?.isConnected || node.offsetParent === null) return [name, null]
    const { x, y, width, height } = node.getBoundingClientRect()
    return [name, [x, y, width, height].map(Math.round)]
  }))
}

describe('the desk', () => {
  let opened
  let page
  beforeEach(async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES))
    page = opened.page
    await settleTo(async () => (await boardAgainstCard(page)).inside, true)
  })
  afterEach(async () => { await opened?.context.close() })

  it('treats a saved layout it did not write as none', async () => {
    const start = await boxOf(page, 'Pinned')
    // A left width that would show, beside values that are no widths.
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ left: 'wide', right: -5 })), LAYOUT_KEY)
    await page.reload()
    await card(page, 'Pinned').waitFor()
    await settleTo(() => boxOf(page, 'Pinned'), start, 'widths that are no numbers')

    const cardsAtStart = await page.evaluate(readCardsInPage, CARDS)
    // A card order with Rules twice and no Mouse, beside a left width that would show.
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ left: 500, cards: { left: ['rules', 'rules'], right: ['pins', 'mode', 'recent'] } })), LAYOUT_KEY)
    await page.reload()
    await card(page, 'Pinned').waitFor()
    await settleTo(() => page.evaluate(readCardsInPage, CARDS), cardsAtStart, 'a card order that does not hold each card once')

    const warnings = []
    page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()) })
    await page.evaluate((key) => localStorage.setItem(key, '{"left":'), LAYOUT_KEY)
    await page.reload()
    await card(page, 'Pinned').waitFor()
    await settleTo(() => boxOf(page, 'Pinned'), start, 'a value that is no JSON')
    assert.equal(warnings.some((w) => w.includes(LAYOUT_KEY) && w.includes('unreadable')), true, `the console says the layout was unreadable: ${warnings}`)
  })

  const bodyFontSize = (name) => page.evaluate((n) => parseFloat(getComputedStyle(document.querySelector(`section[aria-label="${n}"] .ui-body`)).fontSize), name)

  it('steps the Rules text by its own buttons, stops at the ends, keeps the size over a reload and Reset layout restores it', async () => {
    const smaller = page.getByRole('button', { name: 'Smaller rules text' })
    const bigger = page.getByRole('button', { name: 'Bigger rules text' })
    const start = await bodyFontSize('Rules')
    const mouseStart = await bodyFontSize('Mouse')

    await bigger.click()
    const once = await bodyFontSize('Rules')
    assert.ok(once > start, `one click on bigger grows the text: ${start} then ${once}`)
    await bigger.click()
    const twice = await bodyFontSize('Rules')
    assert.deepEqual([start, once, twice], [14, 16, 18], 'each click is one 2 px step from the default')
    assert.equal(await bodyFontSize('Mouse'), mouseStart, 'no other card changes')

    for (let i = 0; i < 20 && await bigger.isEnabled(); i++) await bigger.click()
    assert.equal(await bigger.isEnabled(), false, 'bigger is disabled at the top of the range')
    const top = await bodyFontSize('Rules')
    assert.equal(top, 20)

    await page.reload()
    await card(page, 'Rules').waitFor()
    await settleTo(() => bodyFontSize('Rules'), 20, 'the size survives a reload')

    await resetLayoutInSettings(page)
    await settleTo(() => bodyFontSize('Rules'), start, 'Reset layout restores the default')
    assert.equal(await bigger.isEnabled(), true)

    for (let i = 0; i < 20 && await smaller.isEnabled(); i++) await smaller.click()
    assert.equal(await smaller.isEnabled(), false, 'smaller is disabled at the bottom of the range')
    assert.equal(await bodyFontSize('Rules'), 10)
  })

  it('uses the default Rules text size for a kept size it did not write, and says so', async () => {
    const start = await bodyFontSize('Rules')
    const warnings = []
    page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()) })
    for (const bad of ['abc', '99', '9']) {
      await page.evaluate((v) => localStorage.setItem('chinstrap-solve-rules-text-v1', v), bad)
      await page.reload()
      await card(page, 'Rules').waitFor()
      await settleTo(() => bodyFontSize('Rules'), start, `a kept size of ${bad}`)
    }
    assert.equal(warnings.filter((w) => w.includes('chinstrap-solve-rules-text-v1')).length >= 3, true, `the console says each was unusable: ${warnings}`)
  })

  it('keeps every card inside the window after it shrinks', async () => {
    await useUnpinnedTool(page)
    for (const size of [{ width: 1100, height: 700 }, { width: 900, height: 560 }]) {
      await page.setViewportSize(size)
      await settleTo(() => cardsOutside(page), [], `in ${size.width}x${size.height}`)
    }
  })

  it('refits the board when its card resizes, and + then − zooms it with the card scrolling', async () => {
    const wide = (await boardAgainstCard(page)).cardW
    await page.setViewportSize({ width: 1000, height: 620 })
    await settleTo(async () => { const r = await boardAgainstCard(page); return r.cardW < wide && r.inside }, true, 'the smaller card still holds the whole board')
    const small = await boardAgainstCard(page)

    const scrolls = () => page.evaluate(() => {
      const body = document.querySelector('section[aria-label="Board"] .ui-body')
      return body.scrollWidth > body.clientWidth || body.scrollHeight > body.clientHeight
    })
    assert.equal(await scrolls(), false)
    const zoomIn = page.getByRole('button', { name: 'Zoom in' })
    await zoomIn.click()
    await zoomIn.click()
    const bigger = await settle(async () => (await boardAgainstCard(page)).w > small.w, true)
    assert.equal(bigger, true, 'the board grows')
    await settleTo(scrolls, true, 'the card scrolls')
    const grown = (await boardAgainstCard(page)).w

    await page.getByRole('button', { name: 'Zoom out' }).click()
    await settleTo(async () => { const w = (await boardAgainstCard(page)).w; return w < grown && w > small.w }, true)
  })
})
