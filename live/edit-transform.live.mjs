// The Setter page's Transform dialog (#731, spec #723): each rotate and flip gives the puzzle Penpa+'s own control gives, and Undo puts the puzzle back; a turn, a flip and its Undo survive a reload.
// Driven by clicks, and compared with `index.html`, where Penpa+'s own buttons are pressed.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { openPenpa, useBrowser, waitForDesk, withPage, DESK_SIZE, chooseSetterItem } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

const browser = useBrowser()

// What a transform does to the page, read the same way on `index.html` and `edit.html`: the turn and the flips, and where the corner cells and the given's cell
// lie from the board's middle, in cell widths (the board's place in its window and its zoom are not the puzzle's).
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

// Penpa+'s own Transform control, as a person presses it on `index.html`: the button of that id, which main.js acts on at `mousedown`.
function penpaTransformInPage (ids) {
  for (const id of ids) {
    document.getElementById(id).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
  }
}

const SIZE = { columns: 6, rows: 4 }
const dialog = (page) => page.locator('wa-dialog.ui-transform')
const press = (page, name) => dialog(page).getByRole('button', { name, exact: true }).click()

// What a person presses, with the id of Penpa+'s own button for it.
const CONTROLS = {
  'Rotate left': 'rt_left',
  'Rotate right': 'rt_right',
  'Flip left and right': 'rt_LR',
  'Flip top and bottom': 'rt_UD'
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
    it(`gives the puzzle Penpa+'s own control gives: ${name}`, async () => {
      const expected = await withPage(browser(), link, async (penpa) => {
        await penpa.evaluate(penpaTransformInPage, names.map((control) => CONTROLS[control]))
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

  // Reloads once every save begun has finished, so what the reload shows is what was kept, and nothing is waited for by time.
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

  it('says there is nothing to undo, and leaves the puzzle, when nothing was turned', async () => {
    const start = await page.evaluate(orientationInPage)
    await press(page, 'Undo')
    assert.deepEqual(await page.evaluate(orientationInPage), start)
    assert.match(await dialog(page).getByRole('status').textContent(), /nothing to undo/i)
  })
})
