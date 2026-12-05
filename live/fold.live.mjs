// Folding a side card of `solve.html`'s docked desk to its title bar. Read through the cards' boxes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CARDS, dockedFaults, headPoint, LEFT_CARDS, readDeskInPage, RIGHT_CARDS, SLACK_PX, steady } from './desk-layout.mjs'
import { CLOSED_KEY_SUFFIX, LAYOUT_KEY, LONG_RULES_PUZZLE, linkFromNewBoard, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, showRecent, useBrowser, waitForDesk } from './page.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const DESKTOP = { width: 1920, height: 1000 }
// "Arrow, graphic, in a circle": two columns of it are wider than the least right column, so the pins decide its width.
const LONG_NAMED_PIN = { mode: 'symbol', submode: 'arrow_GP_C', style: null }
// A title bar's 28px and the card's two borders.
const FOLDED_HEIGHT_PX = 30
const SIDE_CARDS = [...LEFT_CARDS, ...RIGHT_CARDS]

let link
const puzzleLink = () => (link ??= linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE))

const readDesk = (page) => steady(page, readDeskInPage, CARDS)
const foldButton = (page, name) => page.getByRole('button', { name: `Fold ${name} card`, exact: true })
const unfoldButton = (page, name) => page.getByRole('button', { name: `Unfold ${name} card`, exact: true })
const title = (page, name) => page.getByRole('region', { name, exact: true }).getByRole('heading', { name })

const assertNear = (got, want, what) => assert.equal(Math.abs(got - want) <= SLACK_PX, true, `${what} is ${got}, not ${want}`)

describe('a folded card', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = LAPTOP) {
    opened = await openSolvePage(browser(), await puzzleLink(), { contextOptions: { viewport } })
    return opened.page
  }

  it('is only its title bar, the column\'s bottom card taking the difference, and stays so through a reload', async () => {
    const page = await open()
    await showRecent(page)
    const before = await readDesk(page)
    await foldButton(page, 'Mode').click()
    const folded = await readDesk(page)
    assertNear(folded.cards.Mode.h, FOLDED_HEIGHT_PX, 'Mode\'s height')
    assertNear(folded.cards.Recent.h - before.cards.Recent.h, before.cards.Mode.h - folded.cards.Mode.h, 'what Recent grew by')
    assert.deepEqual(folded.cards.Pinned, before.cards.Pinned)
    assert.deepEqual(dockedFaults(folded), [])
    await page.reload()
    await waitForDesk(page)
    // Recent's chips last the visit, so after a reload Pinned is the bottom unfolded card, above the folded Mode.
    const reloaded = await readDesk(page)
    assert.equal(reloaded.cards.Recent, null)
    assertNear(reloaded.cards.Mode.h, FOLDED_HEIGHT_PX, 'Mode\'s height after a reload')
    assert.deepEqual(dockedFaults(reloaded), [])
    assert.equal(await unfoldButton(page, 'Mode').count(), 1)
  })

  it('folds and unfolds on a double-click of its title, and not on a single click', async () => {
    const page = await open()
    const before = await readDesk(page)
    await title(page, 'Pinned').click()
    assert.deepEqual(await readDesk(page), before)
    const at = await headPoint(page, 'Pinned')
    await page.mouse.dblclick(at.x, at.y)
    const folded = await readDesk(page)
    assertNear(folded.cards.Pinned.h, FOLDED_HEIGHT_PX, 'Pinned\'s height')
    assert.deepEqual(dockedFaults(folded), [])
    await title(page, 'Pinned').dblclick()
    assert.deepEqual(await readDesk(page), before)
  })

  it('leaves its column\'s space to the bottom unfolded card when it is the bottom card', async () => {
    const page = await open()
    const before = await readDesk(page)
    await foldButton(page, 'Mouse').click()
    const folded = await readDesk(page)
    assertNear(folded.cards.Mouse.h, FOLDED_HEIGHT_PX, 'Mouse\'s height')
    assertNear(folded.cards.Rules.h - before.cards.Rules.h, before.cards.Mouse.h - folded.cards.Mouse.h, 'what Rules grew by')
    assert.deepEqual(dockedFaults(folded), [])
  })

  it('stays a title bar through a window resize and a pin added', async () => {
    const page = await open()
    for (const name of ['Mouse', 'Rules', 'Mode']) await foldButton(page, name).click()
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.evaluate((pin) => window.pinList.list.replace([...window.pinList.list.snapshot(), pin]), LONG_NAMED_PIN)
    const desk = await readDesk(page)
    for (const name of ['Mouse', 'Rules', 'Mode']) assertNear(desk.cards[name].h, FOLDED_HEIGHT_PX, `${name}'s height`)
  })

  it('is unfolded by Reset layout, as every card is', async () => {
    const page = await open()
    await showRecent(page)
    const before = await readDesk(page)
    for (const name of SIDE_CARDS) await foldButton(page, name).click()
    await resetLayoutInSettings(page)
    const reset = await readDesk(page)
    assert.deepEqual(reset.cards, before.cards)
    for (const name of SIDE_CARDS) assert.equal(await foldButton(page, name).count(), 1, name)
    await page.reload()
    await waitForDesk(page)
    for (const name of SIDE_CARDS.filter((name) => name !== 'Recent')) {
      assert.equal(await foldButton(page, name).count(), 1, `${name} after a reload`)
    }
  })

  it('is folded and unfolded from the keyboard, and the Board has no arrow', async () => {
    const page = await open()
    const before = await readDesk(page)
    await foldButton(page, 'Rules').focus()
    await page.keyboard.press('Enter')
    assertNear((await readDesk(page)).cards.Rules.h, FOLDED_HEIGHT_PX, 'Rules\' height')
    await unfoldButton(page, 'Rules').focus()
    await page.keyboard.press('Space')
    assert.deepEqual(await readDesk(page), before)
    assert.equal(await page.getByRole('button', { name: /^(Fold|Unfold) Board/ }).count(), 0)
  })

  it('measures a column as if unfolded, the first time it shows', async () => {
    const page = await open(DESKTOP)
    await page.evaluate((pin) => window.pinList.list.replace([...window.pinList.list.snapshot(), pin]), LONG_NAMED_PIN)
    const keys = LEFT_CARDS.map((name) => `chinstrap-solve-${name.toLowerCase()}${CLOSED_KEY_SUFFIX}`)
    const firstShownWidth = async (folded) => {
      // As a first visit with the left cards closed: no saved layout.
      await page.evaluate(([layout, closed]) => {
        localStorage.removeItem(layout)
        closed.forEach((key) => localStorage.setItem(key, '1'))
      }, [LAYOUT_KEY, keys])
      await page.reload()
      await waitForDesk(page)
      if (folded) await foldButton(page, 'Pinned').click()
      await page.getByRole('button', { name: 'Cards', exact: true }).click()
      await page.getByRole('menuitemcheckbox', { name: 'Mouse' }).click()
      await page.keyboard.press('Escape')
      return (await readDesk(page)).cards.Mouse.w
    }
    const unfolded = await firstShownWidth(false)
    assert.equal(await firstShownWidth(true), unfolded)
    assertNear((await readDesk(page)).cards.Pinned.h, FOLDED_HEIGHT_PX, 'Pinned\'s height')
  })
})
