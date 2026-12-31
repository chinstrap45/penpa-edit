import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { openPenpa, useBrowser, waitForDesk, withPage, DESK_SIZE, chooseSetterItem } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

const browser = useBrowser()

// Cells are placed from the board's middle in cell widths: the board's place in its window and its zoom are not the puzzle's.
function orientationInPage () {
  const cells = pu.centerlist
  const corners = [cells[0], cells[pu.nx - 1], cells[cells.length - pu.nx], cells[cells.length - 1]]
  const cell = Math.hypot(pu.point[cells[1]].x - pu.point[cells[0]].x, pu.point[cells[1]].y - pu.point[cells[0]].y)
  const middle = { x: (pu.point[cells[0]].x + pu.point[cells[cells.length - 1]].x) / 2, y: (pu.point[cells[0]].y + pu.point[cells[cells.length - 1]].y) / 2 }
  const round = (n) => Math.round(n * 100) / 100
  return {
    theta: pu.theta,
    reflect: [...pu.reflect],
    cells: corners.map((id) => [round((pu.point[id].x - middle.x) / cell), round((pu.point[id].y - middle.y) / cell)]),
    givens: JSON.stringify(pu.pu_q.number)
  }
}

// The engine calls each turn and flip makes; a turn also fits the board to the window.
function engineTransformInPage (methods) {
  for (const method of methods) {
    pu[method]()
    if (method === 'rotate_left' || method === 'rotate_right') pu.rotate_size()
  }
}

const SIZE = { columns: 6, rows: 4 }
const dialog = (page) => page.locator('wa-dialog.ui-transform')
const press = (page, name) => dialog(page).getByRole('button', { name, exact: true }).click()

const METHODS = {
  'Rotate left': 'rotate_left',
  'Rotate right': 'rotate_right',
  'Flip left and right': 'rotate_LR',
  'Flip top and bottom': 'rotate_UD'
}

describe('the Setter page\'s Transform dialog', () => {
  let opened
  let page
  let link
  beforeEach(async () => {
    link = await editLinkOfNewBoard(browser(), { ...SIZE, given: '7' })
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    await chooseSetterItem(page, 'Transform')
  })
  afterEach(async () => { await opened?.context.close() })

  const SEQUENCES = {
    'rotate left': ['Rotate left'],
    'rotate right': ['Rotate right'],
    'flip left and right': ['Flip left and right'],
    'flip top and bottom': ['Flip top and bottom'],
    'rotate right twice': ['Rotate right', 'Rotate right'],
    'flip, then rotate left': ['Flip left and right', 'Rotate left'],
    'both flips, then rotate right': ['Flip left and right', 'Flip top and bottom', 'Rotate right']
  }
  for (const [name, names] of Object.entries(SEQUENCES)) {
    it(`gives the puzzle the engine's own calls give: ${name}`, async () => {
      const expected = await withPage(browser(), link, async (penpa) => {
        await penpa.evaluate(engineTransformInPage, names.map((control) => METHODS[control]))
        return penpa.evaluate(orientationInPage)
      })
      for (const control of names) {
        await press(page, control)
      }
      assert.deepEqual(await page.evaluate(orientationInPage), expected)
    })
  }

  it('turns the puzzle back with Undo, one step at a time', async () => {
    const start = await page.evaluate(orientationInPage)
    const steps = ['Rotate right', 'Flip left and right', 'Rotate left', 'Flip top and bottom']
    const seen = [start]
    for (const control of steps) {
      await press(page, control)
      seen.push(await page.evaluate(orientationInPage))
    }
    for (let at = steps.length - 1; at >= 0; at--) {
      await press(page, 'Undo')
      assert.deepEqual(await page.evaluate(orientationInPage), seen[at], `after undoing ${steps[at]}`)
    }
  })

  async function reloaded () {
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.reload()
    await waitForDesk(page)
    return page.evaluate(orientationInPage)
  }
  for (const control of ['Rotate left', 'Flip left and right']) {
    it(`keeps the puzzle in Saved puzzles, so a reload shows it as left: ${control}`, async () => {
      await settleTo(() => page.evaluate(() => engine.savedPuzzles.list().length), 1)
      await press(page, control)
      const left = await page.evaluate(orientationInPage)
      assert.deepEqual(await reloaded(), left)
    })
  }

  it('keeps the puzzle in Saved puzzles after Undo too', async () => {
    await settleTo(() => page.evaluate(() => engine.savedPuzzles.list().length), 1)
    await press(page, 'Rotate left')
    const turned = await page.evaluate(orientationInPage)
    await press(page, 'Flip top and bottom')
    await press(page, 'Undo')
    assert.deepEqual(await reloaded(), turned)
  })

  it('groups the turns and flips with Undo apart from the board\'s place, and offers no Fit', async () => {
    const groups = await dialog(page).locator('[role="group"]').evaluateAll((all) => all.map((group) => ({
      name: document.getElementById(group.getAttribute('aria-labelledby')).textContent,
      buttons: [...group.querySelectorAll('wa-button')].map((button) => button.textContent)
    })))
    assert.deepEqual(groups, [
      { name: 'Turn and flip the grid', buttons: ['Rotate left', 'Rotate right', 'Flip left and right', 'Flip top and bottom', 'Undo'] },
      { name: 'Place on the page', buttons: ['Move board to the middle', 'Reset the board\'s place and size'] }
    ])
  })

  const PLACING = ['Move board to the middle', 'Reset the board\'s place and size']
  const offPlacing = () => dialog(page).locator('wa-button').evaluateAll((all, names) =>
    names.map((name) => all.find((node) => node.textContent === name).disabled), PLACING)

  it('turns both placing buttons off on a board that is already in place', async () => {
    assert.deepEqual(await offPlacing(), [true, true])
  })

  for (const name of PLACING) {
    it(`turns ${name} on once the board is off its place, and off again after the press`, async () => {
      const start = await page.evaluate(() => [pu.point[pu.center_n0].x, pu.point[pu.center_n0].y])
      await page.evaluate(() => { pu.point_move(40, 30, 0); pu.redraw() })
      await page.keyboard.press('Escape')
      await dialog(page).getByRole('dialog').waitFor({ state: 'hidden' })
      await chooseSetterItem(page, 'Transform')
      assert.deepEqual(await offPlacing(), [false, false])
      await press(page, name)
      assert.deepEqual(await offPlacing(), [true, true])
      const end = await page.evaluate(() => [pu.point[pu.center_n0].x, pu.point[pu.center_n0].y])
      assert.deepEqual(end.map(Math.round), start.map(Math.round))
    })
  }

  it('turns Reset on for a board of another size, and asking leaves the engine\'s own fields', async () => {
    const fields = () => page.evaluate(() => [pu.center_n, pu.width, pu.height])
    const before = await fields()
    assert.equal(await page.evaluate(() => engine.canTransform('reset')), false)
    assert.equal(await page.evaluate(() => engine.canTransform('center')), false)
    assert.deepEqual(await fields(), before)
    // Another width, the board still in the middle of its canvas.
    assert.equal(await page.evaluate(() => {
      pu.width_c += 2
      pu.canvasxy_update()
      pu.point_move(pu.canvasx * 0.5 - pu.point[pu.center_n].x + 0.5, 0, 0)
      return engine.canTransform('reset')
    }), true)
  })

  it('says there is nothing to undo, and leaves the puzzle, when nothing was turned', async () => {
    const start = await page.evaluate(orientationInPage)
    await press(page, 'Undo')
    assert.deepEqual(await page.evaluate(orientationInPage), start)
    assert.match(await dialog(page).getByRole('status').textContent(), /nothing to undo/i)
  })
})
