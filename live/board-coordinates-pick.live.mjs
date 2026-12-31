// Pick and Pick range: a chosen cell as row 1, column 1, and the labelled cells. The shared reads are in board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { useBrowser, waitForDesk, COORDINATE_KEYS, openSolvePage, cellSize, afterChange, useTool, typedDigits, openView, AKARI_SOLVE, viewIsOpen } from './page.mjs'
import { settleTo } from './settle.mjs'
import { showTheme, zoomIn, openInsetBoard, cellOf, pressOf, textsOf, range, SELECT_TOOL, openMenuByArrow, startPick, startRange, labelsInPage } from './board-coordinates.mjs'
import { insetFrameBoardInPage, linkFromNewBoard } from './boards.mjs'

const browser = useBrowser()
const KEYS = COORDINATE_KEYS

describe('Pick, a chosen cell as row 1, column 1 (#696)', () => {
  const COLUMNS = 7
  const ROWS = 7
  const ON = { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.marker]: '1' }
  // A clue on the ring, so the ring is not cropped away.
  const open = (options = {}, storage = ON) => openInsetBoard(browser(), { columns: COLUMNS, rows: ROWS, ring: 1, clue: true, ...options }, storage)
  const cellAt = cellOf(COLUMNS)
  const press = pressOf(cellAt)
  const texts = textsOf
  const selectionOf = (page) => page.evaluate(() => ({ cursor: engine.getFocusRect()?.cell, selection: readEngineState().selection }))
  const history = (page) => page.evaluate(() => engine.getState().historyLength)

  it('ends with nothing picked on a press off the board, which does nothing else: a header button pressed over a zoomed board\'s hidden cells', async () => {
    const { context, page } = await open()
    await zoomIn(page)
    // Scrolled to the bottom, the rows above the card lie under its header, where the zoom buttons or View are.
    await page.evaluate(() => new Promise((resolve) => {
      const body = document.querySelector('section[aria-label="Board"] .ui-body')
      body.addEventListener('scroll', resolve, { once: true })
      body.scrollTop = body.scrollHeight
    }))
    const before = await texts(page, 'column')
    await startPick(page)
    await afterChange(page)
    const button = await page.locator('.ui-card-board .ui-view wa-button:visible').first().boundingBox()
    const size = await cellSize(page)
    await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2)
    await settleTo(() => page.evaluate(() => document.documentElement.classList.contains('ui-picking')), false, 'the press ends pick mode')
    assert.deepEqual(await texts(page, 'column'), before, 'the labels count as before')
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('chinstrap-solve-coordinates-pick-v1-'))), [], 'no pick is saved')
    assert.deepEqual([await viewIsOpen(page), await cellSize(page)], [false, size], 'the press does not reach the button')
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

  it('keeps a pick while a held Shift lends another tool', async () => {
    const { context, page } = await open()
    await useTool(page, SELECT_TOOL)
    await startRange(page)
    await page.keyboard.down('Shift')
    await settleTo(() => page.evaluate(() => engine.getState().held), true, 'the tool is lent')
    await afterChange(page)
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('ui-picking')), true)
    await page.keyboard.up('Shift')
    await context.close()
  })

  it('ends a half-made range completely on a tool change, and the next one starts over', async () => {
    const { context, page } = await open()
    const picking = () => page.evaluate(() => [document.documentElement.classList.contains('ui-picking'), document.querySelector('.ui-pick-line').textContent, document.querySelectorAll('.ui-pick-shade').length])
    await startRange(page)
    await press(page, 2, 2)
    assert.deepEqual(await picking(), [true, 'Click the last labelled cell · Escape', 1], 'half made')
    await useTool(page, { mode: 'number', submode: '1' })
    await settleTo(picking, [false, '', 0], 'the tool change')
    await startRange(page)
    assert.deepEqual(await picking(), [true, 'Click the first labelled cell · Escape', 0], 'the next range')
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
    await openView(page)
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await settleTo(() => texts(page, 'column'), range(1, 5), 'Reset')
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('chinstrap-solve-coordinates-pick-v1-'))), false, 'the row is gone')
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

// The prompt of pick mode sits in the Board card's header (Chris, 2026-12-06, Decision 4).
describe('Pick range, the labelled cells (#697)', () => {
  const COLUMNS = 12
  const ROWS = 9
  // The inner grid's rule off, so the labels are the grid's own columns and rows.
  const ON = { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.marker]: '1', 'chinstrap-solve-number-grid-only-v1': 'all', [COORDINATE_KEYS.sides]: '1' }
  const open = (options = {}, storage = ON) => openInsetBoard(browser(), { columns: COLUMNS, rows: ROWS, ring: 0, clue: false, ...options }, storage)
  const cellAt = cellOf(COLUMNS)
  const press = pressOf(cellAt)
  const labels = (page) => page.evaluate(labelsInPage)
  const texts = textsOf
  const openMenu = openMenuByArrow
  const stored = (page, prefix) => page.evaluate((p) => Object.keys(localStorage).filter((k) => k.startsWith(p)), prefix)
  const inPickMode = (page) => page.evaluate(() => document.documentElement.classList.contains('ui-picking'))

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
      const kids = [...head.querySelectorAll('wa-button, .ui-timer, .ui-tool-name')].filter((n) => !n.closest('.ui-view-panel') && n.getBoundingClientRect().width > 0)
      return {
        text: line.textContent,
        cut: line.scrollWidth > line.clientWidth,
        covers: [...document.querySelectorAll('.ui-grid-coordinate')].filter((n) => { const r = n.getBoundingClientRect(); return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top }).length,
        overlaps: kids.filter((n) => { const r = n.getBoundingClientRect(); return r.left < box.right - 0.5 && r.right > box.left + 0.5 }).map((n) => n.tagName),
        insideHead: box.top >= head.getBoundingClientRect().top && box.bottom <= head.getBoundingClientRect().bottom
      }
    })

    it('is read whole at 1024 x 768, its Escape included, the tool\'s name giving way (#946)', async () => {
      const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, { served: true, look: 'new', storage: ON, contextOptions: { viewport: { width: 1024, height: 768 } } })
      // A long tool name, and "Row 1, column 1"'s pick, whose instruction is the longer one: the header is short of room.
      await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'combi' && tool.submode === 'linex')))
      await openMenu(page)
      await page.getByRole('button', { name: 'Pick', exact: true }).click()
      const { text, cut, overlaps } = await lineOf(page)
      const nameShown = await page.locator('.ui-tool-name').isVisible()
      assert.deepEqual({ text: text.endsWith('Escape'), cut, overlaps, nameShown }, { text: true, cut: false, overlaps: [], nameShown: false })
      await context.close()
    })

    it('fits the header at 1366 x 768 with the clock and View, wrapping nothing and covering no control', async () => {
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
      it(`shows each press's line and covers no label, in ${theme}`, async () => {
        const { context, page } = await open()
        await showTheme(page, theme)
        const expected = ['Click the first labelled cell · Escape', 'Click the last labelled cell · Escape']
        await startRange(page)
        for (const text of expected) {
          const line = await lineOf(page)
          assert.equal(line.text, text)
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
        assert.equal(line.text, 'Click a cell for row 1, column 1 · Escape')
        assert.equal(line.covers, 0)
        assert.deepEqual(line.overlaps, [])
        assert.equal(line.cut, false)
        await context.close()
      })
    }
  })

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
