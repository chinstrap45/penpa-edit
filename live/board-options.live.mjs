// The board's eight display options: each is a setting of its own name, left out at its default, and a reload keeps it.
// `isWanted` and `setWanted` read and write them by name.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { solveLinkOfImport, openSolvePage, useBrowser, waitForDesk, openSettings, flipSettingsSwitch, closeSettings, showSection, savedSetting } from './page.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { SWITCH, CORNER_SWITCH, LETTERS_SWITCH, boardLinkOf } from './board-coordinates.mjs'

const browser = useBrowser()

// Each option with what a visitor who never touched it gets.
const OPTIONS = [
  { name: 'coordinates', wantedAtFirst: false },
  { name: 'crop', wantedAtFirst: true },
  { name: 'innerGridOnly', wantedAtFirst: true },
  { name: 'farLabels', wantedAtFirst: false },
  { name: 'selectionBand', wantedAtFirst: true },
  { name: 'coordinatesBold', wantedAtFirst: false },
  { name: 'cornerName', wantedAtFirst: false },
  { name: 'letters', wantedAtFirst: false }
]

const isWanted = (page, name) => page.evaluate((n) => window.boardView.isWanted(n), name)
const setWanted = (page, name, on) => page.evaluate(([n, o]) => window.boardView.setWanted(n, o), [name, on])

describe('the board display options', () => {
  for (const { name, wantedAtFirst } of OPTIONS) {
    it(`${name}: ${wantedAtFirst ? 'on' : 'off'} at first, saved when flipped, kept by a reload`, async () => {
      const { context, page } = await openSolvePage(browser(), await solveLinkOfImport(browser(), IMPORTS['sudoku-9x9']), { served: true, look: 'new' })
      assert.equal(await isWanted(page, name), wantedAtFirst, 'the first state')
      assert.equal(await savedSetting(page, name), null, 'nothing saved at first')
      await setWanted(page, name, !wantedAtFirst)
      assert.equal(await isWanted(page, name), !wantedAtFirst, 'flipped')
      assert.equal(await savedSetting(page, name), !wantedAtFirst, 'saved')
      await page.reload()
      await waitForDesk(page)
      assert.equal(await isWanted(page, name), !wantedAtFirst, 'kept by a reload')
      await setWanted(page, name, wantedAtFirst)
      assert.equal(await savedSetting(page, name), null, 'back to the default leaves it out')
      await context.close()
    })
  }
})

for (const [title, label] of [['the corner name switch (#699)', CORNER_SWITCH], ['the Letters switch (#698)', LETTERS_SWITCH]]) {
  describe(title, () => {
    const switchIn = (page) => page.locator('wa-dialog[open] wa-switch', { hasText: label })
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
}
