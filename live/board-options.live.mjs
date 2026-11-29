// The board's five display options (#543): each is saved under the key and value it was first saved with, so a setting made
// before the options had one table still holds, and a reload keeps each. `isWanted` and `setWanted` read and write them by name.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { linkFromNewBoard, openSolvePage, useBrowser, waitForDesk } from './page.mjs'

const browser = useBrowser()

// Each option as it was saved before the table: its name, the key, the stored value, whether that value means on, and
// what a visitor who never touched it gets.
const OPTIONS = [
  { name: 'coordinates', key: 'chinstrap-solve-grid-numbers-v1', stored: '1', storedMeansOn: true, wantedAtFirst: false },
  { name: 'crop', key: 'chinstrap-solve-crop-blank-border-off-v1', stored: '1', storedMeansOn: false, wantedAtFirst: true },
  { name: 'innerGridOnly', key: 'chinstrap-solve-number-grid-only-v1', stored: 'all', storedMeansOn: false, wantedAtFirst: true },
  { name: 'farLabels', key: 'chinstrap-solve-labels-all-sides-v1', stored: 'off', storedMeansOn: false, wantedAtFirst: true },
  { name: 'selectionBand', key: 'chinstrap-solve-hover-band-v1', stored: 'off', storedMeansOn: false, wantedAtFirst: true }
]

const newBoardInPage = () => {
  document.getElementById('nb_size1').value = 9
  document.getElementById('nb_size2').value = 9
  create_newboard()
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

const isWanted = (page, name) => page.evaluate((n) => window.boardView.isWanted(n), name)
const setWanted = (page, name, on) => page.evaluate(([n, o]) => window.boardView.setWanted(n, o), [name, on])
const stored = (page, key) => page.evaluate((k) => localStorage.getItem(k), key)

describe('the board display options', () => {
  for (const { name, key, stored: value, storedMeansOn, wantedAtFirst } of OPTIONS) {
    it(`${name}: ${wantedAtFirst ? 'on' : 'off'} at first, saved under ${key} as ${value} when ${storedMeansOn ? 'on' : 'off'}, kept by a reload`, async () => {
      const { context, page } = await openSolvePage(browser(), await linkFromNewBoard(browser(), newBoardInPage), { served: true })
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
