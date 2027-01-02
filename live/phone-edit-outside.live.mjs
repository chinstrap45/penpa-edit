// Clues outside the grid on the phone's Setter page (docs/phone-edit.html). Live, since Node lays out no page: only a browser sends a
// finger to a place beside the grid, draws the panel in the keys' place and keeps the history the Bar steps through.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterChange, openPhonePage, PENPA_ORIGIN, useBrowser } from './page.mjs'
import { assertReads, FINGER_PX, inEachLook, openPhone, LEAST_KEY_PX, pick, place, sheet } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine, pu */

const browser = useBrowser()

const newGrid = (page) => sheet(page, 'New grid')

async function onGrid (shape = 'Sudoku') {
  const { page } = await openPhonePage(browser(), '', { url: `${PENPA_ORIGIN}/phone-edit.html` })
  if (shape === 'Hexagon') {
    await newGrid(page).getByRole('group', { name: 'Shape', exact: true }).getByRole('button', { name: shape }).tap()
  }
  await Promise.all([page.waitForEvent('load'), newGrid(page).getByRole('button', { name: 'Make grid' }).tap()])
  await page.evaluate(() => window.phoneReady)
  await afterChange(page)
  return page
}

const panel = (page) => page.getByRole('group', { name: 'Outside clues', exact: true })
const inPanel = (page, name) => panel(page).getByRole('button', { name, exact: true })
const press = async (page, locator) => {
  await locator.tap()
  await afterChange(page)
}
const openOutside = (page) => press(page, place(page, 'Outside'))
const why = (page) => panel(page).getByRole('status').innerText()
const room = (page) => page.evaluate(() => engine.getRoom())

// A place by row and column of the grid, which may be -1 or the size: outside it.
const at = (page, row, column) => page.evaluate(([r, c]) => {
  const { rows, columns } = engine.getGridAxes()
  const step = columns[1] - columns[0]
  const along = (list, i) => i < 0 ? list[0] + i * step : i >= list.length ? list.at(-1) + (i - list.length + 1) * step : list[i]
  return { x: along(columns, c), y: along(rows, r) }
}, [row, column])
const tapAt = async (page, row, column) => {
  const { x, y } = await at(page, row, column)
  await page.touchscreen.tap(x, y)
  await afterChange(page)
}
// The clue a finger on that place would pick, as the Bridge reads it.
const clueAt = async (page, row, column) => page.evaluate((where) => engine.getOutsideClue(engine.outsidePlaceAt(where)), await at(page, row, column))
const clue = (text, direction = null) => ({ text, direction })
const undo = (page) => press(page, place(page, 'Undo'))
const redo = (page) => press(page, place(page, 'Redo'))

describe('clues outside the grid', () => {
  it('makes room on a 9x9 with none, and the givens stay in their cells', async () => {
    const page = await onGrid()
    assert.deepEqual(await room(page), { top: 0, bottom: 0, left: 0, right: 0 })
    await pick(page, 'Number')
    await tapAt(page, 0, 0)
    await press(page, page.getByRole('group', { name: 'Keypad' }).getByRole('button', { name: '7', exact: true }))
    const givenAt = async () => page.evaluate((where) => pu.pu_q.number[engine.cellAt(where).cell]?.[0], await at(page, 0, 0))
    assert.equal(await givenAt(), '7')
    await openOutside(page)
    assert.deepEqual(await panel(page).getByRole('button').allInnerTexts(), ['Top', 'Left', 'Right', 'Bottom', 'Done', 'Top and left', 'All round'])
    await press(page, inPanel(page, 'Top and left'))
    assert.deepEqual(await room(page), { top: 1, bottom: 0, left: 1, right: 0 })
    assert.equal(await givenAt(), '7')
    assert.equal(await page.evaluate(() => Object.keys(pu.pu_q.number).length), 1)
    // No step of Undo: the given is the next one back.
    await undo(page)
    assert.deepEqual([await givenAt(), await room(page)], [undefined, { top: 1, bottom: 0, left: 1, right: 0 }])
  })

  it('places, changes and erases a two-digit clue with an arrow, each as one step of Undo', async () => {
    const page = await onGrid()
    await openOutside(page)
    await press(page, inPanel(page, 'All round'))
    await tapAt(page, -1, 2)
    await press(page, inPanel(page, '1'))
    await press(page, inPanel(page, '2'))
    await press(page, inPanel(page, 'Arrow down-right'))
    assert.deepEqual(await clueAt(page, -1, 2), clue('12', 'down-right'))
    assert.equal(await inPanel(page, 'Arrow down-right').getAttribute('aria-pressed'), 'true')
    await undo(page)
    assert.deepEqual(await clueAt(page, -1, 2), clue(''))
    await redo(page)
    assert.deepEqual(await clueAt(page, -1, 2), clue('12', 'down-right'))
    // The nearest place outside, from a cell of the grid's left column.
    await tapAt(page, 4, 0)
    await press(page, inPanel(page, '5'))
    assert.deepEqual(await clueAt(page, 4, -1), clue('5'))

    // A new pick: the first digit replaces what is there.
    await tapAt(page, -1, 2)
    await press(page, inPanel(page, '7'))
    await press(page, inPanel(page, 'Arrow down-right'))
    assert.deepEqual(await clueAt(page, -1, 2), clue('7'))
    await undo(page)
    assert.deepEqual(await clueAt(page, -1, 2), clue('12', 'down-right'))
    await redo(page)
    assert.deepEqual(await clueAt(page, -1, 2), clue('7'))

    await press(page, inPanel(page, 'Erase clue'))
    assert.deepEqual(await clueAt(page, -1, 2), clue(''))
    await undo(page)
    assert.deepEqual(await clueAt(page, -1, 2), clue('7'))
    assert.deepEqual(await clueAt(page, 4, -1), clue('5'))

    // On a one-digit clue too, which a second digit of one pick would join.
    await tapAt(page, 4, -1)
    await press(page, inPanel(page, '6'))
    assert.deepEqual(await clueAt(page, 4, -1), clue('6'))
  })

  it('keeps a side that holds a clue, and says why', async () => {
    const page = await onGrid()
    await openOutside(page)
    await press(page, inPanel(page, 'Top and left'))
    await tapAt(page, -1, 3)
    await press(page, inPanel(page, '4'))
    await press(page, inPanel(page, 'Room at the top'))
    assert.equal(await why(page), 'The top row holds a given.')
    assert.equal((await room(page)).top, 1)
    await press(page, inPanel(page, 'Room at the left'))
    assert.deepEqual(await room(page), { top: 1, bottom: 0, left: 0, right: 0 })
    assert.equal(await inPanel(page, 'Room at the left').getAttribute('aria-pressed'), 'false')
    assert.deepEqual(await clueAt(page, -1, 3), clue('4'))
  })

  it('gives a solve link that opens on the Phone page with the clues there', async () => {
    const page = await onGrid()
    await openOutside(page)
    await press(page, inPanel(page, 'Top and left'))
    await tapAt(page, -1, 0)
    await press(page, inPanel(page, '3'))
    await press(page, inPanel(page, 'Arrow down'))
    const { solve } = await page.evaluate(() => engine.getLinks())
    const solver = await openPhone(browser(), new URL(solve).hash)
    // The solver draws on a layer of its own, so the given is read off the puzzle's.
    const given = await solver.evaluate((where) => pu.pu_q.number[engine.outsidePlaceAt(where)], await at(solver, -1, 0))
    assert.deepEqual(given, ['3_3', 1, '2'])
  })

  it('says a hexagon grid cannot have room', async () => {
    const page = await onGrid('Hexagon')
    await openOutside(page)
    assert.equal(await why(page), 'This grid cannot have room outside. Only a grid of square cells can change size.')
    assert.deepEqual(await panel(page).getByRole('button').allInnerTexts(), ['Done'])
    await press(page, inPanel(page, 'Done'))
    assert.equal(await panel(page).count(), 0)
  })

  it('has keys a finger hits, and room for the panel, at both heights and themes', async () => {
    const page = await onGrid()
    // The widest the row over the board gets: the Solution's tick, and a tool with On edges.
    await press(page, place(page, 'Solution'))
    await pick(page, 'Number')
    await openOutside(page)
    await press(page, inPanel(page, 'Top and left'))
    await tapAt(page, -1, 2)
    assert.equal(await place(page, 'On edges').isVisible(), true)
    await inEachLook(page, async (where) => {
      const found = await page.evaluate(() => {
        const box = (node) => node.getBoundingClientRect()
        const object = document.querySelector('.ph-object')
        return {
          keys: [...document.querySelectorAll('.ph-object-sums button, .ph-outside-arrows button')].map((node) => [box(node).width, box(node).height]),
          others: [...document.querySelectorAll('.ph-object-acts button, .ph-outside-sides button, .ph-outside-open')].map((node) => [box(node).width, box(node).height]),
          over: Math.max(...[...object.querySelectorAll('button, p')].map((node) => box(node).bottom)) - box(document.querySelector('.ph-bar')).top,
          // The row over the board widens the whole page, panel and all, where it does not fit.
          across: Math.max(...[...document.querySelectorAll('.ph-layers button, .ph-object button')].map((node) => box(node).right)) - innerWidth,
          boardUnder: box(document.querySelector('.ph-board')).bottom - box(object).top
        }
      })
      assert.equal(found.keys.length, 19, where)
      assert.deepEqual(found.keys.filter((size) => Math.min(...size) < LEAST_KEY_PX), [], where)
      assert.deepEqual(found.others.filter((size) => Math.min(...size) < FINGER_PX), [], where)
      assert.ok(found.over <= 0, `${where}: ${found.over} px over the bar`)
      assert.ok(found.across <= 0, `${where}: a button ends ${found.across} px off the screen`)
      assert.ok(found.boardUnder <= 0.5, `${where}: the panel covers ${found.boardUnder} px of the board`)
    }, async (current, height) => settleTo(() => current.evaluate(() => document.querySelector('.ph-bar').getBoundingClientRect().bottom), height))
    await assertReads(page, panel(page).locator('button:not([disabled])'))
  })
})
