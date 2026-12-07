// The "Number the inner grid only" switch of the board coordinates: on a grid inside a thick frame with outside clues around it, and on a
// thick frame inset in the grid by an unframed ring of cells. Label positions are read against the cells Penpa+ draws. The shared reads are in
// board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardCanvasInPage, linkFromNewBoard, insetFrameBoardInPage, labelsInPage, openSolvePage, useBrowser, useTool, typedDigits, waitForDesk, openSettings, showSection, flipSwitch, flipSettingsSwitch, closeSettings, cellSize, setTool, afterChange, THEME_KEY, COORDINATE_KEYS } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { pointPixel } from './replay.mjs'
import { FRAMED_GRID_LINK } from './framed-grid-link.mjs'
import { SWITCH, FAR_SWITCH, SELECTION_SWITCH, SLACK_PX, DRAWN_SLACK_PX, boardLinkOf, readCells, bodyViewInPage, GUTTER_PX, assertLabelsReadable, zoomIn, scrollThird, showTheme, isMenuShut } from './board-coordinates.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)

const SUB_SWITCHES = ['Number the inner grid only', FAR_SWITCH, SELECTION_SWITCH]
const drawnSides = async (page) => [...new Set((await page.evaluate(labelsInPage)).map((l) => l.side))]

describe('"Number the inner grid only" on a grid inside a thick frame with outside clues around it (#348)', () => {
  const SIDES = ['start', 'end']
  const texts = (labels, axis, side) => labels.filter((l) => l.axis === axis && l.side === side).map((l) => l.text)
  const oneToNine = Array.from({ length: 9 }, (_, i) => String(i + 1))

  it('numbers the framed grid 1 to 9 on all four sides, with no number on the clue margin', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const labels = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate')].map((n) => ({ text: n.textContent, axis: n.dataset.axis, side: n.dataset.side })))
    for (const axis of ['column', 'row']) for (const side of SIDES) assert.deepEqual(texts(labels, axis, side), oneToNine, `${axis} labels on the ${side} side`)
    await context.close()
  })

  it('numbers the whole canvas on all four sides when the option is off, the far labels outside the clue margin', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await flipSettingsSwitch(page, 'Number the inner grid only')
    const labels = await page.evaluate(labelsInPage)
    assert.equal(labels.length, 48, 'twelve columns and twelve rows, two sides each')
    const { canvas } = await readCells(page)
    for (const l of labels.filter((x) => x.side === 'end')) {
      if (l.axis === 'column') assert.ok(l.top >= canvas.bottom - SLACK_PX, `column ${l.text} is below the canvas`)
      else assert.ok(l.left >= canvas.right - SLACK_PX, `row ${l.text} is right of the canvas`)
    }
    await context.close()
  })

  it('leaves the far labels off when "Labels on all four sides" is off, whichever way "Number the inner grid only" is set', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await flipSettingsSwitch(page, FAR_SWITCH)
    assert.deepEqual(await drawnSides(page), ['start'], 'the grid numbered only: top and left')
    await flipSettingsSwitch(page, 'Number the inner grid only')
    assert.deepEqual(await drawnSides(page), ['start'], 'the whole canvas numbered: top and left')
    await context.close()
  })

  it('hides the coordinates\' sub-options while the coordinates are off and shows them when they are on', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    const visible = async () => {
      await openSettings(page)
      await showSection(page, 'Page')
      const shown = await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible()))
      await closeSettings(page)
      return shown
    }
    assert.deepEqual(await visible(), [false, false, false], 'hidden while the coordinates are off')
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await visible(), [true, true, true], 'shown once they are on')
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await visible(), [false, false, false], 'hidden again when they are turned off')
    await openSettings(page)
    await showSection(page, 'Page')
    await flipSwitch(page, SWITCH)
    assert.deepEqual(await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible())), [true, true, true], 'shown at once in the open dialog')
    await flipSwitch(page, SWITCH)
    assert.deepEqual(await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible())), [false, false, false], 'hidden at once in the open dialog')
    await closeSettings(page)
    await context.close()
  })

  it('keeps the setting across a reload and refits the board when it is flipped', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const gutters = () => page.evaluate(() => { const box = document.querySelector('.ui-card-board .ui-body > *.ui-coordinates-on'); const s = getComputedStyle(box); return { right: parseFloat(s.paddingRight), bottom: parseFloat(s.paddingBottom), four: box.classList.contains('ui-coordinates-four-sides') } })
    const before = await gutters()
    assert.ok(before.four && before.right > 0 && before.bottom > 0, `the far gutters are there by default: ${JSON.stringify(before)}`)
    const sizeBefore = await cellSize(page)
    await flipSettingsSwitch(page, FAR_SWITCH)
    const after = await gutters()
    assert.deepEqual([after.four, after.right, after.bottom], [false, 0, 0], 'the far gutters go')
    assert.ok(await cellSize(page) > sizeBefore, 'the board refits larger into the room the far gutters gave back')
    await page.reload()
    await waitForDesk(page)
    assert.equal((await gutters()).four, false, 'the switch off survives a reload')
    assert.deepEqual(await drawnSides(page), ['start'], 'and still draws top and left only')
    await flipSettingsSwitch(page, FAR_SWITCH)
    assert.equal((await gutters()).four, true, 'flipped on again, the far gutters return')
    await context.close()
  })

  it('keeps the far labels at the card\'s right and bottom edges when the board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await zoomIn(page)
    await scrollThird(page)
    const view = await page.evaluate(bodyViewInPage)
    const far = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'end')
    assert.equal(far.length, 18)
    for (const l of far) {
      if (l.axis === 'column') assert.ok(l.bottom <= view.bottom + SLACK_PX && l.bottom >= view.bottom - GUTTER_PX - SLACK_PX, `column ${l.text} sits at the card's bottom edge: ${l.bottom} vs ${view.bottom}`)
      else assert.ok(l.right <= view.right + SLACK_PX && l.right >= view.right - GUTTER_PX - SLACK_PX, `row ${l.text} sits at the card's right edge: ${l.right} vs ${view.right}`)
    }
    await context.close()
  })
})

describe('"Number the inner grid only" on a thick frame inset in the grid by an unframed ring of cells (#362, #502)', () => {
  // Runs in the page, given the board canvas: the box (viewport px) round the thick frame's edges, read from `pu.frame` itself.
  function frameBoxInPage (canvas) {
    const origin = canvas.getBoundingClientRect()
    const ends = Object.keys(pu.frame).filter((edge) => pu.frame[edge] === 2).flatMap((edge) => edge.split(',').map((id) => pu.point[id]))
    return {
      left: origin.left + Math.min(...ends.map((p) => p.x)),
      right: origin.left + Math.max(...ends.map((p) => p.x)),
      top: origin.top + Math.min(...ends.map((p) => p.y)),
      bottom: origin.top + Math.max(...ends.map((p) => p.y))
    }
  }

  // The gap, in px, between the thick frame and the nearest label box on each side.
  async function gapsToFrame (page) {
    const handle = await page.evaluateHandle(boardCanvasInPage)
    let frame
    try { frame = await page.evaluate(frameBoxInPage, handle) } finally { await handle.dispose() }
    const labels = await page.evaluate(labelsInPage)
    const nearest = (axis, side, gap) => Math.min(...labels.filter((l) => l.axis === axis && l.side === side).map(gap))
    return {
      top: nearest('column', 'start', (l) => frame.top - l.bottom),
      bottom: nearest('column', 'end', (l) => l.top - frame.bottom),
      left: nearest('row', 'start', (l) => frame.left - l.right),
      right: nearest('row', 'end', (l) => l.left - frame.right)
    }
  }

  // Runs in the page: the board's box with its gutter, what the box shows of the canvas (its content box), and the whole canvas.
  function boardBoxesInPage () {
    const box = document.getElementById('dvique')
    const style = getComputedStyle(box)
    const r = box.getBoundingClientRect()
    const shown = { left: r.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth), top: r.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth) }
    shown.right = shown.left + parseFloat(style.width)
    shown.bottom = shown.top + parseFloat(style.height)
    const c = document.getElementById('canvas').getBoundingClientRect()
    return { shown, canvas: { left: c.left, top: c.top, right: c.right, bottom: c.bottom }, cellPx: UserSettings.displaysize }
  }

  const openBoard = async (options) => {
    const { context, page } = await openSolvePage(browser(), await linkFromNewBoard(browser(), insetFrameBoardInPage, options), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    return { context, page }
  }

  // Penpa+'s cell ids on the 11 x 11 boards below: `row * NX0 + column`, the grid proper starting two cells in (see `insetFrameBoardInPage`'s margin).
  const NX0 = 15
  const RING_TOP_CELL = 2 * NX0 + 3
  const FRAMED_CELL = { row: 5, column: 6 }
  const size = (box) => ({ width: box.right - box.left, height: box.bottom - box.top })
  const isCropped = ({ shown, canvas }) => size(canvas).width - size(shown).width > 1

  // Every label is outside what the board paints: its box's content, which is the canvas on an uncropped board and the clipped canvas on a cropped one.
  async function assertLabelsOffTheBoard (page, what) {
    const { shown } = await page.evaluate(boardBoxesInPage)
    for (const l of await page.evaluate(labelsInPage)) {
      const over = l.left < shown.right && l.right > shown.left && l.top < shown.bottom && l.bottom > shown.top
      assert.equal(over, false, `${what}: ${l.axis} ${l.text} on the ${l.side} side is on the board`)
    }
  }

  it('crops an empty ring, so the board, its cells and its label gutter match an ordinary 9 x 9 board (#502)', async () => {
    const ordinary = await openBoard({ columns: 9, rows: 9, ring: 0 })
    const want = { boxes: await ordinary.page.evaluate(boardBoxesInPage), gaps: await gapsToFrame(ordinary.page) }
    await ordinary.context.close()
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const boxes = await page.evaluate(boardBoxesInPage)
    const gaps = await gapsToFrame(page)
    assert.ok(isCropped(boxes), `the empty ring is cropped: ${JSON.stringify(boxes)}`)
    assert.ok(Math.abs(boxes.cellPx - want.boxes.cellPx) <= 1, `the cells are the size an ordinary board has: ${boxes.cellPx} vs ${want.boxes.cellPx}`)
    for (const axis of ['width', 'height']) assert.ok(Math.abs(size(boxes.shown)[axis] - size(want.boxes.shown)[axis]) <= DRAWN_SLACK_PX, `the board's ${axis} is an ordinary board's: ${JSON.stringify([boxes.shown, want.boxes.shown])}`)
    for (const side of Object.keys(gaps)) assert.ok(Math.abs(gaps[side] - want.gaps[side]) <= SLACK_PX, `${side} labels are ${gaps[side]} px from the frame, an ordinary board has ${want.gaps[side]}`)
    await assertLabelsOffTheBoard(page, 'cropped board')
    await context.close()
  })

  it('reads at WCAG AA in both themes on an 11 x 11 grid framed round its inner 9 x 9, once #502 has cropped its empty ring', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await assertLabelsReadable(page)
    await context.close()
  })

  for (const [name, options, cropped] of [['cropped', { columns: 11, rows: 11, ring: 1 }, true], ['uncropped', { columns: 11, rows: 11, ring: 1, clue: true }, false]]) {
    it(`keeps the labels in the gutter, off the ${name} board, in the dark theme (#502)`, async () => {
      const { context, page } = await openBoard(options)
      await page.evaluate((key) => localStorage.setItem(key, 'dark'), THEME_KEY)
      await page.reload()
      await waitForDesk(page)
      assert.equal(await page.evaluate(() => document.querySelector('.ui-dark') !== null), true, 'the page is dark')
      assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), cropped, `the ring is ${name}`)
      await assertLabelsOffTheBoard(page, 'dark theme')
      await context.close()
    })
  }

  it('paints no part of the canvas in the gutter round a cropped board (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const { shown } = await page.evaluate(boardBoxesInPage)
    // Just outside the board's left edge and its top edge, at the middle of each: in the gutter, where the cropped ring's canvas would reach.
    const hit = (x, y) => page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.id, [x, y])
    assert.notEqual(await hit(shown.left - 10, (shown.top + shown.bottom) / 2), 'canvas', 'left gutter')
    assert.notEqual(await hit((shown.left + shown.right) / 2, shown.top - 10), 'canvas', 'top gutter')
    await context.close()
  })

  it('numbers a cropped board 1 to 9 when "Number the inner grid only" is off (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await flipSettingsSwitch(page, 'Number the inner grid only')
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    const { shown } = await page.evaluate(boardBoxesInPage)
    const oneToNine = Array.from({ length: 9 }, (_, i) => String(i + 1))
    assert.deepEqual(labels.filter((l) => l.axis === 'column').map((l) => l.text), oneToNine, 'column labels')
    assert.deepEqual(labels.filter((l) => l.axis === 'row').map((l) => l.text), oneToNine, 'row labels')
    for (const l of labels) assert.ok((l.cx > shown.left && l.cx < shown.right) || (l.cy > shown.top && l.cy < shown.bottom), `${l.axis} ${l.text} is over a column or row the board shows`)
    await context.close()
  })

  it('crops nothing when a given is in the ring, and keeps the labels in the gutter on all four sides (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.equal(isCropped(boxes), false, `nothing is cropped: ${JSON.stringify(boxes)}`)
    await assertLabelsOffTheBoard(page, 'uncropped board')
    const labels = await page.evaluate(labelsInPage)
    for (const side of ['start', 'end']) for (const axis of ['column', 'row']) assert.ok(labels.some((l) => l.axis === axis && l.side === side), `${axis} labels on the ${side} side`)
    await context.close()
  })

  const CROP_SWITCH = 'Crop a blank border'
  const isCropSwitchChecked = (page) => page.getByRole('switch', { name: CROP_SWITCH }).isChecked()

  it('"Crop a blank border" is on at first, and turning it off shows the whole canvas with its ring and refits at once (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const cropped = await page.evaluate(boardBoxesInPage)
    assert.ok(isCropped(cropped), 'the empty ring is cropped by default')
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await isCropSwitchChecked(page), true, 'the switch is on by default')
    await flipSwitch(page, CROP_SWITCH)
    await closeSettings(page)
    const whole = await settle(async () => isCropped(await page.evaluate(boardBoxesInPage)), false)
    assert.equal(whole, false, 'the ring is shown with the switch off, with no reload')
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.ok(boxes.cellPx < cropped.cellPx, `the board is refitted: cells are ${boxes.cellPx} px, they were ${cropped.cellPx}`)
    await assertLabelsOffTheBoard(page, 'switch off')
    await context.close()
  })

  it('keeps "Crop a blank border" off across a reload, and turning it on crops again (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await flipSettingsSwitch(page, CROP_SWITCH)
    await page.reload()
    await waitForDesk(page)
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'the ring is still shown after a reload')
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await isCropSwitchChecked(page), false, 'the switch is still off after a reload')
    await flipSwitch(page, CROP_SWITCH)
    await closeSettings(page)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), true, 'the ring is cropped again')
    await context.close()
  })

  it('uncrops a zoomed board at its size, and does not refit it, when "Crop a blank border" goes off (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const zoomed = await page.evaluate(boardBoxesInPage)
    assert.ok(isCropped(zoomed), 'the ring is cropped while zoomed')
    await flipSettingsSwitch(page, CROP_SWITCH)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), false, 'the ring is shown')
    assert.equal((await page.evaluate(boardBoxesInPage)).cellPx, zoomed.cellPx, 'the zoom is kept')
    await context.close()
  })

  it('looks the same with "Crop a blank border" on or off when nothing can be cropped (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    const on = await page.evaluate(boardBoxesInPage)
    await flipSettingsSwitch(page, CROP_SWITCH)
    // The switch is read back, so the flip has been applied before the board is compared.
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await isCropSwitchChecked(page), false, 'the switch is off')
    await closeSettings(page)
    assert.deepEqual(await page.evaluate(boardBoxesInPage), on, 'the board is where it was')
    await context.close()
  })

  it('says the crop depth on getState().croppedCells, through an entry in the ring and the switch (#551)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const depth = () => page.evaluate(() => engine.getState().croppedCells)
    await settleTo(depth, 1, 'the blank ring of 1 cell is cropped')
    await page.evaluate((id) => { pu.pu_a.number[id] = ['5', 2, '1']; pu.redraw() }, RING_TOP_CELL)
    await settleTo(depth, 0, 'an entry in the ring ends the crop')
    await page.evaluate((id) => { delete pu.pu_a.number[id]; pu.redraw() }, RING_TOP_CELL)
    await settleTo(depth, 1, 'the crop is back once the entry is gone')
    await flipSettingsSwitch(page, CROP_SWITCH)
    await settleTo(depth, 0, 'the switch off crops nothing')
    await context.close()
  })

  // The depth is read in the same task as the call, before any change frame could crop the board (a zoomed board is never refitted).
  it('crops or grows the board back in the setCropWanted call itself (#551)', async (t) => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    t.after(() => context.close())
    await settleTo(() => page.evaluate(() => engine.getState().croppedCells), 1, 'the blank ring of 1 cell is cropped')
    const depthRightAfter = (wanted) => page.evaluate((on) => { engine.setCropWanted(on); return engine.getState().croppedCells }, wanted)
    assert.equal(await depthRightAfter(false), 0, 'cropping off grows the board back at once')
    assert.equal(await depthRightAfter(true), 1, 'cropping on crops it again at once')
  })

  it('crops the same depth from every side: a given in the second row of a 2-cell ring leaves one cell cropped (#502)', async () => {
    const { context, page } = await openBoard({ columns: 13, rows: 13, ring: 2, clue: [1, 2] })
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.equal(isCropped(boxes), true, 'the ring is blank to depth 1 on every side, so a cell is cropped')
    for (const axis of ['width', 'height']) assert.equal(Math.round((size(boxes.canvas)[axis] - size(boxes.shown)[axis]) / 2 / boxes.cellPx), 1, `one cell comes off each ${axis === 'width' ? 'side' : 'end'} of the ${axis}`)
    await assertLabelsOffTheBoard(page, 'one cell cropped')
    await context.close()
  })

  it('does not crop a ring that holds a solver\'s entry, and crops it again when the entry is gone (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the empty ring is cropped at first')
    // The ring's top row, above the first framed column: the cell no framed cell is on.
    await page.evaluate((id) => { pu.pu_a.number[id] = ['5', 2, '1']; pu.redraw() }, RING_TOP_CELL)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), false, 'the entry in the ring brings the board back')
    await assertLabelsOffTheBoard(page, 'a solver entry in the ring')
    await page.evaluate((id) => { delete pu.pu_a.number[id]; pu.redraw() }, RING_TOP_CELL)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), true, 'the ring is cropped again once the entry is gone')
    await context.close()
  })

  it('crops a ring whose grid lines are hidden, which is blank all the same (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, hideLines: true })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'hidden lines are not content')
    await context.close()
  })

  it('puts a digit into the framed cell that is clicked, after the crop (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
    await page.evaluate(() => pu.mode_set('number'))
    const { cells } = await readCells(page)
    const cell = cells[`${FRAMED_CELL.row},${FRAMED_CELL.column}`]
    await page.mouse.click((cell.left + cell.right) / 2, (cell.top + cell.bottom) / 2)
    await page.keyboard.press('7')
    const entered = await settle(() => page.evaluate(() => Object.entries(pu.pu_a.number).map(([id, v]) => [Number(id), v[0]])), [[FRAMED_CELL.row * NX0 + FRAMED_CELL.column, '7']])
    assert.deepEqual(entered, [[FRAMED_CELL.row * NX0 + FRAMED_CELL.column, '7']], 'the digit is in the cell that was clicked')
    await context.close()
  })

  // A click or drag in the board's white margin whose nearest point is a cropped ring cell is ignored. A ring cell's inner half is
  // what shows of it: a click there reaches the canvas, and its nearest point is the hidden cell.
  // A canvas spot as a page pixel, in cells from the canvas's left and top edge (a negative number counts from its right or bottom edge).
  async function canvasSpot (page, [across, down]) {
    const cell = await cellSize(page)
    const canvas = await page.evaluateHandle(boardCanvasInPage)
    try {
      return await canvas.evaluate((node, [x, y]) => {
        const r = node.getBoundingClientRect()
        return { x: r.left + (x < 0 ? r.width + x : x), y: r.top + (y < 0 ? r.height + y : y) }
      }, [across * cell, down * cell])
    } finally { await canvas.dispose() }
  }
  // Point-grid indexes (`row * NX0 + column`): a cell's centre lies `index - 1` cells from the canvas's edge, as the ring cell's lies one.
  const centreOf = ({ row, column }) => [column - 1, row - 1]
  // The framed cell beside the margin on each side, and the spot in the inner half of the ring cell beyond it.
  const SIDES = {
    left: { framed: { row: 4, column: 3 }, margin: [1.25, 3] },
    top: { framed: { row: 3, column: 4 }, margin: [3, 1.25] },
    right: { framed: { row: 4, column: 11 }, margin: [-1.25, 3] },
    bottom: { framed: { row: 11, column: 4 }, margin: [3, -1.25] }
  }
  const entered = (page) => page.evaluate(() => Object.fromEntries(['surface', 'number', 'line'].map((kind) => [kind, Object.keys(pu.pu_a[kind])])))
  const NOTHING = { surface: [], number: [], line: [] }

  for (const [name, tool, key] of [['Surface', { mode: 'surface' }, null], ['Number', { mode: 'number', submode: '1' }, '5']]) {
    it(`ignores a ${name} click on a cropped ring cell on every side: nothing is entered and the board keeps its size (#507)`, async () => {
      const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
      assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
      await setTool(page, tool)
      const before = await page.evaluate(boardBoxesInPage)
      for (const [side, { margin }] of Object.entries(SIDES)) {
        const spot = await canvasSpot(page, margin)
        await page.mouse.click(spot.x, spot.y)
        if (key) await page.keyboard.press(key)
        await afterChange(page)
        assert.deepEqual(await entered(page), NOTHING, `nothing is entered by a click on the ${side} side`)
      }
      assert.deepEqual(await page.evaluate(boardBoxesInPage), before, 'the board keeps its size')
      await context.close()
    })
  }

  it('draws no Line segment when a drag from the grid ends in a cropped ring cell, on every side (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await setTool(page, { mode: 'line', submode: '1' })
    for (const [side, { framed, margin }] of Object.entries(SIDES)) {
      const from = await canvasSpot(page, centreOf(framed))
      const into = await canvasSpot(page, margin)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(into.x, into.y, { steps: 6 })
      await page.mouse.up()
      assert.deepEqual(await entered(page), NOTHING, `no segment is drawn into the ${side} side`)
    }
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the board is still cropped')
    await context.close()
  })

  it('reads a ring cell and its corner on the cropped side as cropped, and the frame line and the framed cell as not (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const ids = await page.evaluate((nx0) => {
      const ring = 4 * nx0 + 2
      const framed = 4 * nx0 + 3
      return {
        ring: engine.isPointCropped(ring),
        ringCorner: engine.isPointCropped(pu.point[ring].surround[0]),
        framed: engine.isPointCropped(framed),
        frameLine: engine.isPointCropped(pu.point[framed].surround[0])
      }
    }, NX0)
    assert.deepEqual(ids, { ring: true, ringCorner: true, framed: false, frameLine: false })
    await context.close()
  })

  it('still enters a Surface click on the framed cell next to the margin, on every side (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await setTool(page, { mode: 'surface' })
    for (const [side, { framed }] of Object.entries(SIDES)) {
      const spot = await canvasSpot(page, centreOf(framed))
      await page.mouse.click(spot.x, spot.y)
      const id = String(framed.row * NX0 + framed.column)
      await settleTo(() => page.evaluate((want) => Object.keys(pu.pu_a.surface).includes(want), id), true, `the framed cell on the ${side} side is shaded`)
    }
    await context.close()
  })

  it('still enters a click on a ring cell when the ring holds a given and nothing is cropped (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'nothing is cropped')
    await setTool(page, { mode: 'surface' })
    const spot = await canvasSpot(page, centreOf({ row: 4, column: 2 }))
    await page.mouse.click(spot.x, spot.y)
    await settleTo(() => page.evaluate(() => Object.keys(pu.pu_a.surface)), [String(4 * NX0 + 2)], 'the ring cell is shaded')
    await context.close()
  })

  it('keeps the labels at the card\'s edges when the cropped board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
    await zoomIn(page)
    await scrollThird(page)
    const view = await page.evaluate(bodyViewInPage)
    const labels = await page.evaluate(labelsInPage)
    const column = labels.find((l) => l.axis === 'column' && l.side === 'start' && l.cx > view.left + GUTTER_PX && l.cx < view.right)
    const row = labels.find((l) => l.axis === 'row' && l.side === 'start' && l.cy > view.top + GUTTER_PX && l.cy < view.bottom)
    assert.ok(column && row, 'a column label and a row label are in view')
    assert.ok(column.top >= view.top - SLACK_PX && column.top <= view.top + GUTTER_PX + SLACK_PX, `column ${column.text} sits at the card's top edge: ${column.top} vs ${view.top}`)
    assert.ok(row.left >= view.left - SLACK_PX && row.left <= view.left + GUTTER_PX + SLACK_PX, `row ${row.text} sits at the card's left edge: ${row.left} vs ${view.left}`)
    const farColumn = labels.find((l) => l.axis === 'column' && l.side === 'end' && l.cx > view.left + GUTTER_PX && l.cx < view.right)
    const farRow = labels.find((l) => l.axis === 'row' && l.side === 'end' && l.cy > view.top + GUTTER_PX && l.cy < view.bottom)
    assert.ok(farColumn && farRow, 'a far column label and a far row label are in view')
    assert.ok(farColumn.bottom <= view.bottom + SLACK_PX && farColumn.bottom >= view.bottom - GUTTER_PX - SLACK_PX, `column ${farColumn.text} sits at the card's bottom edge: ${farColumn.bottom} vs ${view.bottom}`)
    assert.ok(farRow.right <= view.right + SLACK_PX && farRow.right >= view.right - GUTTER_PX - SLACK_PX, `row ${farRow.text} sits at the card's right edge: ${farRow.right} vs ${view.right}`)
    await context.close()
  })
})

// What the Pick and Pick range describes share: a grid with a framed inner grid inset in it, opened at the quiet look; its labels; and the menu.
const openInsetBoard = async (board, storage) => openSolvePage(browser(), await linkFromNewBoard(browser(), insetFrameBoardInPage, board), { served: true, look: 'new', storage })
// A cell by its row and column counted from 0, on a grid `columns` wide with Penpa+'s two-cell margin.
const cellOf = (columns) => (page, row, column) => pointPixel(page, (row + 2) * (columns + 4) + column + 2)
const pressOf = (cellAt) => async (page, row, column) => {
  const { x, y } = await cellAt(page, row, column)
  await page.mouse.click(x, y)
}
const textsOf = async (page, axis, side = 'start') => (await page.evaluate(labelsInPage)).filter((l) => l.axis === axis && l.side === side).map((l) => l.text)
const range = (from, count) => Array.from({ length: count }, (_, i) => String(from + i))
async function openCoordinatesMenu (page) {
  await settleTo(() => isMenuShut(page), true, 'the menu is shut')
  await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
}

// The labels button menu's Pick and Reset (#696): a press on a cell makes it row 1, column 1, and every row and column the board shows is then labelled from it.
describe('Pick, a chosen cell as row 1, column 1 (#696)', () => {
  const COLUMNS = 7
  const ROWS = 7
  const PICK_KEY = (id) => `chinstrap-solve-coordinates-pick-v1-${id}`
  const ON = { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.marker]: '1' }
  // A 7 x 7 grid with a framed 5 x 5 inside it and a clue on its ring, so the ring is not cropped away.
  const open = (options = {}, storage = ON) => openInsetBoard({ columns: COLUMNS, rows: ROWS, ring: 1, clue: true, ...options }, storage)
  const cellAt = cellOf(COLUMNS)
  const press = pressOf(cellAt)
  const texts = textsOf
  const startPick = async (page) => {
    await openCoordinatesMenu(page)
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
  }
  const selectionOf = (page) => page.evaluate(() => ({ cursor: engine.getFocusRect()?.cell, selection: readEngineState().selection }))
  const history = (page) => page.evaluate(() => engine.getState().historyLength)

  it('ends with nothing picked on a press off the board, which does nothing else: Fit pressed over a zoomed board\'s hidden cells', async () => {
    const { context, page } = await open()
    await zoomIn(page)
    // Scrolled to the bottom, the rows above the card lie under its header, where the Fit button is.
    await page.evaluate(() => new Promise((resolve) => {
      const body = document.querySelector('section[aria-label="Board"] .ui-body')
      body.addEventListener('scroll', resolve, { once: true })
      body.scrollTop = body.scrollHeight
    }))
    const zoomed = await page.evaluate(() => window.boardView.zoomedCellPx())
    const before = await texts(page, 'column')
    const fit = await page.getByRole('region', { name: 'Board' }).getByRole('button', { name: 'Fit', exact: true }).boundingBox()
    await startPick(page)
    await page.mouse.click(fit.x + fit.width / 2, fit.y + fit.height / 2)
    await settleTo(() => page.evaluate(() => document.documentElement.classList.contains('ui-picking')), false, 'the press ends pick mode')
    assert.deepEqual(await texts(page, 'column'), before, 'the labels count as before')
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('chinstrap-solve-coordinates-pick-v1-'))), [], 'no pick is saved')
    assert.equal(await page.evaluate(() => window.boardView.zoomedCellPx()), zoomed, 'the press does not reach Fit: the board stays zoomed')
    await context.close()
  })

  it('makes the pressed cell row 1, column 1 with the inner grid only on: rows and columns before it read 0, -1, and the ring is labelled', async () => {
    const { context, page } = await open()
    assert.deepEqual(await texts(page, 'column'), range(1, 5), 'the inner grid is numbered 1 to 5 before the pick')
    await startPick(page)
    await press(page, 4, 3)
    // The framed 5 x 5 is rows and columns 1 to 5 of the 7 x 7: the pick at row 4, column 3 (from 0) is label 1.
    await settleTo(() => texts(page, 'column'), range(-2, 7), 'columns count from the picked column, the ring included')
    assert.deepEqual(await texts(page, 'row'), range(-3, 7), 'rows count from the picked row')
    await context.close()
  })

  it('does the same with the inner grid only off', async () => {
    const { context, page } = await open({}, { ...ON, 'chinstrap-solve-number-grid-only-v1': 'all' })
    await startPick(page)
    await press(page, 2, 5)
    await settleTo(() => texts(page, 'column'), range(-4, 7), 'columns')
    assert.deepEqual(await texts(page, 'row'), range(-1, 7), 'rows')
    await context.close()
  })

  it('puts 1 on a clue-ring cell picked with the inner grid only on', async () => {
    const { context, page } = await open()
    await startPick(page)
    await press(page, 0, 1)
    await settleTo(() => texts(page, 'column'), range(0, 7), 'the ring column is label 1')
    assert.deepEqual((await texts(page, 'column'))[1], '1')
    assert.deepEqual((await texts(page, 'row'))[0], '1')
    await context.close()
  })

  const LETTERS_KEY = 'chinstrap-solve-coordinates-letters-v1'
  const withLetters = { ...ON, [LETTERS_KEY]: '1' }

  it('Letters on: the labels before 1 are letters, the lowest A, and the inner grid and the far ring keep their numbers (#698)', async () => {
    const { context, page } = await open({}, withLetters)
    await startPick(page)
    await press(page, 2, 2)
    await settleTo(() => texts(page, 'column'), ['A', 'B', '1', '2', '3', '4', '5'], 'two columns before 1 are two distinct letters, B nearest 1')
    assert.deepEqual(await texts(page, 'row'), ['A', 'B', '1', '2', '3', '4', '5'], 'rows')
    await context.close()
  })

  it('Letters off: the same labels read 0 and -1 (#698)', async () => {
    const { context, page } = await open()
    await startPick(page)
    await press(page, 2, 2)
    await settleTo(() => texts(page, 'column'), range(-1, 7), 'columns')
    await context.close()
  })

  it('Letters on: a lone 0 before 1 stays 0, and the far ring reads 6 (#698)', async () => {
    const { context, page } = await open({}, withLetters)
    await startPick(page)
    await press(page, 1, 1)
    await settleTo(() => texts(page, 'column'), range(0, 7), 'a ring of only 0 is not lettered')
    await context.close()
  })

  it('Letters on: letters are decided over the whole grid, so a labelled range that cuts off the first label still shows the second as B (#698)', async () => {
    const { context, page } = await open({}, withLetters)
    await startPick(page)
    await press(page, 2, 2)
    await settleTo(() => texts(page, 'column'), ['A', 'B', '1', '2', '3', '4', '5'], 'the pick is made')
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Pick range', exact: true }).click()
    await press(page, 1, 1)
    await press(page, 5, 5)
    await settleTo(() => texts(page, 'column'), ['B', '1', '2', '3', '4'], 'the range starts at the B column')
    await context.close()
  })

  it('changes no cell content, adds no undo step and keeps the selection', async () => {
    const { context, page } = await open()
    await useTool(page, { mode: 'number', submode: '1' })
    const first = await cellAt(page, 2, 2)
    await page.mouse.click(first.x, first.y)
    const before = { history: await history(page), selection: await selectionOf(page), digits: await typedDigits(page) }
    await startPick(page)
    await press(page, 4, 4)
    await settleTo(() => texts(page, 'column'), range(-3, 7), 'the pick is made')
    assert.equal(await history(page), before.history, 'no undo step')
    assert.deepEqual(await typedDigits(page), before.digits, 'no digit')
    assert.deepEqual(await selectionOf(page), before.selection, 'the selection is as it was')
    // The press ended pick mode, so the next press is the board's again.
    const next = await cellAt(page, 3, 3)
    await page.mouse.click(next.x, next.y)
    assert.notDeepEqual(await selectionOf(page), before.selection, 'a later press selects')
    await context.close()
  })

  it('recounts from the cell under the pointer in pick mode, and restores the saved count off the grid', async () => {
    const { context, page } = await open()
    await startPick(page)
    const { x, y } = await cellAt(page, 3, 4)
    await page.mouse.move(x, y)
    await settleTo(() => texts(page, 'column'), range(-3, 7), 'columns count from the pointed cell')
    assert.deepEqual(await texts(page, 'row'), range(-2, 7), 'rows count from the pointed cell')
    assert.equal(await page.locator('.ui-pick-shade').count(), 1, 'the pointed cell is filled')
    await page.mouse.move(2, 2)
    await settleTo(() => texts(page, 'column'), range(1, 5), 'off the grid the saved count returns')
    assert.equal(await page.locator('.ui-pick-shade').count(), 0, 'the fill is gone')
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => k.includes('pick'))), false, 'pointing saved nothing')
    await context.close()
  })

  it('ends pick mode with nothing saved on Escape, on a press off every cell and on a press with another button', async () => {
    const { context, page } = await open()
    const inPickMode = () => page.evaluate(() => document.documentElement.classList.contains('ui-picking'))
    await startPick(page)
    assert.equal(await inPickMode(), true)
    await page.keyboard.press('Escape')
    assert.equal(await inPickMode(), false, 'Escape')
    await startPick(page)
    await page.mouse.click(2, 2)
    assert.equal(await inPickMode(), false, 'a press off the board')
    await startPick(page)
    const { x, y } = await cellAt(page, 3, 3)
    await page.mouse.click(x, y, { button: 'right' })
    assert.equal(await inPickMode(), false, 'a press with the secondary button')
    assert.deepEqual(await texts(page, 'column'), range(1, 5), 'nothing was picked')
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => k.includes('pick'))), false, 'nothing saved')
    await context.close()
  })

  it('survives a reload, and Reset returns the switch\'s rule and removes the saved row', async () => {
    const { context, page } = await open()
    await startPick(page)
    await press(page, 4, 3)
    await settleTo(() => texts(page, 'column'), range(-2, 7), 'picked')
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => texts(page, 'column'), range(-2, 7), 'the pick is back after a reload')
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await settleTo(() => texts(page, 'column'), range(1, 5), 'Reset')
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('chinstrap-solve-coordinates-pick-v1-'))), false, 'the row is gone')
    await context.close()
  })

  it('keeps the newest 50 puzzles\' picks, and opening a puzzle moves it to the newest end', async () => {
    const { context, page } = await open()
    await startPick(page)
    await press(page, 4, 3)
    await settleTo(() => texts(page, 'column'), range(-2, 7), 'picked')
    const mine = await page.evaluate(() => engine.getOriginalPuzzleId())
    await page.evaluate((id) => {
      const key = (n) => `chinstrap-solve-coordinates-pick-v1-${n}`
      const index = ['old-0', ...Array.from({ length: 49 }, (_, i) => `p${i}`)]
      for (const n of index) localStorage.setItem(key(n), JSON.stringify({ row: 1, col: 1 }))
      localStorage.removeItem(key(id))
      localStorage.setItem('chinstrap-solve-coordinates-pick-index-v1', JSON.stringify(index))
    }, mine)
    await startPick(page)
    await press(page, 3, 3)
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('chinstrap-solve-coordinates-pick-v1-')))
    assert.equal(keys.length, 50, 'fifty rows')
    assert.ok(!keys.includes(PICK_KEY('old-0')), 'the oldest puzzle\'s pick is gone')
    assert.ok(keys.includes(PICK_KEY(mine)), 'the open puzzle\'s pick is kept')
    // Opening a puzzle moves it to the newest end.
    await page.evaluate((id) => localStorage.setItem('chinstrap-solve-coordinates-pick-index-v1', JSON.stringify([id, 'p0', 'p1'])), mine)
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => page.evaluate(() => JSON.parse(localStorage.getItem('chinstrap-solve-coordinates-pick-index-v1')).at(-1)), mine, 'the opened puzzle is the newest')
    await context.close()
  })

  it('reads a saved pick outside the grid, or unreadable, as none and warns', async () => {
    const { context, page } = await open()
    const id = await page.evaluate(() => engine.getOriginalPuzzleId())
    await context.close()
    for (const saved of [JSON.stringify({ row: 40, col: 1 }), 'not json']) {
      const opened = await open({}, { ...ON, [PICK_KEY(id)]: saved })
      const warnings = []
      opened.page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()) })
      await opened.page.reload()
      await waitForDesk(opened.page)
      assert.deepEqual(await texts(opened.page, 'column'), range(1, 5), `${saved} reads as none`)
      assert.ok(warnings.some((w) => w.includes(PICK_KEY(id))), `${saved} warns`)
      await opened.context.close()
    }
  })
})

// The prompt of pick mode sits in the Board card's header (Chris, 2026-12-06, Decision 4), and Pick range's two presses.
describe('Pick range, the labelled cells (#697)', () => {
  const COLUMNS = 12
  const ROWS = 9
  const RANGE_KEY = (id) => `chinstrap-solve-coordinates-range-v1-${id}`
  const RANGE_INDEX = 'chinstrap-solve-coordinates-range-index-v1'
  // Every label on every side, the inner grid's rule off, so the labels are the grid's own columns and rows.
  const ON = { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.marker]: '1', 'chinstrap-solve-number-grid-only-v1': 'all', [COORDINATE_KEYS.sides]: '1' }
  const open = (options = {}, storage = ON) => openInsetBoard({ columns: COLUMNS, rows: ROWS, ring: 0, clue: false, ...options }, storage)
  const cellAt = cellOf(COLUMNS)
  const press = pressOf(cellAt)
  const labels = (page) => page.evaluate(labelsInPage)
  const texts = textsOf
  const openMenu = openCoordinatesMenu
  const startRange = async (page) => {
    await openMenu(page)
    await page.getByRole('button', { name: 'Pick range', exact: true }).click()
  }
  const stored = (page, prefix) => page.evaluate((p) => Object.keys(localStorage).filter((k) => k.startsWith(p)), prefix)
  const inPickMode = (page) => page.evaluate(() => document.documentElement.classList.contains('ui-picking'))

  it('leaves columns 10 to 12 with no top or bottom label for a range of r1c1 to r9c9, every other label and the gutter where they were', async () => {
    const { context, page } = await open()
    const before = await labels(page)
    assert.deepEqual(await texts(page, 'column'), range(1, 12))
    await startRange(page)
    await press(page, 0, 0)
    await press(page, 8, 8)
    await settleTo(() => texts(page, 'column'), range(1, 9), 'the top labels')
    assert.deepEqual(await texts(page, 'column', 'end'), range(1, 9), 'the bottom labels')
    assert.deepEqual(await texts(page, 'row'), range(1, 9), 'rows are all inside')
    const after = await labels(page)
    for (const l of after) {
      const was = before.find((b) => b.axis === l.axis && b.side === l.side && b.text === l.text)
      assert.ok(Math.abs(was.left - l.left) < 1 && Math.abs(was.top - l.top) < 1, `${l.axis} ${l.text} ${l.side} did not move`)
    }
    assert.equal(await page.locator('.ui-gutter-band').count(), 4, 'every band is still drawn')
    await context.close()
  })

  it('takes the two presses in either order, and Escape after the first saves nothing', async () => {
    const { context, page } = await open()
    await startRange(page)
    await press(page, 7, 8)
    assert.equal(await inPickMode(page), true, 'one press leaves the mode on')
    await press(page, 1, 0)
    await settleTo(() => texts(page, 'column'), range(1, 9), 'the reverse order: the columns from the later press\'s back to the earlier\'s')
    assert.deepEqual(await texts(page, 'row'), range(2, 7), 'the reverse order: the rows from the later press\'s back to the earlier\'s')
    assert.equal(await inPickMode(page), false)
    await openMenu(page)
    await page.getByRole('button', { name: 'Reset range', exact: true }).click()
    await settleTo(() => texts(page, 'column'), range(1, 12), 'Reset range')
    await startRange(page)
    await press(page, 2, 2)
    await page.keyboard.press('Escape')
    assert.equal(await inPickMode(page), false, 'Escape ends it')
    assert.deepEqual(await texts(page, 'column'), range(1, 12), 'nothing was cut')
    assert.deepEqual(await stored(page, 'chinstrap-solve-coordinates-range-v1-'), [], 'nothing saved')
    await startRange(page)
    await page.mouse.click(2, 2)
    assert.equal(await inPickMode(page), false, 'a press off every cell ends it')
    await context.close()
  })

  it('leaves the labels as saved through both presses, with only the fill following the pointer', async () => {
    const { context, page } = await open()
    await startRange(page)
    const same = async (what) => assert.deepEqual((await labels(page)).map((l) => [l.axis, l.side, l.text]), saved, what)
    await page.mouse.move(2, 2)
    const saved = (await labels(page)).map((l) => [l.axis, l.side, l.text])
    await press(page, 1, 1)
    await same('after the first press')
    const { x, y } = await cellAt(page, 3, 4)
    await page.mouse.move(x, y)
    await settleTo(async () => (await page.locator('.ui-pick-shade').boundingBox())?.width > 3 * (await cellSize(page)), true, 'the fill follows the pointer')
    await same('with the pointer over another cell')
    const shade = await page.locator('.ui-pick-shade').boundingBox()
    const cell = await cellSize(page)
    assert.ok(Math.abs(shade.width - 4 * cell) < 2 && Math.abs(shade.height - 3 * cell) < 2, 'the fill is the rectangle')
    await page.keyboard.press('Escape')
    await same('after Escape')
    await context.close()
  })

  it('survives a reload, and each Reset forgets only its own setting', async () => {
    const { context, page } = await open()
    await startRange(page)
    await press(page, 0, 0)
    await press(page, 8, 8)
    await openMenu(page)
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    await press(page, 1, 1)
    await settleTo(() => texts(page, 'column'), range(0, 9), 'the pick counts from column 2, the range keeps 9 columns')
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => texts(page, 'column'), range(0, 9), 'both are back after a reload')
    await openMenu(page)
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await settleTo(() => texts(page, 'column'), range(1, 9), 'Reset under row 1, column 1 keeps the range')
    assert.equal((await stored(page, 'chinstrap-solve-coordinates-range-v1-')).length, 1)
    await startRange(page)
    await press(page, 0, 0)
    await press(page, 8, 8)
    await openMenu(page)
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    await press(page, 1, 1)
    await openMenu(page)
    await page.getByRole('button', { name: 'Reset range', exact: true }).click()
    await settleTo(() => texts(page, 'column'), range(0, 12), 'Reset range keeps the pick')
    assert.equal((await stored(page, 'chinstrap-solve-coordinates-pick-v1-')).length, 1)
    assert.deepEqual(await stored(page, 'chinstrap-solve-coordinates-range-v1-'), [])
    await context.close()
  })

  it('keeps the newest 50 puzzles\' ranges, and reads a range outside the grid, or unreadable, as none and warns', async () => {
    const { context, page } = await open()
    await startRange(page)
    await press(page, 0, 0)
    await press(page, 4, 4)
    await settleTo(() => texts(page, 'column'), range(1, 5), 'ranged')
    const mine = await page.evaluate(() => engine.getOriginalPuzzleId())
    await page.evaluate(([id, indexKey]) => {
      const index = ['old-0', ...Array.from({ length: 49 }, (_, i) => `p${i}`)]
      for (const n of index) localStorage.setItem(`chinstrap-solve-coordinates-range-v1-${n}`, JSON.stringify({ row1: 1, col1: 1, row2: 2, col2: 2 }))
      localStorage.removeItem(`chinstrap-solve-coordinates-range-v1-${id}`)
      localStorage.setItem(indexKey, JSON.stringify(index))
    }, [mine, RANGE_INDEX])
    await startRange(page)
    await press(page, 0, 0)
    await press(page, 3, 3)
    const keys = await stored(page, 'chinstrap-solve-coordinates-range-v1-')
    assert.equal(keys.length, 50, 'fifty rows')
    assert.ok(!keys.includes(RANGE_KEY('old-0')), 'the oldest puzzle\'s range is gone')
    assert.ok(keys.includes(RANGE_KEY(mine)), 'the open puzzle\'s range is kept')
    await context.close()
    for (const saved of [JSON.stringify({ row1: 0, col1: 0, row2: 40, col2: 2 }), 'not json']) {
      const opened = await open({}, { ...ON, [RANGE_KEY(mine)]: saved })
      const warnings = []
      opened.page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()) })
      await opened.page.reload()
      await waitForDesk(opened.page)
      assert.deepEqual(await texts(opened.page, 'column'), range(1, 12), `${saved} reads as none`)
      assert.ok(warnings.some((w) => w.includes(RANGE_KEY(mine))), `${saved} warns`)
      await opened.context.close()
    }
  })

  it('draws no selection band for a row or column outside the range, each axis on its own', async () => {
    const { context, page } = await open({}, { ...ON, 'chinstrap-solve-hover-band-v1': '1' })
    await startRange(page)
    await press(page, 0, 0)
    await press(page, 8, 8)
    await settleTo(() => texts(page, 'column'), range(1, 9), 'ranged')
    await useTool(page, { mode: 'sudoku', submode: '1' })
    const banded = () => page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => `${n.dataset.axis} ${n.textContent}`))
    const outside = await cellAt(page, 2, 10)
    await page.mouse.click(outside.x, outside.y)
    await afterChange(page)
    assert.deepEqual([...new Set(await banded())].sort(), ['row 3'], 'the row inside is banded, the column cut is not')
    const inside = await cellAt(page, 2, 3)
    await page.mouse.click(inside.x, inside.y)
    await afterChange(page)
    assert.deepEqual([...new Set(await banded())].sort(), ['column 4', 'row 3'])
    await context.close()
  })

  it('is disabled with the coordinates off, with a reason on the button', async () => {
    const { context, page } = await open({}, {})
    await openMenu(page)
    for (const name of ['Pick range', 'Reset range']) {
      const button = page.getByRole('button', { name, exact: true })
      assert.equal(await button.isDisabled(), true, name)
      assert.match(await button.getAttribute('title'), /coordinates on/)
    }
    await context.close()
  })

  describe('the instruction line, in the Board card\'s header (Decision 4)', () => {
    const lineOf = (page) => page.evaluate(() => {
      const line = document.querySelector('.ui-card-board .ui-head .ui-pick-line')
      if (!line || line.hidden) return null
      const box = line.getBoundingClientRect()
      const head = line.closest('.ui-head')
      const kids = [...head.children].filter((n) => n !== line && !n.hidden && n.getBoundingClientRect().width > 0)
      return {
        text: line.textContent,
        cut: line.scrollWidth > line.clientWidth,
        covers: [...document.querySelectorAll('.ui-grid-coordinate')].filter((n) => { const r = n.getBoundingClientRect(); return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top }).length,
        overlaps: kids.filter((n) => { const r = n.getBoundingClientRect(); return r.left < box.right - 0.5 && r.right > box.left + 0.5 }).map((n) => n.tagName),
        afterTitle: Boolean(head.querySelector('h2').compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING) && Boolean(line.compareDocumentPosition(head.querySelector('.ui-zoom')) & Node.DOCUMENT_POSITION_FOLLOWING),
        insideHead: box.top >= head.getBoundingClientRect().top && box.bottom <= head.getBoundingClientRect().bottom
      }
    })

    it('fits the header at 1366 x 768 with the add-rows icon, the Surface button and the zoom group, wrapping nothing and covering no control', async () => {
      const link = await linkFromNewBoard(browser(), insetFrameBoardInPage, { columns: COLUMNS, rows: ROWS, ring: 0, clue: false })
      const { context, page } = await openSolvePage(browser(), link, { served: true, look: 'new', storage: ON, contextOptions: { viewport: { width: 1366, height: 768 } } })
      await startRange(page)
      const lines = [await lineOf(page)]
      await press(page, 0, 0)
      lines.push(await lineOf(page))
      await press(page, 8, 8)
      await openMenu(page)
      await page.getByRole('button', { name: 'Pick', exact: true }).click()
      lines.push(await lineOf(page))
      for (const line of lines) {
        assert.equal(line.cut, false, `${line.text} is whole`)
        assert.deepEqual(line.overlaps, [], `${line.text} covers no control`)
        assert.equal(line.covers, 0, `${line.text} covers no label`)
      }
      await context.close()
    })

    for (const theme of ['light', 'dark']) {
      it(`shows each press's line beside BOARD and covers no label, in ${theme}`, async () => {
        const { context, page } = await open()
        await showTheme(page, theme)
        const expected = ['Click the first labelled cell · Esc', 'Click the last labelled cell · Esc']
        await startRange(page)
        for (const text of expected) {
          const line = await lineOf(page)
          assert.equal(line.text, text)
          assert.equal(line.afterTitle, true, 'between the BOARD title and the zoom buttons')
          assert.equal(line.insideHead, true)
          assert.equal(line.covers, 0, 'no label span is covered')
          assert.deepEqual(line.overlaps, [], 'no control is covered')
          assert.equal(line.cut, false, 'the text fits')
          if (text === expected[0]) await press(page, 0, 0)
        }
        await press(page, 8, 8)
        assert.equal(await lineOf(page), null, 'the line goes with the mode')
        await openMenu(page)
        await page.getByRole('button', { name: 'Pick', exact: true }).click()
        const line = await lineOf(page)
        assert.equal(line.text, 'Click a cell for row 1, column 1 · Esc')
        assert.equal(line.covers, 0)
        assert.deepEqual(line.overlaps, [])
        assert.equal(line.cut, false)
        await context.close()
      })
    }
  })
})
