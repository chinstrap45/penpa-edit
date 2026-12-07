// Spec #693's closing check: one solver's walk through the whole spec on solve.html, driven as a solver drives it.
// Blind to: phones and tablets, and anything TESTING.md's links exercise that no test opens (AGENTS.md § End-to-end seam).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openSolvePage, useBrowser, flipSettingsSwitch, useTool } from './page.mjs'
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
const openMenu = async (page) => { await button(page).click({ button: 'right' }); await page.getByRole('button', { name: 'Pick', exact: true }).waitFor() }
const labelLook = (page) => page.evaluate(() => { const s = getComputedStyle(document.querySelector('.ui-grid-coordinate')); return { size: parseFloat(s.fontSize), color: s.color, weight: s.fontWeight } })
const cornerName = (page) => page.evaluate(() => document.querySelector('.ui-grid-corner-name')?.textContent ?? null)
const boardState = (page) => page.evaluate(() => JSON.stringify({ history: engine.getState().historyLength, selection: readEngineState().selection }))
const drag = async (page, from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.up() }
const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i))

describe('spec #693: board coordinates as Adjustable Grid Labels has them', () => {
  it('a new solver turns the labels on from the top bar, picks row 1, column 1, cuts a range, reads letters and the corner name, and keeps it all through a reload', async () => {
    const link = await boardLinkOf(browser(), { columns: 9, rows: 9 })
    const { context, page } = await openSolvePage(browser(), link, { served: true, look: 'new' })

    // The labels button toggles the labels, pressed while they are on; the quiet look by default.
    assert.equal(await pressed(page), 'false')
    await button(page).click()
    await settleTo(() => pressed(page), 'true', 'the button shows pressed')
    await settleTo(() => texts(page, 'column'), numbers(1, 9), 'top labels 1 to 9')
    assert.deepEqual(await texts(page, 'column', 'end'), [], 'two sides by default')
    const look = await labelLook(page)
    assert.ok(Math.abs(look.size - 11.4) < 0.05, `60% of 19px, got ${look.size}`)
    assert.equal(look.color, 'rgb(138, 138, 138)')
    assert.equal(look.weight, '400')

    // The menu's 4 sides chip.
    await openMenu(page)
    await page.getByRole('button', { name: '4 sides', exact: true }).click()
    await settleTo(() => texts(page, 'column', 'end'), numbers(1, 9), 'bottom labels after 4 sides')
    await page.keyboard.press('Escape')

    // Pick: r3c3 becomes row 1, column 1, and the press does nothing else on the board.
    const before = await boardState(page)
    const r3c3 = await cellAt(page, '3', '3')
    const r7c7 = await cellAt(page, '7', '7')
    await openMenu(page)
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    await pressAt(page, r3c3)
    await settleTo(() => texts(page, 'column'), numbers(-1, 7), 'columns count from the pick')
    assert.deepEqual(await texts(page, 'row'), numbers(-1, 7), 'rows count from the pick')
    assert.equal(await boardState(page), before, 'the picking press added no undo step and changed no selection')

    // Letters: the two labels before 1 read A, B.
    await flipSettingsSwitch(page, LETTERS_SWITCH)
    await settleTo(() => texts(page, 'column'), ['A', 'B', ...numbers(1, 7)], 'letters before 1')

    // Pick range: only r3c3 to r7c7 keep labels; letters are decided over the whole grid.
    await openMenu(page)
    await page.getByRole('button', { name: 'Pick range', exact: true }).click()
    await pressAt(page, r3c3)
    await pressAt(page, r7c7)
    await settleTo(() => texts(page, 'column'), numbers(1, 5), 'columns outside the range are unlabelled')
    assert.deepEqual(await texts(page, 'row'), numbers(1, 5), 'rows outside the range are unlabelled')

    // Corner name: three cells in the picked row, counted from the pick, at a readable size.
    await flipSettingsSwitch(page, CORNER_SWITCH)
    await useTool(page, { mode: 'number', submode: '1' })
    await drag(page, await cellAt(page, '1', '1'), await cellAt(page, '3', '1'))
    await settleTo(() => cornerName(page), 'r1c123', 'the corner names the selection from the pick')
    const nameSize = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-grid-corner-name')).fontSize))
    assert.ok(nameSize >= 10, `the corner name is at least 10px, got ${nameSize}`)

    // A reload keeps the pick, the range and every setting.
    await page.reload()
    await page.waitForFunction(() => typeof pu !== 'undefined' && document.querySelectorAll('.ui-grid-coordinate').length > 0)
    await settleTo(() => texts(page, 'column'), numbers(1, 5), 'the range and pick after a reload')
    assert.deepEqual(await texts(page, 'column', 'end'), numbers(1, 5), '4 sides after a reload')
    await context.close()
  })

  it('a browser that had the labels on before keeps today\'s look, once', async () => {
    const link = await boardLinkOf(browser(), { columns: 9, rows: 9 })
    const { context, page } = await openSolvePage(browser(), link, { served: true, look: 'new', storage: { 'chinstrap-solve-grid-numbers-v1': '1' } })
    await settleTo(() => texts(page, 'column', 'end'), numbers(1, 9), 'four sides, as before')
    const look = await labelLook(page)
    assert.ok(Math.abs(look.size - 19) < 0.05, `19px, got ${look.size}`)
    assert.equal(look.color, 'rgb(17, 24, 39)', 'today\'s ink')
    assert.equal(look.weight, '700', 'bold')
    assert.equal(await page.evaluate(() => localStorage.getItem('chinstrap-solve-coordinates-look-migrated-v1')), '1', 'the step is marked as run')
    await context.close()
  })
})
