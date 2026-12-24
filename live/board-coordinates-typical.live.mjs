// One typical case per feature of the board coordinates, run on every PR (#972). The sweeps across sizes, ranges, grids and looks
// are in the other board-coordinates live files, the nightly tier's (`live/run-live.mjs`). The shared reads are in board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it, afterEach } from 'node:test'
import { useBrowser, linkFromNewBoard, solveLinkOfImport, insetFrameBoardInPage, labelsInPage, waitForDesk, COORDINATE_KEYS, openSolvePage, openSettings, showSection, flipSwitch, closeSettings, flipSettingsSwitch, cellSize, afterChange, useTool, savedSetting } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { FRAMED_GRID_LINK } from './framed-grid-link.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { SWITCH, CORNER_SWITCH, SLACK_PX, readCells, bodyViewInPage, GUTTER_PX, bandsInPage, showTheme, assertLabelsReadable, zoomIn, scrollThird, boardLinkOf, scrollBoard, assertBandsMatch, acrossTopBand, boardState, scrollPlace, afterFollow, assertCursorClear, assertAligned, switchChecked, assertRowNumbers, setSize, numbers, own, assertNumbersPenpasLines, boardBoxesInPage, isCropped, assertLabelsOffTheBoard, CROP_SWITCH, isCropSwitchChecked, openInsetBoard, cellOf, pressOf, textsOf, range, openCoordinatesMenu, SELECT_TOOL, bandedInPage, labelNames, cellPoint, bandedAs, named, readLook, isOpen, pressed, sidesOf, settingsSwitch, openMenuByArrow, press, button } from './board-coordinates.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)
const KEYS = COORDINATE_KEYS

// The solve link of "Surf/Masu-No-Mura Permaculture" (#702): a 12 x 12 grid in a canvas of 16 x 18 cells, `pu.space` [0, 3, 0, 0], whose saved
// cell list holds a 12th row inside that bottom space (Box mode put a row of cells back), the one with two 4 clues. Its path is relative.
const BOXED_SPACE_LINK = '?m=solve&p=5VZtb9s4DP6eXyEYGLBhamc7TpoYuB3St73c2nVri94SFIXqKIk628rJctKm2H77KNpJZCctbsB9OzhW5EcU+ZCiSWf/5Exx6vnUC2izQ13qwRV0A9rac2ngN/F2y+tC6JiH5DxXozcnLMt3TuXOSa4YOeMqYVEe6xyU9XI9kSokFxNO9qX8Tq4eVELpoZiJISca0LESQyJSLYmeSyIVyI9lyuL4gUQyTXmk+ZAAL5a98A+ITDmRIzKfiGhCRjKO5TxDDkTlMc8IS4eoVcKgamLvgSU5lQRZovjuC/8QfmY/eDJhQCmTCScRj+OMZDls1hOmCWcwW7MZK5lPDY3MbBmW4iIzUEnQcIDVKVAaixlPicx1Zrsckh6JBQhnfJzwVBPFp4pnMAMnjJaduRHPtGJiPNFkyvTEKAY2McRCY7TQsAmLcZuRVMKOih44g9Ss3yqWRhMMoCI8HU4lRHyXfJWaaSHTIm6Kj2JwsHhWnEzhIIUGh3fJQZyDJxFLU6nJLboGji8t8xlXD88dnSGep5VogYBmAizxexZp2GECF4EZo9QEacbgYX3WllsYW7HorwJtTJRHaZ/xtiOFLDMHChyrhzeSKinO7hkvjK+pJP69D3TGECdz5kBJKA7Chb6nYoWbRToUEdNFFmQ5WFw7gNljHlaBKmxkJM9EOsall5B28KIEr0rWQ8GWVNnwjkUmj8yLBKImlLvk5cUEKCbsAUwDUuZfSX4pZrwQmCbIEXJsKZFn4EkCr7KYxnxljaQcUvJW5gpzT2hM/RTjlacmWjKN+O4r+vn4mI5YnHH68dvk04HszQ97f886ut/33rn5B/fq7vju9dfkrw+iqbzj087ZydmJ8Me99wf7X9pHr9tneXap+exL4u3fXfYvRmdX467/cHTaDxb9z27rY3/0Zta7/KMxcCnWpevGwPEc6vhwe871TyfLh/J77vwcOE2Hdq8bj4uv4ePiJhxc/6CLy/W0s56eh48wnoaPTrPrhLjRQ23UCdwa0PLqAG5prYF2xwDuGtjDLUBwBfgGANZLoNM0QNsC2nUJtGIBXdRh8fDculbPbdURDxGLrOfVFXs+ulxBgpoDXlCPghfsGSSwEdRsI23UY1vfq4fXK2Jj2+ps7OqiF5Zm30U9FQR3WZp9DxFbxsOTWiGQAx5mwjfIBL9pXPSpEwkVxfzm/BzEzKamIbgFD4yyOg7KjlGlj+MF5BtdNHE8xNHFsYXjp8IsRROgCf4pqvVh6xEquMLxAMcAxzZu3TOJ3GgMmgH2782r9T/DvTbd8Z7/QeWA6uBkMr7J4GMAKukN9iUnLOqXveKEWuUllObJLVcVqVjKqWnsWxQslyqgGKcS+se2JQPy4fgpVWbJJlNoupVqWKM0hw5R9QS/9CpQkaoVSCtReWZKyXkFSeCjpALcMg1fhdlETKuaoDFVCWhWpci+s5q1ZB2NHw3n3sF70KTwdWoKeTdc9OjiXVGdlhWfLr5AJT8Jl4XflPOB41Af3ygUNdOj9fRqtX5QFjoX5qflHKbfYFp9vRdn4WBxQR1jbh+3m6mTyBnwLeiY50gmt+DRwLFiUqyU5FY2HOywkYwlxMTow1rR2+pJd+1Jc+2JmRaemNkWT4yDlief/mtHsL1udaQ4O+83Wy+2vLdl33TXzfdtWcQRKrrtn3aTQyG7YWw2uUK33dKKdmXrKVqupadsISvEbg+/W9f/ZQG/L+uRVM+UpPViHd5SmQB9pjhZq9vwJ+qQtVrHN6qOIbtZeADdUnsArZcfgDYrEIAbRQiwJ+qQ0VovRYZVvRoZUxsFyZiya9LguvEL&a=PZNRksMwCEPv0u9+2EY29lk6e/9rrISVzGSMSuChJPT3+/TWPl+eUSfqXHUenb10zzq3ztHrHHVWVxQhKh9FiFln9UZ1ofSsrlldsypnVc57t6asyqzKrOrNImd17SLs8naKcFQzmmpG093RRBhdrkavfK98F2HUs5TNchn6Cd2BclBuqrVclr1yV+aWaEvDUyVlKdWWurultjq2PB2VnPj8fX+8PtHON8b8ChG9U+fVzAW6dTK/rTf1sWZvtKsZI1zPGDGsBznuDfaGe6UnrMmBOYwxlzU5MIcxENbBGnPIjmUOeTH9LIyR9kNeTD8XY0z7YYx8eulh2QNjpD0szl2eK53uZe6dyzmxzU/mH6b0tk/yIp8aejhmkhf51NDDsf/N+odJjeb3QF4c+2REs89DD8c11GjuZe6dRXacp57MfuvFRrs1iujXDxqYv35KjztXOYz7bjX/mQXuz8uU9i6JhzCHDMT1IAaG6xkx7IER3hMx4O8uBqbnkoHpXu7SWy/tvQL3B96f0t4B5eAdEBveJUx6e/jSyz45B8v1ZCP9HrhXL1M6PYtseAfERvrZycNyPePLJA/eVUX4u4uH/dRwrr+7ePB+KsLfXX1vvXaDe3A1mVVz//S6/v4B'

describe('the gutter bands behind labels slid over the board (#632)', () => {
  const SURFACE = { mode: 'surface', submode: null }
  const openZoomed = async () => {
    const opened = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(opened.page, SWITCH)
    await zoomIn(opened.page)
    return opened
  }

  it('has its bands in place as the scroll and the zoom move them, before another frame', async () => {
    const { context, page } = await openZoomed()
    // Read as the scroll event ends, before the next frame redraws the labels.
    const atScroll = await scrollThird(page, bandsInPage)
    assertBandsMatch(atScroll, await page.evaluate(bodyViewInPage), 'as the scroll event ends')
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
    // Scrolled back until a cell ends a few px short of the card's far side.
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
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await assertAligned(page, 9, 9)
    await page.getByRole('button', { name: 'Fit', exact: true }).click()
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
    assert.ok(await count() > 0)
    await setSize(page, 8)
    await settleTo(count, 0, 'a small size removes them')
    await setSize(page, 24)
    await settleTo(async () => (await count()) > 0, true, 'a large size brings them back')
    await context.close()
  })
})

describe('a grid whose cells reach into its blank space (#702)', () => {
  it('numbers all 12 rows of the reported puzzle, the 12th on the row of cells with the two 4 clues', async () => {
    const { context, page } = await openSolvePage(browser(), BOXED_SPACE_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await assertNumbersPenpasLines(page)
    const labels = await page.evaluate(labelsInPage)
    assert.deepEqual(own(labels, 'row', 'start').map((l) => l.text), numbers(12), 'rows 1 to 12')
    assert.deepEqual(own(labels, 'column', 'start').map((l) => l.text), numbers(12), 'columns 1 to 12')
    const clues = await page.evaluate(() => {
      const lastRow = Math.floor(Math.max(...pu.centerlist) / pu.nx0)
      return Object.keys(pu.pu_q.number).filter((id) => Math.floor(id / pu.nx0) === lastRow).map((id) => pu.pu_q.number[id][0])
    })
    assert.deepEqual(clues, ['4', '4'], 'the last row of cells holds the two 4 clues')
    await context.close()
  })
})

describe('"Number the inner grid only" on a framed grid (#348)', () => {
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
    for (const l of far) {
      if (l.axis === 'column') assert.ok(l.bottom <= view.bottom + SLACK_PX && l.bottom >= view.bottom - GUTTER_PX - SLACK_PX, `column ${l.text} sits at the card's bottom edge: ${l.bottom} vs ${view.bottom}`)
      else assert.ok(l.right <= view.right + SLACK_PX && l.right >= view.right - GUTTER_PX - SLACK_PX, `row ${l.text} sits at the card's right edge: ${l.right} vs ${view.right}`)
    }
    await context.close()
  })
})

describe('"Crop a blank border" (#502, #508)', () => {
  const openBoard = async (options) => {
    const { context, page } = await openSolvePage(browser(), await linkFromNewBoard(browser(), insetFrameBoardInPage, options), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    return { context, page }
  }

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
})

describe('Pick, a chosen cell as row 1, column 1 (#696, #698)', () => {
  const PICK_ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1' }
  const withLetters = { ...PICK_ON, 'chinstrap-solve-coordinates-letters-v1': '1' }
  // A 7 x 7 grid with a framed 5 x 5 inside it and a clue on its ring, so the ring is not cropped away.
  const open = (options = {}, storage = PICK_ON) => openInsetBoard(browser(), { columns: 7, rows: 7, ring: 1, clue: true, ...options }, storage)
  const press = pressOf(cellOf(7))
  const texts = textsOf
  const startPick = async (page) => {
    await openCoordinatesMenu(page)
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
  }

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
  // Every label on every side, the inner grid's rule off, so the labels are the grid's own columns and rows.
  const RANGE_ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1', 'chinstrap-solve-number-grid-only-v1': 'all', [KEYS.sides]: '1' }
  const open = () => openInsetBoard(browser(), { columns: 12, rows: 9, ring: 0, clue: false }, RANGE_ON)
  const press = pressOf(cellOf(12))
  const labels = (page) => page.evaluate(labelsInPage)
  const texts = textsOf
  const startRange = async (page) => {
    await openCoordinatesMenu(page)
    await page.getByRole('button', { name: 'Pick range', exact: true }).click()
  }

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
  const SURFACE = { mode: 'surface', submode: null }
  const openNineByNine = async () => {
    const opened = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(opened.page, SWITCH)
    return opened
  }
  // Clicks the cell with the Sudoku tool, which selects it.
  const selectCell = async (page, column, row) => {
    await useTool(page, SELECT_TOOL)
    await press(page, await cellPoint(page, column, row))
  }

  it('bands the selected cell\'s column and row labels on all four sides, and moves with the selection', async () => {
    const { context, page } = await openNineByNine()
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'no band before anything is selected')
    await selectCell(page, 5, 3)
    assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
    await selectCell(page, 2, 8)
    assert.deepEqual(await bandedAs(page, labelNames(2, 8)), labelNames(2, 8))
    await context.close()
  })

  it('bands the row and column of the cell pressed, until the next press moves it', async () => {
    const { context, page } = await openNineByNine()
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
  // Cells as [column, row], 1-based on a 9 by 9 board whose pick has not moved label 1.
  const select = (page, cells) => page.evaluate((list) => { pu.selection = list.map(([c, r]) => (r + 1) * pu.nx0 + c + 1); pu.redraw() }, cells)
  const open = async () => {
    const opened = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(opened.page, SWITCH)
    await flipSettingsSwitch(opened.page, CORNER_SWITCH)
    await useTool(opened.page, SELECT_TOOL)
    return opened
  }

  it('names one cell, and two or more cells by their count, whatever their shape', async () => {
    const { context, page } = await open()
    const all = Array.from({ length: 81 }, (_, i) => [(i % 9) + 1, Math.floor(i / 9) + 1])
    await select(page, [[5, 3]])
    await named(page, 'r3c5')
    for (const [cells, expected] of [
      [[[5, 3], [6, 3]], '2 cells'],
      [[[5, 3], [6, 3], [7, 3]], '3 cells'],
      [[[5, 3], [5, 5], [5, 7]], '3 cells'],
      [[[2, 3], [2, 7], [6, 7]], '3 cells'],
      [all.slice(0, 12), '12 cells'],
      [all, '81 cells']
    ]) {
      await select(page, cells)
      await named(page, expected)
    }
    await context.close()
  })
})

describe('the board coordinates\' look (#694)', () => {
  const OLD_GUTTER = 'rgb(228, 225, 216)'
  const FIELDS = ['Coordinate colour', 'Coordinate band colour (light theme)', 'Highlight colour']
  const open = async (storage) => openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true, look: 'new', storage })

  it('migrates a browser that had the coordinates on to today\'s look, once', async () => {
    const { context, page } = await open({ [KEYS.coordinates]: '1' })
    const look = await readLook(page)
    assert.deepEqual(look.sides, ['end', 'start'])
    assert.equal(look.fontSize, 19)
    assert.equal(look.color, 'rgb(17, 24, 39)')
    assert.equal(look.weight, '700')
    assert.equal(look.ground, OLD_GUTTER)
    assert.equal(look.gutter, 30)
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEYS.coordinates), null, 'the old key is gone')
    await showTheme(page, 'dark')
    assert.equal((await readLook(page)).color, 'rgb(243, 244, 246)', 'today\'s ink in dark')
    await page.evaluate(() => window.boardView.setLook('size', 14))
    await page.reload()
    await waitForDesk(page)
    assert.equal(await page.evaluate(() => window.boardView.getLook('size')), 14, 'a change sticks and the step does not run again')
    await context.close()
  })

  it('applies a field as it changes, and each Default button puts its field back and leaves its setting out', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await openSettings(page)
    await showSection(page, 'Page')
    const size = page.locator('wa-dialog[open] wa-select[label="Coordinate font size"]')
    await size.evaluate((node) => {
      node.value = '15'
      node.dispatchEvent(new Event('change'))
    })
    await settleTo(async () => (await readLook(page)).fontSize, 15, 'the size applies')
    assert.equal(await savedSetting(page, 'coordinatesSize'), 15)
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
    await button(page).click()
    await settleTo(() => pressed(page), 'false')
    assert.equal(await savedSetting(page, 'coordinates'), null)
  })

  it('a Sides chip changes the sides at once, saves, and leaves the menu open', async () => {
    opened = await open(ON)
    const { page } = opened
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
