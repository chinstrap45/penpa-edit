// The Zoom button of the phone's Setter page (docs/phone-edit.html) on a touch screen. Live, since Node lays out no page: only a browser
// draws the board at a size, scrolls it and sends it fingers.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { afterChange, useBrowser } from './page.mjs'
import { centreOfCell, cellSize, FINGER_PX, inEachLook, key, openSetterOnGrid, pick, pinch, place, tapCell, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const ZOOMED_PX = 60

const onSudoku = () => openSetterOnGrid(browser())
const onSquare = (side) => openSetterOnGrid(browser(), async (newGrid) => {
  await newGrid.getByRole('group', { name: 'Shape', exact: true }).getByRole('button', { name: 'Square', exact: true }).tap()
  await newGrid.getByRole('group', { name: 'Size', exact: true }).getByRole('button', { name: String(side), exact: true }).tap()
})

const zoom = (page) => page.locator('.ph-bar [data-place="zoom"]')
const reads = (page, name) => settleTo(async () => (await zoom(page).textContent()).trim(), name)

async function pressZoom (page, then) {
  await zoom(page).tap()
  await reads(page, then)
  await afterChange(page)
}

const scroll = (page) => page.locator('.ph-board').evaluate((node) => [node.scrollLeft, node.scrollTop])
const view = async (page) => ({ cell: await cellSize(page), scroll: await scroll(page) })

// How far a cell's middle stands from the board's, in px each way.
async function offCentre (page, row, column) {
  const at = await centreOfCell(page, row, column)
  const box = await page.locator('.ph-board').boundingBox()
  return [at.x - box.x - box.width / 2, at.y - box.y - box.height / 2].map(Math.abs)
}

// The numbers on the Problem.
const digits = async (page) => Object.values((await page.evaluate(readEngineState)).pu_q.number ?? {}).map(([text]) => text)

describe('the Zoom button of the phone Setter page', () => {
  it('brings the cell touched last into view at 60 px, and a second press shows the whole board', async () => {
    const page = await onSquare(15)
    const fitted = await view(page)
    assert.ok(fitted.cell < ZOOMED_PX, `a 15x15 fits at ${fitted.cell} px`)
    await tapCell(page, 9, 9)

    await pressZoom(page, 'Whole')
    assert.equal(await cellSize(page), ZOOMED_PX)
    const off = await offCentre(page, 9, 9)
    assert.ok(Math.max(...off) <= 3, `the cell stands ${off} px off the middle`)

    await pressZoom(page, 'Zoom')
    assert.deepEqual(await view(page), fitted)
  })

  it('goes no further than the board\'s edge for a cell beside it', async () => {
    const page = await onSquare(15)
    await tapCell(page, 0, 14)
    await pressZoom(page, 'Whole')
    const [left, top] = await scroll(page)
    assert.equal(top, 0)
    assert.equal(left, await page.locator('.ph-board').evaluate((node) => node.scrollWidth - node.clientWidth))
    assert.ok(left > 0)
  })

  it('stays as it was left through a mark, a change of tool, Undo, Redo and the layer switch', async () => {
    const page = await onSudoku()
    await pick(page, 'Number')
    await tapCell(page, 5, 5)
    await pressZoom(page, 'Whole')
    const zoomed = await view(page)
    const layer = (name) => page.getByRole('group', { name: 'Draw on' }).getByRole('button', { name, exact: true })
    const steps = {
      'a mark placed': async () => { await tapCell(page, 4, 4); await key(page, '5').tap() },
      'a change of tool': () => pick(page, 'Shade'),
      'a shaded cell': () => tapCell(page, 5, 4),
      Undo: () => place(page, 'Undo').tap(),
      Redo: () => place(page, 'Redo').tap(),
      'the Solution': () => layer('Solution').tap(),
      'the Problem': () => layer('Problem').tap()
    }
    for (const [name, step] of Object.entries(steps)) {
      await step()
      await afterChange(page)
      assert.deepEqual(await view(page), zoomed, name)
      assert.equal((await zoom(page).textContent()).trim(), 'Whole', name)
    }
  })

  it('places a mark where it is touched while zoomed', async () => {
    const page = await onSudoku()
    await pick(page, 'Number')
    await tapCell(page, 6, 6)
    await pressZoom(page, 'Whole')
    await tapCell(page, 7, 5)
    await key(page, '8').tap()
    await afterChange(page)
    assert.deepEqual(await digits(page), ['8'])
    await pressZoom(page, 'Zoom')
    // The same cell, read on the whole board: a second digit typed into it joins the first.
    await tapCell(page, 7, 5)
    await key(page, '2').tap()
    await afterChange(page)
    assert.deepEqual(await digits(page), ['82'])
  })

  it('reads Whole after a pinch in, and Zoom after a pinch back out', async () => {
    const page = await onSudoku()
    const touch = await touchOf(page)
    await pinch(touch, await centreOfCell(page, 4, 4), { times: 2 })
    await reads(page, 'Whole')
    await pinch(touch, await centreOfCell(page, 4, 4), { spread: 100, times: 0.1 })
    await reads(page, 'Zoom')
  })

  it('is dimmed where cells are already that large, and on the Tools page', async () => {
    const small = await onSquare(5)
    assert.ok(await cellSize(small) >= ZOOMED_PX)
    await settleTo(() => zoom(small).isDisabled(), true)

    const page = await onSudoku()
    await settleTo(() => zoom(page).isDisabled(), false)
    await place(page, 'Tools').tap()
    await settleTo(() => zoom(page).isDisabled(), true)
    await place(page, 'Board').tap()
    await settleTo(() => zoom(page).isDisabled(), false)
  })

  it('stands in the bar wide enough for a finger, and no Fit stands over the board', async () => {
    const page = await onSudoku()
    await inEachLook(page, async (where) => {
      const { width, height } = await zoom(page).boundingBox()
      assert.ok(width >= FINGER_PX && height >= FINGER_PX, `${where}: ${width}x${height}`)
    })
    await pressZoom(page, 'Whole')
    assert.equal(await page.getByRole('button', { name: 'Fit' }).count(), 0)
  })
})
