import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { WCAG_AA_TEXT, openSolvePage, useBrowser, boardCanvasInPage, flipSettingsSwitch, openSettings, closeSettings, afterChange, useTool, pressInView, openView } from './page.mjs'
import { settleTo } from './settle.mjs'
import { readRecording } from './recordings.mjs'
import { SWITCH, FAR_SWITCH, bandsInPage, isShownInPage, shownLabels, gutterPx, GUTTER_TINT, DARK_CARD, SLACK_PX, boardLinkOf, bodyViewInPage, drawnContrasts, screenshotColours, readCells, showTheme, zoomIn, scrollBoard, assertBandsMatch, alignRowUnderTopBand, acrossTopBand, boardState, scrollPlace, afterFollow, cursorBox, assertCursorClear, SELECT_TOOL, SURFACE, labelsInPage, scrollThird, openNineByNine, putCrossAndDigitOnFrame, placesOf, assertBandEven } from './board-coordinates.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)

const THEMES = [['light', GUTTER_TINT], ['dark', DARK_CARD]]
const SPOTS = [['the middle', 0.5, 0.5], ['the top left', 0, 0], ['the top right', 1, 0], ['the bottom left', 0, 1], ['the bottom right', 1, 1]]
const EDGE_OF = { 'column start': 'top', 'row start': 'left', 'column end': 'bottom', 'row end': 'right' }
// Sudoku's Normal tool: it selects the cells it is pressed on.

async function openZoomed (options = { columns: 9, rows: 9 }) {
  const opened = await openSolvePage(browser(), await boardLink(options), { served: true })
  await flipSettingsSwitch(opened.page, SWITCH)
  await zoomIn(opened.page)
  return opened
}

const assertBandsNow = async (page, message, edges) => assertBandsMatch(await page.evaluate(bandsInPage), await page.evaluate(bodyViewInPage), message, edges)

async function assertBandsPlain (page, colour, message) {
  const style = await page.addStyleTag({ content: '.ui-grid-coordinate { visibility: hidden !important }' })
  const { bands } = await page.evaluate(bandsInPage)
  // A pixel in from each side, since a band's edge may lie inside a pixel.
  const clips = Object.values(bands).map((b) => ({ x: Math.ceil(b.left) + 1, y: Math.ceil(b.top) + 1, width: Math.floor(b.right - b.left) - 3, height: Math.floor(b.bottom - b.top) - 3 }))
  const colours = await screenshotColours(page, clips)
  for (const [i, edge] of Object.keys(bands).entries()) {
    assert.deepEqual(colours[i].map(([pixel]) => pixel.join()), [colour.join()], `${message}: the ${edge} band is plain gutter`)
  }
  await style.evaluate((node) => node.remove())
}

describe('the gutter bands behind labels slid over the board (#632)', () => {
  it('draws no band on a board at rest', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual((await page.evaluate(bandsInPage)).bands, {})
    await context.close()
  })

  for (const [theme, colour] of THEMES) {
    it(`bands each covered edge in the gutter's colour, and its labels read at WCAG AA, in the ${theme} theme`, async () => {
      const { context, page } = await openZoomed()
      await showTheme(page, theme)
      for (const [spot, fx, fy] of SPOTS) {
        await scrollBoard(page, fx, fy)
        await assertBandsNow(page, spot)
        await assertBandsPlain(page, colour, spot)
        const labels = await shownLabels(page)
        assert.ok(labels.length > 4, `${spot}: labels show`)
        for (const { label, ratio, ground } of await drawnContrasts(page, labels)) {
          assert.deepEqual(ground, colour, `${spot}: ${label} has only the gutter's colour behind it`)
          assert.ok(ratio >= WCAG_AA_TEXT, `${spot}: ${label} has contrast ${ratio.toFixed(2)}`)
        }
      }
      await context.close()
    })
  }

  // Outside the image the pixels read black, which is no band's colour to rely on, so such a box is refused.
  it('refuses to read a box that leaves the screenshot', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true })
    const { width } = page.viewportSize()
    await assert.rejects(screenshotColours(page, [{ x: width - 5, y: 0, width: 10, height: 10 }]), /leaves the/)
    await context.close()
  })

  it('has its bands in place as a Settings switch is flipped, before another frame', async () => {
    const { context, page } = await openZoomed()
    await scrollBoard(page, 0.5, 0.5)
    for (const [name, edges] of [[FAR_SWITCH, ['top', 'left']], [SWITCH, []]]) {
      await openSettings(page)
      const read = await page.evaluate(([name, read]) => {
        const node = [...document.querySelectorAll('wa-switch')].find((node) => node.textContent.includes(name))
        node.checked = false
        node.dispatchEvent(new Event('change'))
        // eslint-disable-next-line no-new-func -- runs a function's source in the page
        return new Function(`return (${read})()`)()
      }, [name, bandsInPage.toString()])
      if (edges.length) assertBandsMatch(read, await page.evaluate(bodyViewInPage), `${name} off`, edges)
      else assert.deepEqual(read.bands, {}, `${name} off`)
      await closeSettings(page)
      await scrollBoard(page, 0.5, 0.5)
    }
    await context.close()
  })

  it('has its bands in place as the card is resized, before another frame', async () => {
    const { context, page } = await openZoomed()
    await scrollBoard(page, 0.5, 0.5)
    // An observer made after the desk's runs after it, in the same frame; its first call is the one observing makes.
    const atResize = await page.evaluate((read) => new Promise((resolve) => {
      const card = document.querySelector('section[aria-label="Board"]')
      let calls = 0
      new ResizeObserver(() => {
        calls++
        if (calls === 1) {
          card.style.width = `${card.offsetWidth - 150}px`
          card.style.height = `${card.offsetHeight - 100}px`
        } else {
          // eslint-disable-next-line no-new-func -- runs a function's source in the page
          resolve(new Function(`return (${read})()`)())
        }
      }).observe(card)
    }), bandsInPage.toString())
    assertBandsMatch(atResize, await page.evaluate(bodyViewInPage), 'as the resize is observed')
    await context.close()
  })

  async function assertCornersClear (page, message) {
    const { layer, bands } = await page.evaluate(bandsInPage)
    const labels = await page.evaluate(labelsInPage)
    const shown = await page.evaluate(isShownInPage)
    const labelled = new Set(labels.map((l) => EDGE_OF[`${l.axis} ${l.side}`]))
    const gutter = await gutterPx(page)
    const atRest = { top: [layer.top, layer.top + gutter], left: [layer.left, layer.left + gutter], bottom: [layer.bottom - gutter, layer.bottom], right: [layer.right - gutter, layer.right] }
    const span = (edge) => !bands[edge] ? atRest[edge] : edge === 'top' || edge === 'bottom' ? [bands[edge].top, bands[edge].bottom] : [bands[edge].left, bands[edge].right]
    let hidden = 0
    labels.forEach((l, i) => {
      const isColumn = l.axis === 'column'
      const own = EDGE_OF[`${l.axis} ${l.side}`]
      const [from, to] = isColumn ? [l.left, l.right] : [l.top, l.bottom]
      const isCornered = (isColumn ? ['left', 'right'] : ['top', 'bottom']).some((edge) =>
        labelled.has(edge) && Boolean(bands[own] || bands[edge]) && from < span(edge)[1] && to > span(edge)[0])
      assert.equal(shown[i], !isCornered, `${message}: ${l.axis} ${l.text} on the ${l.side} side shows`)
      if (isCornered) hidden++
    })
    const visible = labels.filter((l, i) => shown[i])
    for (const column of visible.filter((l) => l.axis === 'column')) {
      for (const row of visible.filter((l) => l.axis === 'row')) {
        assert.ok(column.right <= row.left || column.left >= row.right || column.bottom <= row.top || column.top >= row.bottom, `${message}: column ${column.text} and row ${row.text} do not overlap`)
      }
    }
    return hidden
  }

  it('hides a label that reaches into a corner of a banded edge, and shows it again at rest', async () => {
    const { context, page } = await openZoomed()
    let hidden = 0
    for (const [spot, fx, fy] of SPOTS) {
      // Short of each end too, so a label sits partly in a corner.
      for (const nudge of [0, 0.04, 0.09]) {
        await scrollBoard(page, Math.abs(fx - nudge), Math.abs(fy - nudge))
        hidden += await assertCornersClear(page, `${spot}, ${nudge} short`)
      }
    }
    assert.ok(hidden > 0, 'some label reached a corner')
    await pressInView(page, 'Fit')
    await afterChange(page)
    assert.ok((await page.evaluate(isShownInPage)).every(Boolean), 'every label shows on a board at rest')
    await context.close()
  })

  // Where one banded edge meets a gutter at rest: the label of the resting edge would else be left in the band's corner.
  for (const [spot, at, label] of [['top left', 0, 'row 7 start'], ['bottom right', 1, 'row 3 end']]) {
    it(`hides ${label} on Sudoku 9x9 scrolled to the ${spot}`, async () => {
      const { source } = (await readRecording('solve/sudoku-9x9')).header
      const { context, page } = await openSolvePage(browser(), source, { served: true, contextOptions: { viewport: { width: 1366, height: 768 } } })
      await flipSettingsSwitch(page, SWITCH)
      await pressInView(page, 'Zoom in', 8)
      await scrollBoard(page, at, at)
      const labels = await page.evaluate(labelsInPage)
      const index = labels.findIndex((l) => `${l.axis} ${l.text} ${l.side}` === label)
      assert.equal((await page.evaluate(isShownInPage))[index], false, `${label} is hidden`)
      assert.ok(await assertCornersClear(page, spot) > 0)
      await context.close()
    })
  }

  for (const [theme] of THEMES) {
    it(`shows the selected row and column's highlight over the bands, in the ${theme} theme`, async () => {
      const { context, page } = await openZoomed()
      await useTool(page, SELECT_TOOL)
      await showTheme(page, theme)
      await scrollBoard(page, 0.5, 0.5)
      const view = await page.evaluate(bodyViewInPage)
      await page.mouse.click((view.left + view.right) / 2, (view.top + view.bottom) / 2)
      await afterChange(page)
      const marked = await page.evaluate(() => [...document.querySelectorAll('.ui-grid-coordinate-selected')].filter((n) => getComputedStyle(n).visibility === 'visible').map((n) => `${n.dataset.axis} ${n.textContent} on the ${n.dataset.side} side`))
      assert.equal(marked.length, 4, 'a label on each side is highlighted')
      const labels = (await shownLabels(page)).filter((l) => marked.includes(`${l.axis} ${l.text} on the ${l.side} side`))
      assert.equal(labels.length, 4)
      const bare = THEMES.find(([name]) => name === theme)[1]
      for (const { label, ratio, ground } of await drawnContrasts(page, labels)) {
        assert.notDeepEqual(ground, bare, `${label} sits on the highlight, not the bare band`)
        assert.ok(ratio >= WCAG_AA_TEXT, `${label} has contrast ${ratio.toFixed(2)}`)
      }
      await context.close()
    })
  }

  async function isPainted (page, cell) {
    const canvas = await page.evaluateHandle(boardCanvasInPage)
    try {
      return await page.evaluate(([canvas, x, y]) => {
        const box = canvas.getBoundingClientRect()
        const scale = canvas.width / box.width
        return [...canvas.getContext('2d').getImageData(Math.round((x - box.left) * scale), Math.round((y - box.top) * scale), 1, 1).data.slice(0, 3)].some((v) => v < 250)
      }, [canvas, (cell.left + cell.right) / 2, (cell.top + cell.bottom) / 2])
    } finally { await canvas.dispose() }
  }

  async function drag (page, [from, ...path], button = 'left') {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down({ button })
    for (const to of path) await page.mouse.move(to.x, to.y, { steps: 12 })
    await page.mouse.up({ button })
    await afterChange(page)
  }

  it('takes a press on a band, by either button, and leaves the cell under it alone in Sudoku', async () => {
    const { context, page } = await openZoomed()
    await useTool(page, SELECT_TOOL)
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

  for (const [name, tool] of [['Surface', SURFACE], ['Sudoku', SELECT_TOOL]]) {
    it(`keeps a drag that began on a band off the cells under it in ${name}`, async () => {
      const { context, page } = await openZoomed()
      await useTool(page, tool)
      const { under, along } = await acrossTopBand(page)
      const before = await boardState(page)
      await drag(page, [under, along])
      assert.equal(await boardState(page), before)
      await context.close()
    })
  }

  for (const button of ['left', 'right']) {
    it(`lets a ${button}-button paint drag that began on the board pass over a band, and takes presses again after it`, async () => {
      const { context, page } = await openZoomed()
      await useTool(page, SURFACE)
      const { under, below, along, target } = await acrossTopBand(page)
      assert.equal(await isPainted(page, target), false, 'the cell under the band is clear')
      await drag(page, [below, under, along], button)
      assert.equal(await isPainted(page, target), true, 'the cell under the band is painted')
      const painted = await boardState(page)
      await page.mouse.click(along.x, along.y, { button })
      await afterChange(page)
      assert.equal(await boardState(page), painted, 'a press after the drag')
      await context.close()
    })
  }

  for (const key of ['Shift', 'Control', 'Alt']) {
    it(`lets a ${key} drag that began on the board pass over a band`, async () => {
      const { context, page } = await openZoomed()
      await useTool(page, SELECT_TOOL)
      const { under, below, along, target } = await acrossTopBand(page)
      await page.keyboard.down(key)
      await drag(page, [below, under, along])
      await page.keyboard.up(key)
      const { columns } = await page.evaluate(() => engine.getMarkedAxes())
      assert.ok(columns.some((x) => Math.abs(x - (target.left + target.right) / 2) <= SLACK_PX), 'the column reached only over the band is selected')
      await context.close()
    })
  }

  it('scrolls the board with the wheel over a band, as over the board, and keeps the tool', async () => {
    const { context, page } = await openZoomed()
    const { under } = await acrossTopBand(page)
    const [left, top] = await scrollPlace(page)
    const tool = await page.evaluate(() => JSON.stringify(engine.getTool()))
    await page.mouse.move(under.x, under.y)
    await page.mouse.wheel(0, -60)
    await settleTo(() => scrollPlace(page), [left, top - 60], 'the wheel scrolls the board')
    assert.equal(await page.evaluate(() => JSON.stringify(engine.getTool())), tool)
    await context.close()
  })

  // From the middle of the board no step leaves a cell under a far band, so the far edge is set up for it.
  it('scrolls when ArrowRight moves the cursor to a cell that shows whole but reaches under the right band', async () => {
    const { context, page } = await openZoomed()
    await useTool(page, SELECT_TOOL)
    await scrollBoard(page, 0.5, 0.5)
    const view = await page.evaluate(bodyViewInPage)
    const ends = Object.values((await readCells(page)).cells).map((c) => c.right).filter((end) => end < view.right)
    await page.evaluate((by) => { document.querySelector('section[aria-label="Board"] .ui-body').scrollLeft += by }, Math.max(...ends) - view.right + 5)
    await afterChange(page)
    const aligned = await page.evaluate(bodyViewInPage)
    const cells = Object.values((await readCells(page)).cells)
    const size = cells[0].right - cells[0].left
    const point = { x: aligned.right - 5 - size * 1.5, y: (aligned.top + aligned.bottom) / 2 }
    await page.mouse.click(point.x, point.y)
    await afterFollow(page)
    const before = await scrollPlace(page)
    await page.keyboard.press('ArrowRight')
    await afterFollow(page)
    assert.notDeepEqual(await scrollPlace(page), before, 'the card scrolls')
    await assertCursorClear(page, 'ArrowRight')
    await context.close()
  })

  for (const farLabels of [true, false]) {
    it(`leaves the cell clear of the bands as the arrow keys move it to every edge, labels on ${farLabels ? 'all four sides' : 'the top and left'}`, async () => {
      const { context, page } = await openZoomed()
      if (!farLabels) await flipSettingsSwitch(page, FAR_SWITCH)
      await useTool(page, SELECT_TOOL)
      await scrollBoard(page, 0.5, 0.5)
      const view = await page.evaluate(bodyViewInPage)
      await page.mouse.click((view.left + view.right) / 2, (view.top + view.bottom) / 2)
      await afterChange(page)
      // The cursor's box against the outermost cells', since a key at an edge wraps to the far side.
      for (const [key, side, outermost] of [['ArrowUp', 'top', Math.min], ['ArrowDown', 'bottom', Math.max], ['ArrowLeft', 'left', Math.min], ['ArrowRight', 'right', Math.max]]) {
        let reached = false
        for (let step = 1; step <= 8; step++) {
          await page.keyboard.press(key)
          await afterFollow(page)
          await assertCursorClear(page, `${key} ${step}`)
          const edge = outermost(...Object.values((await readCells(page)).cells).map((cell) => cell[side]))
          reached ||= Math.abs((await cursorBox(page))[side] - edge) <= SLACK_PX
        }
        assert.ok(reached, `${key} reached the edge`)
      }
      await context.close()
    })
  }

  it('does not scroll for a mouse press on the showing part of a cell that reaches under a band', async () => {
    const { context, page } = await openZoomed()
    await useTool(page, SELECT_TOOL)
    const view = await alignRowUnderTopBand(page)
    const before = await scrollPlace(page)
    await page.mouse.click((view.left + view.right) / 2, view.top + await gutterPx(page) + 8)
    await afterFollow(page)
    assert.deepEqual(await scrollPlace(page), before, 'the card does not scroll')
    const cell = await cursorBox(page)
    assert.ok(cell.top > view.top && cell.top < view.top + await gutterPx(page), 'the pressed cell reaches under the band')
    await context.close()
  })

  for (const gridtype of ['hex', 'tri', 'pyramid', 'iso']) {
    it(`bands the labelled edges of a ${gridtype} grid`, async () => {
      const { context, page } = await openZoomed({ columns: 10, rows: 10, gridtype })
      await scrollBoard(page, 0.5, 0.5)
      const sides = await page.evaluate(() => [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((n) => `${n.dataset.axis} ${n.dataset.side}`))])
      await assertBandsNow(page, gridtype, sides.map((side) => EDGE_OF[side]))
      await assertBandsPlain(page, GUTTER_TINT, gridtype)
      await context.close()
    })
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
    await putCrossAndDigitOnFrame(page)
    assert.equal(await page.locator('.ui-frame-marks').isVisible(), true, 'both are drawn over the band')
    assert.deepEqual(await placesOf(page), before)
    await context.close()
  })
})
