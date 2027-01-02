// Changing and deleting a cage, arrow or thermometer on the phone's Setter page (docs/phone-edit.html). Live, since Node lays out no
// page: only a browser sends a finger, draws the panel and what is marked over the board, and keeps the history the Bar steps through.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterChange, openPhonePage, PENPA_ORIGIN, useBrowser } from './page.mjs'
import { assertReads, FINGER_PX, inEachLook, key, LEAST_KEY_PX, mode, pick, place, pressBack, sheet, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine, pu */

const browser = useBrowser()

const newGrid = (page) => sheet(page, 'New grid')
const chip = (page, group, name) => newGrid(page).getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true })

// The page on a 9x9 Sudoku, or a Hexagon of side 4, and how to touch it. `isRoom`: with room for clues outside, which is off the grid.
async function onGrid (shape = 'Sudoku', { isRoom = false } = {}) {
  const { page } = await openPhonePage(browser(), '', { url: `${PENPA_ORIGIN}/phone-edit.html` })
  if (shape === 'Hexagon') {
    await chip(page, 'Shape', 'Hexagon').tap()
    await chip(page, 'Size', '4').tap()
  }
  if (isRoom) {
    await chip(page, 'Room for clues outside', 'Top, left').tap()
  }
  await Promise.all([page.waitForEvent('load'), newGrid(page).getByRole('button', { name: 'Make grid' }).tap()])
  await page.evaluate(() => window.phoneReady)
  await afterChange(page)
  return { page, touch: await touchOf(page), at: shape === 'Hexagon' ? hexAt(page) : squareAt(page) }
}

// The middle of a cell, by row and column from the middle of the board.
const squareAt = (page) => (row, column) => page.evaluate(([r, c]) => {
  const { rows, columns } = engine.getGridAxes()
  return { x: columns[c + 4], y: rows[r + 4] }
}, [row, column])
const hexAt = (page) => (row, column) => page.evaluate(([r, c]) => {
  const { left, top } = engine.getCanvasBox()
  const cells = pu.centerlist.map((id) => pu.point[id])
  const heights = [...new Set(cells.map(({ y }) => Math.round(y)))].sort((a, b) => a - b)
  const y = heights[(heights.length - 1) / 2 + r]
  const across = cells.filter((point) => Math.round(point.y) === y).map(({ x }) => x).sort((a, b) => a - b)
  return { x: left + across[Math.floor((across.length - 1) / 2) + c], y: top + y }
}, [row, column])

async function tap (page, where) {
  await page.touchscreen.tap(where.x, where.y)
  await afterChange(page)
}

async function drag (page, touch, ...places) {
  await touch('touchStart', places[0])
  for (const [i, to] of places.slice(1).entries()) {
    for (let step = 1; step <= 4; step++) {
      const from = places[i]
      await touch('touchMove', { x: from.x + (to.x - from.x) * step / 4, y: from.y + (to.y - from.y) * step / 4 })
    }
  }
  await touch('touchEnd')
  await afterChange(page)
}

// What the cell at a place holds, each object's cells as a sorted list, so a test names them by their places.
const objectsAt = (page, where) => page.evaluate((at) => {
  const { cell } = engine.cellAt(at)
  return engine.listObjects(cell).map(({ kind, cells, sum }) => ({ kind, cells, ...(sum === undefined ? {} : { sum }) }))
}, where)
const cellIds = (page, places) => page.evaluate((list) => list.map((at) => engine.cellAt(at).cell), places)
const cageAt = async (page, where) => (await objectsAt(page, where)).find(({ kind }) => kind === 'cage')
const assertCage = async (page, places, sum, message) => {
  const ids = await cellIds(page, places)
  const cage = await cageAt(page, places[0])
  assert.deepEqual({ cells: [...cage?.cells ?? []].sort(), sum: cage?.sum }, { cells: [...ids].sort(), sum }, message)
}
const assertPath = async (page, kind, places, message) => {
  const found = (await objectsAt(page, places[0])).find((object) => object.kind === kind)
  assert.deepEqual(found?.cells, await cellIds(page, places), message)
}

const panel = (page, name) => page.getByRole('group', { name: `Change ${name}`, exact: true })
const inPanel = (page, name, button) => panel(page, name).getByRole('button', { name: button, exact: true })
const why = (page) => page.getByRole('status').filter({ hasText: /\.$/ }).innerText()
// The Tools page has an Edit of its own, hidden or not.
const editPlace = (page) => page.getByRole('navigation', { name: 'Actions' }).getByRole('button', { name: 'Edit' })
const editKind = (page) => editPlace(page).getAttribute('data-kind')
const press = async (page, locator) => {
  await locator.tap()
  await afterChange(page)
}
const toolNow = (page) => page.evaluate(() => engine.getTool().mode)

// A cage over the first two cells of the middle row, drawn with the Cage tool, and its panel opened by a tap.
async function withCage (grid) {
  const { page, touch, at } = grid
  await pick(page, 'Cage')
  const [a, b] = [await at(0, 0), await at(0, 1)]
  await drag(page, touch, a, b)
  await tap(page, a)
  await panel(page, 'cage').waitFor()
  return [a, b]
}

// An arrow or thermometer drawn across the middle row with its own tool.
async function withPath ({ page, touch, at }, tool) {
  await pick(page, tool)
  const cells = [await at(0, -1), await at(0, 0), await at(0, 1)]
  await drag(page, touch, cells[0], cells[2])
  return cells
}

describe('a cage on the phone Setter page', () => {
  for (const shape of ['Sudoku', 'Hexagon']) {
    it(`takes a sum, grows by a drag and shrinks by a tap and a drag, the sum kept, on a ${shape}`, async () => {
      const grid = await onGrid(shape)
      const { page, touch, at } = grid
      const [a, b] = await withCage(grid)
      const sum = shape === 'Hexagon' ? null : '12'
      if (sum === null) {
        await panel(page, 'cage').getByText('A cage on this grid has no sum.').waitFor()
        assert.equal(await inPanel(page, 'cage', '1').count(), 0)
      } else {
        for (const digit of sum) {
          await press(page, inPanel(page, 'cage', digit))
        }
      }
      await assertCage(page, [a, b], sum, 'the sum')
      const [c, d] = [await at(0, 2), await at(0, -1)]
      await press(page, inPanel(page, 'cage', 'Change cells'))
      await drag(page, touch, b, c)
      await assertCage(page, [a, b, c], sum, 'grown by a drag')
      await tap(page, a)
      await assertCage(page, [b, c], sum, 'shrunk by a tap, the sum moved to the new first cell')
      await drag(page, touch, b, d)
      await assertCage(page, [a, b, c, d].slice(0, 4), sum, 'grown back over the cell taken out')
      await drag(page, touch, b, c)
      await assertCage(page, [d, a], sum, 'shrunk by a drag')
    })
  }

  it('shows what a drag will make of it before the lift, changing nothing yet', async () => {
    const grid = await onGrid()
    const { page, touch, at } = grid
    const [a, b] = await withCage(grid)
    await press(page, inPanel(page, 'cage', 'Change cells'))
    const marked = () => page.locator('.ph-held-cell').count()
    assert.equal(await marked(), 2)
    const c = await at(0, 2)
    await touch('touchStart', b)
    await touch('touchMove', c)
    await settleTo(marked, 3)
    await assertCage(page, [a, b], '', 'before the lift')
    await touch('touchEnd')
  })

  it('refuses every cell taken away, a shared cell, two pieces and a cell off the grid, and says why', async () => {
    const grid = await onGrid('Sudoku', { isRoom: true })
    const { page, touch, at } = grid
    await pick(page, 'Cage')
    const [e, f] = [await at(2, 0), await at(2, 1)]
    await drag(page, touch, e, f)
    const [a, b] = await withCage(grid)
    await press(page, inPanel(page, 'cage', 'Change cells'))
    const held = await objectsAt(page, a)

    await drag(page, touch, a, b)
    assert.equal(await why(page), 'A cage needs a cell. Press Delete to remove it.')
    await tap(page, e)
    assert.equal(await why(page), 'Two cages cannot share a cell.')
    await tap(page, await at(-2, 0))
    assert.equal(await why(page), 'A cage is one piece.')
    const corner = await at(0, -4)
    const pitch = (await at(0, 1)).x - (await at(0, 0)).x
    await drag(page, touch, a, corner, { x: corner.x - 0.9 * pitch, y: corner.y })
    assert.equal(await why(page), 'A cage stays inside the grid.')
    assert.deepEqual(await objectsAt(page, a), held)
    await assertCage(page, [e, f], '', 'the other cage')
  })

  it('is deleted, and its sum with it, with a number tool still in use', async () => {
    const grid = await onGrid()
    const { page } = grid
    const [a] = await withCage(grid)
    await press(page, inPanel(page, 'cage', '7'))
    await press(page, inPanel(page, 'cage', 'Done'))
    await pick(page, 'Number')
    await tap(page, a)
    assert.equal(await panel(page, 'cage').count(), 0, 'a number tool taps for itself')
    await press(page, editPlace(page))
    await press(page, inPanel(page, 'cage', 'Delete cage'))
    assert.deepEqual(await objectsAt(page, a), [])
    assert.equal(await toolNow(page), 'number')
    assert.equal(await panel(page, 'cage').count(), 0)
    assert.equal(await editPlace(page).isEnabled(), false)
    assert.deepEqual(await page.evaluate(() => [pu.pu_q.cage, pu.pu_q.numberS]), [{}, {}])

    await press(page, place(page, 'Undo'))
    await assertCage(page, [a, await grid.at(0, 1)], '7', 'one Undo brings it back whole')
    await press(page, place(page, 'Redo'))
    assert.deepEqual(await objectsAt(page, a), [])
  })

  it('takes one Undo for each change, and Redo brings it back', async () => {
    const grid = await onGrid()
    const { page, touch, at } = grid
    const [a, b] = await withCage(grid)
    const c = await at(0, 2)
    await press(page, inPanel(page, 'cage', '9'))
    await press(page, inPanel(page, 'cage', 'Change cells'))
    await drag(page, touch, b, c)
    await tap(page, a)
    await assertCage(page, [b, c], '9', 'after both changes')
    await press(page, place(page, 'Undo'))
    await assertCage(page, [a, b, c], '9', 'the shrink undone')
    await press(page, place(page, 'Undo'))
    await assertCage(page, [a, b], '9', 'the growth undone')
    await press(page, place(page, 'Undo'))
    await assertCage(page, [a, b], '', 'the sum undone')
    for (let i = 0; i < 3; i++) {
      await press(page, place(page, 'Redo'))
    }
    await assertCage(page, [b, c], '9', 'all three again')
  })
})

describe('an arrow or a thermometer on the phone Setter page', () => {
  for (const shape of ['Sudoku', 'Hexagon']) {
    for (const [tool, kind, name] of [['Circle arrow', 'arrows', 'arrow'], ['Thermo', 'thermo', 'thermo']]) {
      it(`has either end of the ${name} dragged, one Undo a drag, on a ${shape}`, async () => {
        const grid = await onGrid(shape)
        const { page, touch, at } = grid
        const [a, b, c] = await withPath(grid, tool)
        await assertPath(page, kind, [a, b, c], 'drawn')
        await tap(page, b)
        await panel(page, name).waitFor()
        await drag(page, touch, c, b)
        await assertPath(page, kind, [a, b], 'the last end taken back')
        await drag(page, touch, a, await at(0, -2))
        await assertPath(page, kind, [await at(0, -2), a, b], 'the first end taken on')
        await press(page, place(page, 'Undo'))
        await assertPath(page, kind, [a, b], 'one Undo')
        await press(page, place(page, 'Redo'))
        await assertPath(page, kind, [await at(0, -2), a, b], 'Redo')
      })
    }
  }

  for (const [tool, kind, name] of [['Circle arrow', 'arrows', 'arrow'], ['Thermo', 'thermo', 'thermo']]) {
    it(`is deleted, the ${name}, by the Bar's Edit with a number tool still in use`, async () => {
      const grid = await onGrid()
      const { page } = grid
      const [a, b, c] = await withPath(grid, tool)
      await pick(page, 'Number')
      await tap(page, b)
      assert.equal(await editKind(page), kind)
      await press(page, editPlace(page))
      await press(page, inPanel(page, name, `Delete ${name}`))
      assert.deepEqual(await objectsAt(page, b), [])
      assert.equal(await toolNow(page), 'number')
      assert.equal(await mode(page, 'Number').getAttribute('aria-pressed'), 'true')
      await press(page, place(page, 'Undo'))
      await assertPath(page, kind, [a, b, c], 'one Undo')
      await press(page, place(page, 'Redo'))
      assert.deepEqual(await objectsAt(page, b), [])
    })
  }
})

describe('what Edit opens on the phone Setter page', () => {
  it('is dimmed until the cell touched last holds one of the three, and shows its icon', async () => {
    const grid = await onGrid()
    const { page, at } = grid
    assert.equal(await editPlace(page).isEnabled(), false)
    const [a] = await withPath(grid, 'Thermo')
    await pick(page, 'Number')
    await tap(page, await at(3, 3))
    assert.equal(await editPlace(page).isEnabled(), false)
    await tap(page, a)
    assert.equal(await editPlace(page).isEnabled(), true)
    assert.equal(await editKind(page), 'thermo')
    const thermo = await editPlace(page).innerHTML()
    await press(page, key(page, '5'))
    assert.equal(await editPlace(page).isEnabled(), true, 'the digit is placed and Edit stays')
    await pick(page, 'Cage')
    const d = await at(2, 2)
    await tap(page, d)
    await settleTo(() => editKind(page), 'cage')
    assert.notEqual(await editPlace(page).innerHTML(), thermo)
    await press(page, place(page, 'Tools'))
    assert.equal(await editPlace(page).isEnabled(), false)
  })

  it('is what a hold picks too with a tool whose hold does nothing else, and the next one a second tap in one place', async () => {
    const grid = await onGrid()
    const { page, touch } = grid
    const [a, , c] = await withPath(grid, 'Thermo')
    await pick(page, 'Cage')
    await drag(page, touch, a, await grid.at(1, -1))
    await pick(page, 'Shade')
    await touch('touchStart', a)
    await panel(page, 'thermo').waitFor()
    await touch('touchEnd')
    await afterChange(page)
    assert.deepEqual(await page.evaluate(() => pu.pu_q.surface), {}, 'the hold shaded nothing')
    await tap(page, a)
    await panel(page, 'cage').waitFor()
    await tap(page, a)
    await panel(page, 'thermo').waitFor()
    await tap(page, c)
    await panel(page, 'thermo').waitFor()
    await press(page, inPanel(page, 'thermo', 'Done'))

    // With a number tool a hold still picks many cells.
    await pick(page, 'Number')
    await touch('touchStart', a)
    await settleTo(() => page.evaluate(() => engine.isPicking()), true)
    await touch('touchEnd')
    assert.equal(await panel(page, 'thermo').count(), 0)
  })

  it('is closed by Back, and by the Tools page', async () => {
    const grid = await onGrid()
    const { page } = grid
    const [a] = await withCage(grid)
    await pressBack(page)
    await settleTo(() => panel(page, 'cage').count(), 0)
    await tap(page, a)
    await press(page, place(page, 'Tools'))
    assert.equal(await panel(page, 'cage').count(), 0)
  })

  it('has keys and buttons a finger can hit and text that can be read, at both heights in both themes', async () => {
    const grid = await onGrid()
    const { page } = grid
    await withCage(grid)
    await inEachLook(page, async (where) => {
      const sizes = await panel(page, 'cage').getByRole('button').evaluateAll((nodes) => nodes.map((node) => {
        const { width, height, bottom } = node.getBoundingClientRect()
        return { least: Math.min(width, height), bottom, isSum: /^\d$/.test(node.textContent), isCut: node.scrollWidth > node.clientWidth }
      }))
      const bar = (await editPlace(page).boundingBox()).y
      assert.ok(sizes.every(({ least, isSum }) => least >= (isSum ? LEAST_KEY_PX : FINGER_PX)), `${where}: ${JSON.stringify(sizes)}`)
      assert.ok(sizes.every(({ bottom }) => bottom <= bar), `${where}: none is under the bar`)
      assert.deepEqual(sizes.filter(({ isCut }) => isCut), [], `${where}: every name is whole on its button`)
    })
    await assertReads(page, panel(page, 'cage').getByRole('button'))
  })
})
