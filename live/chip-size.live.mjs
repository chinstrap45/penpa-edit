import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { DESK_SIZE, newBoardSolveLink, openSolvePage, useBrowser, useTool } from './page.mjs'
import { PIN_TAB_SET, pinnedCard } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const LAPTOP = { viewport: { width: 1366, height: 768 } }
const MIN_CHIP_HEIGHT_PX = 30
const LABEL_FONT = '14px'
const RECENT_TOOLS = [{ mode: 'wall', submode: null }, { mode: 'surface', submode: null }]

const readChipsInPage = (card) => [...document.querySelectorAll(`section[aria-label="${card}"] .ui-chip`)].map((chip) => ({
  height: chip.getBoundingClientRect().height,
  font: getComputedStyle(chip.querySelector('.ui-chip-main')).fontSize
}))

for (const [desk, size] of [['the desk', DESK_SIZE], ['the laptop desk', LAPTOP]]) {
  describe(`chips on ${desk}`, () => {
    let opened
    before(async () => {
      opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), PIN_TAB_SET), { contextOptions: size })
      for (const tool of RECENT_TOOLS) {
        await useTool(opened.page, tool)
      }
      await pinnedCard(opened.page).locator('.ui-chip').first().waitFor()
    })
    after(async () => { await opened?.context.close() })

    for (const card of ['Pinned', 'Recent']) {
      it(`draws a ${card} chip at least ${MIN_CHIP_HEIGHT_PX}px tall with a ${LABEL_FONT} label`, async () => {
        await settleTo(async () => (await opened.page.evaluate(readChipsInPage, card)).length > 0, true, `${card} has chips`)
        for (const { height, font } of await opened.page.evaluate(readChipsInPage, card)) {
          assert.ok(height >= MIN_CHIP_HEIGHT_PX, `a ${card} chip is ${height}px tall`)
          assert.equal(font, LABEL_FONT)
        }
      })
    }
  })
}
