// The Rules card of `solve.html`: one block per line, list items that hang, long strings and URLs that wrap, URLs
// as links that open in a new tab, rules text that stays text, and no card when the link has no rules.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { newBoardSolveLink, openSolvePage, useBrowser, waitForDesk } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { dragFrom, headPoint } from './desk-layout.mjs'

const browser = useBrowser()

const URL = 'https://example.com/a/very/long/path/that/keeps/going/and/going/and/going/until/it/cannot/fit/in/the/card/at/all'
const LONG_ITEM = '- ' + 'a wrapped bullet whose text is long enough to need a second line inside the card '.repeat(3).trim()
const WIKI = 'https://en.wikipedia.org/wiki/Nurikabe_(puzzle)'
// Short enough to fit the card's own height cap, which a long text meets.
const SIX_LINES = ['Line one.', 'Line two.', 'Line three.', 'Line four.', 'Line five.', 'Line six.'].join('\n')
const RULES = ['Plain line.', LONG_ITEM, '1. numbered item', `See ${URL}.`, '<b>x</b>', '- <b>y</b>', `(see ${WIKI}).`, 'x'.repeat(200)].join('\n')

describe('the Rules card', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const open = async (rules) => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, rules))
    return opened.page
  }
  const body = (page) => page.locator('section[aria-label="Rules"] .ui-body')

  it('hangs a wrapped list item under its text, not under its marker', async () => {
    const page = await open(RULES)
    const item = body(page).locator('.ui-rules-item').first()
    const { markerRight, textLeft, lines } = await item.evaluate((node) => {
      const text = node.querySelector('.ui-rules-item-text')
      return {
        markerRight: node.querySelector('.ui-rules-marker').getBoundingClientRect().right,
        textLeft: text.getBoundingClientRect().left,
        lines: Math.round(text.getBoundingClientRect().height / parseFloat(getComputedStyle(text).lineHeight))
      }
    })
    assert.equal(lines > 1, true, `the item wraps: ${lines} lines`)
    assert.equal(Math.abs(textLeft - markerRight) < 1, true, `the text block starts where the marker ends, so every line of it does: ${textLeft} vs ${markerRight}`)
    assert.equal(await body(page).evaluate((b) => getComputedStyle(b).tabSize), '2')
  })

  it('wraps a long URL and a long unbroken string inside the card, and opens the URL in a new tab', async () => {
    const page = await open(RULES)
    const overflow = await body(page).evaluate((b) => b.scrollWidth - b.clientWidth)
    assert.equal(overflow <= 0, true, `nothing runs past the card's right edge: ${overflow}`)
    const link = body(page).getByRole('link', { name: URL })
    assert.equal(await link.getAttribute('href'), URL, 'the trailing full stop is not part of the link')
    assert.equal(await link.getAttribute('target'), '_blank')
    assert.equal(await body(page).getByRole('link', { name: WIKI }).getAttribute('href'), WIKI, 'a ) that closes a ( in the URL stays, the one after it goes')
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer')
  })

  it('shows rules text that looks like HTML as literal text', async () => {
    const page = await open(RULES)
    assert.equal(await body(page).locator('b').count(), 0, 'no element was made from the rules')
    assert.equal(await body(page).getByText('<b>x</b>', { exact: true }).count(), 1)
    assert.equal(await body(page).locator('.ui-rules-item-text').getByText('<b>y</b>', { exact: true }).count(), 1, 'also in a list item')
  })

  it('shows the rules at 14 px by default', async () => {
    const page = await open(RULES)
    assert.equal(await body(page).evaluate((b) => parseFloat(getComputedStyle(b).fontSize)), 14)
  })

  it('fits the card to every line of the rules, so none is cut off', async () => {
    const page = await open(SIX_LINES)
    const overflow = () => body(page).evaluate((b) => b.scrollHeight - b.clientHeight)
    await settleTo(overflow, 0, 'the body shows all six lines without scrolling')
  })

  it('counts rules made only of spaces and line breaks as none', async () => {
    const page = await open(' \n  \n')
    assert.equal(await page.getByRole('region', { name: 'Rules' }).count(), 0)
  })

  it('sizes the Rules card for the link it opens, whatever layout another link kept', async () => {
    const withRules = await newBoardSolveLink(browser(), undefined, SIX_LINES)
    const without = await newBoardSolveLink(browser())
    // The address changes only after the `#`, so a reload is what opens the link.
    const loadLink = async (page, link) => {
      await page.goto(page.url().split('#')[0] + link)
      await page.reload()
      await waitForDesk(page)
    }
    for (const [first, second] of [[withRules, without], [without, withRules]]) {
      const page = await open(SIX_LINES)
      await loadLink(page, first)
      await dragFrom(page, await headPoint(page, 'Pinned'), 0, 30)
      await loadLink(page, second)
      if (second === without) {
        assert.equal(await page.getByRole('region', { name: 'Rules' }).count(), 0, 'a link with no rules shows no Rules card')
      } else {
        const overflow = await settle(() => body(page).evaluate((b) => b.scrollHeight - b.clientHeight), 0)
        assert.equal(overflow, 0, 'a link with rules shows all of them')
      }
      await opened.context.close()
      opened = undefined
    }
  })
})
