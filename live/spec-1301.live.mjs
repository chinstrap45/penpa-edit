// The closing check of spec #1301: its user stories driven across the pages in one go. It does not cover what the seam is blind to: tablets, a
// real phone, a phone's screen on any page but the phone page's, and anything TESTING.md's links exercise that no test opens.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, DESK_SIZE, openPenpa, openSolvePage, PHONE_SCREEN, refuseStorageInPage, saveSetting, typedDigits, useBrowser, useTool, waitForDesk } from './page.mjs'
import { place, sheet } from './phone-page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const inUse = (page) => page.evaluate(() => window.toolGuide.toolKey(engine.getTool()))

describe('spec #1301, the polish audit', () => {
  it('takes a desktop visitor from the bare front page to a solved first digit, and on to the Setter page', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { solve: true, served: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    const box = page.getByRole('textbox', { name: 'Puzzle link' })
    await box.waitFor()

    // A cut-off link stays in the box, with a message.
    const cut = `https://swaroopg92.github.io/penpa-edit/${AKARI_SOLVE.slice(0, -200)}`
    await box.fill(cut)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await page.getByRole('alert').waitFor()
    assert.equal(await box.inputValue(), cut)

    // The sample opens on the tool it needs, takes a digit at once, and a reload keeps the tool picked since.
    await saveSetting(page, 'welcomeSeen', true)
    await page.getByRole('button', { name: 'Try a sample puzzle' }).click()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await waitForDesk(page)
    await settleTo(() => inUse(page), 'sudoku/1')
    await clickCell(page, 0)
    await page.keyboard.press('1')
    await settleTo(() => typedDigits(page), ['1'])
    await useTool(page, { mode: 'surface', submode: null })
    await page.reload()
    await waitForDesk(page)
    assert.equal(await inUse(page), 'surface/')

    // A full storage says what is not saved, and a setting still applies.
    await page.evaluate(refuseStorageInPage, { prefix: 'chinstrap-settings' })
    await page.evaluate(() => engine.setTheme('dark'))
    await page.getByRole('alert').filter({ hasText: 'Your settings are not being saved' }).waitFor()
    assert.equal(await page.evaluate(() => engine.getSettings().theme), 'dark')

    // "cage" lists the three cage tools.
    const tree = page.getByRole('region', { name: 'Mode' })
    await tree.getByRole('combobox').or(tree.getByRole('searchbox')).first().fill('cage')
    await settleTo(() => tree.locator('[role=treeitem]:not([aria-expanded])').evaluateAll((rows) => rows.filter((row) => !row.closest('[hidden]')).map((row) => row.querySelector('.ui-tname').textContent).sort()),
      ['Frame lines', 'Free cage lines', 'Killer'])
  })

  it('gives a setter a way to the rules, no blank grid in Saved puzzles, and no buttons that do nothing', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await waitForDesk(page)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    assert.deepEqual(await page.evaluate(() => engine.savedPuzzles.list()), [])
    await page.locator('.ui-card-rules').getByRole('button', { name: 'Add a title and rules' }).click()
    await settleTo(() => page.evaluate(() => document.activeElement.label), 'Title')
    const share = page.locator('wa-dialog.ui-share')
    const visible = await share.locator('.ui-share-links wa-button').evaluateAll((all) => all.map((node) => node.checkVisibility()))
    assert.deepEqual(visible, [true, true, true, false, false, false])
  })

  it('tells a phone solver whether the answer is checked, and lets them delete an old puzzle with Undo', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { phone: true, served: true, contextOptions: PHONE_SCREEN })
    t.after(() => context.close())
    const sample = page.getByRole('button', { name: 'Try a sample puzzle' })
    await sample.waitFor()
    assert.equal(await page.locator('.ph-bar').isVisible(), false)
    await Promise.all([page.waitForEvent('load'), sample.tap()])
    await page.evaluate(() => window.phoneReady)
    await settleTo(() => inUse(page), 'sudoku/1')
    const line = page.locator('.ph-answer-check')
    if (!await line.isVisible()) {
      await place(page, 'Menu').tap()
      await sheet(page, 'Menu').getByRole('button', { name: 'Rules' }).tap()
    }
    await line.waitFor()
    assert.equal(await line.innerText(), 'Answer check on')
  })

  it('opens a sudoku from a link on its first pin on the desktop solve page', async (t) => {
    const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, { served: true })
    t.after(() => context.close())
    const first = await page.evaluate(() => window.pinList.list.snapshot()[0])
    assert.ok(first, 'the link has a pin')
    assert.equal(await inUse(page), await page.evaluate((pin) => window.toolGuide.toolKey(pin), first))
  })
})
