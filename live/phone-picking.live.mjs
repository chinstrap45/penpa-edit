// Picking many cells on the phone page: a held cell, then taps and drags. Live, since only a browser times a held finger, closes on Back and
// vibrates; what a press adds or takes out is test/engine-finger.test.mjs's.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { addContrastHelpers, afterChange, boardCanvasInPage, newBoardSolveLink, PHONE_HEIGHTS, SELECTION_BLUE, textRatio, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { boardLink, cellSize, centreOfCell, hold, isPicking, key, layoutInPage, mode, openModes, openPhone, overlaps, pick, pickingCheck, pinch, place, sheet, sheetCount, switchNumbers, tapCell, touchOf, waitForTheme } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKit } from './webkit.mjs'

/* global engine */

const browser = useBrowser()

const hint = (page) => page.getByText('Hold a cell to pick more than one')

async function open (t, { size = 9, rows, first = 'Digits', contextOptions } = {}) {
  const page = await openModes(t, browser(), ['Digits', 'Corner', 'Shade', 'Colours'], { board: { size, rows }, contextOptions })
  const touch = await touchOf(page)
  await pick(page, first)
  await page.evaluate(() => { navigator.vibrate = (ms) => { (window.vibrations ??= []).push(ms) } })
  return { page, touch }
}

// The selected cells as `row,column`.
const selected = (page) => page.evaluate(() => {
  const { rows, columns } = engine.getGridAxes()
  const nearest = (all, at) => all.reduce((best, value, i) => Math.abs(value - at) < Math.abs(all[best] - at) ? i : best, 0)
  return engine.getMarkedAxes().cells.map(({ column, row }) => `${nearest(rows, row)},${nearest(columns, column)}`).sort()
})
const answer = async (page) => (await page.evaluate(readEngineState)).pu_a

const PICKED = ['1,1', '5,6']
async function pickTwo (page, touch) {
  await hold(page, touch, 1, 1)
  await tapCell(page, 5, 6)
  await settleTo(() => selected(page), PICKED)
}

async function checkNextTapStartsAfresh (page) {
  await tapCell(page, 3, 3)
  await settleTo(() => selected(page), ['3,3'])
}

describe('a held cell on the phone page', () => {
  it('starts picking: four taps and a digit fill all five cells, and the next tap starts a new selection', async (t) => {
    const { page, touch } = await open(t)
    const cells = [[0, 0], [0, 8], [4, 4], [8, 0], [8, 8]]
    await hold(page, touch, ...cells[0])
    for (const [row, column] of cells.slice(1)) await tapCell(page, row, column)
    await key(page, '7').tap()
    await settleTo(async () => Object.values((await answer(page)).number).map(([text]) => text), Array(5).fill('7'))
    assert.deepEqual(await selected(page), cells.map(String))
    await settleTo(() => isPicking(page), false)
    await checkNextTapStartsAfresh(page)
  })

  it('puts two corner marks in a row in every picked cell', async (t) => {
    const { page, touch } = await open(t, { first: 'Corner' })
    await pickTwo(page, touch)
    await key(page, '1').tap()
    await key(page, '2').tap()
    await settleTo(async () => Object.values((await answer(page)).numberS).map(([text]) => text).sort(), ['1', '1', '2', '2'])
  })

  it('takes every cell a drag touches, before and after the finger first lifts', async (t) => {
    const { page, touch } = await open(t)
    const at = (row, column) => centreOfCell(page, row, column)
    await touch('touchStart', await at(2, 2))
    await settleTo(() => isPicking(page), true)
    await touch('touchMove', await at(2, 5))
    await touch('touchEnd')
    await settleTo(() => selected(page), ['2,2', '2,3', '2,4', '2,5'])
    await touch('touchStart', await at(2, 3))
    await touch('touchMove', await at(2, 5))
    await touch('touchMove', await at(6, 5))
    await touch('touchEnd')
    await settleTo(() => selected(page), ['2,2'])
    await touch('touchStart', await at(4, 2))
    await touch('touchMove', await at(6, 2))
    await touch('touchEnd')
    await settleTo(() => selected(page), ['2,2', '4,2', '5,2', '6,2'])
  })

  it('has a thicker outline while it is on', async (t) => {
    const { page, touch } = await open(t)
    const canvas = await page.evaluateHandle(boardCanvasInPage)
    // How many of the board's pixels are the outline's blue.
    const blues = () => canvas.evaluate((node, colour) => {
      const scratch = document.createElement('canvas').getContext('2d')
      scratch.fillStyle = colour
      scratch.fillRect(0, 0, 1, 1)
      const want = scratch.getImageData(0, 0, 1, 1).data
      const { data } = node.getContext('2d').getImageData(0, 0, node.width, node.height)
      let count = 0
      for (let i = 0; i < data.length; i += 4) if ([0, 1, 2].every((c) => Math.abs(data[i + c] - want[c]) <= 6)) count++
      return count
    }, SELECTION_BLUE)
    await tapCell(page, 4, 4)
    const thin = await blues()
    await hold(page, touch, 4, 4)
    const thick = await blues()
    assert.ok(thin > 0 && thick > thin * 1.5, `${thick} blue pixels, ${thin} before`)
    await pickingCheck(page).tap()
    await settleTo(blues, thin)
  })

  // Where the finger lands and then moves, in px from the middle of a cell of `size` px.
  const SHAKES = {
    'shakes under 8 px': () => [[0, 0], [4, 0], [0, 5], [-5, -4]],
    'slides further inside its cell': (size) => [[0, 0], [size * 0.4, 0]],
    'shakes over its cell\'s edge': (size) => [[size / 2 - 2, 0], [size / 2 + 3, 0]]
  }
  for (const [what, placesOf] of Object.entries(SHAKES)) {
    it(`is held by a finger that ${what}`, async (t) => {
      const { page, touch } = await open(t)
      const middle = await centreOfCell(page, 4, 4)
      const [start, ...moves] = placesOf(await cellSize(page)).map(([x, y]) => ({ x: middle.x + x, y: middle.y + y }))
      await touch('touchStart', start)
      for (const move of moves) await touch('touchMove', move)
      await settleTo(() => isPicking(page), true)
      for (const move of moves) await touch('touchMove', move)
      await touch('touchEnd')
      await settleTo(() => selected(page), ['4,4'])
    })
  }

  it('is no hold once the finger drags to another cell, nor in a mode that selects no cells', async (t) => {
    const { page, touch } = await open(t)
    const outlastHold = async () => page.waitForTimeout(await page.evaluate(() => 2 * window.boardTouch.HOLD_MS)) // longer than a hold: nothing starts
    await touch('touchStart', await centreOfCell(page, 4, 4))
    await touch('touchMove', await centreOfCell(page, 4, 6))
    await outlastHold()
    assert.equal(await isPicking(page), false)
    await touch('touchEnd')
    await settleTo(() => selected(page), ['4,4', '4,5', '4,6'])
    await pick(page, 'Shade')
    await touch('touchStart', await centreOfCell(page, 4, 4))
    await outlastHold()
    assert.equal(await isPicking(page), false)
    await touch('touchEnd')
  })
})

describe('the check over the grid', () => {
  const FULL_HEIGHT_PX = 56
  const boxOf = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox()
    return { left: x, top: y, right: x + width, bottom: y + height }
  }
  const boardBox = (page) => boxOf(page.getByRole('region', { name: 'Board' }))
  const cellBox = async (page, row, column) => {
    const [{ x, y }, half] = [await centreOfCell(page, row, column), await cellSize(page) / 2]
    return { left: x - half, top: y - half, right: x + half, bottom: y + half }
  }
  const countOf = (page) => pickingCheck(page).innerText()

  async function assertClearOf (page, row, column, where) {
    const [check, cell, board] = [await boxOf(pickingCheck(page)), await cellBox(page, row, column), await boardBox(page)]
    const said = `${where}: the check at ${JSON.stringify(check)}, the cell at ${JSON.stringify(cell)}`
    assert.equal(overlaps(check, cell), false, said)
    assert.ok(check.bottom - check.top >= FULL_HEIGHT_PX, said)
    assert.ok(check.top >= board.top && check.bottom <= board.bottom && check.left >= board.left && check.right <= board.right, `${said}, the board at ${JSON.stringify(board)}`)
    return check
  }

  for (const height of PHONE_HEIGHTS) {
    for (const [name, board] of Object.entries({ '6x6': { size: 6 }, '9x9': { size: 9 }, '10x20': { size: 10, rows: 20 }, '10x3': { size: 10, rows: 3 } })) {
      it(`has the count and never covers the cell last picked on a ${name} at 412x${height}`, async (t) => {
        const { page, touch } = await open(t, { ...board, contextOptions: { viewport: { width: 412, height } } })
        const [columns, rows] = [board.size, board.rows ?? board.size]
        const middle = Math.floor(columns / 2)
        const centre = Math.floor(rows / 2)
        const corners = [[0, 0], [0, columns - 1], [rows - 1, 0], [rows - 1, columns - 1]]
        const isUnder = async (cell) => overlaps(await boxOf(pickingCheck(page)), await cellBox(page, ...cell))
        async function tapAndLook (cell) {
          await tapCell(page, ...cell)
          await assertClearOf(page, ...cell, `cell ${cell}`)
          assert.equal(await countOf(page), String((await selected(page)).length))
        }
        await hold(page, touch, rows - 1, middle)
        await assertClearOf(page, rows - 1, middle, 'held')
        for (const cell of [[0, middle], [centre, middle], [rows - 2, middle], [1, middle - 1], [rows - 1, middle - 1]]) {
          // A tap on a cell under the check would end the picking: one elsewhere, or right beside it, moves it off.
          for (const step of [[centre, middle], ...corners, [rows - 1, middle - 2], [rows - 1, middle - 3], [rows - 1, Math.max(0, middle - 4)]]) {
            if (await isUnder(cell) && !await isUnder(step)) await tapAndLook(step)
          }
          assert.equal(await isUnder(cell), false, `the check can be moved off ${cell}`)
          await tapAndLook(cell)
        }
      })
    }
  }

  it('stands at the middle of the grid\'s bottom edge, and at the top edge while the last cell is under or right beside it', async (t) => {
    const { page, touch } = await open(t)
    const half = async () => {
      const [check, board] = [await boxOf(pickingCheck(page)), await boardBox(page)]
      assert.ok(Math.abs(check.left + check.right - board.left - board.right) <= 4, 'in the middle')
      return (check.top + check.bottom) / 2 > (board.top + board.bottom) / 2 ? 'bottom' : 'top'
    }
    await hold(page, touch, 8, 4)
    assert.equal(await half(), 'top')
    for (const [row, column, want] of [[4, 4, 'bottom'], [8, 2, 'top'], [8, 0, 'bottom'], [6, 4, 'top'], [5, 4, 'bottom'], [0, 4, 'bottom']]) {
      await tapCell(page, row, column)
      assert.equal(await half(), want, `${row},${column}`)
    }
  })

  it('reads on its ground in both themes', async (t) => {
    const { page, touch } = await open(t)
    await addContrastHelpers(page)
    await pickTwo(page, touch)
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      const ratio = await textRatio(pickingCheck(page))
      assert.ok(ratio >= WCAG_AA_TEXT, `${colorScheme}: ${ratio}`)
    }
  })

  it('stays where it is while a finger drags under it, picking those cells, and moves off the last one once it lifts', async (t) => {
    const { page, touch } = await open(t)
    await hold(page, touch, 0, 0)
    const before = await boxOf(pickingCheck(page))
    await touch('touchStart', await centreOfCell(page, 8, 1))
    await touch('touchMove', await centreOfCell(page, 8, 4))
    await settleTo(() => countOf(page), '5')
    assert.ok(overlaps(before, await cellBox(page, 8, 4)), 'the finger is under it')
    assert.deepEqual(await boxOf(pickingCheck(page)), before)
    await touch('touchEnd')
    await settleTo(() => selected(page), ['0,0', '8,1', '8,2', '8,3', '8,4'])
    await assertClearOf(page, 8, 4, 'lifted')
  })

  it('keeps a press that starts on it off the board', async (t) => {
    const { page, touch } = await open(t)
    await pickTwo(page, touch)
    const { left, right, top, bottom } = await boxOf(pickingCheck(page))
    await touch('touchStart', { x: (left + right) / 2, y: (top + bottom) / 2 })
    await touch('touchMove', await centreOfCell(page, 4, 4))
    await touch('touchMove', await centreOfCell(page, 2, 2))
    await touch('touchEnd')
    await afterChange(page)
    assert.deepEqual(await selected(page), PICKED)
    assert.equal(await isPicking(page), true)
  })

  it('stands on the part of a zoomed board in sight, off the number strips and Fit, and clears the last cell wherever it is scrolled to', async (t) => {
    const { page, touch } = await open(t, { size: 10, rows: 20 })
    await switchNumbers(page)
    await hold(page, touch, 10, 5)
    const at = await centreOfCell(page, 10, 5)
    await pinch(touch, at, { times: 2 })
    await assertClearOf(page, 10, 5, 'zoomed')
    const [check, cell] = [await boxOf(pickingCheck(page)), await centreOfCell(page, 10, 5)]
    assert.equal(overlaps(check, await boxOf(place(page, 'Fit'))), false, 'it is off Fit')
    await pinch(touch, at, { by: { x: (check.left + check.right) / 2 - cell.x, y: (check.top + check.bottom) / 2 - cell.y } })
    assert.ok(overlaps(check, await cellBox(page, 10, 5)), 'the cell was scrolled to where the check stood')
    await assertClearOf(page, 10, 5, 'scrolled')
    await place(page, 'Fit').tap()
    await afterChange(page)
    await assertClearOf(page, 10, 5, 'fitted')
  })

  it('moves with the last cell when a row is added over it, and with the edge of a zoomed board that a lower screen cuts', async (t) => {
    const { page, touch } = await open(t, { size: 10, rows: 20 })
    await hold(page, touch, 1, 5)
    const lastTop = () => page.evaluate(() => engine.getPicked().last.top)
    const before = await cellBox(page, 1, 5)
    assert.equal(await lastTop(), before.top)
    await page.evaluate(() => engine.changeSize('top', 1))
    await afterChange(page)
    // An added row is outside the grid's own, which keep their numbers.
    const after = await cellBox(page, 1, 5)
    assert.notEqual(after.top, before.top)
    assert.equal(await lastTop(), after.top)
    await assertClearOf(page, 1, 5, 'a row added')
    await pinch(touch, await centreOfCell(page, 1, 5), { times: 2 })
    await page.setViewportSize({ width: 412, height: 620 })
    await settleTo(async () => (await boxOf(pickingCheck(page))).bottom <= (await boardBox(page)).bottom, true)
    await assertClearOf(page, 1, 5, 'a lower screen')
  })

  it('stands clear of an edge, in a puzzle where edges can be picked', async (t) => {
    const page = await openPhone(t, browser(), await newBoardSolveLink(browser(), ['Sudoku Normal'], undefined, true))
    await page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
    const touch = await touchOf(page)
    await hold(page, touch, 5, 2)
    const { x, y } = await centreOfCell(page, 5, 2)
    const edge = { x: x + await cellSize(page) / 2, y }
    await page.touchscreen.tap(edge.x, edge.y)
    await settleTo(() => countOf(page), '2')
    const { bottom } = await boxOf(pickingCheck(page))
    assert.ok(bottom < edge.y - await cellSize(page) / 2, `the check ends at ${bottom}, the edge is at ${edge.y}`)
  })

  it('is gone while the board is paused, and there again after', async (t) => {
    const { page, touch } = await open(t)
    await pickTwo(page, touch)
    await page.evaluate(() => engine.pauseTimer())
    await settleTo(() => isPicking(page), false)
    await page.evaluate(() => engine.startTimer())
    await settleTo(() => isPicking(page), true)
  })

  it('counts the cells of a second finger\'s taken back drag no more, and stands clear of the one picked before it', async (t) => {
    const { page, touch } = await open(t)
    await hold(page, touch, 8, 4)
    const start = await centreOfCell(page, 2, 2)
    await touch('touchStart', start)
    await touch('touchMove', await centreOfCell(page, 2, 5))
    await settleTo(() => countOf(page), '5')
    await touch('touchStart', await centreOfCell(page, 2, 5), start)
    await touch('touchEnd')
    await settleTo(() => countOf(page), '1')
    await assertClearOf(page, 8, 4, 'taken back')
  })
})

describe('picking on the phone page ends', () => {
  const WAYS = {
    'a digit': (page) => key(page, '5').tap(),
    Erase: (page) => key(page, 'Erase').tap(),
    'the check over the grid': (page) => pickingCheck(page).tap(),
    'another mode': (page) => pick(page, 'Corner'),
    // The browser's close request, which Android's Back sends too.
    Back: (page) => page.keyboard.press('Escape'),
    'a real keyboard\'s digit': (page) => page.keyboard.press('5')
  }
  for (const [way, act] of Object.entries(WAYS)) {
    it(`on ${way}, with the cells still selected`, async (t) => {
      const { page, touch } = await open(t)
      await pickTwo(page, touch)
      await act(page)
      await settleTo(() => isPicking(page), false)
      assert.equal(await place(page, 'Tools').isVisible(), true)
      assert.deepEqual(await selected(page), PICKED)
      await checkNextTapStartsAfresh(page)
    })
  }

  it('on a colour for the picked cells', async (t) => {
    const { page, touch } = await open(t, { first: 'Colours' })
    await pickTwo(page, touch)
    await key(page, 'blue').tap()
    await settleTo(() => isPicking(page), false)
    assert.equal(Object.keys((await answer(page)).surface).length, 2)
    assert.deepEqual(await selected(page), PICKED)
  })

  it('on taking out the last cell, and not on choosing the digits\' colour', async (t) => {
    const { page, touch } = await open(t)
    await pickTwo(page, touch)
    await mode(page, 'Digits').tap()
    await key(page, 'red').tap()
    await afterChange(page)
    assert.equal(await isPicking(page), true)
    await tapCell(page, 1, 1)
    assert.equal(await isPicking(page), true)
    await tapCell(page, 5, 6)
    await settleTo(() => isPicking(page), false)
    assert.deepEqual(await selected(page), [])
  })

  it('on Back only once a sheet over it is closed', async (t) => {
    const { page, touch } = await open(t)
    await pickTwo(page, touch)
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').waitFor()
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
    assert.equal(await isPicking(page), true)
    await page.keyboard.press('Escape')
    await settleTo(() => isPicking(page), false)
  })
})

describe('two fingers while picking', () => {
  it('zoom and scroll a 15x15 and leave the selection, also when the second lands late, and picking goes on', async (t) => {
    const { page, touch } = await open(t, { size: 15 })
    await pickTwo(page, touch)
    const fitted = await cellSize(page)
    const at = await centreOfCell(page, 5, 6)
    await pinch(touch, at, { times: 2 })
    await pinch(touch, at, { by: { x: -40, y: -30 } })
    assert.ok(await cellSize(page) > fitted * 1.8, 'it zoomed')
    const [first, along] = [await centreOfCell(page, 4, 5), await centreOfCell(page, 4, 6)]
    await touch('touchStart', first)
    await touch('touchMove', along)
    await settleTo(async () => (await selected(page)).length, 4)
    await touch('touchStart', along, { x: along.x, y: along.y + 80 })
    await touch('touchEnd')
    await settleTo(() => selected(page), PICKED)
    assert.equal(await isPicking(page), true)
    await tapCell(page, 4, 6)
    await settleTo(() => selected(page), ['1,1', '4,6', '5,6'])
  })

  it('take back a hold that the second finger follows', async (t) => {
    const { page, touch } = await open(t)
    await tapCell(page, 0, 0)
    const at = await centreOfCell(page, 4, 4)
    await touch('touchStart', at)
    await settleTo(() => isPicking(page), true)
    await touch('touchStart', at, { x: at.x + 60, y: at.y })
    await touch('touchEnd')
    await settleTo(() => isPicking(page), false)
    assert.deepEqual(await selected(page), ['0,0'])
  })
})

describe('the phone page\'s vibration', () => {
  const closeSheets = async (page) => {
    for (let left = await sheetCount(page) - 1; left >= 0; left--) {
      await page.keyboard.press('Escape')
      await settleTo(() => sheetCount(page), left)
    }
  }
  const choice = (page, name) => sheet(page, 'Settings').getByRole('group', { name: 'Vibration' }).getByRole('radio', { name })
  const openSettings = async (page) => {
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('button', { name: 'Settings', exact: true }).tap()
    await sheet(page, 'Settings').waitFor()
  }
  const HOLD = 15
  const TAP = 8
  const CALLS = {
    Off: { held: [], tapped: [], heldMode: [] },
    Hold: { held: [HOLD], tapped: [], heldMode: [HOLD] },
    'Every tap': { held: [TAP, HOLD], tapped: [TAP, TAP], heldMode: [TAP, HOLD] }
  }

  it('starts on Hold, and Off, Hold and Every tap each make their own calls, none on a disabled button', inWebKit('vibration'), async (t) => {
    const { page, touch } = await open(t)
    // The calls made while `act` runs.
    const during = async (act) => {
      await page.evaluate(() => { window.vibrations = [] })
      await act()
      return page.evaluate(() => window.vibrations)
    }
    await openSettings(page)
    assert.equal(await choice(page, 'Hold').isChecked(), true)
    await closeSheets(page)
    for (const [name, { held, tapped, heldMode }] of Object.entries(CALLS)) {
      await openSettings(page)
      await choice(page, name).tap()
      await closeSheets(page)
      assert.deepEqual(await during(() => hold(page, touch, 1, 1)), held, `${name}: a held cell`)
      await pickingCheck(page).tap()
      await settleTo(() => isPicking(page), false)
      assert.deepEqual(await during(async () => {
        await tapCell(page, 2, 2)
        await key(page, 'Erase').tap()
      }), tapped, `${name}: a tap on the board and one on a key`)
      assert.equal(await place(page, 'Redo').isDisabled(), true)
      assert.deepEqual(await during(async () => {
        const { x, y, width, height } = await place(page, 'Redo').boundingBox()
        await page.touchscreen.tap(x + width / 2, y + height / 2)
      }), [], `${name}: a disabled button`)
      assert.deepEqual(await during(async () => {
        const { x, y } = await mode(page, 'Corner').boundingBox()
        await touch('touchStart', { x: x + 10, y: y + 10 })
        await page.getByRole('dialog').waitFor()
        await touch('touchEnd')
      }), heldMode, `${name}: a held mode`)
      await closeSheets(page)
    }
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    await openSettings(page)
    assert.equal(await choice(page, 'Every tap').isChecked(), true, 'the choice is kept')
  })

  it('is not asked for before the first tap, which a browser refuses with an error', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }))
    // A script run by the test counts as a tap's, so what the browser says of taps so far is stubbed.
    assert.deepEqual(await page.evaluate(() => {
      const calls = []
      navigator.vibrate = (ms) => calls.push(ms)
      Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { hasBeenActive: false } })
      window.vibration.tick('hold')
      return calls
    }), [])
  })

  it('is not offered by a browser that cannot vibrate', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }), {
      setup: (context) => context.addInitScript(() => { delete Navigator.prototype.vibrate })
    })
    await openSettings(page)
    assert.equal(await sheet(page, 'Settings').getByRole('group', { name: 'Vibration' }).count(), 0)
  })
})

describe('the line that says a cell can be held', () => {
  it('is there from the first digit mode until the first hold, moves and covers no key, and never comes back', async (t) => {
    const { page, touch } = await open(t, { size: 10, rows: 20, first: 'Shade' })
    await addContrastHelpers(page)
    assert.equal(await hint(page).count(), 0)
    await pick(page, 'Digits')
    await hint(page).waitFor()
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      const ratio = await textRatio(hint(page))
      assert.ok(ratio >= WCAG_AA_TEXT, `${colorScheme}: ${ratio}`)
    }
    const line = await hint(page).boundingBox()
    const withHint = await page.evaluate(layoutInPage)
    const lastRow = (await centreOfCell(page, 19, 0)).y + await cellSize(page) / 2
    assert.ok(line.y >= lastRow, `the line starts at ${line.y}, the last row ends at ${lastRow}`)
    assert.ok(line.y + line.height <= Math.min(...withHint.keys.map(({ top }) => top)), 'it ends over the keys')
    await hold(page, touch, 1, 1)
    await settleTo(() => hint(page).count(), 0)
    assert.deepEqual(await page.evaluate(layoutInPage), withHint)
    await pickingCheck(page).tap()
    await settleTo(() => isPicking(page), false)
    assert.equal(await hint(page).count(), 0)
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    await pick(page, 'Corner')
    await afterChange(page)
    assert.equal(await hint(page).count(), 0)
  })
})
