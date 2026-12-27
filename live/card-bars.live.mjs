import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { assertNear as near, BAR_KEY_STEP_PX, cardBar, dockedFaults, dragCardBar, FAR_PX, MOUSE_MIN_HEIGHT_PX, moveCard, tabTo, readDesk } from './desk-layout.mjs'
import { currentTool, linkFromNewBoard, LONG_RULES_PUZZLE, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, showRecent, savedSetting, useBrowser, waitForDesk } from './page.mjs'
import { pinChips, pinnedCard } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const DESKTOP = { width: 1920, height: 1000 }
const SHORT = { width: 1920, height: 500 }
// Its header with a one-line title, and the least of its text.
const TITLED_RULES_MIN_PX = 94
const ONE_COLUMN = { left: ['Rules', 'Pinned', 'Mode', 'Mouse'], right: ['Recent'] }

let link

const heights = async (page) => Object.fromEntries(Object.entries((await readDesk(page)).cards).map(([name, box]) => [name, box?.h]))
const body = (page, name) => page.getByRole('region', { name, exact: true }).locator('.ui-body')
const overflow = (page, name) => body(page, name).evaluate((node) => node.scrollHeight - node.clientHeight)

const cutChips = (page) => pinnedCard(page).evaluate((card) => {
  const view = card.querySelector('.ui-body').getBoundingClientRect()
  return [...card.querySelectorAll('.ui-chip')].filter((chip) => {
    const box = chip.getBoundingClientRect()
    return box.top < view.top - 1 || box.bottom > view.bottom + 1
  }).map((chip) => chip.textContent)
})

async function intoOneColumn (page) {
  await moveCard(page, 'Pinned', 'below', 'Rules')
  await moveCard(page, 'Mode', 'below', 'Pinned')
}

describe('the bars between the cards of a column', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = DESKTOP) {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport } })
    return opened.page
  }

  async function reload (page) {
    await page.reload()
    await waitForDesk(page)
  }

  it('makes Rules 80px taller and Mouse 80px shorter by a drag of the bar under Rules, kept through a reload', async () => {
    const page = await open()
    const before = await heights(page)
    await dragCardBar(page, 'Rules', 80)
    const after = await readDesk(page)
    near(after.cards.Rules.h, before.Rules + 80, 'Rules')
    near(after.cards.Mouse.h, before.Mouse - 80, 'Mouse')
    assert.deepEqual(dockedFaults(after), [])
    await reload(page)
    assert.deepEqual(await readDesk(page), after)
  })

  it('moves the cards below the bar and takes the height from the bottom card alone', async () => {
    const page = await open()
    await showRecent(page)
    await dragCardBar(page, 'Pinned', -FAR_PX)
    const before = await readDesk(page)
    await dragCardBar(page, 'Mode', 60)
    const after = await readDesk(page)
    near(after.cards.Mode.h, before.cards.Mode.h + 60, 'Mode')
    near(after.cards.Recent.y, before.cards.Recent.y + 60, 'Recent\'s top')
    near(after.cards.Recent.h, before.cards.Recent.h - 60, 'Recent')
    assert.deepEqual(after.cards.Pinned, before.cards.Pinned)
    assert.deepEqual(dockedFaults(after), [])
    await dragCardBar(page, 'Pinned', 40)
    const moved = await readDesk(page)
    near(moved.cards.Pinned.h, after.cards.Pinned.h + 40, 'Pinned')
    near(moved.cards.Mode.h, after.cards.Mode.h, 'Mode, moved down')
    near(moved.cards.Mode.y, after.cards.Mode.y + 40, 'Mode\'s top')
  })

  it('stops a drag at the card\'s smallest height one way and the bottom card\'s the other, and saves nothing past either', async () => {
    const page = await open(LAPTOP)
    assert.equal(await cardBar(page, 'Rules').getAttribute('aria-valuemin'), String(TITLED_RULES_MIN_PX))
    await dragCardBar(page, 'Rules', -FAR_PX)
    near((await heights(page)).Rules, TITLED_RULES_MIN_PX, 'Rules')
    await reload(page)
    near((await heights(page)).Rules, TITLED_RULES_MIN_PX, 'Rules after a reload')
    await dragCardBar(page, 'Rules', FAR_PX)
    const tall = await readDesk(page)
    near(tall.cards.Mouse.h, MOUSE_MIN_HEIGHT_PX, 'Mouse')
    assert.deepEqual(dockedFaults(tall), [])
    // A height saved past the drag's end would show in a taller window.
    // As wide as the window it was saved in, or the layout would be measured again.
    await page.setViewportSize({ width: LAPTOP.width, height: DESKTOP.height })
    near((await heights(page)).Rules, tall.cards.Rules.h, 'Rules in a taller window')
  })

  it('shrinks no tool card below its content height, from above or below', async () => {
    const page = await open()
    await showRecent(page)
    const content = await heights(page)
    await dragCardBar(page, 'Pinned', -FAR_PX)
    near((await heights(page)).Pinned, content.Pinned, 'Pinned')
    await dragCardBar(page, 'Mode', -FAR_PX)
    near((await heights(page)).Mode, content.Mode, 'Mode')
    await dragCardBar(page, 'Mode', FAR_PX)
    const tall = await readDesk(page)
    assert.equal(await overflow(page, 'Recent'), 0)
    assert.deepEqual(dockedFaults(tall), [])
    assert.deepEqual(await cutChips(page), [])
  })

  it('moves a card bar 10px per arrow key once Tab reaches it, the tool left alone', async () => {
    const page = await open()
    const before = await heights(page)
    const tool = await currentTool(page)
    await page.getByRole('button', { name: 'Fold the Rules card', exact: true }).focus()
    await tabTo(page, cardBar(page, 'Rules'))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    near((await heights(page)).Rules, before.Rules + 2 * BAR_KEY_STEP_PX, 'Rules')
    await page.keyboard.press('ArrowUp')
    near((await heights(page)).Rules, before.Rules + BAR_KEY_STEP_PX, 'Rules')
    assert.deepEqual(await currentTool(page), tool)
  })

  it('draws a row-resize bar between each two shown cards, and none under a column\'s last', async () => {
    const page = await open()
    assert.equal(await cardBar(page, 'Rules').evaluate((node) => getComputedStyle(node).cursor), 'row-resize')
    assert.equal(await cardBar(page, 'Mouse').count(), 0)
    assert.equal(await cardBar(page, 'Pinned').count(), 1)
    // Recent is empty, so Mode is the last card shown.
    assert.equal(await cardBar(page, 'Mode').count(), 0)
    await page.getByRole('button', { name: 'Fold the Rules card', exact: true }).click()
    assert.equal(await cardBar(page, 'Rules').count(), 0, 'a folded card has no height to set')
    assert.deepEqual(dockedFaults(await readDesk(page)), [])
  })

  it('returns every card to its content height on Reset layout', async () => {
    const page = await open()
    await showRecent(page)
    const before = await readDesk(page)
    await dragCardBar(page, 'Rules', 80)
    await dragCardBar(page, 'Pinned', 50)
    await resetLayoutInSettings(page)
    assert.deepEqual(await readDesk(page), before)
  })

  it('shows every pinned chip whole with four cards in one column, a reading card scrolling inside', async () => {
    const page = await open(LAPTOP)
    await intoOneColumn(page)
    const desk = await readDesk(page)
    assert.deepEqual(dockedFaults(desk, ONE_COLUMN), [])
    assert.ok(await pinChips(page).count() >= 3, 'the page opens with pins')
    assert.deepEqual(await cutChips(page), [])
    assert.equal(await overflow(page, 'Mode'), 0)
    assert.ok(await overflow(page, 'Rules') > 0 || await overflow(page, 'Mouse') > 0, 'Rules or Mouse scrolls')
    await dragCardBar(page, 'Rules', FAR_PX)
    assert.deepEqual(await cutChips(page), [])
    assert.equal(await overflow(page, 'Mode'), 0)
    assert.deepEqual(dockedFaults(await readDesk(page), ONE_COLUMN), [])
  })

  it('shrinks a card given a height before it cuts a tool card in a shorter window, and gives the height back', async () => {
    const page = await open()
    await dragCardBar(page, 'Rules', 120)
    const tall = await readDesk(page)
    await page.setViewportSize(SHORT)
    const short = await readDesk(page)
    assert.deepEqual(dockedFaults(short), [])
    assert.ok(short.cards.Rules.h < tall.cards.Rules.h, JSON.stringify(short.cards))
    await page.setViewportSize(DESKTOP)
    assert.deepEqual(await readDesk(page), tall)
  })

  it('keeps a pinned Battleship chip\'s words whole in the one-column desk, and its unpin button usable', async () => {
    const page = await open(LAPTOP)
    await intoOneColumn(page)
    await page.evaluate(() => {
      const { chipLabel } = window.toolGuide
      const ship = engine.listTools().find((tool) => chipLabel(tool).includes('Battleship'))
      window.pinList.list.replace([ship, ...engine.listTools().slice(0, 2)])
    })
    await settleTo(() => pinChips(page).count(), 3)
    const ship = pinChips(page).first()
    const split = await ship.evaluate((chip) => {
      const label = chip.querySelector('.ui-chip-label')
      const room = chip.querySelector('.ui-chip-main').getBoundingClientRect()
      const words = []
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const match of node.textContent.matchAll(/\S+/g)) {
          const range = document.createRange()
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          const boxes = range.getClientRects()
          if (boxes.length !== 1 || boxes[0].right > room.right + 1) words.push(match[0])
        }
      }
      return words
    })
    assert.deepEqual(split, [])
    const unpin = ship.getByRole('button', { name: /^Unpin /, includeHidden: true })
    await unpin.focus()
    assert.equal(await unpin.evaluate((node) => node === document.activeElement), true, 'the unpin button takes focus')
    await ship.hover()
    await unpin.click()
    await settleTo(() => pinChips(page).count(), 2)
  })

  it('scrolls the column only once the tool cards alone overflow it', async () => {
    const page = await open(LAPTOP)
    await intoOneColumn(page)
    const column = page.locator('.ui-column-left')
    const scrolls = () => column.evaluate((node) => node.scrollHeight - node.clientHeight)
    assert.equal(await scrolls(), 0)
    await page.setViewportSize({ width: 1366, height: 420 })
    await settleTo(async () => (await scrolls()) > 0, true)
    assert.deepEqual(await cutChips(page), [])
    assert.equal(await overflow(page, 'Mode'), 0)
  })

  it('hides a folded card\'s body buttons, and brings them back on unfold', async () => {
    const page = await open()
    const bigger = page.getByRole('button', { name: 'Bigger rules text' })
    const unpinAll = page.getByRole('button', { name: 'Unpin all', exact: true })
    for (const [name, button] of [['Rules', bigger], ['Pinned', unpinAll]]) {
      await page.getByRole('button', { name: `Fold the ${name} card`, exact: true }).click()
      await settleTo(() => button.isVisible(), false)
      if (name === 'Pinned') {
        const close = await page.getByRole('button', { name: `Close the ${name} card` }).boundingBox()
        const card = await page.getByRole('region', { name, exact: true }).boundingBox()
        assert.ok(card.x + card.width - (close.x + close.width) < 20, `${name}'s × stays at the right end`)
      }
      await page.getByRole('button', { name: `Unfold the ${name} card`, exact: true }).click()
      await settleTo(() => button.isVisible(), true)
    }
  })
})

describe('folds with the page open in two tabs', () => {
  const fold = (page, name) => page.getByRole('button', { name: `Fold the ${name} card`, exact: true }).click()

  it('keeps the card the other tab folded, through a fold and a resize', async (t) => {
    const { context, page: first } = await openSolvePage(browser(), await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE), { contextOptions: { viewport: DESKTOP } })
    t.after(() => context.close())
    const second = await context.newPage()
    await second.goto(first.url())
    await waitForDesk(second)
    await fold(first, 'Mode')
    await fold(second, 'Pinned')
    const folded = async () => (await savedSetting(first, 'layout')).folded.sort()
    assert.deepEqual(await folded(), ['mode', 'pins'])
    // A smaller window saves the layout again.
    await first.setViewportSize(LAPTOP)
    // The desk saves a while after the resize, so on a busy machine the new width arrives late.
    await settleTo(async () => (await savedSetting(first, 'layout')).deskWidth < DESKTOP.width - 100, true, undefined, { patient: true })
    assert.deepEqual(await folded(), ['mode', 'pins'])
  })
})
