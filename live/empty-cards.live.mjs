import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { loadLink, openSolvePage, recentCard, resetLayoutInSettings, setTheme, useBrowser, useUnpinnedTool, savedSetting } from './page.mjs'
import { assertNear, CARD_GAP_PX, dockedFaults, sameBox, leftColumnBottom, SLACK_PX, TOP_MARGIN_PX, readDesk } from './desk-layout.mjs'
import { readRecording } from './recordings.mjs'
import { cardsMenuItem, closeCardsMenu, openCardsMenu, readCardsMenu, toggleInCardsMenu } from './cards-menu.mjs'
import { LONG_RULES_PUZZLE, linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'

const browser = useBrowser()
const LAPTOP = { viewport: { width: 1366, height: 768 } }
// A side card's 22px header, the answer check line's 18px with 4px above and under it, and the card's two borders.
const HEADER_AND_LINE_PX = 50

const sudoku9x9 = async () => (await readRecording('solve/sudoku-9x9')).header.source
const withRules = () => linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)

const assertSame = (now, was, names) => names.forEach((name) =>
  assert.equal(sameBox(now.cards[name], was.cards[name]), true, `${name}: ${JSON.stringify(now.cards[name])} against ${JSON.stringify(was.cards[name])}`))

const closedCards = (page) => savedSetting(page, 'closedCards')

const closeRecent = (page) => recentCard(page).getByRole('button', { name: 'Close the Recent card' }).click()

const pinRecent = async (page) => {
  const pins = recentCard(page).getByRole('button', { name: /^Pin / })
  while (await pins.count()) await pins.first().click()
}

describe('what a link leaves empty is hidden', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })
  const open = async (link, options = {}) => {
    opened = await openSolvePage(browser(), link, { served: true, contextOptions: LAPTOP, ...options })
    return opened.page
  }

  for (const theme of ['light', 'dark']) {
    it(`opens the Sudoku 9x9 with no visible "Untitled puzzle", only a header and the answer check line for Rules, and no Recent card in the ${theme} theme`, async () => {
      const page = await open(await sudoku9x9())
      await setTheme(page, theme)
      const now = await readDesk(page)
      const { desk, cards } = now
      assert.equal(cards.Recent, null)
      assertNear(cards.Rules.y, desk.y + TOP_MARGIN_PX, 'the top of Rules')
      assertNear(cards.Rules.h, HEADER_AND_LINE_PX, 'the height of Rules')
      assert.equal(await page.getByText('Untitled puzzle', { exact: true }).count(), 1, 'only the hidden heading says it')
      const heading = page.getByRole('heading', { level: 1 })
      assert.equal(await heading.count(), 1, 'a screen reader still finds an h1')
      assert.equal((await heading.boundingBox()).width <= 1, true, 'and it is not drawn')
      assertNear(cards.Mouse.y, cards.Rules.y + cards.Rules.h + CARD_GAP_PX, 'the top of Mouse')
      assertNear(cards.Mouse.y + cards.Mouse.h, leftColumnBottom(now), 'the bottom of Mouse')
    })
  }

  it('still shows the author of a link with no title', async () => {
    const page = await open(await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, title: '', author: 'Ada' }))
    assert.equal(await page.getByText('by Ada', { exact: true }).isVisible(), true)
    assert.equal(await page.getByText('Untitled puzzle', { exact: true }).count(), 1, 'only the hidden heading says it')
  })

  const recentItem = async (page) => {
    await openCardsMenu(page)
    const state = await cardsMenuItem(page, 'Recent').evaluate((item) => [item.disabled, item.checked])
    await closeCardsMenu(page)
    return state
  }
  const GREYED = [true, false]
  const TICKED = [false, true]
  const UNTICKED = [false, false]

  it('greys out and unticks Recent in the Cards menu while it has nothing to show, following the card (#639)', async () => {
    const page = await open(await sudoku9x9())
    assert.deepEqual(await recentItem(page), GREYED, 'nothing to switch to yet')
    await useUnpinnedTool(page)
    assert.deepEqual(await recentItem(page), TICKED, 'a tool picked with the menu closed')
    await pinRecent(page)
    assert.deepEqual(await recentItem(page), GREYED, 'its last chip pinned')
    assert.equal(await closedCards(page), null)
  })

  it('keeps a closed Recent closed while it is empty and after it has chips again (#639)', async () => {
    const page = await open(await sudoku9x9())
    await useUnpinnedTool(page)
    await toggleInCardsMenu(page, 'Recent')
    assert.deepEqual(await recentItem(page), UNTICKED)
    // Every tool pinned leaves Recent nothing to list.
    const pins = await page.evaluate(() => {
      const before = window.pinList.list.snapshot()
      window.pinList.list.replace(engine.listTools())
      return before
    })
    assert.deepEqual(await recentItem(page), GREYED)
    await page.evaluate((before) => window.pinList.list.replace(before), pins)
    assert.deepEqual(await recentItem(page), UNTICKED, 'the solver closed it, and it stays closed')
    assert.equal((await readDesk(page)).cards.Recent, null)
    await toggleInCardsMenu(page, 'Recent')
    assert.notEqual((await readDesk(page)).cards.Recent, null, 'ticked again, it shows its chips')
  })

  it('shows Recent under Mode when an unpinned tool is used and hides it when every tool in it is pinned', async () => {
    const page = await open(await sudoku9x9())
    const before = await readDesk(page)
    assert.equal(before.cards.Recent, null)
    await useUnpinnedTool(page)
    const shown = await readDesk(page)
    assert.notEqual(shown.cards.Recent, null, 'Recent appears')
    assert.deepEqual(dockedFaults(shown), [])
    assertSame(shown, before, ['Board', 'Mouse', 'Pinned'])
    assert.equal(shown.cards.Mode.y, before.cards.Mode.y)
    await pinRecent(page)
    const hidden = await readDesk(page)
    assert.equal(hidden.cards.Recent, null, 'Recent goes with its last chip')
    assertSame(hidden, before, ['Board', 'Mouse'])
    assert.deepEqual(dockedFaults(hidden), [])
    assert.equal(await closedCards(page), null)
  })

  it('shows Recent under Mode on a desk too short for the tool cards, their column scrolling', async () => {
    const page = await open(await sudoku9x9(), { contextOptions: { viewport: { width: 1366, height: 450 } } })
    await useUnpinnedTool(page)
    const { Mode: mode, Recent: recent } = (await readDesk(page)).cards
    assert.ok(Math.abs(recent.y - (mode.y + mode.h + CARD_GAP_PX)) <= SLACK_PX, `Mode ends at ${mode.y + mode.h} and Recent starts at ${recent.y}`)
    assert.ok(await page.locator('.ui-column-right').evaluate((column) => column.scrollHeight > column.clientHeight), 'the column scrolls')
  })

  it('keeps Recent closed once unticked, even with chips', async () => {
    const page = await open(await sudoku9x9())
    await useUnpinnedTool(page)
    await toggleInCardsMenu(page, 'Recent')
    await useUnpinnedTool(page)
    assert.equal((await readDesk(page)).cards.Recent, null)
    await toggleInCardsMenu(page, 'Recent')
    assert.notEqual((await readDesk(page)).cards.Recent, null, 'ticked again, it shows its chips')
  })

  it('does not bring an empty card back on Reset layout, closed or not', async () => {
    const page = await open(await withRules())
    // Closed while it has a chip: an empty Recent's row cannot be pressed. The next puzzle opens with Recent empty.
    await useUnpinnedTool(page)
    await closeRecent(page)
    await loadLink(page, await sudoku9x9())
    await resetLayoutInSettings(page)
    const { cards } = await readDesk(page)
    assertNear(cards.Rules.h, HEADER_AND_LINE_PX, 'the height of Rules')
    assert.equal(cards.Recent, null)
    const items = await readCardsMenu(page)
    const state = (name) => items.filter((item) => item.name === name).map(({ disabled, checked }) => [disabled, checked])
    assert.deepEqual(state('Recent'), [[true, false]])
    await useUnpinnedTool(page)
    assert.notEqual((await readDesk(page)).cards.Recent, null, 'Reset layout dropped the closed choice, so Recent shows with its first chip')
  })
})
