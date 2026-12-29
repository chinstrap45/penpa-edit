// One typical case per feature of the board coordinates, run on every PR (#972). The sweeps across sizes, ranges, grids and looks
// are in the other board-coordinates live files, the nightly tier's (`live/run-live.mjs`). The shared reads are in board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it, afterEach } from 'node:test'
import { useBrowser, solveLinkOfImport, labelsInPage, waitForDesk, COORDINATE_KEYS, openSolvePage, openSettings, showSection, flipSwitch, closeSettings, flipSettingsSwitch, cellSize, afterChange, useTool, savedSetting, typedDigits, pressInView, openView } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { framedGridLink, SWITCH, SLACK_PX, readCells, bodyViewInPage, gutterPx, bandsInPage, showTheme, assertLabelsReadable, zoomIn, scrollThird, boardLinkOf, scrollBoard, assertBandsMatch, acrossTopBand, boardState, scrollPlace, afterFollow, assertCursorClear, assertAligned, switchChecked, assertRowNumbers, setSize, own, assertNumbersPenpasLines, boardBoxesInPage, isCropped, assertLabelsOffTheCells, CROP_SWITCH, isCropSwitchChecked, openInsetBoard, cellOf, pressOf, textsOf, range, SELECT_TOOL, bandedInPage, labelNames, cellPoint, bandedAs, named, readLook, isOpen, pressed, sidesOf, settingsSwitch, openMenuByArrow, press, button, SURFACE, openNineByNine, selectCell, startPick, startRange, openNumberedInsetBoard, openCornerNamed, selectCells, nameIn, keepNodes, keptNodes, CROSS, placesOf, assertBandEven } from './board-coordinates.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)
const KEYS = COORDINATE_KEYS

describe('the gutter bands behind labels slid over the board (#632)', () => {
  const openZoomed = async () => {
    const opened = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(opened.page, SWITCH)
    await zoomIn(opened.page)
    return opened
  }

  it('has its bands in place as the scroll and the zoom move them, before another frame', async () => {
    const { context, page } = await openZoomed()
    const atScroll = await scrollThird(page, bandsInPage)
    assertBandsMatch(atScroll, await page.evaluate(bodyViewInPage), 'as the scroll event ends')
    await openView(page)
    const zoomOut = await page.getByRole('button', { name: 'Zoom out' }).elementHandle()
    const atZoom = await page.evaluate(([button, read]) => {
      button.click()
      // eslint-disable-next-line no-new-func -- runs a function's source in the page
      return new Function(`return (${read})()`)()
    }, [zoomOut, bandsInPage.toString()])
    assertBandsMatch(atZoom, await page.evaluate(bodyViewInPage), 'as the zoom click returns')
    await context.close()
  })

  it('takes a press on a band, by either button, and leaves the cell under it alone in Surface', async () => {
    const { context, page } = await openZoomed()
    await useTool(page, SURFACE)
    const { under } = await acrossTopBand(page)
    await page.evaluate(() => {
      window.prevented = {}
      for (const type of ['mousedown', 'contextmenu']) document.addEventListener(type, (e) => { window.prevented[type] = e.defaultPrevented })
    })
    const before = await boardState(page)
    for (const button of ['left', 'right']) {
      await page.mouse.click(under.x, under.y, { button })
      await afterChange(page)
      assert.equal(await boardState(page), before, `a ${button} press on the band`)
    }
    assert.deepEqual(await page.evaluate(() => window.prevented), { mousedown: true, contextmenu: true }, 'no text selection, autoscroll or browser menu from a band')
    await context.close()
  })

  it('scrolls when ArrowDown moves the cursor to a cell that shows whole but reaches under the bottom band', async () => {
    const [far, near] = ['bottom', 'top']
    const { context, page } = await openZoomed()
    await useTool(page, SELECT_TOOL)
    await scrollBoard(page, 0.5, 0.5)
    const view = await page.evaluate(bodyViewInPage)
    const ends = Object.values((await readCells(page)).cells).map((c) => c[far]).filter((end) => end < view[far])
    await page.evaluate((by) => { document.querySelector('section[aria-label="Board"] .ui-body').scrollTop += by }, Math.max(...ends) - view[far] + 5)
    await afterChange(page)
    const aligned = await page.evaluate(bodyViewInPage)
    const cells = Object.values((await readCells(page)).cells)
    const size = cells[0][far] - cells[0][near]
    const point = { x: (aligned.left + aligned.right) / 2, y: aligned[far] - 5 - size * 1.5 }
    await page.mouse.click(point.x, point.y)
    await afterFollow(page)
    const before = await scrollPlace(page)
    await page.keyboard.press('ArrowDown')
    await afterFollow(page)
    assert.notDeepEqual(await scrollPlace(page), before, 'the card scrolls')
    await assertCursorClear(page, 'ArrowDown')
    await context.close()
  })
})

describe('the labels on the grids Penpa+ draws', () => {
  it('show 1-9 on a sudoku at Fit and after zooming in twice, and the setting survives a reload', async () => {
    const { context, page } = await openSolvePage(browser(), await solveLinkOfImport(browser(), IMPORTS['sudoku-9x9']), { served: true })
    const cellWithout = await cellSize(page)
    await flipSettingsSwitch(page, SWITCH)
    assert.ok(await cellSize(page) < cellWithout, 'Fit gives the numbers their room, so the cells get smaller')
    const body = await page.evaluate(() => { const b = document.querySelector('section[aria-label="Board"] .ui-body'); return { w: b.scrollWidth - b.clientWidth, h: b.scrollHeight - b.clientHeight } })
    assert.deepEqual(body, { w: 0, h: 0 }, 'the Board card does not scroll at Fit')
    await assertAligned(page, 9, 9)
    const card = await page.evaluate(() => document.querySelector('section[aria-label="Board"]').getBoundingClientRect().toJSON())
    for (const l of await page.evaluate(labelsInPage)) {
      assert.ok(l.left >= card.left && l.right <= card.right && l.top >= card.top && l.bottom <= card.bottom, `label ${l.axis} ${l.text} is inside the Board card`)
    }
    await pressInView(page, 'Zoom in')
    await pressInView(page, 'Zoom in')
    await assertAligned(page, 9, 9)
    await pressInView(page, 'Fit')
    await assertAligned(page, 9, 9)
    await page.reload()
    await waitForDesk(page)
    await settleTo(async () => (await page.evaluate(labelsInPage)).length, 36, 'the labels are back after a reload')
    await assertAligned(page, 9, 9)
    assert.equal(await switchChecked(page), true, 'the switch is on after a reload')
    await context.close()
  })

  it('read at WCAG AA against what is behind them in both themes, on all four sides of a framed grid', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertLabelsReadable(page)
    await context.close()
  })

  it('turn a square puzzle opened with the setting on into row numbers and letters when the next puzzle is a hexagon grid', async () => {
    const square = await boardLink({ columns: 6, rows: 6 })
    const hex = await boardLink({ columns: 6, rows: 6, gridtype: 'hex' })
    const { context, page } = await openSolvePage(browser(), square, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    assert.equal((await page.evaluate(labelsInPage)).length, 24)
    const here = page.url().split('#')[0]
    await page.goto('about:blank')
    await page.goto(here + hex)
    await waitForDesk(page)
    await assertRowNumbers(page, 8, 11)
    await context.close()
  })
})

describe('the dividers between crowded labels (#706)', () => {
  it('go when the labels shrink away from each other and come back when they grow', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 36, rows: 36 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const count = () => page.evaluate(() => document.querySelectorAll('.ui-gutter-divider').length)
    await setSize(page, 140)
    assert.ok(await count() > 0)
    await setSize(page, 20)
    await settleTo(count, 0, 'a small size removes them')
    await setSize(page, 140)
    await settleTo(async () => (await count()) > 0, true, 'a large size brings them back')
    await context.close()
  })
})

describe('a grid whose cells reach into its blank space (#702)', () => {
  it('numbers the row of cells put back into the bottom blank space', async () => {
    const link = await boardLink({ columns: 7, rows: 8, space: [0, 2, 0, 0], added: ['b'] })
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertNumbersPenpasLines(page)
    assert.deepEqual(await textsOf(page, 'row'), range(1, 7), 'the six rows of the grid and the one put back')
    await context.close()
  })
})

describe('"Number the inner grid only" on a framed grid (#348)', () => {
  const SIDES = ['start', 'end']

  it('numbers the framed grid 1 to 9 on all four sides, with no number on the clue margin', async () => {
    const { context, page } = await openSolvePage(browser(), await framedGridLink(browser()), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const labels = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate')].map((n) => ({ text: n.textContent, axis: n.dataset.axis, side: n.dataset.side })))
    for (const axis of ['column', 'row']) for (const side of SIDES) assert.deepEqual(own(labels, axis, side).map((l) => l.text), range(1, 9), `${axis} labels on the ${side} side`)
    await context.close()
  })
})

describe('the band the labels sit in (#1261)', () => {
  it('is as deep outside a label as inside, and an X and a digit the solver puts on the frame move and resize nothing', async () => {
    const { context, page } = await openNineByNine(browser())
    await assertBandEven(page, '9x9')
    // One px more a cell is 10 px more board, half a cell of margin on each side included, and up to 2 px more gutter.
    const spare = await page.evaluate(() => {
      const { w, h } = window.boardView.bodyRoom()
      const { width, height } = document.querySelector('.ui-coordinates-on').getBoundingClientRect()
      return Math.min(w - width, h - height)
    })
    assert.ok(spare >= 0 && spare < 12, `the cells are as large as the card allows: ${spare} px to spare`)
    const before = await placesOf(page)
    await page.evaluate((cross) => {
      const cell = pu.point[pu.centerlist[0]]
      const on = (dx, dy) => pu.point.findIndex((p) => Math.abs(p.x - cell.x - dx * pu.size) < 1 && Math.abs(p.y - cell.y - dy * pu.size) < 1)
      pu.pu_a.lineE[on(0, -0.5)] = cross
      pu.pu_a.number[on(-0.5, 0)] = ['8', 1, '1']
      pu.redraw()
    }, CROSS)
    await afterChange(page)
    assert.equal(await page.locator('.ui-frame-marks').isVisible(), true, 'both are drawn over the band')
    assert.deepEqual(await placesOf(page), before)
    await context.close()
  })
})

describe('the labels of a zoomed and scrolled board', () => {
  it('keeps the far labels at the card\'s right and bottom edges when the board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await zoomIn(page)
    await scrollThird(page)
    const view = await page.evaluate(bodyViewInPage)
    const far = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'end')
    assert.equal(far.length, 18)
    const gutter = await gutterPx(page)
    for (const l of far) {
      if (l.axis === 'column') assert.ok(l.bottom <= view.bottom + SLACK_PX && l.bottom >= view.bottom - gutter - SLACK_PX, `column ${l.text} sits at the card's bottom edge: ${l.bottom} vs ${view.bottom}`)
      else assert.ok(l.right <= view.right + SLACK_PX && l.right >= view.right - gutter - SLACK_PX, `row ${l.text} sits at the card's right edge: ${l.right} vs ${view.right}`)
    }
    await context.close()
  })
})

describe('"Crop a blank border" (#502, #508)', () => {
  it('"Crop a blank border" is on at first, and turning it off shows the whole canvas with its ring and refits at once (#508)', async () => {
    const { context, page } = await openNumberedInsetBoard(browser(), { columns: 11, rows: 11, ring: 1 })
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
    await assertLabelsOffTheCells(page, 'switch off')
    await context.close()
  })
})

describe('Pick, a chosen cell as row 1, column 1 (#696, #698)', () => {
  const PICK_ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1' }
  const withLetters = { ...PICK_ON, 'chinstrap-solve-coordinates-letters-v1': '1' }
  // A clue on the ring, so the ring is not cropped away.
  const open = (options = {}, storage = PICK_ON) => openInsetBoard(browser(), { columns: 7, rows: 7, ring: 1, clue: true, ...options }, storage)
  const press = pressOf(cellOf(7))
  const texts = textsOf
  it('makes the pressed cell row 1, column 1 with the inner grid only on: rows and columns before it read 0, -1, and the ring is labelled', async () => {
    const { context, page } = await open()
    assert.deepEqual(await texts(page, 'column'), range(1, 5), 'the inner grid is numbered 1 to 5 before the pick')
    await startPick(page)
    await press(page, 4, 3)
    await settleTo(() => texts(page, 'column'), range(-2, 7), 'columns count from the picked column, the ring included')
    assert.deepEqual(await texts(page, 'row'), range(-3, 7), 'rows count from the picked row')
    await context.close()
  })

  it('Letters on: the labels before 1 are letters, the lowest A, and the inner grid and the far ring keep their numbers (#698)', async () => {
    const { context, page } = await open({}, withLetters)
    await startPick(page)
    await press(page, 2, 2)
    await settleTo(() => texts(page, 'column'), ['A', 'B', '1', '2', '3', '4', '5'], 'two columns before 1 are two distinct letters, B nearest 1')
    assert.deepEqual(await texts(page, 'row'), ['A', 'B', '1', '2', '3', '4', '5'], 'rows')
    await context.close()
  })
})

describe('Pick range, the labelled cells (#697)', () => {
  // The inner grid's rule off, so the labels are the grid's own columns and rows.
  const RANGE_ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1', 'chinstrap-solve-number-grid-only-v1': 'all', [KEYS.sides]: '1' }
  const open = () => openInsetBoard(browser(), { columns: 12, rows: 9, ring: 0, clue: false }, RANGE_ON)
  const press = pressOf(cellOf(12))
  const labels = (page) => page.evaluate(labelsInPage)
  const texts = textsOf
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
})

describe('the selection band behind the labels (#527)', () => {
  it('bands the selected cell\'s column and row labels on all four sides, and moves with the selection', async () => {
    const { context, page } = await openNineByNine(browser())
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'no band before anything is selected')
    await selectCell(page, 5, 3)
    assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
    await selectCell(page, 2, 8)
    assert.deepEqual(await bandedAs(page, labelNames(2, 8)), labelNames(2, 8))
    await context.close()
  })

  it('bands the row and column of the cell pressed, until the next press moves it', async () => {
    const { context, page } = await openNineByNine(browser())
    await useTool(page, SURFACE)
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'nothing before a press')
    await press(page, await cellPoint(page, 5, 3))
    assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
    await press(page, await cellPoint(page, 2, 8))
    assert.deepEqual(await bandedAs(page, labelNames(2, 8)), labelNames(2, 8))
    await context.close()
  })
})

describe('the corner name of the selected cells (#699)', () => {
  it('names one cell by its row and column, and two by their count', async () => {
    const { context, page } = await openCornerNamed(browser())
    await selectCells(page, [[5, 3]])
    await named(page, 'r3c5')
    await selectCells(page, [[5, 3], [6, 3]])
    await named(page, '2 cells')
    await context.close()
  })
})

describe('the board coordinates\' look (#694)', () => {
  const OLD_GUTTER = 'rgb(228, 225, 216)'
  const FIELDS = ['Coordinate colour', 'Coordinate background colour (light theme)', 'Highlight colour']
  const open = async (storage) => openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true, look: 'new', storage })

  it('migrates a browser that had the coordinates on to today\'s look, once', async () => {
    const { context, page } = await open({ [KEYS.coordinates]: '1' })
    const look = await readLook(page)
    assert.deepEqual(look.sides, ['end', 'start'])
    const cell = await page.evaluate(() => engine.getGridArea().cellWidth)
    assert.ok(Math.abs(look.fontSize - 0.5 * cell) < 0.01, `the old 19px is 100%: ${look.fontSize}`)
    assert.equal(look.color, 'rgb(17, 24, 39)')
    assert.equal(look.weight, '700')
    assert.equal(look.ground, OLD_GUTTER)
    assert.equal(look.gutter, Math.round(look.fontSize * 30 / 19))
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEYS.coordinates), null, 'the old key is gone')
    await showTheme(page, 'dark')
    assert.equal((await readLook(page)).color, 'rgb(243, 244, 246)', 'today\'s ink in dark')
    await page.evaluate(() => window.boardView.setLook('size', 75))
    await page.reload()
    await waitForDesk(page)
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), 75, 'a change sticks and the step does not run again')
    await context.close()
  })

  it('applies a field as it changes, and each Default button puts its field back and leaves its setting out', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await openSettings(page)
    await showSection(page, 'Page')
    const size = page.getByRole('slider', { name: 'Coordinate font size' })
    const before = (await readLook(page)).fontSize
    await size.fill('125')
    await settleTo(async () => (await readLook(page)).fontSize > before, true, 'the size applies')
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), 125)
    await size.locator('xpath=..').getByRole('button', { name: 'Default' }).click()
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), null, 'Default leaves the setting out')
    assert.equal(await size.inputValue(), '60')
    const keys = ['coordinatesInk', 'coordinatesBand', 'coordinatesHighlight']
    for (const [i, label] of FIELDS.entries()) {
      const picker = page.locator(`wa-dialog[open] input[aria-label="${label}"]`)
      await picker.fill('#123456')
      assert.equal(await savedSetting(page, keys[i]), '#123456', label)
      await picker.locator('xpath=..').getByRole('button', { name: 'Default' }).click()
      assert.equal(await savedSetting(page, keys[i]), null, `${label}: Default leaves the setting out`)
    }
    assert.equal((await readLook(page)).color, 'rgb(138, 138, 138)')
    await context.close()
  })
})

describe('the Board coordinates button and its menu (#695)', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })
  const ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1' }
  const open = async (storage) => openSolvePage(browser(), await boardLink({ columns: 25, rows: 25 }), { served: true, look: 'new', storage })

  it('a click toggles the labels, shows pressed, agrees with Settings and survives a reload, and never opens the menu', async () => {
    opened = await open()
    const { page } = opened
    assert.equal(await pressed(page), 'false')
    await openView(page)
    await button(page).click()
    await settleTo(() => pressed(page), 'true')
    assert.equal(await savedSetting(page, 'coordinates'), true)
    assert.deepEqual(await sidesOf(page), ['start'])
    assert.equal(await isOpen(page), false, 'a plain click does not open the menu')
    await openSettings(page)
    assert.equal(await settingsSwitch(page).evaluate((node) => node.checked), true, 'Settings\' switch agrees')
    await page.keyboard.press('Escape')
    await page.reload()
    await settleTo(() => pressed(page), 'true', 'the state survives a reload')
    await openView(page)
    await button(page).click()
    await settleTo(() => pressed(page), 'false')
    assert.equal(await savedSetting(page, 'coordinates'), null)
  })

  it('a Sides chip changes the sides at once, saves, and leaves the menu open', async () => {
    opened = await open(ON)
    const { page } = opened
    // A large label's gutter is more than the px a whole-pixel cell leaves spare.
    await setSize(page, 140)
    await openMenuByArrow(page)
    const two = page.getByRole('button', { name: '2 sides', exact: true })
    const four = page.getByRole('button', { name: '4 sides', exact: true })
    assert.equal(await two.getAttribute('aria-pressed'), 'true')
    assert.equal(await four.getAttribute('aria-pressed'), 'false')
    const before = await cellSize(page)
    await four.click()
    await settleTo(() => sidesOf(page), ['end', 'start'])
    assert.equal(await savedSetting(page, 'farLabels'), true)
    assert.equal(await four.getAttribute('aria-pressed'), 'true')
    assert.equal(await two.getAttribute('aria-pressed'), 'false')
    await settleTo(async () => (await cellSize(page)) < before, true, 'the board refits in the room the far labels take')
    assert.equal(await isOpen(page), true)
    await two.click()
    await settleTo(() => sidesOf(page), ['start'])
    assert.equal(await savedSetting(page, 'farLabels'), null)
  })
})

describe('the labels are kept while only the selection moves (#1038)', () => {
  const allKept = { labels: 36, same: 36, added: 0 }

  it('keeps the same label nodes over an arrow key and a digit, moving the highlight and naming the new cell', async () => {
    const { context, page } = await openCornerNamed(browser())
    await selectCell(page, 5, 3)
    await named(page, 'r3c5')
    await keepNodes(page)
    await page.keyboard.press('ArrowRight')
    await named(page, 'r3c6')
    assert.deepEqual(await bandedAs(page, labelNames(6, 3)), labelNames(6, 3))
    await page.keyboard.press('ArrowDown')
    await named(page, 'r4c6')
    assert.deepEqual(await keptNodes(page), allKept, 'after the arrow keys')
    await useTool(page, { mode: 'number', submode: '1' })
    await page.keyboard.press('5')
    await settleTo(() => typedDigits(page), ['5'], 'the digit is typed')
    await afterChange(page)
    assert.deepEqual(await bandedAs(page, labelNames(6, 4)), labelNames(6, 4))
    assert.equal(await page.evaluate(nameIn), 'r4c6')
    assert.deepEqual(await keptNodes(page), allKept, 'after the digit')
    await context.close()
  })
})
