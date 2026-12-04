// What a link leaves empty is hidden on `solve.html`: the title, the Rules card of a link with no rules and the Recent
// card with no tool to switch to yet, or no chips. Hidden is not closed: nothing the solver stored is written. Cards are read through their boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  cardsMenuItem, CLOSED_KEY_SUFFIX, closeCardsMenu, currentTool, LAYOUT_KEY, linkFromNewBoard, loadLink, LONG_RULES_PUZZLE, newBoardSolveLink, openCardsMenu,
  openSolvePage, puzzleSolveLinkInPage, readCardsMenu, recentCard, resetLayoutInSettings, setTheme, toggleInCardsMenu, useBrowser,
  useUnpinnedTool, waitForDesk
} from './page.mjs'
import { CARDS, dragFrom, handlePoint, headPoint, overlaps, readDeskInPage, sameBox, SLACK_PX, steady, TOP_MARGIN_PX } from './desk-layout.mjs'
import { readRecording } from './recordings.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const LAPTOP = { viewport: { width: 1366, height: 768 } }

const sudoku9x9 = async () => (await readRecording('solve/sudoku-9x9')).header.source
const withRules = () => linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
const noRules = () => newBoardSolveLink(browser())

const read = (page) => steady(page, readDeskInPage, CARDS)
const assertSame = (now, was, names) => names.forEach((name) =>
  assert.equal(sameBox(now.cards[name], was.cards[name]), true, `${name}: ${JSON.stringify(now.cards[name])} against ${JSON.stringify(was.cards[name])}`))

const closedKeys = (page) => page.evaluate((suffix) => Object.keys(localStorage).filter((key) => key.endsWith(suffix)), CLOSED_KEY_SUFFIX)
const storedLayout = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LAYOUT_KEY)

const closeRecent = (page) => recentCard(page).getByRole('button', { name: 'Close Recent card' }).click()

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
    it(`opens the Sudoku 9x9 with no "Untitled", no Rules card and no Recent card in the ${theme} theme`, async () => {
      const page = await open(await sudoku9x9())
      await setTheme(page, theme)
      const { desk, cards } = await read(page)
      assert.deepEqual({ Rules: cards.Rules, Recent: cards.Recent }, { Rules: null, Recent: null })
      assert.equal(await page.getByText('Untitled', { exact: true }).count(), 0)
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
    assert.equal(await page.getByText('Untitled', { exact: true }).count(), 0)
  })

  it('disables Rules in the Cards menu for a link with no rules, and writes no closed state', async () => {
    const page = await open(await noRules())
    await openCardsMenu(page)
    assert.deepEqual(await cardsMenuItem(page, 'Rules').evaluate((item) => [item.disabled, item.checked]), [true, false])
    await closeCardsMenu(page)
    assert.deepEqual(await closedKeys(page), [])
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
    assert.deepEqual(await closedKeys(page), [])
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

  it('shows Recent when an unpinned tool is used and hides it when every tool in it is pinned, moving no other card', async () => {
    const page = await open(await sudoku9x9())
    const before = await read(page)
    assert.equal(before.cards.Recent, null)
    await useUnpinnedTool(page)
    const shown = await read(page)
    assert.notEqual(shown.cards.Recent, null, 'Recent appears')
    assert.equal(Math.abs(shown.cards.Recent.y + shown.cards.Recent.h - (shown.desk.y + shown.desk.h - TOP_MARGIN_PX)) <= SLACK_PX, true, 'at the bottom of its column')
    assert.equal(Math.abs(shown.cards.Recent.x - shown.cards.Mode.x) <= SLACK_PX, true, 'in the right column')
    assertSame(shown, before, ['Board', 'Mouse', 'Pinned', 'Mode'])
    await pinRecent(page)
    const hidden = await read(page)
    assert.equal(hidden.cards.Recent, null, 'Recent goes with its last chip')
    assertSame(hidden, before, ['Board', 'Mouse', 'Mode'])
    assert.deepEqual(await closedKeys(page), [])
  })

  // Short enough that Mode is limited by the room under it.
  it('shows Recent on a short desk without shrinking Mode', async () => {
    const page = await open(await sudoku9x9(), { contextOptions: { viewport: { width: 1366, height: 450 } } })
    const before = await read(page)
    await useUnpinnedTool(page)
    const shown = await read(page)
    assert.notEqual(shown.cards.Recent, null)
    assert.equal(shown.cards.Recent.y >= shown.cards.Mode.y + shown.cards.Mode.h, true, `Recent clears Mode: ${JSON.stringify(shown.cards)}`)
    assertSame(shown, before, ['Board', 'Mouse', 'Pinned', 'Mode'])
  })

  it('shows Recent in a column the solver changed without moving the other cards', async () => {
    const page = await open(await sudoku9x9())
    await dragFrom(page, await headPoint(page, 'Mode'), -30, 0)
    const before = await read(page)
    await useUnpinnedTool(page)
    const shown = await read(page)
    assert.notEqual(shown.cards.Recent, null)
    assertSame(shown, before, ['Board', 'Mouse', 'Pinned', 'Mode'])
  })

  it('moves no card of a column the solver changed when Recent comes and goes, even one the solver laid over another', async () => {
    const page = await open(await sudoku9x9())
    // Pinned dragged down over Mode.
    await dragFrom(page, await headPoint(page, 'Pinned'), -240, 240)
    const before = await read(page)
    const opening = await currentTool(page)
    await useUnpinnedTool(page)
    assertSame(await read(page), before, ['Board', 'Mouse', 'Pinned', 'Mode'])
    // The two tools used, as the only pins: Recent loses both chips and Pinned keeps its one row.
    await page.evaluate((tools) => {
      const { toolKey } = window.toolGuide
      window.pinList.list.replace(tools.map((tool) => engine.listTools().find((t) => toolKey(t) === toolKey(tool))))
    }, [opening, await currentTool(page)])
    const gone = await read(page)
    assert.equal(gone.cards.Recent, null)
    assertSame(gone, before, ['Board', 'Mouse', 'Pinned', 'Mode'])
  })

  it('moves a Board sized into the room of Recent out of its way when Recent arrives', async () => {
    const page = await open(await sudoku9x9())
    await dragFrom(page, await handlePoint(page, 'Board', 'right'), 200, 0)
    const before = await read(page)
    await useUnpinnedTool(page)
    const { cards } = await read(page)
    assert.equal(overlaps(before.cards.Board, cards.Recent), true, `the Board was sized into Recent's room: ${JSON.stringify([before.cards.Board, cards.Recent])}`)
    assert.equal(overlaps(cards.Board, cards.Recent), false, `and makes way: ${JSON.stringify(cards)}`)
  })

  it('puts a Recent the kept layout never placed on the bottom of its column', async () => {
    const page = await open(await newBoardSolveLink(browser()))
    // Closed while it has a chip: an empty Recent's row cannot be pressed. The reload forgets the chips.
    await useUnpinnedTool(page)
    await closeRecent(page)
    await page.reload()
    await waitForDesk(page)
    await dragFrom(page, await headPoint(page, 'Mode'), -30, 0)
    await useUnpinnedTool(page)
    await toggleInCardsMenu(page, 'Recent')
    const { desk, cards } = await read(page)
    assert.equal(Math.abs(cards.Recent.y + cards.Recent.h - (desk.y + desk.h - TOP_MARGIN_PX)) <= SLACK_PX, true, JSON.stringify(cards))
  })

  // Recent dragged away from its column, then emptied by pinning its chips.
  const moveAndEmptyRecent = async (page) => {
    await useUnpinnedTool(page)
    await dragFrom(page, await headPoint(page, 'Recent'), -420, -100)
    const moved = (await read(page)).cards.Recent
    await pinRecent(page)
    assert.equal((await read(page)).cards.Recent, null)
    return moved
  }

  it('brings Recent back where the solver put it after it was empty', async () => {
    const page = await open(await sudoku9x9())
    const moved = await moveAndEmptyRecent(page)
    await useUnpinnedTool(page)
    const { x, y, h } = (await read(page)).cards.Recent
    assert.deepEqual({ x, bottom: Math.round(y + h) }, { x: moved.x, bottom: Math.round(moved.y + moved.h) })
  })

  it('forgets the place of an empty Recent on Reset layout', async () => {
    const page = await open(await sudoku9x9())
    const moved = await moveAndEmptyRecent(page)
    await resetLayoutInSettings(page)
    await useUnpinnedTool(page)
    const { cards } = await read(page)
    assert.equal(Math.abs(cards.Recent.x - cards.Mode.x) <= SLACK_PX && cards.Recent.x !== moved.x, true, JSON.stringify(cards))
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

  it('shows Rules at its kept size and place after a link with no rules', async () => {
    const rules = await withRules()
    const page = await open(rules)
    await dragFrom(page, await handlePoint(page, 'Rules', 'bottom'), 0, -60)
    await dragFrom(page, await headPoint(page, 'Rules'), 20, 15)
    const kept = await read(page)
    await loadLink(page, await noRules())
    assert.equal((await read(page)).cards.Rules, null)
    await loadLink(page, rules)
    assertSame(await read(page), kept, ['Rules'])
  })

  it('keeps the place of Rules when a card is moved on a link with no rules', async () => {
    const rules = await withRules()
    const page = await open(rules)
    await dragFrom(page, await headPoint(page, 'Rules'), 20, 15)
    const kept = await read(page)
    await loadLink(page, await noRules())
    await dragFrom(page, await headPoint(page, 'Pinned'), 0, 20)
    await loadLink(page, rules)
    const { cards } = await read(page)
    assert.deepEqual({ x: cards.Rules.x, y: cards.Rules.y }, { x: kept.cards.Rules.x, y: kept.cards.Rules.y })
  })

  it('keeps the place of Rules through a double-click fit on a link with no rules', async () => {
    const rules = await withRules()
    const page = await open(rules)
    await dragFrom(page, await headPoint(page, 'Rules'), 20, 15)
    await loadLink(page, await noRules())
    await dragFrom(page, await handlePoint(page, 'Mode', 'bottom'), 0, -40)
    await page.getByRole('region', { name: 'Mode' }).getByTestId('resize-bottom').dblclick()
    await settleTo(async () => (await storedLayout(page))?.rules?.x !== undefined, true, 'the kept layout still places Rules')
  })

  it('puts Recent at the place the solver gave it on another puzzle, once it has a chip', async () => {
    const page = await open(await withRules())
    await useUnpinnedTool(page)
    await dragFrom(page, await headPoint(page, 'Recent'), -420, -100)
    const kept = await read(page)
    await loadLink(page, await sudoku9x9())
    await useUnpinnedTool(page)
    const { cards } = await read(page)
    assert.deepEqual({ x: cards.Recent.x, bottom: Math.round(cards.Recent.y + cards.Recent.h) }, { x: kept.cards.Recent.x, bottom: Math.round(kept.cards.Recent.y + kept.cards.Recent.h) })
  })

  it('opens a closed Recent at the place the solver gave it on another puzzle', async () => {
    const page = await open(await withRules())
    await useUnpinnedTool(page)
    await dragFrom(page, await headPoint(page, 'Recent'), -420, -100)
    const kept = await read(page)
    await closeRecent(page)
    await loadLink(page, await sudoku9x9())
    await useUnpinnedTool(page)
    await toggleInCardsMenu(page, 'Recent')
    assert.equal((await read(page)).cards.Recent.x, kept.cards.Recent.x)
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
    await dragFrom(page, await headPoint(page, 'Board'), 30, 10)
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
