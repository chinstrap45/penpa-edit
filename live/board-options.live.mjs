// The board's eight display options: each is saved under the key and value it was first saved with, so a setting made
// before the options had one table still holds, and a reload keeps each. `isWanted` and `setWanted` read and write them by name.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { solveLinkOfImport, openSolvePage, useBrowser, waitForDesk, openSettings, flipSettingsSwitch, closeSettings, showSection } from './page.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { SWITCH, CORNER_SWITCH, LETTERS_SWITCH, boardLinkOf } from './board-coordinates.mjs'

const browser = useBrowser()

// Each option as it was saved before the table: its name, the key, the stored value, whether that value means on, and
// what a visitor who never touched it gets.
const OPTIONS = [
  { name: 'coordinates', key: 'chinstrap-solve-grid-numbers-v1', stored: '1', storedMeansOn: true, wantedAtFirst: false },
  { name: 'crop', key: 'chinstrap-solve-crop-blank-border-off-v1', stored: '1', storedMeansOn: false, wantedAtFirst: true },
  { name: 'innerGridOnly', key: 'chinstrap-solve-number-grid-only-v1', stored: 'all', storedMeansOn: false, wantedAtFirst: true },
  { name: 'farLabels', key: 'chinstrap-solve-labels-all-sides-v2', stored: '1', storedMeansOn: true, wantedAtFirst: false },
  { name: 'selectionBand', key: 'chinstrap-solve-hover-band-v1', stored: 'off', storedMeansOn: false, wantedAtFirst: true },
  { name: 'coordinatesBold', key: 'chinstrap-solve-coordinates-bold-v1', stored: '1', storedMeansOn: true, wantedAtFirst: false },
  { name: 'cornerName', key: 'chinstrap-solve-coordinates-corner-name-v1', stored: '1', storedMeansOn: true, wantedAtFirst: false },
  { name: 'letters', key: 'chinstrap-solve-coordinates-letters-v1', stored: '1', storedMeansOn: true, wantedAtFirst: false }
]

const isWanted = (page, name) => page.evaluate((n) => window.boardView.isWanted(n), name)
const setWanted = (page, name, on) => page.evaluate(([n, o]) => window.boardView.setWanted(n, o), [name, on])
const stored = (page, key) => page.evaluate((k) => localStorage.getItem(k), key)

describe('the board display options', () => {
  for (const { name, key, stored: value, storedMeansOn, wantedAtFirst } of OPTIONS) {
    it(`${name}: ${wantedAtFirst ? 'on' : 'off'} at first, saved under ${key} as ${value} when ${storedMeansOn ? 'on' : 'off'}, kept by a reload`, async () => {
      const { context, page } = await openSolvePage(browser(), await solveLinkOfImport(browser(), IMPORTS['sudoku-9x9']), { served: true, look: 'new' })
      assert.equal(await isWanted(page, name), wantedAtFirst, 'the first state')
      assert.equal(await stored(page, key), null, 'nothing saved at first')
      await setWanted(page, name, !wantedAtFirst)
      assert.equal(await isWanted(page, name), !wantedAtFirst, 'flipped')
      assert.equal(await stored(page, key), value, 'saved under its old key and value')
      await page.reload()
      await waitForDesk(page)
      assert.equal(await isWanted(page, name), !wantedAtFirst, 'kept by a reload')
      assert.equal(await stored(page, key), value, 'still saved after a reload')
      await setWanted(page, name, wantedAtFirst)
      assert.equal(await stored(page, key), null, 'back to the first state removes the key')
      await context.close()
    })
  }
})

describe('the corner name switch (#699)', () => {
  const switchIn = (page) => page.locator('wa-dialog[open] wa-switch', { hasText: CORNER_SWITCH })
  const showPage = async (page) => { await openSettings(page); await showSection(page, 'Page') }

  it('is a sub-setting of the coordinates, hidden while they are off, and enabled on a square grid', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true })
    await showPage(page)
    assert.equal(await switchIn(page).isVisible(), false, 'hidden while the coordinates are off')
    await closeSettings(page)
    await flipSettingsSwitch(page, SWITCH)
    await showPage(page)
    assert.equal(await switchIn(page).isVisible(), true)
    assert.equal(await switchIn(page).evaluate((n) => n.disabled), false)
    await context.close()
  })

  it('is disabled, with a tooltip saying why, on a grid that is not square', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLinkOf(browser(), { columns: 6, rows: 6, gridtype: 'hex' }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await showPage(page)
    assert.equal(await switchIn(page).evaluate((n) => n.disabled), true)
    assert.match(await switchIn(page).evaluate((n) => n.parentElement.title), /square cells/)
    await context.close()
  })
})

describe('the Letters switch (#698)', () => {
  const switchIn = (page) => page.locator('wa-dialog[open] wa-switch', { hasText: LETTERS_SWITCH })
  const showPage = async (page) => { await openSettings(page); await showSection(page, 'Page') }

  it('is a sub-setting of the coordinates, hidden while they are off, and enabled on a square grid', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true })
    await showPage(page)
    assert.equal(await switchIn(page).isVisible(), false, 'hidden while the coordinates are off')
    await closeSettings(page)
    await flipSettingsSwitch(page, SWITCH)
    await showPage(page)
    assert.equal(await switchIn(page).isVisible(), true)
    assert.equal(await switchIn(page).evaluate((n) => n.disabled), false)
    await context.close()
  })

  it('is disabled, with a tooltip saying why, on a grid that is not square', async () => {
    const { context, page } = await open6Hex()
    await flipSettingsSwitch(page, SWITCH)
    await showPage(page)
    assert.equal(await switchIn(page).evaluate((n) => n.disabled), true)
    assert.match(await switchIn(page).evaluate((n) => n.parentElement.title), /square cells/)
    await context.close()
  })

  async function open6Hex () {
    return openSolvePage(browser(), await boardLinkOf(browser(), { columns: 6, rows: 6, gridtype: 'hex' }), { served: true })
  }
})
