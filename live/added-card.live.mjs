// A card another script adds through `deskReady`'s `addCard` (#850): it docks, drags, folds, closes and keeps its place
// like a built-in side card, and a saved layout naming it loads whole whether or not the script adds it again.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { ADDED_MIN_HEIGHT_PX, cardBar, CARDS, dockedFaults, dragCardBar, dragColumnBar, moveCard, readDeskInPage, steady } from './desk-layout.mjs'
import { LONG_RULES_PUZZLE, linkFromNewBoard, openSolvePage, puzzleSolveLinkInPage, readCardsMenu, resetLayoutInSettings, savedSetting, saveSetting, toggleInCardsMenu, useBrowser, waitForDesk } from './page.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const SHORT = { width: 1366, height: 560 }
const ADDED = { id: 'extra', title: 'Extra' }
const NAMES = [...CARDS, ADDED.title]

let link

const readDesk = (page) => steady(page, readDeskInPage, NAMES)
const storedLayout = (page) => savedSetting(page, 'layout')

// Adds the card and fills its body, as a script would.
const addFilledCard = (page, options = ADDED) => page.evaluate((options) => window.deskReady.then((desk) => {
  desk.addCard(options).append('A line the script wrote.')
}), options)

describe('a card added by another script', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open () {
    link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
    opened = await openSolvePage(browser(), link, { contextOptions: { viewport: LAPTOP } })
    return opened.page
  }

  async function reload (page) {
    await page.reload()
    await waitForDesk(page)
  }

  it('docks at the bottom of its column with the built-in title bar, and shows in the Cards menu', async () => {
    const page = await open()
    await addFilledCard(page)
    const card = page.getByRole('region', { name: ADDED.title, exact: true })
    assert.equal(await card.getByRole('heading', { name: ADDED.title }).count(), 1)
    assert.equal(await card.getByText('A line the script wrote.').count(), 1)
    assert.deepEqual(dockedFaults(await readDesk(page), { right: ['Pinned', 'Mode', ADDED.title] }), [])
    assert.deepEqual((await readCardsMenu(page)).find((item) => item.name === ADDED.title), { name: ADDED.title, type: 'checkbox', disabled: false, checked: true })
  })

  it('closes by its ×, stays closed through a reload, and opens again from the Cards menu', async () => {
    const page = await open()
    await addFilledCard(page)
    await page.getByRole('button', { name: `Close ${ADDED.title} card` }).click()
    assert.equal((await readDesk(page)).cards[ADDED.title], null)
    await reload(page)
    await addFilledCard(page)
    assert.equal((await readDesk(page)).cards[ADDED.title], null)
    await toggleInCardsMenu(page, ADDED.title)
    assert.deepEqual(dockedFaults(await readDesk(page), { right: ['Pinned', 'Mode', ADDED.title] }), [])
  })

  it('keeps the slot it was dragged to, its height and its fold through a reload', async () => {
    const page = await open()
    await addFilledCard(page)
    await moveCard(page, ADDED.title, 'above', 'Mouse')
    await dragCardBar(page, ADDED.title, 40)
    await page.getByRole('button', { name: `Fold ${ADDED.title} card`, exact: true }).click()
    await page.getByRole('button', { name: `Unfold ${ADDED.title} card`, exact: true }).click()
    const moved = await readDesk(page)
    assert.deepEqual(dockedFaults(moved, { left: ['Rules', ADDED.title, 'Mouse'] }), [])
    await page.getByRole('button', { name: `Fold ${ADDED.title} card`, exact: true }).click()
    await reload(page)
    await addFilledCard(page)
    assert.equal(await page.getByRole('button', { name: `Unfold ${ADDED.title} card`, exact: true }).count(), 1)
    await page.getByRole('button', { name: `Unfold ${ADDED.title} card`, exact: true }).click()
    assert.deepEqual(await readDesk(page), moved)
  })

  it('leaves a saved layout naming it whole when the script does not add it, and keeps its entries for a later add', async () => {
    const page = await open()
    await addFilledCard(page)
    await moveCard(page, ADDED.title, 'above', 'Mouse')
    await page.getByRole('button', { name: `Fold ${ADDED.title} card`, exact: true }).click()
    await dragColumnBar(page, 'left', 30)
    const saved = await storedLayout(page)
    await reload(page)
    assert.deepEqual(dockedFaults(await steady(page, readDeskInPage, CARDS)), [])
    // A save made before the script adds its card: a fold of Pinned and back.
    await page.getByRole('button', { name: 'Fold Pinned card', exact: true }).click()
    await page.getByRole('button', { name: 'Unfold Pinned card', exact: true }).click()
    const kept = await storedLayout(page)
    assert.deepEqual({ ...kept, deskWidth: saved.deskWidth }, saved)
    await addFilledCard(page)
    assert.deepEqual(dockedFaults(await readDesk(page), { left: ['Rules', ADDED.title, 'Mouse'] }), [])
    assert.equal(await page.getByRole('button', { name: `Unfold ${ADDED.title} card`, exact: true }).count(), 1)
  })

  it('goes back to the bottom of its own column on Reset layout', async () => {
    const page = await open()
    await addFilledCard(page)
    await moveCard(page, ADDED.title, 'above', 'Mouse')
    await resetLayoutInSettings(page)
    assert.deepEqual(dockedFaults(await readDesk(page), { right: ['Pinned', 'Mode', ADDED.title] }), [])
  })

  it('forgets the saved slot of a card no script has added yet on Reset layout', async () => {
    const page = await open()
    await addFilledCard(page)
    await moveCard(page, ADDED.title, 'above', 'Mouse')
    await reload(page)
    await resetLayoutInSettings(page)
    // A save after the reset.
    await page.getByRole('button', { name: 'Fold Pinned card', exact: true }).click()
    await page.getByRole('button', { name: 'Unfold Pinned card', exact: true }).click()
    await reload(page)
    await addFilledCard(page)
    assert.deepEqual(dockedFaults(await readDesk(page), { right: ['Pinned', 'Mode', ADDED.title] }), [])
  })

  it('scrolls inside, down to its least height, in a column short of room', async () => {
    const page = await open()
    await page.setViewportSize(SHORT)
    await page.evaluate((options) => window.deskReady.then((desk) => {
      desk.addCard(options).append(...Array.from({ length: 60 }, (_, i) => Object.assign(document.createElement('p'), { textContent: `Line ${i}` })))
    }), { ...ADDED, column: 'left' })
    const card = page.getByRole('region', { name: ADDED.title, exact: true })
    const sizes = await card.evaluate((node) => {
      const body = node.querySelector('.ui-body')
      const column = node.parentElement
      return { height: node.offsetHeight, scrolls: body.scrollHeight > body.clientHeight, columnFits: column.scrollHeight <= column.clientHeight }
    })
    assert.deepEqual({ ...sizes, height: sizes.height >= ADDED_MIN_HEIGHT_PX }, { height: true, scrolls: true, columnFits: true }, JSON.stringify(sizes))
    // The bar above it can take its room down to that least height.
    const bar = cardBar(page, 'Mouse')
    const [now, most] = await Promise.all(['aria-valuenow', 'aria-valuemax'].map((name) => bar.getAttribute(name)))
    assert.equal(Number(most) - Number(now), sizes.height - ADDED_MIN_HEIGHT_PX)
  })

  it('refuses an id a built-in card has, or one already added', async () => {
    const page = await open()
    for (const id of ['mode', 'board', 'answer']) {
      await assert.rejects(addFilledCard(page, { id, title: 'Clash' }), /built-in card/, id)
    }
    await addFilledCard(page)
    await assert.rejects(addFilledCard(page), /already added/)
  })

  it('refuses an id that is not a letter then letters, digits, underscores or hyphens, an empty title and an unknown column', async () => {
    const page = await open()
    for (const id of ['', '1st', 'two words', undefined]) {
      await assert.rejects(addFilledCard(page, { id, title: 'Odd' }), /is not a letter/, String(id))
    }
    await assert.rejects(addFilledCard(page, { id: 'untitled' }), /title/)
    await assert.rejects(addFilledCard(page, { id: 'middle', title: 'Middle', column: 'middle' }), /the column "middle"/)
    // None of them reached the desk, nor kept its id from a later add.
    assert.equal(await page.locator('.ui-card-added').count(), 0)
    await addFilledCard(page, { id: 'middle', title: 'Middle' })
    assert.deepEqual(dockedFaults(await steady(page, readDeskInPage, [...CARDS, 'Middle']), { right: ['Pinned', 'Mode', 'Middle'] }), [])
  })

  it('takes an id an object has by inheritance, and one with capitals and underscores', async () => {
    const page = await open()
    await addFilledCard(page, { id: 'constructor', title: 'Constructor' })
    await addFilledCard(page, { id: 'UBahn_bridge', title: 'Bridge' })
    assert.deepEqual(dockedFaults(await steady(page, readDeskInPage, [...CARDS, 'Constructor', 'Bridge']), { right: ['Pinned', 'Mode', 'Constructor', 'Bridge'] }), [])
  })

  it('drops a saved layout that names a card twice', async () => {
    const page = await open()
    await saveSetting(page, 'layout', { cards: { left: ['rules', 'mouse', ADDED.id], right: ['pins', 'mode', 'recent', ADDED.id] } })
    await reload(page)
    assert.equal((await storedLayout(page))?.cards, undefined)
  })
})
