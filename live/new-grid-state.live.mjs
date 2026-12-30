// What a link or an import that the page takes itself leaves of the New grid state. The round trips are test/engine-new-grid-state.test.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { useBrowser, withPage } from './page.mjs'
import { linkTextInPage } from './boards.mjs'

const browser = useBrowser()

const onPage = (query, act) => withPage(browser(), query, act, { served: true })

function makeHexInPage () {
  UserSettings.gridtype = 'hex'
  create_newboard('hex', { size1: 5, space: [1], sudoku: [0, 0, 0, 0] })
}

const SKYSCRAPER = 'https://puzz.link/p?skyscrapers/4/4/h1h2h'

const SCENARIOS = {
  'a puzz.link import sets its white space': () => onPage('', async (page) => {
    const space = await page.evaluate((url) => {
      import_puzzlink(url)
      return [pu.nx, pu.ny, pu.space]
    }, SKYSCRAPER)
    assert.deepEqual(space, [6, 6, [1, 1, 1, 1]])
  }),
  // The link fails after its Hexagon has made its own board.
  'a link that fails part way leaves a Square grid': async () => {
    const broken = await onPage('', async (page) => {
      await page.evaluate(makeHexInPage)
      const text = await page.evaluate(linkTextInPage, await page.evaluate(() => pu.maketext()))
      return page.evaluate((text) => '#m=edit&p=' + encrypt_data(text.split('\n').slice(0, 3).concat('{').join('\n')), text)
    })
    await onPage(broken, async (page) => {
      assert.deepEqual(await page.evaluate(() => [pu.gridtype, pu.nx, pu.ny, pu.space]), ['square', 10, 10, [0, 0, 0, 0]])
    })
  }
}

describe('the New grid state on Puzzle', () => {
  for (const [name, run] of Object.entries(SCENARIOS)) {
    it(name, run)
  }
})
