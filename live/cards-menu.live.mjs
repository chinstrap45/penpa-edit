// Every card but the Board closes by its header × and reopens from the top bar's Cards menu: its column stays docked and
// filled, it stays closed through a reload, and it comes back to its place. An emptied column gives the Board its width,
// and the pins and the shortcut sheet keep working with cards closed. Read through the cards' bounding boxes; the clicks
// are real.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cardsMenuItem, CLOSEABLE_CARDS, closeCardsMenu, flipSettingsSwitch, readCardsMenu, readSolverDigits, setTheme, typeDigitInPage, DESK_SIZE, resetLayoutInSettings, newBoardSolveLink, openCardsMenu, openSettings, openSolvePage, setTool, useUnpinnedTool, toggleInCardsMenu, useBrowser, waitForDesk, waitForTool, SETTINGS_KEY, saveSetting } from './page.mjs'
import { savePreset } from './pin-card.mjs'
import { CARDS, dockedFaults, readDeskInPage, sameBox, steady, TOP_MARGIN_PX } from './desk-layout.mjs'

const browser = useBrowser()

const FULL_HD = { viewport: { width: 1920, height: 1080 } }
// The link carries rules, so there is a Rules card, and pins, so Z, X, C and V and Tab have tools.
const SOME_RULES = 'Put a digit from 1 to 9 in every cell.'
const PINS = ['Sudoku Normal', 'Line Normal', 'Wall']
const ROUNDING_PX = 2

const read = (page) => steady(page, readDeskInPage, CARDS)
// A tool is used and left, so the desk has its Recent card.
const open = async (contextOptions = FULL_HD) => {
  const opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), PINS, SOME_RULES), { served: true, contextOptions })
  await useUnpinnedTool(opened.page)
  return opened
}

const near = (a, b) => Math.abs(a - b) <= ROUNDING_PX

const assertTidy = (desk, what) => assert.deepEqual(dockedFaults(desk), [], `${what}: ${JSON.stringify(desk)}`)

function assertSamePlaces (now, was, what, names = CARDS) {
  names.forEach((name) => {
    assert.equal(sameBox(now.cards[name], was.cards[name], ROUNDING_PX), true,
      `${what}: ${name} keeps its place: ${JSON.stringify(now.cards)} against ${JSON.stringify(was.cards)}`)
  })
}

const closeByX = (page, name) => page.getByRole('region', { name }).getByRole('button', { name: `Close ${name} card` }).click()

describe('The Cards menu', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  it('lists one checked box per closeable card and Reset layout last; Settings shows no Mouse switch', async () => {
    opened = await open()
    const { page } = opened
    const items = (await readCardsMenu(page)).map(({ name, type, checked }) => [name, type, checked])
    assert.deepEqual(items, [...CLOSEABLE_CARDS.map((name) => [name, 'checkbox', true]), ['Reset layout', 'normal', false]])
    await openSettings(page)
    assert.equal(await page.getByRole('switch', { name: 'Show Mouse card' }).count(), 0, 'Settings no longer shows or hides Mouse')
  })
})

const resetFromMenu = async (page) => {
  await openCardsMenu(page)
  await page.getByRole('menuitem', { name: 'Reset layout' }).click()
  await closeCardsMenu(page)
}

// Everything the page keeps but what Reset layout is there to forget.
const keptApartFromLayout = (page) => page.evaluate((key) => {
  const { [key]: store, ...others } = Object.fromEntries(Object.entries(localStorage))
  const { layout, closedCards, ...settings } = JSON.parse(store).settings
  return { others, settings }
}, SETTINGS_KEY)

describe('Reset layout brings closed cards back', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  for (const [from, reset] of [['the Cards menu', resetFromMenu], ['Settings', resetLayoutInSettings]]) {
    it(`from ${from}: cards closed give the first visit's desk`, async () => {
      opened = await open()
      const { page } = opened
      await savePreset(page, 'Mine')
      await setTheme(page, 'dark')
      await flipSettingsSwitch(page, 'Show board coordinates')
      // The desk is measured with the settings above, as a first visit with them is: board coordinates change the Board's
      // width, so a layout measured before them would not be the one Reset layout measures.
      await saveSetting(page, 'layout', undefined)
      await page.reload()
      await waitForDesk(page)
      await useUnpinnedTool(page)
      await page.evaluate(typeDigitInPage, { index: 0, digit: '5' })
      const progress = await readSolverDigits(page)
      assert.notEqual(progress, '{}', 'a digit was entered')
      const first = await read(page)
      const firstMenu = await readCardsMenu(page)
      for (const name of ['Rules', 'Pinned', 'Recent']) await closeByX(page, name)
      const kept = await keptApartFromLayout(page)

      await reset(page)
      assertSamePlaces(await read(page), first, 'reset')
      assert.deepEqual(await readCardsMenu(page), firstMenu)
      assert.deepEqual(await keptApartFromLayout(page), kept, 'pins, presets and settings are untouched')
      assert.equal(await readSolverDigits(page), progress, 'progress is untouched')
    })

    it(`from ${from}: every card closed before this load comes back`, async () => {
      opened = await open()
      const { page } = opened
      const first = await read(page)
      for (const name of CLOSEABLE_CARDS) await closeByX(page, name)
      await page.reload()
      await waitForDesk(page)
      await useUnpinnedTool(page)

      await reset(page)
      assertSamePlaces(await read(page), first, 'reset')
      await page.reload()
      await waitForDesk(page)
      await useUnpinnedTool(page)
      assertSamePlaces(await read(page), first, 'reset, reloaded')
    })
  }
})

describe('Each closeable card closes by its x and reopens from the Cards menu', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  for (const name of CLOSEABLE_CARDS) {
    it(`${name}: gone, its column still filled, still closed after a reload, back in its place from the menu`, async () => {
      opened = await open()
      const { page } = opened
      const measured = await read(page)
      assertTidy(measured, 'the measured desk')

      await closeByX(page, name)
      const closed = await read(page)
      assert.equal(closed.cards[name], null, `the x closes ${name}`)
      assertTidy(closed, `${name} closed`)

      await page.reload()
      await waitForDesk(page)
      await useUnpinnedTool(page)
      const reloaded = await read(page)
      assert.equal(reloaded.cards[name], null, `${name} is still closed after a reload`)
      assertTidy(reloaded, `${name} closed, reloaded`)

      await openCardsMenu(page)
      assert.equal(await cardsMenuItem(page, name).evaluate((node) => node.checked), false, `the menu shows ${name} closed`)
      await cardsMenuItem(page, name).click()
      await closeCardsMenu(page)
      assertSamePlaces(await read(page), measured, `${name} reopened`)
    })
  }

  it('puts Mode at the right column\'s top with Pinned closed, and back where it was with Pinned open again', async () => {
    opened = await open()
    const { page } = opened
    const measured = await read(page)
    assert.equal(measured.cards.Mode.y > measured.cards.Pinned.y + measured.cards.Pinned.h + ROUNDING_PX, true, 'Mode starts below Pinned')
    await closeByX(page, 'Pinned')
    const closed = await read(page)
    assert.equal(near(closed.cards.Mode.y, closed.desk.y + TOP_MARGIN_PX), true, `Mode is at the column's top: ${JSON.stringify(closed.cards.Mode)}`)
    await toggleInCardsMenu(page, 'Pinned')
    assertSamePlaces(await read(page), measured, 'Pinned reopened', ['Pinned', 'Mode', 'Recent'])
  })

  it('lays out a desk with Rules and Recent closed, and one with every card but the Board closed', async () => {
    opened = await open()
    const { page } = opened
    await closeByX(page, 'Rules')
    await closeByX(page, 'Recent')
    assertTidy(await read(page), 'Rules and Recent closed')
    for (const name of ['Mouse', 'Pinned', 'Mode']) await closeByX(page, name)
    const bare = await read(page)
    assert.deepEqual(CLOSEABLE_CARDS.filter((name) => bare.cards[name]), [], 'only the Board is left')
    assertTidy(bare, 'only the Board')
  })

  it('gives the Board the width of a column whose cards are all closed', async () => {
    // At this size the 6x6 board is as wide as the columns leave it, so the freed width shows.
    opened = await open({ viewport: DESK_SIZE.viewport })
    const { page } = opened
    const before = await read(page)
    await closeByX(page, 'Rules')
    await closeByX(page, 'Mouse')
    const freed = await read(page)
    assert.equal(freed.cards.Board.w > before.cards.Board.w + ROUNDING_PX, true,
      `the Board widens from ${before.cards.Board.w}px, got ${freed.cards.Board.w}px`)
    assertTidy(freed, 'Rules and Mouse closed')
  })

  it('reopens a card into its column where the column sits now, after the window changed size while it was closed', async () => {
    opened = await open()
    const { page } = opened
    await closeByX(page, 'Pinned')
    await page.setViewportSize({ width: 1600, height: 900 })
    await toggleInCardsMenu(page, 'Pinned')
    const reopened = await read(page)
    assert.notEqual(reopened.cards.Pinned, null)
    assertTidy(reopened, 'Pinned reopened')
  })
})

describe('With cards closed the keys still work', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  it('jumps by Z, X, C and V and steps by Tab with Pinned and Mode closed, and pins from a Recent chip', async () => {
    opened = await open()
    const { page } = opened
    await closeByX(page, 'Pinned')
    await closeByX(page, 'Mode')
    await setTool(page, { mode: 'surface', submode: null })
    await page.keyboard.press('x')
    await waitForTool(page, { mode: 'line', submode: '1' }, 'X jumps to pin 2')
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'wall', submode: null }, 'Tab steps to pin 3')
    await page.keyboard.press('z')
    await waitForTool(page, { mode: 'sudoku', submode: '1' }, 'Z jumps to pin 1')
    await page.keyboard.press('c')
    await waitForTool(page, { mode: 'wall', submode: null }, 'C jumps to pin 3')
    await page.getByRole('region', { name: 'Recent' }).getByRole('button', { name: 'Pin Surface' }).click()
    await page.keyboard.press('v')
    await waitForTool(page, { mode: 'surface', submode: null }, 'V jumps to the pin a Recent chip added')
  })

  it('pins and unpins from the Mode card with Pinned closed', async () => {
    opened = await open()
    const { page } = opened
    await closeByX(page, 'Pinned')
    await setTool(page, { mode: 'surface', submode: null })
    const mode = page.getByRole('region', { name: 'Mode' })
    await mode.getByRole('button', { name: 'Pin Surface' }).click()
    await setTool(page, { mode: 'wall', submode: null })
    await page.keyboard.press('v')
    await waitForTool(page, { mode: 'surface', submode: null }, 'V jumps to the pin the Mode card added')
    await mode.getByRole('button', { name: 'Unpin Surface' }).click()
    await setTool(page, { mode: 'wall', submode: null })
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'sudoku', submode: '1' }, 'Tab wraps past the unpinned tool to pin 1')
  })

  it('opens the shortcut sheet on ? with every card but the Board closed', async () => {
    opened = await open()
    const { page } = opened
    for (const name of CLOSEABLE_CARDS) await closeByX(page, name)
    await page.keyboard.press('?')
    await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor()
  })
})
