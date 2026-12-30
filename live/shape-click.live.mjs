import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { openSolvePage, openPenpa, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { clickCell, downloadRecording, makeSurfaceSolveLink, openRecordingPage, pickModeInPage, replay, uiDriver } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { newBoardSolveLink } from './boards.mjs'

const browser = useBrowser()
const CELL = 12

// A new board's link offers every mode, Shape among them.
async function openSolve () {
  return await openSolvePage(browser(), await newBoardSolveLink(browser()))
}

async function openSetter () {
  const opened = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
  await waitForDesk(opened.page)
  return opened
}

const shapeAtCell = (page) => page.evaluate((index) => pu[pu.mode.qa].symbol[pu.centerlist[index]] ?? null, CELL)
const pickCircle = (page) => page.evaluate(() => engine.setTool({ mode: 'symbol', submode: 'circle_L' }))

const versionButton = (page, digit) => page.getByRole('button', { name: `Version ${digit}`, exact: true })
const pickShape = (page, submode) => page.evaluate((submode) => engine.setTool({ mode: 'symbol', submode }), submode)
const shapesAt = (page, cells) => page.evaluate((cells) => cells.map((i) => pu[pu.mode.qa].symbol[pu.centerlist[i]]?.slice(0, 2) ?? null), cells)

for (const [pageName, open] of [['Solve', openSolve], ['Setter', openSetter]]) {
  describe(`the shape picker on the ${pageName} page`, () => {
    let opened
    before(async () => { opened = await open() })
    after(async () => { await opened?.context.close() })

    it('places the first version, then clears it', async () => {
      await pickCircle(opened.page)
      await clickCell(opened.page, CELL)
      assert.deepEqual((await shapeAtCell(opened.page))?.slice(0, 2), [1, 'circle_L'])
      await clickCell(opened.page, CELL)
      assert.equal(await shapeAtCell(opened.page), null)
      await clickCell(opened.page, CELL)
      assert.deepEqual((await shapeAtCell(opened.page))?.slice(0, 2), [1, 'circle_L'])
    })

    it('places the clicked version with each click', async () => {
      const { page } = opened
      await pickShape(page, 'star')
      await settleTo(() => versionButton(page, 1).getAttribute('aria-pressed'), 'true', 'the first version is chosen')
      await versionButton(page, 3).click()
      await settleTo(() => versionButton(page, 3).getAttribute('aria-pressed'), 'true', 'version 3 is chosen')
      for (const cell of [12, 13, 14]) await clickCell(page, cell)
      assert.deepEqual(await shapesAt(page, [12, 13, 14]), [[3, 'star'], [3, 'star'], [3, 'star']])
      await clickCell(page, 14)
      assert.deepEqual(await shapesAt(page, [14]), [null], 'the same version again clears it')
    })

    it('keeps each shape\'s choice, and a digit key leaves it alone', async () => {
      const { page } = opened
      await pickShape(page, 'star')
      await versionButton(page, 3).click()
      await pickShape(page, 'circle_L')
      await settleTo(() => versionButton(page, 1).getAttribute('aria-pressed'), 'true', 'version 1 is chosen')
      await versionButton(page, 2).click()
      await clickCell(page, 20)
      await page.keyboard.press('4')
      assert.deepEqual(await shapesAt(page, [20]), [[4, 'circle_L']])
      await settleTo(() => versionButton(page, 2).getAttribute('aria-pressed'), 'true', 'version 2 is chosen')
      await pickShape(page, 'star')
      await settleTo(() => versionButton(page, 3).getAttribute('aria-pressed'), 'true', 'version 3 is chosen')
    })

    it('chooses a version from the keyboard', async () => {
      const { page } = opened
      await pickShape(page, 'star')
      await versionButton(page, 2).focus()
      await page.keyboard.press('Enter')
      await settleTo(() => versionButton(page, 2).getAttribute('aria-pressed'), 'true', 'version 2 is chosen')
    })

    it('draws the pictures in the colour chosen for the tool', async () => {
      const { page } = opened
      await page.evaluate(() => engine.setSetting('custom_colors_on', true))
      await pickShape(page, 'circle_L')
      const picture = () => versionButton(page, 2).locator('img').getAttribute('src')
      const before = await page.evaluate(() => engine.listVersions('circle_L')[1].picture)
      await settleTo(picture, before, 'the picker shows the shape picked')
      await page.evaluate(() => engine.setToolColour('#cc0000'))
      await settleTo(async () => await picture() !== before, true, 'the picture is drawn again')
      await page.evaluate(() => engine.setSetting('custom_colors_on', false))
      await settleTo(picture, before, 'the shape\'s own colour again')
    })

    it('switches a part of a shape built from parts on and off at the cursor', async () => {
      const { page } = opened
      await pickShape(page, 'dice')
      await clickCell(page, 25)
      assert.deepEqual(await shapesAt(page, [25]), [null], 'a board click only moves the cursor')
      const part = page.getByRole('button', { name: 'Part 5', exact: true })
      await part.click()
      assert.deepEqual(await shapesAt(page, [25]), [[[0, 0, 0, 0, 1, 0, 0, 0, 0], 'dice']])
      await part.click()
      assert.deepEqual(await shapesAt(page, [25]), [[[0, 0, 0, 0, 0, 0, 0, 0, 0], 'dice']])
    })
  })
}

// The digits whose entry changes the board, found through the board itself rather than the pictures.
function drawnDigitsInPage () {
  // A shape may leave the pen's state changed (Pencils' bevel joins), which would read as a drawing.
  const draw = pu.draw_symbol_select_ccolor
  pu.draw_symbol_select_ccolor = function (ctx, ...rest) {
    ctx.save()
    draw.call(this, ctx, ...rest)
    ctx.restore()
  }
  // Version 4 of the largest square is dashes on the cell's own border: the board's grid line covers them, and this canvas shows them
  // or not by the cell size, so it counts as drawn.
  const isUnderGridLine = (submode, digit) => submode === 'square_LL' && digit === 4
  const layer = pu[pu.mode.qa]
  const cell = pu.centerlist[14]
  // The board draws on a canvas of just the square round the cell, since reading its own canvas back is slow.
  const side = Math.ceil(2 * pu.size)
  const small = Object.assign(document.createElement('canvas'), { width: side, height: side })
  const ctx = small.getContext('2d', { willReadFrequently: true })
  ctx.translate(side / 2 - pu.point[cell].x, side / 2 - pu.point[cell].y)
  const boardCtx = pu.ctx
  pu.ctx = ctx
  const pixels = () => {
    pu.redraw()
    return small.toDataURL()
  }
  const shapes = engine.listTools().filter((tool) => tool.mode === 'symbol').map((tool) => {
    engine.setTool(tool)
    pu.cursol = pu.centerlist[0]
    delete layer.symbol[cell]
    // Over a shaded cell, so a white shape shows.
    layer.surface[cell] = 9
    const empty = pixels()
    const parts = pu.onoff_symbolmode_list[tool.submode]
    const digits = Array.from({ length: parts || 10 }, (_, i) => (i + 1) % 10)
    const drawn = digits.filter((digit) => {
      layer.symbol[cell] = [parts ? Array.from({ length: parts }, (_, i) => Number(i === digit - 1)) : digit, tool.submode, 1]
      return isUnderGridLine(tool.submode, digit) || pixels() !== empty
    })
    delete layer.symbol[cell]
    delete layer.surface[cell]
    return [tool.submode, { listed: engine.listVersions(tool.submode).map((version) => version.digit), drawn }]
  })
  pu.ctx = boardCtx
  return shapes
}

describe('the versions the picker lists', () => {
  let opened
  before(async () => { opened = await openSolve() })
  after(async () => { await opened?.context.close() })

  it('are every one that draws something, for every shape', async () => {
    const shapes = await opened.page.evaluate(drawnDigitsInPage)
    assert.ok(shapes.length > 80, `${shapes.length} shapes`)
    assert.deepEqual(Object.fromEntries(shapes.map(([name, { listed }]) => [name, listed])),
      Object.fromEntries(shapes.map(([name, { drawn }]) => [name, drawn])))
  })

  it('stays usable at 1366x768', async () => {
    const { page } = opened
    await page.setViewportSize({ width: 1366, height: 768 })
    for (const submode of ['star', 'dice', 'ox_B']) {
      await pickShape(page, submode)
      const pictures = await page.evaluate((submode) => engine.listVersions(submode).map((version) => version.picture), submode)
      const shown = () => page.locator('.ui-versions img').evaluateAll((images) => images.map((image) => image.getAttribute('src')))
      await settleTo(shown, pictures, `${submode}'s pictures are shown`)
      const last = page.locator('.ui-versions button').last()
      const [button, body] = await Promise.all([last.boundingBox(), page.locator('.ui-versions').locator('xpath=ancestor::div[contains(@class,"ui-body")]').boundingBox()])
      assert.ok(button.y + button.height <= body.y + body.height + 1, `${submode}: the last picture is inside the Mode card`)
    }
  })
})

describe('a picked shape version in a recording', () => {
  it('is written by a click on its picture and replays', async (t) => {
    const { context, page } = await openSolvePage(browser(), '?record=1' + await newBoardSolveLink(browser()))
    t.after(() => context.close())
    // The recorder takes a puzzle's calls once an input has reached the page.
    await clickCell(page, 0)
    await pickShape(page, 'star')
    await versionButton(page, 3).click()
    await clickCell(page, CELL)
    const { recording } = await downloadRecording(page)
    assert.deepEqual(recording.steps.filter((step) => step.call === 'choose_version').map((step) => step.args), [['star', 3]])
    assert.equal((await replay(browser(), recording)).report, null)
  })

  // A recording the UI driver can replay is made at the engine page's cell size, so its pick is the call the picture makes.
  it('replays by a click on the picture under the UI driver', async (t) => {
    const { context, page } = await openRecordingPage(browser(), await makeSurfaceSolveLink(browser()))
    t.after(() => context.close())
    await clickCell(page, 5)
    await page.evaluate(pickModeInPage, { mode: 'symbol', tool: 'star' })
    await page.evaluate(() => pu.choose_version('star', 3))
    await clickCell(page, 9)
    const { recording } = await downloadRecording(page)
    assert.equal((await replay(browser(), recording, { driver: uiDriver, solve: true })).report, null)
  })
})
