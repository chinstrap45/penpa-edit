// Each feature has its own file; this one guards them working together.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openSolvePage, useBrowser, flipSettingsSwitch, useTool, waitForDesk, openView } from './page.mjs'
import { settleTo } from './settle.mjs'
import { CORNER_SWITCH, LETTERS_SWITCH, boardLinkOf } from './board-coordinates.mjs'

const browser = useBrowser()

const texts = (page, axis, side = 'start') => page.evaluate(([a, s]) => [...document.querySelectorAll(`.ui-grid-coordinate[data-axis="${a}"][data-side="${s}"]`)].map((n) => n.textContent), [axis, side])
const centreOf = (page, axis, text) => page.evaluate(([a, t]) => {
  const node = [...document.querySelectorAll(`.ui-grid-coordinate[data-axis="${a}"][data-side="start"]`)].find((n) => n.textContent === t)
  const r = node.getBoundingClientRect()
  return a === 'column' ? r.left + r.width / 2 : r.top + r.height / 2
}, [axis, text])
const cellAt = async (page, column, row) => ({ x: await centreOf(page, 'column', column), y: await centreOf(page, 'row', row) })
const pressAt = async (page, { x, y }) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up() }
const button = (page) => page.locator('.ui-coordinates-toggle')
const pressed = (page) => page.evaluate(() => document.querySelector('.ui-coordinates-toggle').shadowRoot.querySelector('button').getAttribute('aria-pressed'))
const openMenu = async (page) => { await openView(page); await button(page).click({ button: 'right' }); await page.getByRole('button', { name: 'Pick', exact: true }).waitFor() }
const labelLook = (page) => page.evaluate(() => { const s = getComputedStyle(document.querySelector('.ui-grid-coordinate')); return { size: parseFloat(s.fontSize), color: s.color, weight: s.fontWeight } })
const cornerName = (page) => page.evaluate(() => document.querySelector('.ui-grid-corner-name')?.textContent ?? null)
const boardState = (page) => page.evaluate(() => JSON.stringify({ history: engine.getState().historyLength, selection: readEngineState().selection }))
const drag = async (page, from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.up() }
const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i))

describe('board coordinates, one solver\'s walk', () => {
  it('a new solver turns the labels on from the header, picks row 1, column 1, cuts a range, reads letters and the corner name, and keeps the sides, the pick and the range through a reload', async () => {
    const link = await boardLinkOf(browser(), { columns: 9, rows: 9 })
    const { context, page } = await openSolvePage(browser(), link, { served: true, look: 'new' })

    assert.equal(await pressed(page), 'false')
    await openView(page)
    await button(page).click()
    await settleTo(() => pressed(page), 'true', 'the button shows pressed')
    await settleTo(() => texts(page, 'column'), numbers(1, 9), 'top labels 1 to 9')
    assert.deepEqual(await texts(page, 'column', 'end'), [], 'two sides by default')
    const look = await labelLook(page)
    const half = await page.evaluate(() => engine.getGridArea().cellWidth / 2)
    assert.ok(Math.abs(look.size - 0.6 * half) < 0.01, `60% of half a cell: ${look.size} of ${half}`)
    assert.equal(look.color, 'rgb(138, 138, 138)')
    assert.equal(look.weight, '400')

    await openMenu(page)
    await page.getByRole('button', { name: '4 sides', exact: true }).click()
    await settleTo(() => texts(page, 'column', 'end'), numbers(1, 9), 'bottom labels after 4 sides')
    await page.keyboard.press('Escape')

    const before = await boardState(page)
    const r3c3 = await cellAt(page, '3', '3')
    const r7c7 = await cellAt(page, '7', '7')
    await openMenu(page)
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    await pressAt(page, r3c3)
    await settleTo(() => texts(page, 'column'), numbers(-1, 7), 'columns count from the pick')
    assert.deepEqual(await texts(page, 'row'), numbers(-1, 7), 'rows count from the pick')
    assert.equal(await boardState(page), before, 'the picking press added no undo step and changed no selection')

    await flipSettingsSwitch(page, LETTERS_SWITCH)
    await settleTo(() => texts(page, 'column'), ['A', 'B', ...numbers(1, 7)], 'letters before 1')

    // Pick range: only r3c3 to r7c7 keep labels; letters are decided over the whole grid.
    await openMenu(page)
    await page.getByRole('button', { name: 'Pick range', exact: true }).click()
    await pressAt(page, r3c3)
    await pressAt(page, r7c7)
    await settleTo(() => texts(page, 'column'), numbers(1, 5), 'columns outside the range are unlabelled')
    assert.deepEqual(await texts(page, 'row'), numbers(1, 5), 'rows outside the range are unlabelled')

    await flipSettingsSwitch(page, CORNER_SWITCH)
    await useTool(page, { mode: 'number', submode: '1' })
    await drag(page, await cellAt(page, '1', '1'), await cellAt(page, '3', '1'))
    await settleTo(() => cornerName(page), '3 cells', 'the corner counts the selection')
    const nameSize = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-grid-corner-name')).fontSize))
    assert.ok(nameSize >= 10 - 0.05, `the corner name is at least 10px, got ${nameSize}`)

    await page.reload()
    await waitForDesk(page)
    await settleTo(() => texts(page, 'column'), numbers(1, 5), 'the columns of the range, counted from the pick, after a reload')
    assert.deepEqual(await texts(page, 'row'), numbers(1, 5), 'the rows of the range, counted from the pick, after a reload')
    assert.deepEqual(await texts(page, 'column', 'end'), numbers(1, 5), 'bottom labels: 4 sides after a reload')
    assert.deepEqual(await texts(page, 'row', 'end'), numbers(1, 5), 'right labels: 4 sides after a reload')
    await context.close()
  })
})
