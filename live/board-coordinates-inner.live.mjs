// The "Number the inner grid only" switch of the board coordinates: on a grid inside a thick frame with outside clues around it, and on a
// thick frame inset in the grid by an unframed ring of cells. Label positions are read against the cells Penpa+ draws. The shared reads are in
// board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardCanvasInPage, linkFromNewBoard, insetFrameBoardInPage, labelsInPage, openSolvePage, useBrowser, waitForDesk, openSettings, showSection, flipSwitch, flipSettingsSwitch, closeSettings, cellSize, setTool, afterChange, THEME_KEY } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { FRAMED_GRID_LINK } from './framed-grid-link.mjs'
import { BOXED_SPACE_LINK } from './boxed-space-link.mjs'
import { SWITCH, FAR_SWITCH, SELECTION_SWITCH, SLACK_PX, DRAWN_SLACK_PX, boardLinkOf, readCells, bodyViewInPage, GUTTER_PX, assertLabelsReadable, zoomIn, scrollThird } from './board-coordinates.mjs'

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

describe('Board coordinates on a grid whose cells reach into its blank space (#702)', () => {
  // Runs in the page: a New Grid of `columns` x `rows` with `space` blank lines on each side ([top, bottom, left, right]), and, for
  // each side in `added`, the line of cells just past the grid put back, as Box mode does. Returns the link of it.
  function spacedBoardInPage ({ columns, rows, space, added }) {
    document.getElementById('gridtype').value = 'square'
    UserSettings.gridtype = 'square'
    document.getElementById('nb_size1').value = columns
    document.getElementById('nb_size2').value = rows
    space.forEach((n, i) => { document.getElementById(`nb_space${i + 1}`).value = n })
    create_newboard()
    const [top, bottom, left, right] = pu.space
    const [firstRow, lastRow] = [2 + top, pu.ny0 - 3 - bottom]
    const [firstColumn, lastColumn] = [2 + left, pu.nx0 - 3 - right]
    const line = { t: [firstRow - 1, firstRow - 1, firstColumn, lastColumn], b: [lastRow + 1, lastRow + 1, firstColumn, lastColumn], l: [firstRow, lastRow, firstColumn - 1, firstColumn - 1], r: [firstRow, lastRow, lastColumn + 1, lastColumn + 1] }
    for (const side of added) {
      const [fromRow, toRow, fromColumn, toColumn] = line[side]
      for (let j = fromRow; j <= toRow; j++) for (let i = fromColumn; i <= toColumn; i++) pu.centerlist.push(i + j * pu.nx0)
    }
    pu.centerlist.sort((a, b) => a - b)
    const url = pu.maketext_solve()
    return url.slice(url.indexOf('#'))
  }

  const sorted = (set) => [...set].sort((a, b) => a - b)
  const numbers = (n) => Array.from({ length: n }, (_, i) => String(i + 1))

  // Every row and column Penpa+ draws is numbered, on the start side, beside or over its cells.
  async function assertNumbersPenpasLines (page) {
    const { cells } = await readCells(page)
    const keys = Object.keys(cells).map((k) => k.split(',').map(Number))
    const rows = sorted(new Set(keys.map(([r]) => r)))
    const columns = sorted(new Set(keys.map(([, c]) => c)))
    const labels = await page.evaluate(labelsInPage)
    const own = (axis, side) => labels.filter((l) => l.axis === axis && l.side === side)
    for (const side of ['start', 'end']) {
      assert.deepEqual(own('row', side).map((l) => l.text), numbers(rows.length), `row labels on the ${side} side`)
      assert.deepEqual(own('column', side).map((l) => l.text), numbers(columns.length), `column labels on the ${side} side`)
    }
    own('row', 'start').forEach((l, j) => {
      const cell = cells[`${rows[j]},${columns[0]}`]
      assert.ok(Math.abs(l.cy - (cell.top + cell.bottom) / 2) <= SLACK_PX, `row ${j + 1} label is beside its row: ${l.cy} vs ${(cell.top + cell.bottom) / 2}`)
    })
    own('column', 'start').forEach((l, i) => {
      const cell = cells[`${rows[0]},${columns[i]}`]
      assert.ok(Math.abs(l.cx - (cell.left + cell.right) / 2) <= SLACK_PX, `column ${i + 1} label is over its column: ${l.cx} vs ${(cell.left + cell.right) / 2}`)
    })
  }

  it('numbers all 12 rows of the reported puzzle, the last on the row with the two 4 clues', async () => {
    const { context, page } = await openSolvePage(browser(), BOXED_SPACE_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertNumbersPenpasLines(page)
    const labels = await page.evaluate(labelsInPage)
    assert.deepEqual(labels.filter((l) => l.axis === 'row' && l.side === 'start').map((l) => l.text), numbers(12), 'rows 1 to 12')
    assert.deepEqual(labels.filter((l) => l.axis === 'column' && l.side === 'start').map((l) => l.text), numbers(12), 'columns 1 to 12')
    await context.close()
  })

  for (const [side, space] of [['top', [2, 0, 0, 0]], ['bottom', [0, 2, 0, 0]], ['left', [0, 0, 2, 0]], ['right', [0, 0, 0, 2]]]) {
    it(`numbers exactly Penpa+'s rows and columns on a New Grid with blank space on the ${side}`, async () => {
      const link = await linkFromNewBoard(browser(), spacedBoardInPage, { columns: 7, rows: 8, space, added: [] })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await assertNumbersPenpasLines(page)
      await context.close()
    })

    it(`numbers a line of cells Box mode put back into the blank space on the ${side}`, async () => {
      const link = await linkFromNewBoard(browser(), spacedBoardInPage, { columns: 7, rows: 8, space, added: [side[0]] })
      const { context, page } = await openSolvePage(browser(), link, { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await flipSettingsSwitch(page, 'Number the inner grid only')
      await assertNumbersPenpasLines(page)
      const labels = await page.evaluate(labelsInPage)
      const axis = side === 'top' || side === 'bottom' ? 'row' : 'column'
      assert.equal(labels.filter((l) => l.axis === axis && l.side === 'start').length, (axis === 'row' ? 8 : 7) - 1, `one line of the 2 blank ${axis}s is back`)
      await context.close()
    })
  }
})
