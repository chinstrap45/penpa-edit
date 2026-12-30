// The key gate on a paused board (#1310). Live, since Node presses no key on a page and loads no Bridge.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DESK_SIZE, openPenpa, typedDigits, useBrowser, waitForDesk } from './page.mjs'
import { DIGIT_CELL } from './boards.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

describe('a paused board', () => {
  it('takes no key but F4 on the Setter page, the layer keys among them', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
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

    for (const pressed of ['7', 'ArrowRight', 'Delete', 'Backspace', 'Control+z', 'Control+y', 'F3', 'z', 'Tab', ' ']) {
      await page.evaluate(() => document.activeElement.blur())
      await page.keyboard.press(pressed)
      assert.deepEqual(await held(), before, `'${pressed}' on the paused board`)
    }
    assert.deepEqual(await typedDigits(page), [], 'the Setter page types on the problem, so the answer stays empty')
    await page.keyboard.press('F4')
    await settleTo(covered, false, 'F4 resumes')
    await page.keyboard.press('F3')
    await settleTo(async () => (await held()).layer, 'solution', 'after F4 the board takes keys')
  })
})
