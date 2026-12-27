// The closing check of spec #1062: the five user stories driven on the shipping pages with a real mouse and keyboard.
// Blind to: phones and tablets, anything TESTING.md's links exercise that no test opens, long-session soak and timings.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { allowClipboard, chooseSetterItem, controlButton, DESK_SIZE, openPenpa, openSolvePage, readClipboard, setTool, useBrowser, waInput, waitForDesk } from './page.mjs'
import { cellPixel, clickCell } from './replay.mjs'
import { editLinkOfNewBoard, hashOf } from './setter-page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const MESSAGE = 'Well done, you finished it\nSecond line'
const shot = (page, name) => process.env.SHOTS ? page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) }) : null

async function setter (t) {
  const link = await editLinkOfNewBoard(browser(), { columns: 6 })
  const { page, context } = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
  t.after(() => context.close())
  await waitForDesk(page)
  await allowClipboard(context)
  return page
}

async function drag (page, cells) {
  const points = []
  for (const cell of cells) points.push(await cellPixel(page, cell))
  await page.mouse.move(points[0].x, points[0].y)
  await page.mouse.down()
  for (const { x, y } of points.slice(1)) await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
}

const undo = (page) => controlButton(page, 'Undo').click()

// Where each key of a layer sits, as [column, row] of the grid, which counts an added row's cells too.
const placesOf = (page, key) => page.evaluate((key) => {
  const at = (k) => [k % pu.nx0 - 2, Math.floor(k / pu.nx0) - 2]
  return key === 'number' ? Object.keys(pu.pu_q.number).map((k) => at(Number(k))) : pu.pu_q.thermo.map((t) => t.map(at))
}, key)

async function addRowAbove (page) {
  await chooseSetterItem(page, 'Add or remove rows and columns').catch(() => page.evaluate(() => window.changeSize.open()))
  const dialog = page.getByRole('dialog', { name: 'Add or remove rows and columns' })
  await dialog.waitFor()
  await page.getByRole('button', { name: 'Add a row above' }).click()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
}

describe('spec #1062 end to end', () => {
  it('a two-line message and a Multicolor answer go through the solve link, and colours entered the other way round solve it', async (t) => {
    const page = await setter(t)
    await page.evaluate(() => { engine.setAnswerCheck({ ticked: ['sol_surface_exact'] }); pu.mode_qa('pu_a') })
    await setTool(page, { mode: 'multicolor', submode: null })
    await clickCell(page, 7)
    await page.keyboard.press('1')
    await page.keyboard.press('3')
    await controlButton(page, 'Share').click()
    const share = page.locator('wa-dialog.ui-share')
    await waInput(share, 'Title').fill('Closing check')
    await share.getByLabel('Message when solved').fill(MESSAGE)
    await share.getByRole('button', { name: 'Copy solve link' }).click()
    await settleTo(() => readClipboard(page).then((text) => text.includes('p=')), true, 'the solve link is copied')
    const solveLink = await readClipboard(page)
    await share.getByRole('button', { name: 'Copy edit link' }).click()
    await settleTo(() => readClipboard(page).then((text) => text !== solveLink), true, 'the edit link is copied')
    const editLink = await readClipboard(page)
    await shot(page, '1-share-dialog')

    const again = await openPenpa(browser(), hashOf(editLink), { edit: true, contextOptions: DESK_SIZE })
    t.after(() => again.context.close())
    await waitForDesk(again.page)
    await controlButton(again.page, 'Share').click()
    assert.equal(await again.page.locator('wa-dialog.ui-share').getByLabel('Message when solved').inputValue(), MESSAGE)

    const solve = await openSolvePage(browser(), hashOf(solveLink), { contextOptions: DESK_SIZE })
    t.after(() => solve.context.close())
    await setTool(solve.page, { mode: 'multicolor', submode: null })
    await clickCell(solve.page, 7)
    await solve.page.keyboard.press('3')
    await solve.page.keyboard.press('1')
    await solve.page.getByRole('dialog', { name: 'Puzzle solved' }).waitFor()
    assert.equal(await solve.page.locator('.ui-solved-message').innerText(), MESSAGE)
    await shot(solve.page, '2-solved-dialog')
  })

  it('one Undo takes back a whole drag', async (t) => {
    const page = await setter(t)
    for (const tool of [{ mode: 'surface' }, { mode: 'line', submode: '1' }]) {
      await setTool(page, tool)
      const layer = tool.mode === 'surface' ? 'surface' : 'line'
      const count = () => page.evaluate((layer) => Object.keys(pu.pu_q[layer]).length, layer)
      await drag(page, [7, 8, 9, 10])
      assert.ok(await count() >= 3)
      await shot(page, `3-${layer}-dragged`)
      await undo(page)
      await settleTo(count, 0, `${layer}: one undo clears the drag`)
      await controlButton(page, 'Redo').click()
      await settleTo(() => count().then((n) => n >= 3), true, `${layer}: one redo brings it back`)
      await undo(page)
    }
  })

  it('Undo works after a row is added: a moved digit, and a deleted thermometer', async (t) => {
    const page = await setter(t)
    await page.evaluate(() => { pu.pu_q.number[pu.centerlist[7]] = ['5', 1, '1']; pu.redraw() })
    await setTool(page, { mode: 'move', submode: '1' })
    await drag(page, [7, 9])
    assert.deepEqual(await placesOf(page, 'number'), [[3, 1]])
    await addRowAbove(page)
    assert.deepEqual(await placesOf(page, 'number'), [[3, 2]])
    await undo(page)
    await settleTo(() => placesOf(page, 'number'), [[1, 2]], 'the move is undone on the resized board')
    await shot(page, '4-move-undone')

    await setTool(page, { mode: 'special', submode: 'thermo' })
    await drag(page, [19, 20, 21])
    await clickCell(page, 19)
    assert.equal(await page.evaluate(() => pu.pu_q.thermo.flat().length), 0)
    await addRowAbove(page)
    await undo(page)
    // Drawn on row 3 of the first board, one row lower once the second row is added.
    await settleTo(() => placesOf(page, 'thermo'), [[[1, 5], [2, 5], [3, 5]]], 'the thermometer comes back on its shifted cells')
    await shot(page, '5-thermo-restored')
  })

  it('a coloured shape and a coloured shaded cell keep their colour when moved, cut and pasted', async (t) => {
    const page = await setter(t)
    await page.evaluate(() => {
      const k = pu.centerlist[7]
      pu.pu_q.symbol[k] = [1, 'circle_M', 2]
      pu.pu_q_col.symbol[k] = '#ff0000'
      pu.pu_q.surface[pu.centerlist[19]] = 3
      pu.pu_q_col.surface[pu.centerlist[19]] = '#00aa00'
      UserSettings.custom_colors_on = true
      pu.redraw()
    })
    const colours = (name) => page.evaluate((name) => Object.entries(pu.pu_q_col[name]).map(([k, c]) => [pu.centerlist.indexOf(Number(k)), c]), name)
    await setTool(page, { mode: 'move', submode: '1' })
    await drag(page, [7, 9])
    await settleTo(() => colours('symbol'), [[9, '#ff0000']], 'the colour moved with the shape')
    await shot(page, '6-shape-moved')
    await undo(page)
    await settleTo(() => colours('symbol'), [[7, '#ff0000']], 'undo keeps the colour')

    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, 19)
    await page.keyboard.press('Control+x')
    await settleTo(() => colours('surface'), [], 'cut takes the colour')
    await clickCell(page, 22)
    await page.keyboard.press('Control+v')
    await settleTo(() => colours('surface'), [[22, '#00aa00']], 'paste brings the colour')
    await shot(page, '7-pasted')
  })
})
