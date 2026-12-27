// The footer at the bottom left (#1148): the page's name and Penpa+'s copyright. Live, since its lines, place, focus order and
// contrast are the browser's.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { contrastViolations, openIn, openSetterIn } from './contrast.mjs'
import { closeSettings, linkFromNewBoard, LONG_RULES_PUZZLE, openPenpa, openSolvePage, puzzleSolveLinkInPage, setTheme, useBrowser, waitForDesk } from './page.mjs'
import { columnBar, dragColumnBar, FAR_PX, steady } from './desk-layout.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const SIZES = [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [3840, 2160]].map(([width, height]) => ({ width, height }))
const TEXT = 'chinstrap45 Penpa · built on Penpa+ © 2020-2026'
const TWO_LINES = ['chinstrap45 Penpa', 'built on Penpa+ © 2020-2026']

// The footer as drawn: its box and lines, and what it lies over; null where it is hidden.
function readFooterInPage () {
  const footer = document.querySelector('.ui-footer')
  if (!footer.checkVisibility()) return null
  const box = (node) => node.getBoundingClientRect()
  const mine = box(footer)
  const over = [...document.querySelectorAll('.ui-card, .ui-resize-bar, .ui-corner')]
    .filter((node) => node.checkVisibility({ visibilityProperty: true }))
    .filter((node) => mine.left < box(node).right - 0.5 && box(node).left < mine.right - 0.5 && mine.top < box(node).bottom - 0.5 && box(node).top < mine.bottom - 0.5)
    .map((node) => node.getAttribute('aria-label') ?? node.className)
  const column = box(footer.parentElement.querySelector('.ui-side'))
  return {
    lines: footer.innerText.split('\n'),
    over,
    left: mine.left,
    fromBottom: window.innerHeight - mine.bottom,
    width: mine.width,
    column: column.width,
    // A line cut or wrapped inside itself is taller than its line.
    lineCount: Math.round(mine.height / parseFloat(getComputedStyle(footer).lineHeight))
  }
}

const read = (page) => steady(page, readFooterInPage)

function assertShown (footer, what) {
  assert.notEqual(footer, null, `${what}: the footer is hidden`)
  assert.deepEqual(footer.over, [], `${what}: the footer covers`)
  assert.deepEqual([footer.left, footer.fromBottom], [14, 6], `${what}: the footer's place`)
  assert.ok(footer.width <= footer.column + 0.5, `${what}: the footer is ${footer.width}px in a column of ${footer.column}px`)
  assert.equal(footer.lineCount, footer.lines.length, `${what}: the footer's lines`)
  assert.deepEqual(footer.lines, footer.lines.length === 1 ? [TEXT] : TWO_LINES, what)
}

describe('the footer', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const titled = () => linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, title: 'A Made-up Sudoku' })

  async function open (kind, viewport) {
    await opened?.context.close()
    if (kind === 'Setter page') {
      opened = await openPenpa(browser(), '', { edit: true, contextOptions: { viewport } })
      await waitForDesk(opened.page)
    } else {
      opened = await openSolvePage(browser(), await titled(), { served: true, contextOptions: { viewport } })
    }
    return opened.page
  }

  for (const kind of ['solve page', 'Setter page']) {
    it(`is whole at the bottom left of the ${kind}, on one line or two, at every desktop size`, async () => {
      const lines = []
      for (const viewport of SIZES) {
        const footer = await read(await open(kind, viewport))
        assertShown(footer, `${viewport.width}x${viewport.height}`)
        lines.push(footer.lines.length)
      }
      assert.ok(lines.includes(1), `never on one line: ${lines}`)
    })

    it(`covers nothing on the ${kind} as the left column narrows, folds, empties and moves`, async () => {
      const page = await open(kind, SIZES[1])
      await dragColumnBar(page, 'left', -FAR_PX)
      const least = await read(page)
      assertShown(least, 'at the least width')
      assert.equal(least.lines.length, 2)

      const names = kind === 'Setter page' ? ['Rules', 'Mouse', 'Answer check'] : ['Rules', 'Mouse']
      for (const name of names) {
        const fold = page.getByRole('button', { name: `Fold the ${name} card`, exact: true })
        if (await fold.isVisible()) await fold.click()
      }
      const folded = await read(page)
      if (folded) assertShown(folded, 'folded')

      // Rules has no close button: it is moved to the right column with the rest.
      await page.evaluate(async (ids) => {
        const { setCardClosed } = await window.deskReady
        ids.forEach((id) => setCardClosed(id, true))
      }, kind === 'Setter page' ? ['mouse', 'answer'] : ['mouse'])
      const closed = await read(page)
      if (closed) assertShown(closed, 'closed')

      const rules = await page.getByRole('region', { name: 'Rules', exact: true }).locator('.ui-head').boundingBox()
      const mode = await page.getByRole('region', { name: 'Mode', exact: true }).boundingBox()
      await page.mouse.move(rules.x + rules.width / 2, rules.y + rules.height / 2)
      await page.mouse.down()
      await page.mouse.move(mode.x + mode.width / 2, mode.y + mode.height / 2, { steps: 5 })
      await page.mouse.up()
      const moved = await read(page)
      // The solve page has no left column left to stand in; the Setter page keeps its controls' one.
      if (kind === 'Setter page') {
        assertShown(moved, 'moved')
      } else {
        await settleTo(() => columnBar(page, 'left').isVisible(), false, 'no left column')
        assert.equal(moved, null)
      }
    })
  }

  const about = (page) => page.getByRole('tab', { name: 'About', exact: true })

  it('opens Settings at About by a click and by Enter, and its tooltip is the page\'s full name', async () => {
    const page = await open('solve page', SIZES[1])
    const footer = page.locator('.ui-footer')
    await footer.hover()
    await settleTo(() => page.locator('wa-tooltip[open]').allTextContents(), ['Penpa (chinstrap45 fork)'], 'the tooltip')
    for (const [by, press] of Object.entries({ 'a click': () => footer.click(), Enter: () => footer.press('Enter') })) {
      await press()
      await page.getByRole('dialog', { name: 'Settings' }).waitFor()
      await settleTo(() => about(page).getAttribute('aria-selected'), 'true', `About is chosen by ${by}`)
      await closeSettings(page)
    }
  })

  // Tab from the body is the board's, so the walk starts on the left column, which the footer sits under.
  it('takes keyboard focus only after the board\'s own controls', async () => {
    const page = await open('solve page', SIZES[1])
    await page.getByRole('button', { name: 'Fold the Rules card', exact: true }).focus()
    let sawBoard = false
    for (let presses = 0; presses < 80; presses++) {
      await page.keyboard.press('Tab')
      const { isFooter, inBoard } = await page.evaluate(() => ({
        isFooter: document.activeElement.matches('.ui-footer'),
        inBoard: document.activeElement.closest('.ui-card-board') !== null
      }))
      sawBoard ||= inBoard
      if (isFooter) {
        assert.equal(sawBoard, true, 'the footer had focus before any control of the board')
        return
      }
    }
    assert.fail('Tab never reached the footer')
  })

  for (const theme of ['light', 'dark']) {
    it(`passes the contrast check in the ${theme} theme, the Solution layer's tint included`, async () => {
      opened = await openIn(browser(), theme)
      assert.deepEqual(await contrastViolations(opened.page, '.ui-footer'), [])
      await opened.context.close()
      opened = await openSetterIn(browser(), theme)
      await opened.page.evaluate(() => document.documentElement.classList.add('ui-solution-layer'))
      await setTheme(opened.page, theme)
      assert.deepEqual(await contrastViolations(opened.page, '.ui-footer'), [])
    })
  }
})
