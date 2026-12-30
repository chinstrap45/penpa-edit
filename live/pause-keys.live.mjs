// The key gate on a paused board (#1310). Live, since Node presses no key on a page and loads no Bridge.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DESK_SIZE, openPenpa, openSolvePage, typedDigits, useBrowser, waitForDesk } from './page.mjs'
import { DIGIT_CELL, newBoardSolveLink } from './boards.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

// Each page with what only it has: how it opens, the keys it takes besides the common ones, and what F4 is followed by.
const PAGES = [
  {
    name: 'the Setter page, the layer keys among them',
    open: async () => {
      const opened = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
      await waitForDesk(opened.page)
      return opened
    },
    keys: ['F3']
  },
  { name: 'the solve page', open: async () => openSolvePage(browser(), await newBoardSolveLink(browser())), keys: [] }
]

describe('a paused board', () => {
  for (const { name, open, keys } of PAGES) {
    it(`takes no key but F4 on ${name}`, async (t) => {
      const { context, page } = await open()
      t.after(() => context.close())
      const held = () => page.evaluate(() => {
        const { historyLength, canRedo, tool } = engine.getState()
        return { board: window.readEngineState(), layer: engine.getLayer(), historyLength, canRedo, tool }
      })
      const covered = () => page.evaluate(() => engine.getTimer().covered)
      await clickCell(page, DIGIT_CELL)
      await page.keyboard.press('5')
      await page.keyboard.press('6')
      // So a redo is there to press.
      await page.keyboard.press('Control+z')
      await settleTo(async () => (await held()).canRedo, true)
      await page.keyboard.press('F4')
      await settleTo(covered, true)
      const before = await held()
      const typed = await typedDigits(page)

      for (const pressed of ['7', 'ArrowRight', 'Delete', 'Backspace', 'Control+z', 'Control+y', 'z', 'Tab', ' ', ...keys]) {
        await page.evaluate(() => document.activeElement.blur())
        await page.keyboard.press(pressed)
        assert.deepEqual(await held(), before, `'${pressed}' on the paused board`)
      }
      assert.deepEqual(await typedDigits(page), typed)
      await page.keyboard.press('F4')
      await settleTo(covered, false, 'F4 resumes')
      await page.keyboard.press('Control+y')
      await settleTo(async () => (await held()).canRedo, false, 'after F4 the board takes keys')
    })
  }
})
