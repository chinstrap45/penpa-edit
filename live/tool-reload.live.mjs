// The tool in use, and a Restart, survive a reload of solve.html whatever the timing of Penpa+'s unload save.
// Penpa+'s own save as the page unloads is not awaited, so it is switched off here: only the progress autosave can have stored the change.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { makeNumberSolveLink, openSolvePage, setTool, typedDigits, useBrowser, waitForDesk, waitForTool } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const NUMBER_TOOL = { mode: 'number', submode: '1' }
const FREE_CELL = 12

const setToolTo = (tool) => (page) => setTool(page, tool)

// A tool, and a change to another that goes through one trigger of the autosave: `submode_check` (a mode with its sub-mode, and
// a sub-mode alone), `stylemode_check` alone (as Penpa+'s own style buttons press it), `subsymbolmode` and `subcombimode`.
const TOOL_CHANGES = [
  ['a mode and its sub-mode', NUMBER_TOOL, setToolTo({ mode: 'line', submode: '3' })],
  ['a sub-mode of the same mode', NUMBER_TOOL, setToolTo({ mode: 'number', submode: '10' })],
  ['a symbol shape', { mode: 'symbol', submode: 'circle_L' }, setToolTo({ mode: 'symbol', submode: 'circle_M' })],
  ['a combination tool', { mode: 'combi', submode: 'blpo' }, setToolTo({ mode: 'combi', submode: 'blwh' })],
  ['a style of the same tool', { ...NUMBER_TOOL, style: 1 }, (page) => page.evaluate(() => pu.stylemode_check('st_number2'))]
]

async function openWithUnloadSaveOff (link, before) {
  const opened = await openSolvePage(browser(), link)
  await setTool(opened.page, before)
  await settleTo(() => opened.page.evaluate(() => engine.saveProgress()), true)
  await opened.page.evaluate(() => { PenpaProgress.save = async () => {} })
  return opened
}

const storedProgress = (page) => page.evaluate(async () => (await localforage.getItem(PenpaProgress.getHash(pu.url))) ?? null)

// Runs `change`, then waits until the autosave's write has changed the store: a reload while that write is in flight loses it,
// and a test of whether the autosave saved must not race the write.
async function changeAndWaitForSave (page, change) {
  const stored = await storedProgress(page)
  await change()
  await settleTo(async () => (await storedProgress(page)) !== stored, true, 'the change reached the store')
}

describe('the tool across a reload', () => {
  for (const [what, before, change] of TOOL_CHANGES) {
    it(`keeps ${what} changed last when the unload save is held back`, async (t) => {
      const link = await makeNumberSolveLink(browser())
      const { context, page } = await openWithUnloadSaveOff(link, before)
      t.after(() => context.close())
      const saved = await page.evaluate(() => engine.getTool())
      await changeAndWaitForSave(page, () => change(page))
      const want = await page.evaluate(() => engine.getTool())
      assert.notDeepEqual(want, saved, 'the tool changed')

      await page.reload()
      await waitForDesk(page)
      await waitForTool(page, { mode: want.mode, submode: want.submode }, 'the tool is the one chosen last after the reload')
      assert.equal((await page.evaluate(() => engine.getTool())).style, want.style, 'its style is kept')
    })
  }
})

describe('the orientation across a reload', () => {
  it('keeps an orientation changed on its own when the unload save is held back', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openWithUnloadSaveOff(link, NUMBER_TOOL)
    t.after(() => context.close())
    const want = (await page.evaluate(() => engine.listOrientations())).find((direction) => direction !== 'R')
    await changeAndWaitForSave(page, () => page.evaluate((direction) => engine.setOrientation(direction), want))

    await page.reload()
    await waitForDesk(page)
    await settleTo(() => page.evaluate(() => engine.getOrientation()), want, 'the orientation is the one chosen last after the reload')
  })
})

describe('a Restart across a reload', () => {
  it('stays restarted when the unload save is held back', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openWithUnloadSaveOff(link, NUMBER_TOOL)
    t.after(() => context.close())
    await clickCell(page, FREE_CELL)
    // The digit is in the store before the Restart: with a clock still at zero, the progress after a Restart is the text saved
    // before the digit, so a Restart that overtook the digit's save would change nothing there.
    await changeAndWaitForSave(page, () => page.keyboard.press('7'))
    await settleTo(() => typedDigits(page), ['7'], 'a digit is on the board before the Restart')
    await changeAndWaitForSave(page, () => page.evaluate(() => engine.restart()))

    await page.reload()
    await waitForDesk(page)
    await settleTo(() => typedDigits(page), [], 'the digit is not back after the reload')
  })
})
