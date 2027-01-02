// Picking many cells on the phone page: a held cell, then taps and drags. Live, since only a browser times a held finger, closes on Back and
// vibrates; what a press adds or takes out is test/engine-finger.test.mjs's.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { addContrastHelpers, afterChange, boardCanvasInPage, makeNumberSolveLink, PHONE_HEIGHTS, savedSetting, SELECTION_BLUE, textRatio, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { allButton, boardLink, BOARDS, cellSize, centreOfCell, checkLayout, FINGER_PX, hold, isPicking, key, layoutInPage, mode, modeNames, MODES, openModes, openPhone, overlaps, pick, pickingCheck, pinch, place, sheet, sheetCount, tapCell, toolOf, touchOf, useTool, waitForBar, waitForTheme, withLastPins } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKit } from './webkit.mjs'
import { insetFrameBoardInPage, linkFromNewBoard, newBoardSolveLink } from './boards.mjs'

/* global engine, pu */

const browser = useBrowser()

const hint = (page) => page.getByText('Hold a cell to pick more than one')

async function open ({ size = 9, rows, first = 'Digits', contextOptions } = {}) {
  const page = await openModes(browser(), ['Digits', 'Corner', 'Shade', 'Colours'], { board: { size, rows }, contextOptions })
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
const boxOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox()
  return { left: x, top: y, right: x + width, bottom: y + height }
}
const layoutNow = (page) => page.evaluate(layoutInPage)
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
  it('starts picking: four taps and a digit fill all five cells, and the next tap starts a new selection', async () => {
    const { page, touch } = await open()
    const cells = [[0, 0], [0, 8], [4, 4], [8, 0], [8, 8]]
    await hold(page, touch, ...cells[0])
    for (const [row, column] of cells.slice(1)) await tapCell(page, row, column)
    await key(page, '7').tap()
    await settleTo(async () => Object.values((await answer(page)).number).map(([text]) => text), Array(5).fill('7'))
    assert.deepEqual(await selected(page), cells.map(String))
    await settleTo(() => isPicking(page), false)
    await checkNextTapStartsAfresh(page)
  })

  it('puts two corner marks in a row in every picked cell', async () => {
    const { page, touch } = await open({ first: 'Corner' })
    await pickTwo(page, touch)
    await key(page, '1').tap()
    await key(page, '2').tap()
    await settleTo(async () => Object.values((await answer(page)).numberS).map(([text]) => text).sort(), ['1', '1', '2', '2'])
  })

  it('takes every cell a drag touches, before and after the finger first lifts', async () => {
    const { page, touch } = await open()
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

  it('has a thicker outline while it is on', async () => {
    const { page, touch } = await open()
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
    it(`is held by a finger that ${what}`, async () => {
      const { page, touch } = await open()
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

  it('is no hold once the finger drags to another cell, nor in a mode that selects no cells', async () => {
    const { page, touch } = await open()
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

describe('the check and All beside the keys', () => {
  const countOf = (page) => pickingCheck(page).innerText()
  const NAMES = Object.keys(MODES)
  // The names of the keys and modes that the check and All, with the ground round them, lie over.
  const covered = async (page) => {
    const ground = await boxOf(page.locator('.ph-picking'))
    const all = await page.locator('.ph-key, .ph-mode').evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).map((node) => {
      const { left, right, top, bottom } = node.getBoundingClientRect()
      return { left, right, top, bottom, name: (node.ariaLabel ?? node.textContent).split(', tap for ')[0] }
    }))
    return all.filter((box) => overlaps(box, ground)).map(({ name }) => name)
  }
  // Whether the check's picture and count are wholly on it.
  const isCheckWhole = (page) => pickingCheck(page).evaluate((node) => {
    const [box, ...parts] = [node, ...node.children].map((each) => each.getBoundingClientRect())
    return parts.every(({ left, right, top, bottom }) => left >= box.left && right <= box.right && top >= box.top && bottom <= box.bottom)
  })
  const boardNow = (page) => page.evaluate(() => [engine.getState().cellSize, engine.getCanvasBox()])

  // The pins, what is on the keypad and what the two may lie over: the last place of the modes, or among the letters the key back to the digits.
  const EIGHT = [8, 'digits', [NAMES[7]]]
  const LETTERS = [4, 'letters', ['123, number keys']]
  const SCREENS = [
    [412, PHONE_HEIGHTS[0], [[4, 'digits', [NAMES[3]]], LETTERS, EIGHT]],
    [412, PHONE_HEIGHTS[1], [[2, 'digits', []], LETTERS, EIGHT]]
  ]
  const NARROW = [
    [360, 740, [[4, 'digits', [NAMES[3]]], LETTERS, EIGHT]],
    [390, 760, [EIGHT]],
    // Two a finger's size do not fit beside eight modes here, so they are narrower.
    [320, 640, [LETTERS, [...EIGHT, 30]]]
  ]
  // Their keypad is so low that among the letters no second button fits beside the keys.
  const TALL_BOARDS = ['10x14', '10x20']
  for (const [name, board] of BOARDS) {
    it(`have the count and, where All has room, every cell, lie over no cell of a ${name} and no digit, letter or Erase, and move neither the board nor the keys`, async () => {
      const page = await openModes(browser(), NAMES.slice(0, 2), { board })
      const touch = await touchOf(page)
      const { rows, columns } = await page.evaluate(() => engine.getGridAxes())
      for (const [width, height, keypads] of name === '15x15' ? [...SCREENS, ...NARROW] : SCREENS) {
        await page.setViewportSize({ width, height })
        await waitForBar(page, height)
        for (const [pins, keys, under, leastWide = FINGER_PX] of keypads) {
          const where = `${width}x${height}, ${pins} modes, ${keys}`
          await page.evaluate((tools) => window.pinList.list.replace(tools), NAMES.slice(0, pins).map(toolOf))
          await settleTo(async () => (await modeNames(page)).length, pins)
          if (keys === 'letters') await key(page, 'abc, letters').tap()
          await tapCell(page, 1, 1)
          const before = [await layoutNow(page), await boardNow(page)]
          await hold(page, touch, 2, 2)
          assert.deepEqual([await layoutNow(page), await boardNow(page)], before, where)
          const hasAll = keys === 'digits' || !TALL_BOARDS.includes(name)
          assert.equal(await allButton(page).isVisible(), hasAll, where)
          const { top, bar } = before[0]
          const ground = await boxOf(page.locator('.ph-picking'))
          const buttons = await Promise.all([pickingCheck(page), ...hasAll ? [allButton(page)] : []].map(boxOf))
          const said = `${where}: ${JSON.stringify([ground, ...buttons])}`
          assert.ok(ground.top >= top && ground.bottom <= bar && ground.left >= 0 && ground.right <= width, said)
          for (const button of buttons) {
            assert.ok(button.left >= ground.left && button.right <= ground.right && button.top >= ground.top && button.bottom <= ground.bottom, said)
            assert.ok(button.bottom - button.top >= FINGER_PX - 0.1 && button.right - button.left >= leastWide - 0.1, said)
          }
          assert.equal(hasAll && overlaps(...buttons), false, said)
          assert.deepEqual(await covered(page), under, where)
          // The lowest row's cells, which a check over the grid's bottom edge had under it.
          const last = columns.length - 1
          const wanted = [0, Math.floor(last / 2), last]
          for (const column of wanted) await tapCell(page, rows.length - 1, column)
          assert.equal(await countOf(page), String(2 + wanted.length), where)
          if (hasAll) {
            await allButton(page).tap()
            await settleTo(() => countOf(page), String(await page.evaluate(() => pu.centerlist.length)), where)
            assert.equal(await isCheckWhole(page), true, where)
          }
          // A tap soon after All's is the second of a double tap.
          await settleTo(async () => {
            if (await isPicking(page)) await pickingCheck(page).tap()
            return isPicking(page)
          }, false)
          if (keys === 'letters') await key(page, '123, number keys').press('Enter')
        }
      }
    })
  }

  it('ends by a double tap that strays from the check to All, with the mode under All not pressed', async () => {
    const page = await openModes(browser(), NAMES.slice(0, 8), { contextOptions: { viewport: { width: 412, height: PHONE_HEIGHTS[0] } } })
    const under = await boxOf(mode(page, NAMES[7]))
    await hold(page, await touchOf(page), 2, 2)
    const [check, all] = [await boxOf(pickingCheck(page)), await boxOf(allButton(page))]
    const y = (check.top + check.bottom) / 2
    assert.ok(all.left + 3 < under.right, 'All lies over the mode')
    await page.touchscreen.tap(check.right - 3, y)
    await page.touchscreen.tap(all.left + 3, y)
    await afterChange(page)
    assert.equal(await isPicking(page), false)
    assert.equal(await mode(page, NAMES[0]).getAttribute('aria-pressed'), 'true')
  })

  it('go on picking after a double tap that strays from All to the check', async () => {
    const { page, touch } = await open()
    await hold(page, touch, 2, 2)
    const [check, all] = [await boxOf(pickingCheck(page)), await boxOf(allButton(page))]
    const y = (check.top + check.bottom) / 2
    await page.touchscreen.tap(all.left + 3, y)
    await page.touchscreen.tap(check.right - 3, y)
    await afterChange(page)
    assert.equal(await countOf(page), '81')
    assert.equal(await isPicking(page), true)
  })

  it('takes a double tap whole, so the mode or key under it is not pressed', async () => {
    const page = await openModes(browser(), NAMES.slice(0, 4))
    const touch = await touchOf(page)
    await hold(page, touch, 2, 2)
    const { left, right, top, bottom } = await boxOf(pickingCheck(page))
    const [x, y] = [(left + right) / 2, (top + bottom) / 2]
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await afterChange(page)
    assert.equal(await isPicking(page), false)
    assert.deepEqual(await mode(page, NAMES[0]).getAttribute('aria-pressed'), 'true')
    // Once the double tap is over the mode can be pressed again.
    await settleTo(async () => {
      await page.touchscreen.tap(x, y)
      return mode(page, NAMES[3]).getAttribute('aria-pressed')
    }, 'true')
  })

  it('reads on its ground in both themes', async () => {
    const { page, touch } = await open()
    await addContrastHelpers(page)
    await pickTwo(page, touch)
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      for (const button of [pickingCheck(page), allButton(page)]) {
        const ratio = await textRatio(button)
        assert.ok(ratio >= WCAG_AA_TEXT, `${colorScheme}: ${ratio}`)
      }
    }
  })

  it('counts an edge, in a puzzle where edges can be picked', async () => {
    const page = await openPhone(browser(), await newBoardSolveLink(browser(), ['Sudoku Normal'], undefined, true))
    await page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
    await hold(page, await touchOf(page), 5, 2)
    const { x, y } = await centreOfCell(page, 5, 2)
    await page.touchscreen.tap(x + await cellSize(page) / 2, y)
    await settleTo(() => countOf(page), '2')
  })

  it('is gone while the board is paused, and there again after', async () => {
    const { page, touch } = await open()
    await pickTwo(page, touch)
    await page.evaluate(() => engine.pauseTimer())
    await settleTo(() => isPicking(page), false)
    await page.evaluate(() => engine.startTimer())
    await settleTo(() => isPicking(page), true)
  })

  it('counts the cells of a drag as it goes, and no more once a second finger takes the drag back', async () => {
    const { page, touch } = await open()
    await hold(page, touch, 8, 4)
    const start = await centreOfCell(page, 2, 2)
    await touch('touchStart', start)
    await touch('touchMove', await centreOfCell(page, 2, 5))
    await settleTo(() => countOf(page), '5')
    await touch('touchStart', await centreOfCell(page, 2, 5), start)
    await touch('touchEnd')
    await settleTo(() => countOf(page), '1')
  })
})

describe('All beside the keys', () => {
  it('picks every cell, so that a digit and one Undo do what they do after Ctrl+A on the keyboard', async () => {
    const GIVEN = [1, 1, '4']
    const link = await linkFromNewBoard(browser(), insetFrameBoardInPage, { columns: 9, rows: 9, ring: 0, clues: [GIVEN] })
    const numbersAfter = async (selectAll, type) => {
      const page = await openPhone(browser(), link, { setup: withLastPins(['Digits']) })
      await useTool(page, 'Digits')
      await selectAll(page)
      await settleTo(async () => (await selected(page)).length, 81)
      await type(page)
      const numbers = async () => Object.entries((await answer(page)).number).map(([cell, [text]]) => `${cell}: ${text}`).sort()
      await settleTo(async () => (await numbers()).length, 80)
      const typed = await numbers()
      assert.ok(typed.every((entry) => entry.endsWith(': 7')))
      await settleTo(() => isPicking(page), false)
      await place(page, 'Undo').tap()
      await afterChange(page)
      return [typed, await numbers()]
    }
    const byTouch = await numbersAfter(async (page) => {
      await hold(page, await touchOf(page), 2, 2)
      await allButton(page).tap()
    }, (page) => key(page, '7').tap())
    const byKeyboard = await numbersAfter(async (page) => {
      await tapCell(page, 2, 2)
      await page.keyboard.press('Control+a')
    }, (page) => page.keyboard.press('7'))
    assert.deepEqual(byTouch, byKeyboard)
  })

  it('leaves every cell to be taken out again, changes nothing when pressed twice, and is no history step', async () => {
    const { page, touch } = await open()
    const historyLength = () => page.evaluate(() => engine.getState().historyLength)
    const before = await historyLength()
    await pickTwo(page, touch)
    await allButton(page).dblclick()
    await settleTo(() => pickingCheck(page).innerText(), '81')
    assert.equal(await isPicking(page), true)
    assert.equal(await mode(page, 'Digits').getAttribute('aria-pressed'), 'true')
    await tapCell(page, 4, 4)
    await settleTo(() => pickingCheck(page).innerText(), '80')
    assert.equal((await selected(page)).includes('4,4'), false)
    assert.equal(await historyLength(), before)
  })

  it('leaves out a cell of a cropped ring, and so does Ctrl+A', async () => {
    const link = await linkFromNewBoard(browser(), insetFrameBoardInPage, { columns: 11, rows: 11, ring: 1 })
    const page = await openPhone(browser(), link, { setup: withLastPins(['Digits']) })
    await useTool(page, 'Digits')
    // Box mode can put a cell back in the ring, and the list keeps it. Live, since only the page knows which cells it hides.
    const ringCell = await page.evaluate(() => {
      const id = pu.centerlist[0] - pu.nx0 - 1
      pu.centerlist.push(id)
      return id
    })
    assert.equal(await page.evaluate((id) => engine.isPointCropped(id), ringCell), true)
    await hold(page, await touchOf(page), 4, 4)
    await allButton(page).tap()
    await settleTo(() => pickingCheck(page).innerText(), '81')
    assert.equal(await page.evaluate((id) => pu.selection.includes(id), ringCell), false)
    await tapCell(page, 4, 4)
    await page.keyboard.press('Control+a')
    await settleTo(() => page.evaluate(() => pu.selection.length), 81, 'Ctrl+A leaves it out too')
  })
})

describe('picking on the phone page ends', () => {
  const WAYS = {
    'a digit': (page) => key(page, '5').tap(),
    Erase: (page) => key(page, 'Erase').tap(),
    'the check beside the keys': (page) => pickingCheck(page).tap(),
    'another mode': (page) => pick(page, 'Corner'),
    // The browser's close request, which Android's Back sends too.
    Back: (page) => page.keyboard.press('Escape'),
    'a real keyboard\'s digit': (page) => page.keyboard.press('5')
  }
  for (const [way, act] of Object.entries(WAYS)) {
    it(`on ${way}, with the cells still selected`, async () => {
      const { page, touch } = await open()
      assert.equal(await allButton(page).isVisible(), false)
      await pickTwo(page, touch)
      assert.equal(await allButton(page).isVisible(), true)
      await act(page)
      await settleTo(() => isPicking(page), false)
      assert.equal(await allButton(page).isVisible(), false)
      assert.equal(await place(page, 'Tools').isVisible(), true)
      assert.deepEqual(await selected(page), PICKED)
      await checkNextTapStartsAfresh(page)
    })
  }

  it('on a colour for the picked cells', async () => {
    const { page, touch } = await open({ first: 'Colours' })
    await pickTwo(page, touch)
    await key(page, 'blue').tap()
    await settleTo(() => isPicking(page), false)
    assert.equal(Object.keys((await answer(page)).surface).length, 2)
    assert.deepEqual(await selected(page), PICKED)
  })

  it('on taking out the last cell, and not on choosing the digits\' colour', async () => {
    const { page, touch } = await open()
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

  it('on Back only once a sheet over it is closed', async () => {
    const { page, touch } = await open()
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
  it('zoom and scroll a 15x15 and leave the selection, also when the second lands late, and picking goes on', async () => {
    const { page, touch } = await open({ size: 15 })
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

  it('take back a hold that the second finger follows', async () => {
    const { page, touch } = await open()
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

  it('starts on Hold, and Off, Hold and Every tap each make their own calls, none on a disabled button', inWebKit('vibration'), async () => {
    const { page, touch } = await open()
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

  it('is not asked for before the first tap, which a browser refuses with an error', async () => {
    const page = await openPhone(browser(), await boardLink(browser(), { size: 6 }))
    // A script run by the test counts as a tap's, so what the browser says of taps so far is stubbed.
    assert.deepEqual(await page.evaluate(() => {
      const calls = []
      navigator.vibrate = (ms) => calls.push(ms)
      Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { hasBeenActive: false } })
      window.vibration.tick('hold')
      return calls
    }), [])
  })

  it('is not offered by a browser that cannot vibrate', async () => {
    const page = await openPhone(browser(), await boardLink(browser(), { size: 6 }), {
      setup: (context) => context.addInitScript(() => { delete Navigator.prototype.vibrate })
    })
    await openSettings(page)
    assert.equal(await sheet(page, 'Settings').getByRole('group', { name: 'Vibration' }).count(), 0)
  })
})

describe('the line that says a cell can be held', () => {
  const openNew = (names, options) => openModes(browser(), names, { hasHoldHint: true, ...options })
  async function reopen (page) {
    await page.reload()
    await page.evaluate(() => window.phoneReady)
  }

  for (const [name, board] of BOARDS) {
    it(`has room on a ${name} between the board and the keys, which stay as they are when it comes and goes, in both themes`, async () => {
      const page = await openNew(Object.keys(MODES).slice(0, 8), { board })
      const touch = await touchOf(page)
      await addContrastHelpers(page)
      for (const height of PHONE_HEIGHTS) {
        await page.setViewportSize({ width: 412, height })
        await waitForBar(page, height)
        await afterChange(page)
        const before = await layoutNow(page)
        const room = await page.locator('.ph-hint').boundingBox()
        checkLayout({ ...before, top: room.y + room.height }, `412x${height}`)
        if (height === PHONE_HEIGHTS[0]) {
          assert.equal(await hint(page).count(), 0, 'no cell is selected yet')
          await tapCell(page, 1, 1)
          await hint(page).waitFor()
          assert.deepEqual(await layoutNow(page), before)
        }
        // The text's own box: the line's is less high.
        const line = await hint(page).evaluate((node) => {
          const range = document.createRange()
          range.selectNodeContents(node)
          const { left, top, right, bottom } = range.getBoundingClientRect()
          return { left, top, right, bottom }
        })
        const said = `412x${height}: ${JSON.stringify(line)}, the board ends at ${before.top}`
        assert.ok(line.top >= before.top && line.bottom <= Math.min(...before.keys.map(({ top }) => top)), said)
        assert.ok(line.left >= 0 && line.right <= 412, said)
      }
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        await waitForTheme(page, colorScheme === 'dark')
        const ratio = await textRatio(hint(page))
        assert.ok(ratio >= WCAG_AA_TEXT, `${colorScheme}: ${ratio}`)
      }
      const before = await layoutNow(page)
      await hold(page, touch, 2, 2)
      await settleTo(() => hint(page).count(), 0)
      assert.deepEqual(await layoutNow(page), before)
    })
  }

  it('stays away while a trial is on, and gives the keys its room', async () => {
    const page = await openPhone(browser(), await boardLink(browser(), { size: 9 }), { setup: withLastPins([]), hasHoldHint: true })
    await useTool(page, 'Digits')
    for (const height of PHONE_HEIGHTS) {
      await page.setViewportSize({ width: 412, height })
      await waitForBar(page, height)
      await tapCell(page, 1, 1)
      await hint(page).waitFor()
      await settleTo(async () => (await layoutNow(page)).cutNames, [])
      const before = await layoutNow(page)
      await place(page, 'Try').tap()
      await settleTo(() => hint(page).isVisible(), false)
      await settleTo(async () => (await layoutNow(page)).cutNames, [])
      const during = await layoutNow(page)
      assert.equal(during.top, before.top, 'the board stays as it is')
      const strip = await boxOf(page.getByRole('group', { name: 'Trial' }))
      checkLayout({ ...during, top: strip.bottom }, `412x${height}`)
      const side = ({ keys: [{ left, right }] }) => right - left
      // What the strip takes less the line it replaces: more than the strip and the line together would leave.
      assert.ok(side(during) > side(before) - (strip.bottom - strip.top) / 4, `412x${height}: ${side(during)} of ${side(before)}`)
      await page.getByRole('group', { name: 'Trial' }).getByRole('button', { name: 'Keep' }).tap()
      await hint(page).waitFor()
      await settleTo(() => layoutNow(page), before)
    }
    assert.ok((await modeNames(page)).includes('Add tools'))
  })

  it('ends with the first hold, for good in this browser, and gives its room back to the keys', async () => {
    const page = await openNew(['Digits', 'Corner'])
    await tapCell(page, 1, 1)
    await hint(page).waitFor()
    const { top } = await layoutNow(page)
    await hold(page, await touchOf(page), 1, 1)
    await settleTo(() => hint(page).count(), 0)
    await pickingCheck(page).tap()
    await settleTo(() => isPicking(page), false)
    await tapCell(page, 2, 2)
    assert.equal(await hint(page).count(), 0)
    const sideOf = async () => (({ left, right }) => right - left)((await layoutNow(page)).keys[0])
    const side = await sideOf()
    await reopen(page)
    await pick(page, 'Digits')
    await tapCell(page, 1, 1)
    assert.equal(await hint(page).count(), 0)
    assert.equal((await layoutNow(page)).top, top)
    assert.ok(await sideOf() > side)
  })

  it('ends with the tenth digit, from the keypad or a real keyboard, for good in this browser', async () => {
    const page = await openNew(['Digits', 'Shade'])
    // Digits that choose a colour are not typed in a cell.
    await pick(page, 'Shade')
    for (const digit of '123456789') await page.keyboard.press(digit)
    await pick(page, 'Digits')
    // With no cell selected they enter nothing.
    for (const digit of '123456789') await page.keyboard.press(digit)
    await tapCell(page, 1, 1)
    await key(page, 'Erase').tap()
    for (const digit of '12345') await key(page, digit).tap()
    for (const digit of '678') await page.keyboard.press(digit)
    // Held, it repeats, and is one digit still.
    for (let i = 0; i < 3; i++) await page.keyboard.down('9')
    await page.keyboard.up('9')
    await key(page, 'Erase').tap()
    await afterChange(page)
    assert.equal(await hint(page).count(), 1, 'nine digits')
    await key(page, '1').tap()
    await settleTo(() => hint(page).count(), 0)
    await reopen(page)
    await pick(page, 'Digits')
    await tapCell(page, 2, 2)
    assert.equal(await hint(page).count(), 0)
  })

  it('is not there with a tool that picks no cells, nor on a solved board, and is not used up by either', async () => {
    const page = await openPhone(browser(), await makeNumberSolveLink(browser()), { hasHoldHint: true })
    await useTool(page, 'Digits')
    await tapCell(page, 1, 1)
    await hint(page).waitFor()
    await useTool(page, 'Shade')
    await settleTo(() => hint(page).count(), 0)
    await useTool(page, 'Digits')
    await hint(page).waitFor()
    await useTool(page, 'Number')
    await tapCell(page, 0, 1)
    await key(page, '2').tap()
    await sheet(page, 'Puzzle solved').waitFor()
    await useTool(page, 'Digits')
    await tapCell(page, 1, 1)
    await afterChange(page)
    assert.equal(await hint(page).count(), 0)
    assert.equal(await savedSetting(page, 'holdHintDone'), null)
  })
})
