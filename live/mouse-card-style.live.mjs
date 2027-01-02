import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SLACK_PX } from './desk-layout.mjs'
import { animationsDone, openSolvePage, useBrowser, setTheme, setTool } from './page.mjs'
import { newBoardSolveLink } from './boards.mjs'

const browser = useBrowser()

function readLookInPage (name) {
  const card = document.querySelector(`section[aria-label="${name}"]`)
  const style = (node, props) => Object.fromEntries(props.map((p) => [p, getComputedStyle(node)[p]]))
  return {
    card: style(card, ['borderTopWidth', 'borderTopColor', 'backgroundColor', 'boxShadow']),
    head: style(card.querySelector('.ui-head'), ['backgroundColor', 'color', 'borderBottomColor']),
    body: style(card.querySelector('.ui-body'), ['backgroundColor'])
  }
}

describe('the Mouse card looks like its neighbours', () => {
  for (const theme of ['light', 'dark']) {
    it(`draws the frame, the title bar and the body like the Rules card's, and the rows with no fill, in the ${theme} theme`, async () => {
      const opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, 'Put a digit in every cell.'))
      const { page } = opened
      await setTheme(page, theme)
      await animationsDone(page)
      const mouse = await page.evaluate(readLookInPage, 'Mouse')
      const rules = await page.evaluate(readLookInPage, 'Rules')
      assert.deepEqual(mouse, rules)
      const rows = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Mouse"] .ui-mrow')].map((row) => ({
        fill: getComputedStyle(row).backgroundColor,
        more: row.classList.contains('is-more'),
        label: { weight: getComputedStyle(row.querySelector('.ui-mg')).fontWeight, color: getComputedStyle(row.querySelector('.ui-mg')).color },
        text: getComputedStyle(row).color
      })))
      assert.notEqual(rows.length, 0, 'the card has rows')
      for (const row of rows) {
        assert.equal(row.fill, 'rgba(0, 0, 0, 0)', 'a row has no fill')
        if (!row.more) {
          assert.equal(row.label.weight, '700')
          assert.equal(row.label.color, row.text, 'a click label is in the row text colour')
        }
      }
    })
  }

  it('at 1024x768 puts every gesture over its text, which takes the card\'s width', async () => {
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: { viewport: { width: 1024, height: 768 } } })
    const { page } = opened
    await setTool(page, { mode: 'surface' })
    const rows = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Mouse"] .ui-mrow')].map((row) => {
      const [gesture, text] = [...row.children].map((part) => part.getBoundingClientRect())
      const { paddingLeft, paddingRight } = getComputedStyle(row)
      return { above: gesture.bottom - text.top, short: row.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - text.width }
    }))
    assert.notEqual(rows.length, 0, 'the card has rows')
    for (const row of rows) {
      // Under a pixel: Firefox rounds the edge the two share differently for each.
      assert.ok(row.above < SLACK_PX, `the text starts ${row.above}px above its gesture's foot`)
      assert.ok(row.short < SLACK_PX, `the text is ${row.short}px short of the card's width`)
    }
  })

  it('rings the colour dot in the dark theme as the Board header\'s', async () => {
    const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    const { page } = opened
    await setTheme(page, 'dark')
    await setTool(page, { mode: 'surface' })
    const ring = (within) => page.locator(`${within} .ui-dot`).first().evaluate((dot) => getComputedStyle(dot).borderTopColor)
    assert.equal(await ring('section[aria-label="Mouse"] .ui-headline'), await ring('.ui-tool-name'))
  })
})
