// The Mouse card can be closed: its × hides it, the top bar's Cards menu shows and hides it, the closed state
// survives a reload, and with Mouse closed the desk gives Rules the left column's whole height.
// Read through the cards' bounding boxes; the clicks are real.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cardsMenuItem, closeCardsMenu, newBoardSolveLink, openCardsMenu, openSolvePage, toggleInCardsMenu, useBrowser, waitForDesk, cellSize } from './page.mjs'
import { settleTo } from './settle.mjs'
import { TOP_MARGIN_PX, readDeskInPage } from './desk-layout.mjs'

// The link carries rules: with none there is no Rules card.
const SOME_RULES = 'Put a digit from 1 to 9 in every cell.'

const browser = useBrowser()

const FULL_HD = { viewport: { width: 1920, height: 1080 } }
// How far a card's height may miss the column's, for rounding.
const ROUNDING_PX = 2

describe('The Mouse card closes and reopens', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  const read = (page) => page.evaluate(readDeskInPage, ['Mouse', 'Rules'])
  const fillsColumn = async (page) => {
    const { desk, cards } = await read(page)
    return cards.Rules !== null && Math.abs(cards.Rules.h - (desk.h - 2 * TOP_MARGIN_PX)) <= ROUNDING_PX
  }

  const assertSameSplit = (now, was) => {
    for (const name of ['Mouse', 'Rules']) {
      for (const edge of ['x', 'y', 'w', 'h']) {
        assert.equal(Math.abs(now.cards[name][edge] - was.cards[name][edge]) <= ROUNDING_PX, true,
          `${name} is back in the fitted split: ${JSON.stringify(now.cards)} against ${JSON.stringify(was.cards)}`)
      }
    }
  }

  const reopenFromMenu = async (page) => {
    await toggleInCardsMenu(page, 'Mouse')
    await settleTo(async () => (await read(page)).cards.Mouse !== null, true)
  }

  it('closes with its x, stays closed after a reload with Rules filling the column, and reopens from the Cards menu', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES), { served: true, contextOptions: FULL_HD })
    const { page } = opened
    const before = await read(page)
    assert.notEqual(before.cards.Mouse, null, 'Mouse starts open')

    await page.getByRole('region', { name: 'Mouse' }).getByRole('button', { name: 'Close the Mouse card' }).click()
    assert.equal((await read(page)).cards.Mouse, null, 'the x hides Mouse')
    await settleTo(() => fillsColumn(page), true, 'Rules fills the column')

    await page.reload()
    await waitForDesk(page)
    assert.equal((await read(page)).cards.Mouse, null, 'Mouse is still closed after the reload')
    await settleTo(() => fillsColumn(page), true, 'Rules still fills the column after the reload')

    await openCardsMenu(page)
    assert.equal(await cardsMenuItem(page, 'Mouse').evaluate((node) => node.checked), false, 'the menu shows Mouse closed')
    await cardsMenuItem(page, 'Mouse').click()
    await closeCardsMenu(page)
    await settleTo(async () => (await read(page)).cards.Mouse !== null, true, 'the menu shows Mouse')
    const after = await read(page)
    assertSameSplit(after, before)

    await toggleInCardsMenu(page, 'Mouse')
    await settleTo(async () => (await read(page)).cards.Mouse === null, true, 'the menu hides Mouse again')
  })

  it('gives Mouse its place back under Rules after the window changed size while Mouse was closed', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES), { served: true, contextOptions: FULL_HD })
    const { page } = opened
    const before = await read(page)
    await page.getByRole('button', { name: 'Close the Mouse card' }).click()
    await settleTo(() => fillsColumn(page), true)
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.setViewportSize(FULL_HD.viewport)
    await reopenFromMenu(page)
    assertSameSplit(await read(page), before)
  })

  it('sizes Mouse again for a window that was resized while it was closed', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES), { served: true, contextOptions: FULL_HD })
    const { page } = opened
    await page.getByRole('button', { name: 'Close the Mouse card' }).click()
    await page.setViewportSize({ width: 1500, height: 900 })
    await settleTo(() => fillsColumn(page), true)
    await reopenFromMenu(page)
    const { cards } = await read(page)
    const mouseBody = await page.locator('section[aria-label="Mouse"] .ui-body').evaluate((body) => ({ over: body.scrollHeight - body.clientHeight, h: body.clientHeight }))
    assert.equal(cards.Mouse.y >= cards.Rules.y + cards.Rules.h - 1 && mouseBody.h > 0 && mouseBody.over <= 0, true,
      `Mouse sits under Rules and shows its rows: ${JSON.stringify({ cards, mouseBody })}`)
  })

  it('is measured tall enough for its rows at every width, the second colour\'s dot among them', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES), { served: true, contextOptions: FULL_HD })
    const { page } = opened
    const cut = await page.evaluate(async () => {
      // Mouse is sized for the pins and the tool in use: with no pins, for Surface alone, which no taller tool then hides.
      window.pinList.list.replace([])
      engine.setTool({ mode: 'surface', submode: null })
      const desk = await window.deskReady
      const card = document.querySelector('section[aria-label="Mouse"]')
      const body = card.querySelector('.ui-body')
      const found = []
      for (let width = 260; width <= 600; width += 4) {
        card.style.width = `${width}px`
        card.style.height = ''
        card.style.height = `${desk.fit.mouseCardHeight(width)}px`
        if (body.scrollHeight > body.clientHeight) {
          found.push(`${width}px: ${body.scrollHeight - body.clientHeight}px over`)
        }
      }
      return found
    })
    assert.deepEqual(cut, [])
  })

  it('leaves focus on the Cards menu button when the x is pressed from the keyboard', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES), { served: true, contextOptions: FULL_HD })
    const { page } = opened
    await page.getByRole('button', { name: 'Close the Mouse card' }).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => page.evaluate(() => document.activeElement.closest('wa-dropdown')?.querySelector('[slot="trigger"]') === document.activeElement), true)
  })

  it('keeps a zoom the solver set when Mouse closes and opens', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), undefined, SOME_RULES), { served: true, contextOptions: FULL_HD })
    const { page } = opened
    const fitted = await cellSize(page)
    await page.getByRole('region', { name: 'Board' }).getByRole('button', { name: 'Zoom in' }).click()
    const zoomed = await cellSize(page)
    assert.notEqual(zoomed, fitted, 'Zoom in changes the cell size')
    await page.getByRole('button', { name: 'Close the Mouse card' }).click()
    await settleTo(() => fillsColumn(page), true)
    assert.equal(await cellSize(page), zoomed, 'closing Mouse keeps the zoom')
    await reopenFromMenu(page)
    assert.equal(await cellSize(page), zoomed, 'opening Mouse keeps the zoom')
  })
})
