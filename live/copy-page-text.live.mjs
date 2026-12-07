// Ctrl+C and Ctrl+X on `solve.html` while page text is selected: the browser copies the text, and the board's cells are left alone.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ANSWER_CELL, DIGIT_CELL, openNumberBoard, readSolverDigits, useBrowser } from './page.mjs'
import { clickCell } from './replay.mjs'

const browser = useBrowser()

const solvedDialog = (page) => page.getByRole('dialog', { name: 'Puzzle solved' })
const message = (page) => page.locator('.ui-solved-message')
const readClipboard = (page) => page.evaluate(() => navigator.clipboard.readText())
const clearClipboard = (page) => page.evaluate(() => navigator.clipboard.writeText(''))

async function openWithClipboard () {
  const opened = await openNumberBoard(browser())
  await opened.context.grantPermissions(['clipboard-read', 'clipboard-write'])
  return opened
}

async function openSolved () {
  const opened = await openWithClipboard()
  await clickCell(opened.page, ANSWER_CELL)
  await opened.page.keyboard.press('2')
  await solvedDialog(opened.page).waitFor()
  return opened
}

describe('copy and cut with page text selected', () => {
  it('Ctrl+C copies the solved message while a board cell is selected', async (t) => {
    const { context, page } = await openSolved()
    t.after(() => context.close())
    await clearClipboard(page)
    await message(page).click({ clickCount: 3 })
    const selected = await page.evaluate(() => getSelection().toString().trim())
    assert.notEqual(selected, '', 'the message is selected')
    await page.keyboard.press('Control+C')
    assert.equal((await readClipboard(page)).trim(), selected)
  })

  it('Ctrl+C with no page text selected still copies the selected cells, and they paste back', async (t) => {
    const { context, page } = await openWithClipboard()
    t.after(() => context.close())
    await clickCell(page, DIGIT_CELL)
    await page.keyboard.press('3')
    await clearClipboard(page)
    await page.keyboard.press('Control+C')
    assert.notEqual((await readClipboard(page)).trim(), '', 'the cells reached the clipboard')
    await clickCell(page, DIGIT_CELL + 1)
    await page.keyboard.press('Control+V')
    assert.deepEqual(Object.values(JSON.parse(await readSolverDigits(page))).map(([digit]) => digit), ['3', '3'])
  })

  it('Ctrl+X with page text selected leaves the cells in place', async (t) => {
    const { context, page } = await openSolved()
    t.after(() => context.close())
    const before = await readSolverDigits(page)
    await message(page).click({ clickCount: 3 })
    await page.keyboard.press('Control+X')
    assert.equal(await readSolverDigits(page), before)
  })
})
