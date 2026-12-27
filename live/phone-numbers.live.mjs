// The board coordinates on the phone page. Live, since only a browser lays out the numbers and scrolls the board under them.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, afterChange, PHONE_HEIGHTS, shadedCellIndices, textRatio, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { BOARDS, boardLink, cellSize, centreOfCell, openPhone, pinch, place, shade, sheet, sheetCount, touchOf, useTool } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()
async function open (t, fields) {
  const page = await openPhone(t, browser(), await boardLink(browser(), fields))
  return { page, touch: await touchOf(page) }
}

const LEAST_ZOOMED_PX = 12
// A number is centred on its cell but for what whole pixels take.
const SLACK_PX = 1.5

async function switchNumbers (page) {
  await place(page, 'Menu').tap()
  await sheet(page, 'Menu').getByRole('switch', { name: 'Row and column numbers' }).tap()
  await page.keyboard.press('Escape')
  await settleTo(() => sheetCount(page), 0)
  await afterChange(page)
}

// The numbers shown, in viewport px, with what they must keep clear of.
function numbersInPage () {
  const box = (node) => {
    const { left, top, right, bottom } = node.getBoundingClientRect()
    return { left, top, right, bottom }
  }
  const fit = document.querySelector('.ph-fit')
  return {
    numbers: [...document.querySelectorAll('.ph-number')].filter((node) => node.checkVisibility({ visibilityProperty: true })).map((node) => ({
      ...box(node), text: node.textContent, axis: node.dataset.axis, size: parseFloat(getComputedStyle(node).fontSize)
    })),
    axes: engine.getGridAxes({ framedOnly: true }),
    all: engine.getGridAxes(),
    cell: engine.getState().cellSize,
    board: box(document.querySelector('.ph-board')),
    keys: box(document.querySelector('.ph-keys')),
    bar: box(document.querySelector('.ph-bar')),
    fit: fit.hidden ? null : box(fit)
  }
}

const middle = ({ left, top, right, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2 })
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const textsOf = (numbers, axis) => numbers.filter((n) => n.axis === axis).map((n) => Number(n.text))
const upTo = (count) => Array.from({ length: count }, (_, i) => i + 1)

function assertNoneCovered ({ numbers, board, fit }, where) {
  for (const [i, number] of numbers.entries()) {
    const name = `${where}: ${number.axis} ${number.text}`
    assert.ok(number.left >= 0 && number.top >= 0 && number.right <= board.right && number.bottom <= board.bottom, `${name} is whole: ${JSON.stringify(number)}`)
    assert.ok(!fit || !overlaps(number, fit), `${name} is clear of Fit`)
    const other = numbers.slice(i + 1).find((next) => overlaps(number, next))
    assert.equal(other, undefined, `${name} overlaps another`)
  }
}

function assertOnTheirCells ({ numbers, axes }, where) {
  for (const number of numbers) {
    const isColumn = number.axis === 'column'
    const [at, cells] = isColumn ? [middle(number).x, axes.columns] : [middle(number).y, axes.rows]
    assert.ok(Math.abs(at - cells[number.text - 1]) <= SLACK_PX, `${where}: ${number.axis} ${number.text} is at ${at}, its cells at ${cells[number.text - 1]}`)
  }
}

describe('the numbers on the phone page at rest', () => {
  for (const [name, fields] of BOARDS) {
    it(`sit in the margin round ${name}, whose cells keep their size`, async (t) => {
      const { page } = await open(t, fields)
      const sizes = async () => {
        const found = []
        for (const height of PHONE_HEIGHTS) {
          await page.setViewportSize({ width: 412, height })
          await settleTo(() => page.evaluate(() => document.querySelector('.ph-bar').getBoundingClientRect().bottom), height)
          await afterChange(page)
          found.push({ height, ...await page.evaluate(numbersInPage) })
        }
        return found
      }
      const off = await sizes()
      assert.deepEqual(off.map(({ numbers }) => numbers.length), [0, 0])
      await switchNumbers(page)
      const on = await sizes()
      assert.deepEqual(on.map(({ cell }) => cell), off.map(({ cell }) => cell))
      for (const shown of on) {
        const where = `${name}, 412x${shown.height}`
        const { numbers, axes, all, cell, board, keys, bar } = shown
        assert.deepEqual([textsOf(numbers, 'column'), textsOf(numbers, 'row')], [upTo(axes.columns.length), upTo(axes.rows.length)], where)
        assertNoneCovered(shown, where)
        assertOnTheirCells(shown, where)
        const grid = { left: all.columns[0] - cell / 2, top: all.rows[0] - cell / 2, right: all.columns.at(-1) + cell / 2, bottom: all.rows.at(-1) + cell / 2 }
        const inGrid = numbers.filter((n) => n.axis === 'column' ? n.bottom > grid.top : n.right > grid.left)
        assert.deepEqual(inGrid, [], `${where}: none reaches the grid`)
        const clear = Math.min(...numbers.filter((n) => n.axis === 'column').map((n) => n.top))
        assert.ok(clear >= 1, `${where}: ${clear} px over the numbers`)
        assert.ok(grid.bottom < board.bottom && grid.right < 412 && board.bottom <= keys.top, `${where}: the grid is whole`)
        assert.ok(bar.top - keys.top >= 216, `${where}: the keys keep their room`)
      }
      await switchNumbers(page)
      assert.deepEqual((await sizes()).map(({ numbers, cell, board }) => [numbers, cell, board]), off.map(({ numbers, cell, board }) => [numbers, cell, board]), 'off again, the board is as it was')
    })
  }

  it('leave out some rather than overlap on a grid of small cells', async (t) => {
    const { page } = await open(t, { size: 33 })
    await switchNumbers(page)
    // Drawn afresh at each height, the second time from numbers that were made to fit.
    const sizes = []
    for (const height of PHONE_HEIGHTS.toReversed()) {
      await page.setViewportSize({ width: 412, height })
      await settleTo(() => page.evaluate(() => document.querySelector('.ph-bar').getBoundingClientRect().bottom), height)
      await afterChange(page)
      const shown = await page.evaluate(numbersInPage)
      assertNoneCovered(shown, `33x33, 412x${height}`)
      assertOnTheirCells(shown, `33x33, 412x${height}`)
      assert.ok(textsOf(shown.numbers, 'column').length > 10, `it shows ${textsOf(shown.numbers, 'column')}`)
      sizes.push(shown.numbers.find(({ axis }) => axis === 'row').size)
    }
    assert.equal(sizes[0], sizes[1], 'the numbers keep their size')
  })
})

describe('the numbers on a zoomed board', () => {
  for (const [name, fields] of BOARDS) {
    it(`are whole, readable and clear of each other on ${name}, wherever it is scrolled`, async (t) => {
      const { page, touch } = await open(t, fields)
      await switchNumbers(page)
      const fitted = await cellSize(page)
      const { board } = await page.evaluate(numbersInPage)
      const at = middle(board)
      let times = 1
      for (const wanted of [1.5, 2.2, 4]) {
        await pinch(touch, at, { times: wanted / times })
        times = wanted
        // Four times is past what an iPhone can draw of some boards, which stop there.
        const reached = await cellSize(page) / fitted
        assert.ok(reached >= Math.min(wanted, 3.5) - 0.1, `the board is zoomed ${reached} times, not ${wanted}`)
        // Odd steps, so that cells stop at every part of the strips' edges.
        for (const by of [{ x: 37, y: 53 }, { x: -71, y: -89 }, { x: 400, y: 400 }, { x: -400, y: -400 }]) {
          await pinch(touch, at, { by })
          await afterChange(page)
          const shown = await page.evaluate(numbersInPage)
          const where = `${name}, ${wanted} times, moved ${by.x},${by.y}`
          assertNoneCovered(shown, where)
          assertOnTheirCells(shown, where)
          assert.deepEqual(shown.numbers.filter(({ size }) => size < LEAST_ZOOMED_PX), [], where)
          assert.deepEqual(shown.board, board, `${where}: the board takes the room it took`)
          for (const axis of ['column', 'row']) assert.ok(textsOf(shown.numbers, axis).length > 0, `${where}: a ${axis} is numbered`)
        }
      }
      await place(page, 'Fit').tap()
      const { numbers, axes } = await page.evaluate(numbersInPage)
      assert.equal(numbers.length, axes.columns.length + axes.rows.length)
    })
  }

  it('stand on a plain strip with an empty corner, in both themes', async (t) => {
    const { page, touch } = await open(t, { size: 10, rows: 14 })
    await addContrastHelpers(page)
    await switchNumbers(page)
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await afterChange(page)
      const ratios = await Promise.all((await page.locator('.ph-number:visible').all()).map(textRatio))
      assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${colorScheme}: ${ratios}`)
    }
    const { board } = await page.evaluate(numbersInPage)
    await pinch(touch, middle(board), { times: 2.2 })
    const { numbers } = await page.evaluate(numbersInPage)
    const strips = await page.evaluate(() => [...document.querySelectorAll('.ph-number-strip')].map((node) => {
      const { left, top, right, bottom } = node.getBoundingClientRect()
      return { axis: node.dataset.axis, left, top, right, bottom, ground: getComputedStyle(node).backgroundColor, page: getComputedStyle(document.querySelector('.ph-board')).backgroundColor }
    }))
    const [columns, rows] = ['column', 'row'].map((axis) => strips.find((strip) => strip.axis === axis))
    for (const { ground, page: own } of strips) assert.equal(ground, own)
    assert.deepEqual([columns.left, columns.top, columns.right], [board.left, board.top, board.right])
    assert.deepEqual([rows.left, rows.top, rows.bottom], [board.left, board.top, board.bottom])
    const corner = { left: rows.left, top: columns.top, right: rows.right, bottom: columns.bottom }
    assert.deepEqual(numbers.filter((number) => overlaps(number, corner)), [])
    for (const number of numbers) {
      const strip = number.axis === 'column' ? columns : rows
      assert.ok(number.left >= strip.left && number.right <= strip.right && number.top >= strip.top && number.bottom <= strip.bottom, `${number.axis} ${number.text} is on its strip`)
    }
  })

  it('are on their cells in every frame of a pinch and a scroll', async (t) => {
    const { page, touch } = await open(t, { size: 10, rows: 14 })
    await switchNumbers(page)
    const { board } = await page.evaluate(numbersInPage)
    // What a frame is about to paint: a microtask after the last animation callback.
    await page.evaluate((read) => {
      const numbers = new Function(`return (${read})()`) // eslint-disable-line no-new-func
      window.painted = []
      const look = () => { window.painted.push(numbers()); requestAnimationFrame(look) }
      requestAnimationFrame(look)
    }, String(numbersInPage))
    await pinch(touch, middle(board), { times: 2.2 })
    await pinch(touch, middle(board), { by: { x: -90, y: -130 } })
    const painted = await page.evaluate(() => window.painted)
    const places = new Set(painted.map(({ axes }) => `${axes.columns[0]},${axes.rows[0]}`))
    assert.ok(places.size >= 6, `the board was painted in ${places.size} places`)
    painted.forEach((shown, frame) => assertOnTheirCells(shown, `frame ${frame}`))
  })

  it('keep a finger on their strip, or one that slides onto it, off the cells under it', async (t) => {
    const { page, touch } = await open(t, { size: 10, rows: 14 })
    await switchNumbers(page)
    await shade(page)
    const { board } = await page.evaluate(numbersInPage)
    await pinch(touch, middle(board), { times: 2.2 })
    await page.touchscreen.tap(board.left + 5, middle(board).y)
    await page.touchscreen.tap(middle(board).x, board.top + 5)
    await afterChange(page)
    assert.deepEqual(await shadedCellIndices(page), [])

    const { all, cell } = await page.evaluate(numbersInPage)
    const strip = await page.evaluate(() => document.querySelector('.ph-number-strip[data-axis="row"]').getBoundingClientRect().right)
    const row = all.rows.findIndex((y) => y > middle(board).y)
    const y = all.rows[row]
    await touch('touchStart', { x: middle(board).x, y })
    await touch('touchMove', { x: board.left + 1, y })
    await touch('touchEnd')
    const shaded = await shadedCellIndices(page)
    assert.ok(shaded.length > 2, `it shaded ${shaded}`)
    assert.deepEqual(shaded.filter((index) => all.columns[index % 10] + cell / 2 < strip), [])

    await useTool(page, 'Digits')
    await touch('touchStart', { x: board.left + 5, y })
    await page.waitForTimeout(2 * await page.evaluate(() => window.boardTouch.HOLD_MS)) // no hold starts in this time
    assert.equal(await page.evaluate(() => engine.isPicking()), false)
    await touch('touchEnd')
    assert.equal(await page.evaluate(() => engine.getMarkedAxes().cells.length), 0)
  })
})

describe('the numbers\' switch in the phone page\'s menu', () => {
  it('shows its state, which stays through a reload', async (t) => {
    const { page } = await open(t, { size: 6 })
    const isOn = async () => {
      await place(page, 'Menu').tap()
      return sheet(page, 'Menu').getByRole('switch', { name: 'Row and column numbers' }).isChecked()
    }
    assert.equal(await isOn(), false)
    await page.keyboard.press('Escape')
    await switchNumbers(page)
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    assert.equal(await isOn(), true)
    await page.keyboard.press('Escape')
    assert.deepEqual(textsOf((await page.evaluate(numbersInPage)).numbers, 'row'), upTo(6))
  })

  it('works on a zoomed board, which stays zoomed', async (t) => {
    const { page, touch } = await open(t, { size: 9 })
    const at = await centreOfCell(page, 4, 4)
    await pinch(touch, at, { times: 2 })
    const zoomed = await cellSize(page)
    await switchNumbers(page)
    assert.equal(await cellSize(page), zoomed)
    const shown = await page.evaluate(numbersInPage)
    assert.ok(shown.numbers.length > 4)
    assertNoneCovered(shown, 'switched on while zoomed')
    assertOnTheirCells(shown, 'switched on while zoomed')
  })
})

describe('the numbers beside the rest of the phone page', () => {
  it('are gone while the Tools page is open, and back after it', async (t) => {
    const { page } = await open(t, { size: 10, rows: 20 })
    await switchNumbers(page)
    const before = await page.evaluate(numbersInPage)
    await place(page, 'Tools').tap()
    await afterChange(page)
    assert.deepEqual((await page.evaluate(numbersInPage)).numbers, [])
    await place(page, 'Board').tap()
    await afterChange(page)
    assert.deepEqual(await page.evaluate(numbersInPage), before)
  })

  for (const [name, fields, hasStrip] of [['strip', { size: 9 }, true], ['colour in the bar', { size: 10, rows: 20 }, false]]) {
    it(`stay where they are when a Try puts up its ${name}, at rest and zoomed`, async (t) => {
      const { page, touch } = await open(t, fields)
      await switchNumbers(page)
      const rest = await page.evaluate(numbersInPage)
      await place(page, 'Try').tap()
      await settleTo(() => page.getByRole('group', { name: 'Trial' }).isVisible(), hasStrip)
      await afterChange(page)
      assert.deepEqual(await page.evaluate(numbersInPage), rest)
      await pinch(touch, middle(rest.board), { times: 2.2 })
      const zoomed = await page.evaluate(numbersInPage)
      assert.deepEqual(zoomed.board, rest.board)
      assertNoneCovered(zoomed, name)
      assertOnTheirCells(zoomed, name)
    })
  }

  it('leave the hint on holding a cell clear of the grid and the keys under a board as high as its room', async (t) => {
    const { page } = await open(t, { size: 10, rows: 20 })
    await useTool(page, 'Digits')
    await switchNumbers(page)
    const hint = await page.getByText('Hold a cell to pick more than one').boundingBox()
    const { all, cell } = await page.evaluate(numbersInPage)
    const keys = await page.evaluate(() => Math.min(...[...document.querySelectorAll('.ph-key')].map((node) => node.getBoundingClientRect().top)))
    // The grid's frame reaches 1.5 px past its cells.
    assert.ok(hint.y >= all.rows.at(-1) + cell / 2 + 1.5, `the hint starts at ${hint.y}, the last row ends at ${all.rows.at(-1) + cell / 2}`)
    assert.ok(hint.y + hint.height <= keys, `the hint ends at ${hint.y + hint.height}, the keys start at ${keys}`)
  })
})
