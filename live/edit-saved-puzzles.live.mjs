// `edit.html`'s Saved puzzles (#727): the open puzzle is kept as it changes and comes back on a reload with no link, a list of up to 100 opens and
// deletes any of them, the 101st drops the oldest and says so, and a failed write is shown. Driven through the page's own controls and `engine`.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { linkFromNewBoard, openPenpa, setTool, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const INDEX_KEY = 'chinstrap-edit-saved-v1'
const SAVED_LIMIT = 100

function newBoardEditLinkInPage () {
  document.getElementById('nb_size1').value = 6
  document.getElementById('nb_size2').value = 6
  create_newboard()
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

const editLink = () => linkFromNewBoard(browser(), newBoardEditLinkInPage)
const indexOf = (page) => page.evaluate((key) => localforage.getItem(key), INDEX_KEY)
// The board as drawn: what a puzzle holds that `engine` does not report. A typed number stays after the cell's selection is gone.
// The same empty cell is selected first, so the mark of the last typed cell does not tell a reloaded board from the one before.
async function boardPicture (page) {
  await setTool(page, { mode: 'number', submode: '1' })
  await clickCell(page, 0)
  return page.evaluate(() => document.getElementById('canvas').toDataURL())
}
const historyLength = (page) => page.evaluate(() => engine.getState().historyLength)

// Types `count` givens, one per cell, so a puzzle is told from another by how many changes it holds.
async function typeGivens (page, count) {
  await setTool(page, { mode: 'number', submode: '1' })
  for (let cell = 0; cell < count; cell++) {
    await clickCell(page, 7 + cell)
    await page.keyboard.press(String(cell + 1))
  }
  await settleTo(() => historyLength(page), count)
}

// `page.goto` to a link that differs only in its `#` would not reload, so the page leaves first.
async function openLink (page, base, link) {
  await page.goto('about:blank')
  await page.goto(base + link)
  await waitForDesk(page)
}

const savedButton = (page) => page.getByRole('button', { name: 'Saved puzzles' })
const rows = (page) => page.locator('.ui-saved-row')

describe('the Setter page\'s Saved puzzles', () => {
  let opened
  let page
  let base
  async function openEditPage (link) {
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    base = page.url().split('#')[0]
  }
  afterEach(async () => { await opened?.context.close() })

  it('brings an edited puzzle back as it was when the page reopens with no link', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 2)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    const before = await boardPicture(page)
    await page.goto('about:blank')
    await page.goto(base)
    await waitForDesk(page)
    assert.equal(await boardPicture(page), before)
    assert.equal(new URL(page.url()).hash, '', 'the link left the address, since the saved copy is what a reload opens')
  })

  it('lists two puzzles opened in turn, newest first, and opens and deletes each', async () => {
    const linkA = await editLink()
    await openEditPage(linkA)
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    const pictureA = await boardPicture(page)
    await openLink(page, base, await linkFromNewBoard(browser(), newBoardEditLinkInPage))
    await typeGivens(page, 2)
    await settleTo(async () => (await indexOf(page))?.length, 2)

    await savedButton(page).click()
    await settleTo(() => rows(page).count(), 2)
    assert.deepEqual(await page.locator('.ui-saved-title').allTextContents(), ['Untitled', 'Untitled'])
    const stored = await indexOf(page)
    assert.ok(stored[0].changed >= stored[1].changed, 'the newest is first')

    await rows(page).nth(1).locator('.ui-saved-open').click()
    await page.waitForEvent('load')
    await waitForDesk(page)
    assert.equal(await boardPicture(page), pictureA, 'the older puzzle, with its one given, is open')

    await savedButton(page).click()
    await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
    await settleTo(() => rows(page).count(), 1)
    const left = await indexOf(page)
    assert.deepEqual(left.map((entry) => entry.id), [stored[1].id], 'the newest is gone and the older stays')
    assert.equal(await page.evaluate((key) => localforage.getItem(key), `${INDEX_KEY}:${stored[0].id}`), null, 'its data is gone too')
  })

  it('drops the oldest for the 101st and names it', async () => {
    await openEditPage(await editLink())
    await typeGivens(page, 1)
    await settleTo(async () => (await indexOf(page))?.length, 1)
    // The storage is filled to the limit, the oldest holding the title the notice must name.
    await page.evaluate(async ({ key, limit }) => {
      const kept = await localforage.getItem(key)
      const older = Array.from({ length: limit - 1 }, (_, i) => ({ id: `old-${i}`, title: `Old ${i}`, changed: i + 1 }))
      await Promise.all(older.map((entry) => localforage.setItem(`${key}:${entry.id}`, 'm=edit')))
      await localforage.setItem(key, [...kept, ...older.reverse()])
    }, { key: INDEX_KEY, limit: SAVED_LIMIT })
    await openLink(page, base, await linkFromNewBoard(browser(), newBoardEditLinkInPage))
    await settleTo(() => page.getByRole('alert').textContent(), 'Saved puzzles holds 100: "Old 0" was dropped to make room.Dismiss')
    const stored = await indexOf(page)
    assert.equal(stored.length, SAVED_LIMIT)
    assert.ok(!stored.some((entry) => entry.id === 'old-0'))
    assert.equal(await page.evaluate((key) => localforage.getItem(key), `${INDEX_KEY}:old-0`), null, 'its data is gone too')
  })

  it('shows a message when a write fails', async () => {
    await openEditPage(await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => {
      localforage.setItem = () => Promise.reject(new Error('the disk is full'))
    })
    await typeGivens(page, 1)
    await settleTo(() => page.getByRole('alert').textContent(), 'Could not save this puzzle: the disk is fullDismiss')
  })

  it('never reads or writes a key of a solve\'s progress once the page is up', async () => {
    await openEditPage(await editLink())
    await settleTo(async () => (await indexOf(page))?.length, 1)
    await page.evaluate(() => {
      window.touchedKeys = []
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = localforage[method].bind(localforage)
        localforage[method] = (key, ...rest) => { window.touchedKeys.push(key); return original(key, ...rest) }
      }
    })
    await typeGivens(page, 2)
    await settleTo(async () => (await indexOf(page))[0].changed > 0, true)
    await savedButton(page).click()
    await rows(page).first().getByRole('button', { name: /^Delete/ }).click()
    await settleTo(() => rows(page).count(), 0)
    const touched = await page.evaluate(() => window.touchedKeys)
    assert.ok(touched.length > 0, 'the page did use the storage')
    assert.deepEqual(touched.filter((key) => !key.startsWith(INDEX_KEY)), [])
  })
})
