// The Problem / Solution switch of the phone's Setter page (docs/phone-edit.html) on a touch screen. Live, since Node lays out no page
// and cannot see what covers the switch, what a zoomed board shows or how the Solution looks.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { afterChange, openPhonePage, PENPA_ORIGIN, useBrowser } from './page.mjs'
import { assertReads, centreOfCell, checkLayout, hold, inEachLook, key, layoutInPage, mode, pick, pinch, place, sheet, tapCell, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

const layer = (page, name) => page.getByRole('group', { name: 'Draw on' }).getByRole('button', { name, exact: true })

// The page on the 9x9 Sudoku New grid starts at.
async function onSudoku () {
  const { page } = await openPhonePage(browser(), '', { url: `${PENPA_ORIGIN}/phone-edit.html` })
  const newGrid = sheet(page, 'New grid')
  await Promise.all([page.waitForEvent('load'), newGrid.getByRole('button', { name: 'Make grid' }).tap()])
  await page.evaluate(() => window.phoneReady)
  await afterChange(page)
  return page
}

async function switchTo (page, name) {
  await layer(page, name).tap()
  await settleTo(() => layer(page, name).getAttribute('aria-pressed'), 'true')
  await afterChange(page)
}

async function type (page, digit) {
  await key(page, digit).tap()
  await afterChange(page)
}

// A 9x9 Sudoku's point ids run along rows of 13, two of which lie outside the grid on each side.
const cellOf = (id) => `${Math.floor(id / 13) - 2},${id % 13 - 2}`
// Every digit of a layer, by `row,column`, as `[text, colour]`.
const digits = async (page, name) => {
  const numbers = (await page.evaluate(readEngineState))[name].number ?? {}
  return Object.fromEntries(Object.entries(numbers).map(([id, [text, colour]]) => [cellOf(Number(id)), [text, colour]]))
}

const BLACK = 1
const RED = 10
const BLUE = 9

const isOnTop = (locator) => locator.evaluate((node) => {
  const { left, top, width, height } = node.getBoundingClientRect()
  return node.contains(document.elementFromPoint(left + width / 2, top + height / 2))
})

async function zoomIn (page) {
  const touch = await touchOf(page)
  await pinch(touch, await centreOfCell(page, 4, 4), { times: 3 })
  await page.getByRole('button', { name: 'Whole' }).waitFor()
  await afterChange(page)
}

describe('the Problem / Solution switch of the phone Setter page', () => {
  it('puts what is drawn on the layer it shows, with an Undo for each', async () => {
    const page = await onSudoku()
    await pick(page, 'Number')
    await tapCell(page, 0, 0)
    await type(page, '5')
    await switchTo(page, 'Solution')
    await pick(page, 'Number')
    await tapCell(page, 1, 1)
    await type(page, '6')
    assert.deepEqual(await digits(page, 'pu_q'), { '0,0': ['5', BLACK] })
    assert.deepEqual(await digits(page, 'pu_a'), { '1,1': ['6', BLUE] })

    await place(page, 'Undo').tap()
    await afterChange(page)
    assert.deepEqual([await digits(page, 'pu_q'), await digits(page, 'pu_a')], [{ '0,0': ['5', BLACK] }, {}])
    assert.equal(await place(page, 'Undo').isEnabled(), false)
    await switchTo(page, 'Problem')
    await place(page, 'Undo').tap()
    await afterChange(page)
    assert.deepEqual(await digits(page, 'pu_q'), {})
  })

  it('is over the board, on the Tools page and with the board zoomed, and nothing covers it', async () => {
    const page = await onSudoku()
    const shown = async (where) => {
      for (const name of ['Problem', 'Solution']) {
        assert.ok(await isOnTop(layer(page, name)), `${where}: ${name} is covered`)
      }
    }
    await inEachLook(page, async (where) => {
      await shown(where)
      checkLayout(await page.evaluate(layoutInPage), where)
    })
    await place(page, 'Tools').tap()
    await shown('the Tools page')
    await switchTo(page, 'Solution')
    await place(page, 'Board').tap()
    await zoomIn(page)
    await shown('a zoomed board')
  })

  it('makes the Solution differ by more than colour, in both themes', async () => {
    const page = await onSudoku()
    const look = () => page.evaluate(() => {
      const frame = getComputedStyle(document.querySelector('.ph-page'), '::after')
      return {
        frame: frame.content === 'none' ? 'none' : frame.borderTopStyle,
        stripes: getComputedStyle(document.querySelector('.ph-keys')).backgroundImage.startsWith('repeating-linear-gradient'),
        tick: document.querySelector('.ph-layer .ph-tick') !== null
      }
    })
    await inEachLook(page, async (where) => {
      await switchTo(page, 'Problem')
      assert.deepEqual(await look(), { frame: 'none', stripes: false, tick: false }, where)
      await switchTo(page, 'Solution')
      assert.deepEqual(await look(), { frame: 'dashed', stripes: true, tick: true }, where)
    })
    await assertReads(page, page.locator('.ph-layer, .ph-mode'))
  })
})

describe('typing a solution on the phone Setter page', () => {
  const cursor = (page) => page.evaluate(() => {
    const { left, right, top, bottom } = engine.getFocusRect()
    const { rows, columns } = engine.getGridAxes()
    return [rows.findIndex((y) => y > top && y < bottom), columns.findIndex((x) => x > left && x < right)]
  })

  for (const tool of ['Number', 'Digits']) {
    it(`takes one tap a digit with ${tool}, past the givens, and stops after the last`, async () => {
      const page = await onSudoku()
      await pick(page, 'Number')
      for (const [row, column] of [[0, 1], [0, 2], [1, 0], [8, 8]]) {
        await tapCell(page, row, column)
        await type(page, '9')
      }
      await switchTo(page, 'Solution')
      if (tool === 'Digits') {
        await page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
      } else {
        await pick(page, 'Number')
      }
      await tapCell(page, 0, 0)
      for (const digit of '1234567') await type(page, digit)
      // Row 1 holds 7 empty cells, and row 2 starts with a given.
      assert.deepEqual(await cursor(page), [1, 1])
      assert.deepEqual(Object.entries(await digits(page, 'pu_a')).map(([at, [text]]) => `${at}:${text}`).sort(),
        ['0,0:1', '0,3:2', '0,4:3', '0,5:4', '0,6:5', '0,7:6', '0,8:7'])

      await tapCell(page, 8, 6)
      await type(page, '3')
      assert.deepEqual(await cursor(page), [8, 7])
      await type(page, '4')
      assert.deepEqual(await cursor(page), [8, 7])
    })
  }

  it('moves nothing for a digit typed into several picked cells, nor on the Problem', async () => {
    const page = await onSudoku()
    await pick(page, 'Number')
    await tapCell(page, 0, 0)
    await type(page, '5')
    assert.deepEqual(await cursor(page), [0, 0])
    await switchTo(page, 'Solution')
    await pick(page, 'Number')
    const touch = await touchOf(page)
    await hold(page, touch, 2, 2)
    await tapCell(page, 2, 3)
    await type(page, '4')
    // The cell the Problem's cursor stood on is still picked, so three are.
    assert.deepEqual(Object.keys(await digits(page, 'pu_a')).sort(), ['0,0', '2,2', '2,3'])
    assert.equal(await page.evaluate(() => engine.countSelected()), 3)
  })

  it('scrolls a zoomed board only to keep the next cell in view', async () => {
    const page = await onSudoku()
    await switchTo(page, 'Solution')
    await pick(page, 'Number')
    await zoomIn(page)
    const scroll = () => page.locator('.ph-board').evaluate((node) => [node.scrollLeft, node.scrollTop])
    const inView = () => page.evaluate(() => {
      const cell = engine.getFocusRect()
      const view = document.querySelector('.ph-board').getBoundingClientRect()
      return cell.left >= view.left && cell.right <= view.right && cell.top >= view.top && cell.bottom <= view.bottom
    })
    await tapCell(page, 4, 4)
    const start = await scroll()
    await type(page, '1')
    assert.deepEqual(await cursor(page), [4, 5])
    assert.deepEqual([await scroll(), await inView()], [start, true])
    let moved = 0
    let before = start
    for (const digit of '234567891') {
      await type(page, digit)
      const now = await scroll()
      moved += Number(now.join() !== before.join())
      before = now
      assert.equal(await inView(), true)
    }
    assert.ok(moved > 0 && moved < 9, `the board scrolled ${moved} times of 9`)
  })
})

describe('the colour of the number tools on the phone Setter page', () => {
  const style = (page, name) => page.getByRole('group', { name: 'Keypad' }).getByRole('button', { name, exact: true })

  it('is blue on the Solution without a pick, black on the Problem, and a picked one is kept', async () => {
    const page = await onSudoku()
    const write = async (row, column) => {
      await pick(page, 'Number')
      await tapCell(page, row, column)
      await type(page, '2')
    }
    // Back and forth by way of another tool, so that the pin is picked anew each time.
    await write(0, 0)
    await switchTo(page, 'Solution')
    await write(1, 0)
    await switchTo(page, 'Problem')
    await pick(page, 'Shade')
    await write(0, 1)
    assert.deepEqual(await digits(page, 'pu_q'), { '0,0': ['2', BLACK], '0,1': ['2', BLACK] })
    await switchTo(page, 'Solution')
    await pick(page, 'Shade')
    await write(1, 1)

    await mode(page, 'Number').tap()
    await style(page, 'red').tap()
    await mode(page, 'Number').tap()
    await afterChange(page)
    await write(1, 2)
    await switchTo(page, 'Problem')
    await write(0, 2)
    await switchTo(page, 'Solution')
    await pick(page, 'Shade')
    await write(1, 3)
    assert.deepEqual(await digits(page, 'pu_a'), { '1,0': ['2', BLUE], '1,1': ['2', BLUE], '1,2': ['2', RED], '1,3': ['2', RED] })
    assert.deepEqual((await digits(page, 'pu_q'))['0,2'], ['2', BLACK])

    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    await switchTo(page, 'Solution')
    await write(1, 4)
    assert.deepEqual((await digits(page, 'pu_a'))['1,4'], ['2', RED])
  })
})
