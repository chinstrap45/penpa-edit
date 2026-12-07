// The selection band behind the labels of the selected rows and columns of the board coordinates. Label positions are read against the
// cells Penpa+ draws. The shared reads are in board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { WCAG_AA_TEXT, labelsInPage, setTheme, openSolvePage, useBrowser, waitForDesk, openSettings, showSection, flipSettingsSwitch, closeSettings, afterChange, useTool } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { FRAMED_GRID_LINK } from './framed-grid-link.mjs'
import { SWITCH, FAR_SWITCH, SELECTION_SWITCH, CORNER_SWITCH, LETTERS_SWITCH, SLACK_PX, boardLinkOf, readCells, bodyViewInPage, GUTTER_TINT, drawnContrasts, showTheme, zoomIn, stickOffsetsInPage, scrollThird } from './board-coordinates.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)

// Sudoku's Normal tool: it selects the cells it is pressed on.
const SELECT_TOOL = { mode: 'sudoku', submode: '1' }
// How far a selection band's edge may lie from the edge it is laid against: half a device pixel, since the band is meant to meet it.
const EDGE_SLACK_PX = 0.5
// What layout's 1/64 px units and float32 rects leave on an edge that is a whole pixel.
const WHOLE_PX_SLACK = 0.001
// Rounding an edge to a whole pixel moves it by up to half a pixel.
const ROUNDING_SLACK_PX = 0.5 + WHOLE_PX_SLACK

describe('the selection band behind the labels of the selected rows and columns (#527)', () => {
  const bandedInPage = () => [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => `${n.dataset.axis} ${n.textContent} ${n.dataset.side}`).sort()
  // The names a band on these columns and rows reads, on the sides drawn: every column of `columns` and every row of `rows`.
  const labelNames = (columns, rows, sides = ['start', 'end']) => sides.flatMap((side) => [...[columns].flat().map((c) => `column ${c} ${side}`), ...[rows].flat().map((r) => `row ${r} ${side}`)]).sort()
  // Viewport point at the centre of the cell in column `column` and row `row` (1-based), from the labels' own centres.
  async function cellPoint (page, column, row) {
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    return { x: labels.find((l) => l.axis === 'column' && l.text === String(column)).cx, y: labels.find((l) => l.axis === 'row' && l.text === String(row)).cy }
  }
  // The pitch between two cells' centres, from columns 5 and 6's start labels.
  async function columnPitch (page) {
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start' && l.axis === 'column')
    return labels.find((l) => l.text === '6').cx - labels.find((l) => l.text === '5').cx
  }
  async function press (page, { x, y }) {
    await page.mouse.click(x, y)
    await afterChange(page)
  }
  // Clicks the cell with the Sudoku tool, which selects it.
  async function selectCell (page, column, row) {
    await useTool(page, SELECT_TOOL)
    const point = await cellPoint(page, column, row)
    await press(page, point)
    return point
  }
  // What the band reads once it has settled on `expected`.
  const bandedAs = (page, expected) => settle(() => page.evaluate(bandedInPage), expected)
  const openNineByNine = async () => {
    const opened = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(opened.page, SWITCH)
    return opened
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

  it('bands every row and column a dragged selection spans, each once', async () => {
    const { context, page } = await openNineByNine()
    await useTool(page, SELECT_TOOL)
    const from = await cellPoint(page, 2, 3)
    const to = await cellPoint(page, 4, 3)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 6 })
    await page.mouse.up()
    assert.deepEqual(await bandedAs(page, labelNames([2, 3, 4], 3)), labelNames([2, 3, 4], 3))
    await context.close()
  })

  it('bands every row and column of cells that share neither, each once', async () => {
    const { context, page } = await openNineByNine()
    await useTool(page, SELECT_TOOL)
    // (2, 3), (2, 7) and (6, 7): column 2 holds two of them and row 7 two.
    await page.evaluate(() => { pu.selection = [[2, 3], [2, 7], [6, 7]].map(([c, r]) => (r + 1) * pu.nx0 + c + 1); pu.redraw() })
    assert.deepEqual(await bandedAs(page, labelNames([2, 6], [3, 7])), labelNames([2, 6], [3, 7]))
    await context.close()
  })

  for (const [name, tool] of [['Number', { mode: 'number', submode: '1' }], ['Multicolor', { mode: 'multicolor', submode: null }], ['Number\'s corner marks', { mode: 'number', submode: '3' }]]) {
    it(`bands the selected cell in ${name}, a tool that selects`, async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, tool)
      assert.deepEqual(await bandedAs(page, []), [])
      await press(page, await cellPoint(page, 5, 3))
      assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
      await context.close()
    })
  }

  it('clears the band when the selection is cleared', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4)
    await page.keyboard.press('Escape')
    assert.deepEqual(await bandedAs(page, []), [], 'Escape clears the selection and the band')
    await context.close()
  })

  it('follows the selection when the keyboard moves it', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await bandedAs(page, labelNames(6, 3)), labelNames(6, 3))
    await page.keyboard.press('ArrowDown')
    assert.deepEqual(await bandedAs(page, labelNames(6, 4)), labelNames(6, 4))
    await context.close()
  })

  it('leaves the band where the selection is as the mouse moves over the board, and marks nothing while nothing is selected', async () => {
    const { context, page } = await openNineByNine()
    await useTool(page, SELECT_TOOL)
    const there = await cellPoint(page, 7, 7)
    await page.mouse.move(there.x, there.y)
    await afterChange(page)
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'the mouse over a cell, nothing selected')
    await selectCell(page, 5, 3)
    await page.mouse.move(there.x, there.y, { steps: 5 })
    await afterChange(page)
    assert.deepEqual(await page.evaluate(bandedInPage), labelNames(5, 3), 'the mouse over another cell, the selection\'s cell still banded')
    await context.close()
  })

  describe('in a tool that selects no cells, the last press', () => {
    // Surface paints the cell it is pressed on, so a press and a drag draw as well as mark.
    const SURFACE = { mode: 'surface', submode: null }
    // The point on the border between two cells, `at` of the way along the line between their centres.
    const between = (a, b, at = 0.5) => ({ x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at })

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

    it('stays on the cell a drag began at, and does not follow the mouse', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      const from = await cellPoint(page, 2, 3)
      const to = await cellPoint(page, 7, 3)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      for (let step = 0; step <= 10; step++) {
        await page.mouse.move(from.x + (to.x - from.x) * step / 10, from.y)
        assert.deepEqual(await page.evaluate(bandedInPage), labelNames(2, 3), `step ${step} of the drag`)
      }
      await page.mouse.up()
      await afterChange(page)
      assert.deepEqual(await page.evaluate(bandedInPage), labelNames(2, 3), 'released on another cell')
      await page.mouse.move(from.x, from.y + 60, { steps: 5 })
      await afterChange(page)
      assert.deepEqual(await page.evaluate(bandedInPage), labelNames(2, 3), 'the mouse moved on')
      await context.close()
    })

    it('clears on a press Penpa+ ignores: the board\'s outer margin, in a tool that is kept off it', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, { mode: 'line', submode: '1' })
      await press(page, await cellPoint(page, 5, 3))
      assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3))
      const { canvas } = await readCells(page)
      await press(page, { x: canvas.left + 3, y: canvas.top + 3 })
      assert.deepEqual(await bandedAs(page, []), [], 'a press on the canvas\'s margin')
      await context.close()
    })

    it('is replaced by the selection in a tool that selects, and comes back in one that does not until a press there selects', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      await press(page, await cellPoint(page, 5, 3))
      await useTool(page, SELECT_TOOL)
      assert.deepEqual(await bandedAs(page, []), [], 'a tool that selects, nothing selected')
      await useTool(page, SURFACE)
      assert.deepEqual(await bandedAs(page, labelNames(5, 3)), labelNames(5, 3), 'back in a tool that selects nothing: the last press')
      await useTool(page, SELECT_TOOL)
      await press(page, await cellPoint(page, 7, 7))
      assert.deepEqual(await bandedAs(page, labelNames(7, 7)), labelNames(7, 7), 'the selection')
      await useTool(page, SURFACE)
      assert.deepEqual(await bandedAs(page, []), [], 'the press that selected replaced the last press')
      await context.close()
    })

    it('moves with the cell when the board changes size', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      await press(page, await cellPoint(page, 6, 5))
      assert.deepEqual(await bandedAs(page, labelNames(6, 5)), labelNames(6, 5))
      await page.evaluate(() => engine.changeSize('right', 1))
      assert.deepEqual(await bandedAs(page, labelNames(6, 5)), labelNames(6, 5), 'a column added on the right: the cell is where it was')
      await context.close()
    })

    it('starts with none in a new puzzle', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, SURFACE)
      await press(page, await cellPoint(page, 5, 3))
      assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4)
      await page.evaluate(() => { document.getElementById('nb_size1').value = 9; document.getElementById('nb_size2').value = 9; create_newboard() })
      assert.deepEqual(await bandedAs(page, []), [])
      await context.close()
    })

    it('bands both cells of an inner edge pressed, and the one cell of an edge on the grid\'s border', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, { mode: 'lineE', submode: '4' })
      const [a, b] = [await cellPoint(page, 4, 3), await cellPoint(page, 5, 3)]
      await press(page, between(a, b))
      assert.deepEqual(await bandedAs(page, labelNames([4, 5], 3)), labelNames([4, 5], 3), 'the edge between columns 4 and 5 in row 3')
      const top = await cellPoint(page, 5, 1)
      const pitch = await columnPitch(page)
      await press(page, { x: top.x, y: top.y - pitch / 2 })
      assert.deepEqual(await bandedAs(page, labelNames(5, 1)), labelNames(5, 1), 'the grid\'s top edge over column 5')
      await context.close()
    })

    it('bands the two rows and two columns of a corner pressed', async () => {
      const { context, page } = await openNineByNine()
      await useTool(page, { mode: 'lineE', submode: '1' })
      const [first, last] = [await cellPoint(page, 4, 3), await cellPoint(page, 5, 4)]
      await press(page, between(first, last))
      assert.deepEqual(await bandedAs(page, labelNames([4, 5], [3, 4])), labelNames([4, 5], [3, 4]))
      await context.close()
    })
  })

  it('sizes a band to its label\'s cell along the axis and to the gutter across it', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    const pitch = await columnPitch(page)
    const gutter = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-card-board .ui-body > *')).paddingLeft))
    const sizes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => [`${n.dataset.axis} ${n.dataset.side}`, { radius: getComputedStyle(n, '::before').borderTopLeftRadius, zIndex: getComputedStyle(n, '::before').zIndex, width: parseFloat(getComputedStyle(n, '::before').width), height: parseFloat(getComputedStyle(n, '::before').height) }])))
    assert.equal(Object.keys(sizes).length, 4)
    for (const [name, size] of Object.entries(sizes)) {
      const isColumn = name.startsWith('column')
      assert.equal(size.radius, '0px', `${name} band has square corners`)
      assert.equal(size.zIndex, '-1', `${name} band is painted behind its label's text`)
      assert.ok(Math.abs(size.width - (isColumn ? pitch : gutter)) <= SLACK_PX, `${name} band is ${size.width} wide, pitch ${pitch}, gutter ${gutter}`)
      assert.ok(Math.abs(size.height - (isColumn ? gutter : pitch)) <= SLACK_PX, `${name} band is ${size.height} high, pitch ${pitch}, gutter ${gutter}`)
    }
    await context.close()
  })

  // Runs in the page: the coordinates layer's box, the gutter's width, and every band as drawn (the label's box moved by the band's own translate).
  const bandsInPage = () => {
    const box = document.querySelector('.ui-grid-coordinates').getBoundingClientRect()
    return {
      layer: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
      gutter: parseFloat(getComputedStyle(document.querySelector('.ui-card-board .ui-body > *')).paddingLeft),
      bands: [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => {
        const r = n.getBoundingClientRect()
        const style = getComputedStyle(n, '::before')
        const shift = new DOMMatrix(style.transform)
        const [left, top] = [r.left + shift.m41, r.top + shift.m42]
        return { axis: n.dataset.axis, side: n.dataset.side, left, top, right: left + parseFloat(style.width), bottom: top + parseFloat(style.height) }
      })
    }
  }
  const assertWithin = (actual, expected, slack, message) => assert.ok(Math.abs(actual - expected) <= slack, `${message}: ${actual}, expected ${expected}`)
  // The edge a band lies on across its axis (outer: against the layer; inner: a gutter in) and the two it spans along it.
  const bandEdges = (b) => {
    const [across, along] = b.axis === 'column' ? [['top', 'bottom'], ['left', 'right']] : [['left', 'right'], ['top', 'bottom']]
    const [outer, inner] = b.side === 'end' ? [across[1], across[0]] : [across[0], across[1]]
    return { outer, inner, along, sign: b.side === 'end' ? -1 : 1 }
  }

  it('lays each side\'s band inside the coordinates layer, against its outer edge, and over the selected cell\'s span (#521)', async () => {
    const { context, page } = await openNineByNine()
    const { x, y } = await selectCell(page, 5, 3)
    const { cells } = await readCells(page)
    const { layer, bands } = await page.evaluate(bandsInPage)
    const cell = Object.values(cells).find((c) => c.left <= x && x <= c.right && c.top <= y && y <= c.bottom)
    assert.ok(cell, 'the click landed on a cell')
    assert.equal(bands.length, 4)
    for (const b of bands) {
      const name = `${b.axis} ${b.side}`
      assert.ok(b.left >= layer.left - EDGE_SLACK_PX && b.right <= layer.right + EDGE_SLACK_PX && b.top >= layer.top - EDGE_SLACK_PX && b.bottom <= layer.bottom + EDGE_SLACK_PX, `${name} band lies inside the coordinates layer`)
      const { outer, along } = bandEdges(b)
      assertWithin(b[outer], layer[outer], EDGE_SLACK_PX, `${name} band's ${outer}, the layer's`)
      assertWithin((b[along[0]] + b[along[1]]) / 2, (cell[along[0]] + cell[along[1]]) / 2, ROUNDING_SLACK_PX, `${name} band's middle along the axis, the selected cell's`)
    }
    await context.close()
  })

  it('lands each band\'s four edges on whole pixels, filling its gutter and cell (#523)', async () => {
    const { context, page } = await openNineByNine()
    const { x, y } = await selectCell(page, 5, 3)
    const { cells } = await readCells(page)
    const { layer, gutter, bands } = await page.evaluate(bandsInPage)
    const cell = Object.values(cells).find((c) => c.left <= x && x <= c.right && c.top <= y && y <= c.bottom)
    assert.equal(bands.length, 4)
    for (const b of bands) {
      const name = `${b.axis} ${b.side}`
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        assertWithin(b[edge], Math.round(b[edge]), WHOLE_PX_SLACK, `${name} band's ${edge} is not a whole pixel`)
      }
      const { outer, inner, along, sign } = bandEdges(b)
      assertWithin(b[outer], layer[outer], ROUNDING_SLACK_PX, `${name} band's ${outer}, the layer's`)
      assertWithin(b[inner], layer[outer] + sign * gutter, ROUNDING_SLACK_PX, `${name} band's ${inner}, a gutter in from it`)
      assertWithin(b[along[0]], cell[along[0]], ROUNDING_SLACK_PX, `${name} band's ${along[0]}, the selected cell's`)
      assertWithin(b[along[1]], cell[along[1]], ROUNDING_SLACK_PX, `${name} band's ${along[1]}, the selected cell's`)
    }
    await context.close()
  })

  it('keeps each band on whole pixels, slid with its labels, once the board is scrolled (#523)', async () => {
    const { context, page } = await openNineByNine()
    await zoomIn(page)
    const view = await page.evaluate(bodyViewInPage)
    await page.mouse.click(view.left + 120, view.top + 120)
    // Read as the scroll event ends, before the next frame redraws the labels, so a scroll listener that leaves the bands alone shows.
    const { bands } = await scrollThird(page, bandsInPage)
    const slid = await page.evaluate(stickOffsetsInPage)
    assert.ok(bands.length > 0, 'the bands are drawn')
    for (const b of bands) {
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        assertWithin(b[edge], Math.round(b[edge]), WHOLE_PX_SLACK, `${b.axis} ${b.side} band's ${edge} is not a whole pixel`)
      }
    }
    const nearColumn = bands.find((b) => b.axis === 'column' && b.side === 'start')
    const nearRow = bands.find((b) => b.axis === 'row' && b.side === 'start')
    assertWithin(nearColumn.top, view.top, 1, `the column band slid down with its labels (${slid.y})`)
    assertWithin(nearRow.left, view.left, 1, `the row band slid right with its labels (${slid.x})`)
    await context.close()
  })

  // The red channel of each [x, y] of a screenshot of the page.
  const pixelsInPage = async ({ base64, points }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    return points.map(([x, y]) => context.getImageData(x, y, 1, 1).data[0])
  }

  for (const theme of ['light', 'dark']) {
    it(`paints a band over its whole gutter and leaves the board's border as it was, in the ${theme} theme (#523)`, async () => {
      const { context, page } = await openNineByNine()
      await showTheme(page, theme)
      await selectCell(page, 5, 3)
      const { layer, bands } = await page.evaluate(bandsInPage)
      const near = bands.find((b) => b.axis === 'column' && b.side === 'start')
      const bandAt = (axis, side) => bands.find((b) => b.axis === axis && b.side === side)
      const columnX = Math.round((near.left + near.right) / 2)
      const rowY = Math.round((bandAt('row', 'start').top + bandAt('row', 'start').bottom) / 2)
      // Off the band: the next column over and the next row up, whose labels carry no band.
      const [otherX, otherY] = [columnX + (near.right - near.left) * 2, rowY - (bandAt('row', 'start').bottom - bandAt('row', 'start').top) * 2]
      const [left, top, right, bottom] = [layer.left, layer.top, layer.right, layer.bottom].map(Math.round)
      // Per side: the border pixel and the gutter's first pixel, under the band and off it, and a pixel 3 deeper in the gutter, which only the band colours.
      const probes = {
        top: [[columnX, top - 1], [otherX, top - 1], [columnX, top], [otherX, top], [columnX, top + 3]],
        bottom: [[columnX, bottom], [otherX, bottom], [columnX, bottom - 1], [otherX, bottom - 1], [columnX, bottom - 4]],
        left: [[left - 1, rowY], [left - 1, otherY], [left, rowY], [left, otherY], [left + 3, rowY]],
        right: [[right, rowY], [right, otherY], [right - 1, rowY], [right - 1, otherY], [right - 4, rowY]]
      }
      const points = Object.values(probes).flat()
      const values = await page.evaluate(pixelsInPage, { base64: (await page.screenshot()).toString('base64'), points })
      Object.keys(probes).forEach((side, i) => {
        const [borderUnder, borderOff, firstUnder, firstOff, deepUnder] = values.slice(i * 5, i * 5 + 5)
        assert.equal(borderUnder, borderOff, `${side} border pixel under the band, against the same border off it`)
        assert.equal(firstUnder, deepUnder, `${side} gutter's first pixel under the band, against one 3 deeper in it (off the band the first pixel reads ${firstOff})`)
        assert.notEqual(firstUnder, firstOff, `${side} band is drawn`)
      })
      await context.close()
    })
  }

  it('leaves no band when the coordinates are turned off', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4)
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await page.evaluate(bandedInPage), [])
    assert.deepEqual(await page.evaluate(labelsInPage), [])
    await context.close()
  })

  it('bands only the sides that are drawn when "Labels on all four sides" is off (#509)', async () => {
    const { context, page } = await openNineByNine()
    await flipSettingsSwitch(page, FAR_SWITCH)
    await selectCell(page, 5, 3)
    assert.deepEqual(await bandedAs(page, labelNames(5, 3, ['start'])), labelNames(5, 3, ['start']))
    await context.close()
  })

  it('marks no label while "Highlight the selected row and column" is off, and marks again when it is on (#516)', async () => {
    const { context, page } = await openNineByNine()
    await selectCell(page, 5, 3)
    assert.equal((await bandedAs(page, labelNames(5, 3))).length, 4, 'banded before the switch is off')
    await openSettings(page)
    await showSection(page, 'Page')
    // Flipped and read in one task, before the next frame redraws the labels, so a switch that waits for that redraw shows.
    const left = await page.evaluate((name) => {
      const switchNode = [...document.querySelectorAll('wa-switch')].find((node) => node.textContent.includes(name))
      switchNode.checked = false
      switchNode.dispatchEvent(new Event('change'))
      return [...document.querySelectorAll('.ui-grid-coordinate-selected')].length
    }, SELECTION_SWITCH)
    await closeSettings(page)
    assert.equal(left, 0, 'the band is cleared as the switch goes off')
    await selectCell(page, 4, 4)
    assert.deepEqual(await page.evaluate(bandedInPage), [], 'switch off')
    await flipSettingsSwitch(page, SELECTION_SWITCH)
    assert.deepEqual(await bandedAs(page, labelNames(4, 4)), labelNames(4, 4), 'switch on again')
    await context.close()
  })

  it('keeps the selection switch across a reload (#516)', async () => {
    const { context, page } = await openNineByNine()
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await page.getByRole('switch', { name: SELECTION_SWITCH }).isChecked(), true, 'on at first')
    await closeSettings(page)
    await flipSettingsSwitch(page, SELECTION_SWITCH)
    await page.reload()
    await waitForDesk(page)
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await page.getByRole('switch', { name: SELECTION_SWITCH }).isChecked(), false, 'off after a reload')
    await closeSettings(page)
    await context.close()
  })

  it('bands a one-cell grid', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 1, rows: 1 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await selectCell(page, 1, 1)
    assert.deepEqual(await bandedAs(page, labelNames(1, 1)), labelNames(1, 1))
    const [cell] = Object.values((await readCells(page)).cells)
    const width = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-grid-coordinate-selected[data-axis="column"][data-side="start"]'), '::before').width))
    assert.ok(Math.abs(width - (cell.right - cell.left)) <= SLACK_PX, `the band is ${width} wide, its cell ${cell.right - cell.left}`)
    await context.close()
  })

  it('bands a framed cell, and only the label a clue-margin cell has under "Number the inner grid only"', async () => {
    const { context, page } = await openSolvePage(browser(), FRAMED_GRID_LINK, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await selectCell(page, 4, 6)
    assert.deepEqual(await bandedAs(page, labelNames(4, 6)), labelNames(4, 6))
    const { x, y } = await cellPoint(page, 1, 1)
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    const pitch = labels.find((l) => l.axis === 'column' && l.text === '2').cx - x
    await press(page, { x: x - pitch, y })
    assert.deepEqual(await bandedAs(page, labelNames([], 1)), labelNames([], 1), 'the clue margin left of the grid is in row 1 and in no labelled column')
    await press(page, { x, y: y - pitch })
    assert.deepEqual(await bandedAs(page, labelNames(1, [])), labelNames(1, []), 'the clue margin above the grid is in column 1 and in no labelled row')
    await context.close()
  })

  it('draws no band on a grid that is not square', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 6, rows: 6, gridtype: 'hex' }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await useTool(page, SELECT_TOOL)
    const labels = await page.evaluate(labelsInPage)
    const first = labels.find((l) => l.axis === 'row')
    const second = labels.find((l) => l.axis === 'column')
    await press(page, { x: second.cx, y: first.cy })
    assert.deepEqual(await bandedAs(page, []), [])
    await context.close()
  })

  it('stays on the selected cell\'s labels when the board scrolls, labels slid or not', async () => {
    const { context, page } = await openNineByNine()
    await zoomIn(page)
    const view = await page.evaluate(bodyViewInPage)
    await useTool(page, SELECT_TOOL)
    await press(page, { x: view.left + 120, y: view.top + 120 })
    const before = await bandedAs(page, [])
    assert.equal(before.length, 4, 'the click selected a cell')
    await scrollThird(page)
    assert.deepEqual(await page.evaluate(bandedInPage), before, 'the same labels are banded')
    await context.close()
  })

  for (const [theme, ink] of [['light', 'oklch(0.2101 0.0318 264.66 / 0.08)'], ['dark', 'oklch(1 0 0 / 0.15)']]) {
    it(`inks the band ${ink} in the ${theme} theme`, async () => {
      const { context, page } = await openNineByNine()
      await showTheme(page, theme)
      await selectCell(page, 5, 3)
      const inks = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate-selected')].map((n) => getComputedStyle(n, '::before').backgroundColor))
      assert.deepEqual(inks, [ink, ink, ink, ink])
      await context.close()
    })
  }

  for (const theme of ['light', 'dark']) {
    it(`keeps the banded labels readable at WCAG AA in the ${theme} theme, and paints the band over the gutter`, async () => {
      const { context, page } = await openNineByNine()
      await showTheme(page, theme)
      await selectCell(page, 5, 3)
      const marked = new Set(await bandedAs(page, labelNames(5, 3)))
      assert.equal(marked.size, 4)
      const contrasts = (await drawnContrasts(page)).filter((c) => marked.has(c.label.replace(/^(\w+) (\d+) on the (\w+) side$/, '$1 $2 $3')))
      assert.equal(contrasts.length, 4)
      for (const { label, ratio, ground } of contrasts) {
        assert.ok(ratio >= WCAG_AA_TEXT, `${theme}: banded ${label} has contrast ${ratio.toFixed(2)}, wanted ${WCAG_AA_TEXT}`)
        assert.notDeepEqual(ground, theme === 'light' ? GUTTER_TINT : [0, 0, 0], `${theme}: banded ${label} sits on the band, not the bare gutter`)
      }
      await context.close()
    })
  }
})

// The name of the selected cells in the top-left corner of the gutters (#699).
describe('the corner name of the selected cells (#699)', () => {
  // Cells as [column, row], 1-based on a 9 by 9 board whose pick has not moved label 1.
  const select = (page, cells) => page.evaluate((list) => { pu.selection = list.map(([c, r]) => (r + 1) * pu.nx0 + c + 1); pu.redraw() }, cells)
  const nameIn = () => document.querySelector('.ui-grid-corner-name')?.textContent ?? null
  const named = (page, expected) => settleTo(() => page.evaluate(nameIn), expected, 'the corner name')
  const open = async () => {
    const opened = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(opened.page, SWITCH)
    await flipSettingsSwitch(opened.page, CORNER_SWITCH)
    await useTool(opened.page, SELECT_TOOL)
    return opened
  }

  it('is off until its switch is on, and draws nothing then', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await useTool(page, SELECT_TOOL)
    await select(page, [[5, 3]])
    assert.equal(await page.evaluate(nameIn), null)
    await context.close()
  })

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

  it('is empty with nothing selected, and when the selection is cleared', async () => {
    const { context, page } = await open()
    assert.equal(await page.evaluate(nameIn), '')
    await selectCellAt(page, 5, 3)
    await named(page, 'r3c5')
    await page.keyboard.press('Escape')
    await named(page, '')
    await context.close()
  })

  it('names the last press in a tool that selects no cells', async () => {
    const { context, page } = await open()
    await useTool(page, { mode: 'surface', submode: null })
    assert.equal(await page.evaluate(nameIn), '')
    await selectCellAt(page, 2, 8)
    await named(page, 'r8c2')
    await context.close()
  })

  const labelled = async (page, axis, text) => (await page.evaluate(labelsInPage)).find((l) => l.side === 'start' && l.axis === axis && l.text === text)
  const columnTexts = async (page) => (await page.evaluate(labelsInPage)).filter((l) => l.axis === 'column' && l.side === 'start').map((l) => l.text)
  // Pick: the cell of column 4, row 3 becomes row 1, column 1, so columns 1 to 3 read -2, -1, 0.
  async function pickColumn4Row3 (page) {
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    await page.mouse.click((await labelled(page, 'column', '4')).cx, (await labelled(page, 'row', '3')).cy)
    await settleTo(async () => (await columnTexts(page)).slice(0, 5), ['-2', '-1', '0', '1', '2'], 'the picked labels')
  }

  it('names one cell by its label: 0, a negative label or a letter', async () => {
    const { context, page } = await open()
    await pickColumn4Row3(page)
    await select(page, [[3, 3]])
    await named(page, 'r1c0')
    await select(page, [[2, 3]])
    await named(page, 'r1c-1')
    await flipSettingsSwitch(page, LETTERS_SWITCH)
    await settleTo(async () => (await columnTexts(page)).slice(0, 4), ['A', 'B', 'C', '1'], 'the labels before 1 are letters')
    await select(page, [[1, 3]])
    await named(page, 'r1cA')
    await context.close()
  })

  it('counts from the picked cell, and leaves out a cell outside the range', async () => {
    const { context, page } = await open()
    await pickColumn4Row3(page)
    await select(page, [[5, 4]])
    await named(page, 'r2c2')
    // The range of picked rows and columns 1 to 3.
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Pick range', exact: true }).click()
    await page.mouse.click((await labelled(page, 'column', '1')).cx, (await labelled(page, 'row', '1')).cy)
    await page.mouse.click((await labelled(page, 'column', '3')).cx, (await labelled(page, 'row', '3')).cy)
    await settleTo(() => columnTexts(page), ['1', '2', '3'], 'the ranged labels')
    await select(page, [[4, 3], [5, 3], [6, 3], [7, 3]])
    await named(page, '3 cells')
    await select(page, [[6, 3], [7, 3]])
    await named(page, 'r1c3')
    await select(page, [[8, 3], [9, 3]])
    await named(page, '')
    await context.close()
  })

  it('sets the name bold in the labels\' colour, 62% of their size when that fits', async () => {
    const { context, page } = await open()
    await page.evaluate(() => window.boardView.setLook('size', 23))
    await select(page, [[5, 3]])
    await named(page, 'r3c5')
    const read = await page.evaluate(() => {
      const name = getComputedStyle(document.querySelector('.ui-grid-corner-name'))
      const label = getComputedStyle(document.querySelector('.ui-grid-coordinate'))
      return { size: parseFloat(name.fontSize), labelSize: parseFloat(label.fontSize), weight: name.fontWeight, ink: name.color, labelInk: label.color }
    })
    assert.ok(Math.abs(read.size - read.labelSize * 0.62) < 0.01, `name ${read.size}px, label ${read.labelSize}px`)
    assert.equal(read.weight, '700')
    assert.equal(read.ink, read.labelInk)
    await context.close()
  })

  // The corner square, the box of each of the name's two lines' text (the second empty for one cell) and each line's font size, in viewport px.
  function cornerNameLayoutInPage () {
    const node = document.querySelector('.ui-grid-corner-name')
    const [main, unit] = [...node.children].map((line) => {
      const text = document.createRange()
      text.selectNodeContents(line)
      const { left, right, top, bottom, width, height } = text.getBoundingClientRect()
      return { left, right, top, bottom, width, height, size: parseFloat(getComputedStyle(line).fontSize) }
    })
    const { left, right, top, bottom } = node.getBoundingClientRect()
    const gutter = parseFloat(getComputedStyle(document.querySelector('.ui-body > .ui-coordinates-on')).paddingLeft)
    return { square: { left, right, top, bottom }, gutter, main, unit }
  }
  async function assertInCard (page, box, expected) {
    const view = await page.evaluate(bodyViewInPage)
    assert.ok(box.left >= view.left - 0.5 && box.right <= view.right + 0.5 && box.top >= view.top - 0.5 && box.bottom <= view.bottom + 0.5, `${expected} at ${JSON.stringify(box)} leaves the card ${JSON.stringify(view)}`)
  }
  const cellsOf = (columns, count) => Array.from({ length: count }, (_, i) => [(i % columns) + 1, Math.floor(i / columns) + 1])

  it('keeps one size and place for the main line whatever is selected, the word cells smaller under it', async () => {
    const { context, page } = await open()
    const reads = []
    for (const [cells, expected] of [[[[5, 3]], 'r3c5'], [[[5, 3], [6, 3], [7, 3]], '3 cells'], [[[2, 3], [2, 7], [6, 7]], '3 cells'], [cellsOf(9, 12), '12 cells']]) {
      await select(page, cells)
      await named(page, expected)
      reads.push(await page.evaluate(cornerNameLayoutInPage))
    }
    const mainOf = ({ main }) => ({ size: main.size, top: main.top, height: main.height })
    for (const read of reads.slice(1)) {
      assert.deepEqual(mainOf(read), mainOf(reads[0]))
      assert.ok(read.unit.size < read.main.size, `cells at ${read.unit.size}px under ${read.main.size}px`)
      assert.ok(read.unit.top > read.main.top && read.unit.bottom > read.main.bottom, 'cells is under the number')
    }
    await context.close()
  })

  const gutterInPage = () => parseFloat(getComputedStyle(document.querySelector('.ui-body > .ui-coordinates-on')).paddingLeft)
  const scaleAndSize = (page, scale, size) => page.evaluate(({ scale, size }) => {
    document.querySelector('.ui-desk').style.setProperty('--ui-text-scale', scale)
    window.boardView.setLook('size', size)
  }, { scale, size })

  for (const columns of [9, 12]) {
    it(`widens the gutter to hold the widest name at 10px times the text scale, only while the name is on, on a ${columns} by ${columns} board`, async () => {
      const { context, page } = await openSolvePage(browser(), await boardLink({ columns, rows: columns }), { served: true })
      await flipSettingsSwitch(page, SWITCH)
      await useTool(page, SELECT_TOOL)
      for (const scale of [1, 2]) {
        for (const size of [8, 11, 24]) {
          const base = size * scale * 30 / 19
          const setting = `labels ${size}px, scale ${scale}`
          await scaleAndSize(page, String(scale), size)
          assert.ok(Math.abs(await page.evaluate(gutterInPage) - base) < 0.1, `${setting}: the gutter with the name off is ${await page.evaluate(gutterInPage)}px, not ${base}`)
          await flipSettingsSwitch(page, CORNER_SWITCH)
          for (const [cells, expected] of [[[[columns, columns]], `r${columns}c${columns}`], [cellsOf(columns, columns * columns), `${columns * columns} cells`]]) {
            await select(page, cells)
            await named(page, expected)
            const { square, main, unit } = await page.evaluate(cornerNameLayoutInPage)
            const where = `${expected} at ${setting}`
            assert.ok(main.size >= 10 * scale - 0.05, `${where}: drawn at ${main.size}px`)
            for (const line of [main, unit].filter((l) => l.width > 0)) {
              assert.ok(line.left >= square.left - 0.5 && line.right <= square.right + 0.5 && line.top >= square.top - 0.5 && line.bottom <= square.bottom + 0.5, `${where}: ${JSON.stringify(line)} leaves the square ${JSON.stringify(square)}`)
            }
            if (cells.length === 1) {
              const gutter = await page.evaluate(gutterInPage)
              // The widest name's width at 10px times the scale; the gutter holds it with under 2.5px to spare, or is the labels' own.
              const needed = main.width * 10 * scale / main.size
              assert.ok(gutter >= Math.max(base, needed) - 0.1 && gutter <= Math.max(base, needed + 2.5) + 0.1, `${where}: gutter ${gutter}px, the labels' ${base}px, the name needs ${needed}px`)
            }
          }
          await flipSettingsSwitch(page, CORNER_SWITCH)
        }
      }
      await context.close()
    })
  }

  it('keeps the board inside its card when the gutter widens', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 12, rows: 12 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setLook('size', 11))
    await flipSettingsSwitch(page, CORNER_SWITCH)
    await settleTo(() => page.evaluate(() => { const body = document.querySelector('.ui-card-board .ui-body'); return [body.scrollWidth - body.clientWidth, body.scrollHeight - body.clientHeight] }), [0, 0], 'no scrollbar')
    await context.close()
  })

  it('keeps the labels on their cells when the gutter widens on a zoomed board, which is not refitted', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 12, rows: 12 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setLook('size', 11))
    await zoomIn(page)
    // How far column 1's and row 1's labels lie from the gutters' inner corner, before and right after the switch, in one task, so no later redraw hides a stale place.
    const { before, after } = await page.evaluate(() => {
      const offsets = () => {
        const gutter = parseFloat(getComputedStyle(document.querySelector('.ui-body > .ui-coordinates-on')).paddingLeft)
        const [column, row] = ['column', 'row'].map((axis) => document.querySelector(`.ui-grid-coordinate[data-axis="${axis}"][data-side="start"]`))
        return [parseFloat(column.style.left) - gutter, parseFloat(row.style.top) - gutter]
      }
      const before = offsets()
      window.boardView.setWanted('cornerName', true)
      return { before, after: offsets() }
    })
    assert.ok(after.every((offset, i) => Math.abs(offset - before[i]) <= SLACK_PX), `${after} from the corner, ${before} before the gutter widened`)
    await context.close()
  })

  it('keeps the gutter still while a pick\'s preview relabels under the pointer', async () => {
    const { context, page } = await open()
    await page.evaluate(() => window.boardView.setLook('size', 11))
    const first = await labelled(page, 'column', '1')
    const last = await labelled(page, 'column', '9')
    const row = await labelled(page, 'row', '3')
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    await page.mouse.move(first.cx, row.cy)
    await settleTo(async () => (await columnTexts(page))[0], '1', 'the preview from column 1')
    const gutter = await page.evaluate(gutterInPage)
    // From column 9 the columns before it read -8 to 0, wider names than any of 1 to 9.
    await page.mouse.move(last.cx, row.cy, { steps: 4 })
    await settleTo(async () => (await columnTexts(page))[0], '-7', 'the preview from column 9')
    assert.equal(await page.evaluate(gutterInPage), gutter)
    await page.keyboard.press('Escape')
    await context.close()
  })

  it('stays inside the corner square on a zoomed, scrolled board', async () => {
    const { context, page } = await open()
    await page.evaluate(() => window.boardView.setLook('size', 11))
    await zoomIn(page)
    await scrollThird(page)
    await select(page, [[2, 3], [2, 7], [6, 7]])
    await named(page, '3 cells')
    const { square, main, unit } = await page.evaluate(cornerNameLayoutInPage)
    for (const line of [main, unit]) {
      assert.ok(line.left >= square.left - 0.5 && line.right <= square.right + 0.5 && line.top >= square.top - 0.5 && line.bottom <= square.bottom + 0.5, `${JSON.stringify(line)} leaves the square ${JSON.stringify(square)}`)
    }
    await assertInCard(page, square, '3 cells')
    await context.close()
  })

  it('stays in the corner when the board scrolls', async () => {
    const { context, page } = await open()
    await zoomIn(page)
    const view = await page.evaluate(bodyViewInPage)
    await select(page, [[5, 3]])
    await named(page, 'r3c5')
    await scrollThird(page)
    const box = await page.evaluate(() => { const r = document.querySelector('.ui-grid-corner-name').getBoundingClientRect(); return { left: r.left, top: r.top } })
    const after = await page.evaluate(bodyViewInPage)
    assert.ok(Math.abs(box.left - after.left) < 2 && Math.abs(box.top - after.top) < 2, `corner at ${box.left},${box.top} in a view at ${after.left},${after.top} (was ${view.left},${view.top})`)
    await context.close()
  })

  it('works with the selection band switched off', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SELECTION_SWITCH)
    await select(page, [[5, 3]])
    await named(page, 'r3c5')
    assert.deepEqual(await page.evaluate(() => document.querySelectorAll('.ui-grid-coordinate-selected').length), 0)
    await context.close()
  })

  it('is hidden while the coordinates are off', async () => {
    const { context, page } = await open()
    await select(page, [[5, 3]])
    await named(page, 'r3c5')
    await flipSettingsSwitch(page, SWITCH)
    assert.equal(await page.evaluate(nameIn), null)
    await context.close()
  })

  it('is not drawn on a grid that is not square', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 6, rows: 6, gridtype: 'hex' }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    assert.equal(await page.evaluate(nameIn), null)
    await context.close()
  })

  async function selectCellAt (page, column, row) {
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    await page.mouse.click(labels.find((l) => l.axis === 'column' && l.text === String(column)).cx, labels.find((l) => l.axis === 'row' && l.text === String(row)).cy)
    await afterChange(page)
  }
})
