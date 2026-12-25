// What a link leaves empty is hidden on `solve.html`: the title, the Rules card of a link with no rules and the Recent
// card with no tool to switch to yet, or no chips. Hidden is not closed: nothing the solver stored is written. Cards are read through their boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cardsMenuItem, closeCardsMenu, linkFromNewBoard, loadLink, LONG_RULES_PUZZLE, newBoardSolveLink, openCardsMenu, openSolvePage, puzzleSolveLinkInPage, readCardsMenu, recentCard, resetLayoutInSettings, setTheme, toggleInCardsMenu, useBrowser, useUnpinnedTool, savedSetting } from './page.mjs'
import { CARD_GAP_PX, CARDS, dockedFaults, readDeskInPage, sameBox, SLACK_PX, steady, TOP_MARGIN_PX } from './desk-layout.mjs'
import { readRecording } from './recordings.mjs'

const browser = useBrowser()
const LAPTOP = { viewport: { width: 1366, height: 768 } }

const sudoku9x9 = async () => (await readRecording('solve/sudoku-9x9')).header.source
const withRules = () => linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
const noRules = () => newBoardSolveLink(browser())

const read = (page) => steady(page, readDeskInPage, CARDS)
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
    it(`opens the Sudoku 9x9 with no visible "Untitled puzzle", no Rules card and no Recent card in the ${theme} theme`, async () => {
      const page = await open(await sudoku9x9())
      await setTheme(page, theme)
      const { desk, cards } = await read(page)
      assert.deepEqual({ Rules: cards.Rules, Recent: cards.Recent }, { Rules: null, Recent: null })
      assert.equal(await page.getByText('Untitled puzzle', { exact: true }).count(), 1, 'only the hidden heading says it')
      const heading = page.getByRole('heading', { level: 1 })
      assert.equal(await heading.count(), 1, 'a screen reader still finds an h1')
      assert.equal((await heading.boundingBox()).width <= 1, true, 'and it is not drawn')
      assert.equal(Math.abs(cards.Mouse.y - desk.y - TOP_MARGIN_PX) <= SLACK_PX, true, `Mouse starts at the column's top: ${JSON.stringify(cards.Mouse)}`)
      assert.equal(Math.abs(cards.Mouse.y + cards.Mouse.h - (desk.y + desk.h - TOP_MARGIN_PX)) <= SLACK_PX, true, `Mouse takes the whole left column: ${JSON.stringify(cards.Mouse)}`)
    })
  }

  it('still shows the author of a link with no title', async () => {
    const page = await open(await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, title: '', author: 'Ada' }))
    assert.equal(await page.getByText('by Ada', { exact: true }).isVisible(), true)
    assert.equal(await page.getByText('Untitled puzzle', { exact: true }).count(), 1, 'only the hidden heading says it')
  })

  it('disables Rules in the Cards menu for a link with no rules, and writes no closed state', async () => {
    const page = await open(await noRules())
    await openCardsMenu(page)
    assert.deepEqual(await cardsMenuItem(page, 'Rules').evaluate((item) => [item.disabled, item.checked]), [true, false])
    await closeCardsMenu(page)
    assert.equal(await closedCards(page), null)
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
    assert.equal((await read(page)).cards.Recent, null)
    await toggleInCardsMenu(page, 'Recent')
    assert.notEqual((await read(page)).cards.Recent, null, 'ticked again, it shows its chips')
  })

  it('shows Recent under Mode when an unpinned tool is used and hides it when every tool in it is pinned', async () => {
    const page = await open(await sudoku9x9())
    const before = await read(page)
    assert.equal(before.cards.Recent, null)
    await useUnpinnedTool(page)
    const shown = await read(page)
    assert.notEqual(shown.cards.Recent, null, 'Recent appears')
    assert.deepEqual(dockedFaults(shown), [])
    assertSame(shown, before, ['Board', 'Mouse', 'Pinned'])
    assert.equal(shown.cards.Mode.y, before.cards.Mode.y)
    await pinRecent(page)
    const hidden = await read(page)
    assert.equal(hidden.cards.Recent, null, 'Recent goes with its last chip')
    assertSame(hidden, before, ['Board', 'Mouse'])
    assert.deepEqual(dockedFaults(hidden), [])
    assert.equal(await closedCards(page), null)
  })

  it('shows Recent under Mode on a desk too short for the tool cards, their column scrolling', async () => {
    const page = await open(await sudoku9x9(), { contextOptions: { viewport: { width: 1366, height: 450 } } })
    await useUnpinnedTool(page)
    const { Mode: mode, Recent: recent } = (await read(page)).cards
    assert.ok(Math.abs(recent.y - (mode.y + mode.h + CARD_GAP_PX)) <= SLACK_PX, `Mode ends at ${mode.y + mode.h} and Recent starts at ${recent.y}`)
    assert.ok(await page.locator('.ui-column-right').evaluate((column) => column.scrollHeight > column.clientHeight), 'the column scrolls')
  })

  it('keeps Recent closed once unticked, even with chips', async () => {
    const page = await open(await sudoku9x9())
    await useUnpinnedTool(page)
    await toggleInCardsMenu(page, 'Recent')
    await useUnpinnedTool(page)
    assert.equal((await read(page)).cards.Recent, null)
    await toggleInCardsMenu(page, 'Recent')
    assert.notEqual((await read(page)).cards.Recent, null, 'ticked again, it shows its chips')
  })

  it('leaves a Rules card closed by hand closed on links with and without rules', async () => {
    const rules = await withRules()
    const page = await open(rules)
    await toggleInCardsMenu(page, 'Rules')
    for (const link of [await noRules(), rules]) {
      await loadLink(page, link)
      assert.equal((await read(page)).cards.Rules, null)
    }
  })

  it('does not bring the empty cards back on Reset layout, closed or not', async () => {
    const page = await open(await withRules())
    await toggleInCardsMenu(page, 'Rules')
    // Closed while it has a chip: an empty Recent's row cannot be pressed. The next puzzle opens with Recent empty.
    await useUnpinnedTool(page)
    await closeRecent(page)
    await loadLink(page, await sudoku9x9())
    await resetLayoutInSettings(page)
    const { cards } = await read(page)
    assert.deepEqual({ Rules: cards.Rules, Recent: cards.Recent }, { Rules: null, Recent: null })
    const items = await readCardsMenu(page)
    const state = (name) => items.filter((item) => item.name === name).map(({ disabled, checked }) => [disabled, checked])
    assert.deepEqual({ Rules: state('Rules'), Recent: state('Recent') }, { Rules: [[true, false]], Recent: [[true, false]] })
    await useUnpinnedTool(page)
    assert.notEqual((await read(page)).cards.Recent, null, 'Reset layout dropped the closed choice, so Recent shows with its first chip')
  })
})
