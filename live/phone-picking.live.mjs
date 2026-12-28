// Picking many cells on the phone page: a held cell, then taps and drags. Live, since only a browser times a held finger, closes on Back and
// vibrates; what a press adds or takes out is test/engine-finger.test.mjs's.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { addContrastHelpers, afterChange, boardCanvasInPage, SELECTION_BLUE, textRatio, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { boardLink, cellSize, centreOfCell, hold, isPicking, key, layoutInPage, mode, openModes, openPhone, pick, pinch, place, sheet, sheetCount, tapCell, touchOf, waitForTheme } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKit } from './webkit.mjs'

/* global engine */

const browser = useBrowser()

const hint = (page) => page.getByText('Hold a cell to pick more than one')

async function open (t, { size = 9, rows, first = 'Digits' } = {}) {
  const page = await openModes(t, browser(), ['Digits', 'Corner marks', 'Shade cells', 'Colour selected cells'], { board: { size, rows } })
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
    const { page, touch } = await open(t, { first: 'Corner marks' })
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
    await place(page, 'Done').tap()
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
    await pick(page, 'Shade cells')
    await touch('touchStart', await centreOfCell(page, 4, 4))
    await outlastHold()
    assert.equal(await isPicking(page), false)
    await touch('touchEnd')
  })
})

describe('picking on the phone page ends', () => {
  const WAYS = {
    'a digit': (page) => key(page, '5').tap(),
    Erase: (page) => key(page, 'Erase').tap(),
    Done: (page) => place(page, 'Done').tap(),
    'another mode': (page) => pick(page, 'Corner marks'),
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
    const { page, touch } = await open(t, { first: 'Colour selected cells' })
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
  const closeSheet = async (page) => {
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
  }
  const choice = (page, name) => sheet(page, 'Menu').getByRole('group', { name: 'Vibration' }).getByRole('radio', { name })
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
    await place(page, 'Menu').tap()
    assert.equal(await choice(page, 'Hold').isChecked(), true)
    await closeSheet(page)
    for (const [name, { held, tapped, heldMode }] of Object.entries(CALLS)) {
      await place(page, 'Menu').tap()
      await choice(page, name).tap()
      await closeSheet(page)
      assert.deepEqual(await during(() => hold(page, touch, 1, 1)), held, `${name}: a held cell`)
      await place(page, 'Done').tap()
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
        const { x, y } = await mode(page, 'Corner marks').boundingBox()
        await touch('touchStart', { x: x + 10, y: y + 10 })
        await page.getByRole('dialog').waitFor()
        await touch('touchEnd')
      }), heldMode, `${name}: a held mode`)
      await closeSheet(page)
    }
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    await place(page, 'Menu').tap()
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
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('group', { name: 'Theme' }).waitFor()
    assert.equal(await sheet(page, 'Menu').getByRole('group', { name: 'Vibration' }).count(), 0)
  })
})

describe('the line that says a cell can be held', () => {
  it('is there from the first digit mode until the first hold, moves and covers no key, and never comes back', async (t) => {
    const { page, touch } = await open(t, { size: 10, rows: 20, first: 'Shade cells' })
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
    await place(page, 'Done').tap()
    await settleTo(() => isPicking(page), false)
    assert.equal(await hint(page).count(), 0)
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    await pick(page, 'Corner marks')
    await afterChange(page)
    assert.equal(await hint(page).count(), 0)
  })
})
