// The gutter bands behind board-coordinate labels slid over a zoomed and scrolled board. The shared reads are in board-coordinates.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { contrastHelpersInPage, WCAG_AA_TEXT, labelsInPage, openSolvePage, useBrowser, flipSettingsSwitch, afterChange, useTool } from './page.mjs'
import { settleTo } from './settle.mjs'
import { SWITCH, FAR_SWITCH, GUTTER_PX, GUTTER_TINT, SLACK_PX, boardLinkOf, bodyViewInPage, drawnContrasts, readCells, showTheme, zoomIn } from './board-coordinates.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)

const THEMES = [['light', GUTTER_TINT], ['dark', [0, 0, 0]]]
// Scroll positions as fractions of the board's scroll room: the middle and the four corners.
const SPOTS = [['the middle', 0.5, 0.5], ['the top left', 0, 0], ['the top right', 1, 0], ['the bottom left', 0, 1], ['the bottom right', 1, 1]]
const EDGES = ['top', 'left', 'bottom', 'right']
// Sudoku's Normal tool: it selects the cells it is pressed on.
const SELECT_TOOL = { mode: 'sudoku', submode: '1' }

async function openZoomed (options = { columns: 9, rows: 9 }) {
  const opened = await openSolvePage(browser(), await boardLink(options), { served: true })
  await flipSettingsSwitch(opened.page, SWITCH)
  await zoomIn(opened.page)
  return opened
}

async function scrollBoard (page, fx, fy) {
  await page.evaluate(([fx, fy]) => {
    const body = document.querySelector('section[aria-label="Board"] .ui-body')
    body.scrollLeft = (body.scrollWidth - body.clientWidth) * fx
    body.scrollTop = (body.scrollHeight - body.clientHeight) * fy
  }, [fx, fy])
  await afterChange(page)
}

// Runs in the page: the gutter bands that show, by edge, and the coordinates layer's box.
const bandsInPage = () => {
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
  const shown = [...document.querySelectorAll('.ui-gutter-band')].filter((n) => n.getClientRects().length)
  return { layer: box(document.querySelector('.ui-grid-coordinates')), bands: Object.fromEntries(shown.map((n) => [n.dataset.edge, box(n)])) }
}

// The bands the card's visible area calls for: one on each labelled edge the board is scrolled past, as deep as the gutter and as
// long as the visible board.
function expectedBands (view, layer, edges = EDGES) {
  const seen = { left: Math.max(view.left, layer.left), top: Math.max(view.top, layer.top), right: Math.min(view.right, layer.right), bottom: Math.min(view.bottom, layer.bottom) }
  const covers = { top: view.top > layer.top, left: view.left > layer.left, bottom: view.bottom < layer.bottom, right: view.right < layer.right }
  const boxes = {
    top: { ...seen, bottom: seen.top + GUTTER_PX },
    left: { ...seen, right: seen.left + GUTTER_PX },
    bottom: { ...seen, top: seen.bottom - GUTTER_PX },
    right: { ...seen, left: seen.right - GUTTER_PX }
  }
  return Object.fromEntries(edges.filter((edge) => covers[edge]).map((edge) => [edge, boxes[edge]]))
}

function assertBandsMatch ({ layer, bands }, view, message, edges) {
  const expected = expectedBands(view, layer, edges)
  assert.deepEqual(Object.keys(bands).sort(), Object.keys(expected).sort(), `${message}: the edges with a band`)
  for (const [edge, box] of Object.entries(expected)) {
    for (const side of EDGES) assert.ok(Math.abs(bands[edge][side] - box[side]) <= SLACK_PX, `${message}: the ${edge} band's ${side} is ${bands[edge][side]}, wanted ${box[side]}`)
  }
}

const assertBandsNow = async (page, message, edges) => assertBandsMatch(await page.evaluate(bandsInPage), await page.evaluate(bodyViewInPage), message, edges)

// Runs in the page, given a screenshot as base64: every colour in it.
async function coloursInPage (base64) {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob())
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  context.drawImage(bitmap, 0, 0)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const colours = new Set()
  for (let i = 0; i < data.length; i += 4) colours.add(`${data[i]},${data[i + 1]},${data[i + 2]}`)
  return [...colours]
}

// With the labels taken out of sight, every pixel of every band is the gutter's colour: nothing of the puzzle shows through.
async function assertBandsPlain (page, colour, message) {
  const style = await page.addStyleTag({ content: '.ui-grid-coordinate { visibility: hidden !important }' })
  const { bands } = await page.evaluate(bandsInPage)
  for (const [edge, b] of Object.entries(bands)) {
    // A pixel in from each side, since a band's edge may lie inside a pixel.
    const clip = { x: Math.ceil(b.left) + 1, y: Math.ceil(b.top) + 1, width: Math.floor(b.right - b.left) - 3, height: Math.floor(b.bottom - b.top) - 3 }
    const png = await page.screenshot({ clip })
    assert.deepEqual(await page.evaluate(coloursInPage, png.toString('base64')), [colour.join()], `${message}: the ${edge} band is plain gutter`)
  }
  await style.evaluate((node) => node.remove())
}

// Runs in the page: the labels that show whole inside the card's visible area.
const isShownInPage = () => [...document.querySelectorAll('.ui-grid-coordinate')].map((node) => getComputedStyle(node).visibility === 'visible')

async function shownLabels (page) {
  const view = await page.evaluate(bodyViewInPage)
  const labels = await page.evaluate(labelsInPage)
  const shown = await page.evaluate(isShownInPage)
  return labels.filter((l, i) => shown[i] && l.left >= view.left && l.right <= view.right && l.top >= view.top && l.bottom <= view.bottom)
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
      await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}` })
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

  it('has its bands in place as the scroll, the zoom and "Labels on all four sides" change them, before another frame', async () => {
    const { context, page } = await openZoomed()
    // Read as the scroll event ends, before the next frame redraws the labels.
    const atScroll = await page.evaluate((read) => new Promise((resolve) => {
      const body = document.querySelector('section[aria-label="Board"] .ui-body')
      // eslint-disable-next-line no-new-func -- runs a function's source in the page
      body.addEventListener('scroll', () => resolve(new Function(`return (${read})()`)()), { once: true })
      body.scrollLeft = (body.scrollWidth - body.clientWidth) / 2
      body.scrollTop = (body.scrollHeight - body.clientHeight) / 2
    }), bandsInPage.toString())
    assertBandsMatch(atScroll, await page.evaluate(bodyViewInPage), 'as the scroll event ends')
    // Read in the task of the click that zooms.
    const zoomOut = await page.getByRole('button', { name: 'Zoom out' }).elementHandle()
    const atZoom = await page.evaluate(([button, read]) => {
      button.click()
      // eslint-disable-next-line no-new-func -- runs a function's source in the page
      return new Function(`return (${read})()`)()
    }, [zoomOut, bandsInPage.toString()])
    assertBandsMatch(atZoom, await page.evaluate(bodyViewInPage), 'as the zoom click returns')
    await flipSettingsSwitch(page, FAR_SWITCH)
    await scrollBoard(page, 0.5, 0.5)
    await assertBandsNow(page, 'top and left labels only', ['top', 'left'])
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual((await page.evaluate(bandsInPage)).bands, {}, 'coordinates off')
    await context.close()
  })

  it('follows the card as it is resized', async () => {
    const { context, page } = await openZoomed()
    await scrollBoard(page, 0.5, 0.5)
    const handle = page.locator('section[aria-label="Board"] .ui-resize-bottom-right')
    const box = await handle.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x - 150, box.y - 100, { steps: 5 })
    await page.mouse.up()
    await afterChange(page)
    await assertBandsNow(page, 'a smaller card')
    await context.close()
  })

  // Every label of an edge with a band is hidden where its box reaches into a band across it, and shows everywhere else.
  async function assertCornersClear (page, message) {
    const { bands } = await page.evaluate(bandsInPage)
    const labels = await page.evaluate(labelsInPage)
    const shown = await page.evaluate(isShownInPage)
    const own = { 'column start': 'top', 'column end': 'bottom', 'row start': 'left', 'row end': 'right' }
    let hidden = 0
    labels.forEach((l, i) => {
      const isColumn = l.axis === 'column'
      const across = isColumn ? ['left', 'right'] : ['top', 'bottom']
      const [from, to] = isColumn ? [l.left, l.right] : [l.top, l.bottom]
      const isCornered = Boolean(bands[own[`${l.axis} ${l.side}`]]) && across.some((edge) => bands[edge] && from < bands[edge][isColumn ? 'right' : 'bottom'] && to > bands[edge][isColumn ? 'left' : 'top'])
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

  it('hides a label that reaches into the corner where two bands meet, and shows it again at rest', async () => {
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
    for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Fit', exact: true }).click()
    await afterChange(page)
    assert.ok((await page.evaluate(isShownInPage)).every(Boolean), 'every label shows on a board at rest')
    await context.close()
  })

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
      await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}` })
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

  // Scrolls on from the middle until a row of cells starts a few px under the card's top, so a cell there shows whole in the card
  // and the top band covers its upper part.
  async function alignRowUnderTopBand (page) {
    await scrollBoard(page, 0.5, 0.5)
    const view = await page.evaluate(bodyViewInPage)
    const top = Math.min(...Object.values((await readCells(page)).cells).map((c) => c.top).filter((top) => top > view.top))
    await page.evaluate((by) => { document.querySelector('section[aria-label="Board"] .ui-body').scrollTop += by }, top - view.top - 5)
    await afterChange(page)
    return page.evaluate(bodyViewInPage)
  }
  // A point on the top band over a cell, a point on that cell's column well below the band, a point on the band two columns on,
  // and the cell under that last point, which a drag from `below` through `under` to `along` reaches only over the band.
  async function acrossTopBand (page) {
    const view = await alignRowUnderTopBand(page)
    const { cells } = await readCells(page)
    const under = { x: (view.left + view.right) / 2, y: view.top + GUTTER_PX / 2 }
    const cellAt = ({ x, y }) => Object.entries(cells).find(([, c]) => c.left <= x && x < c.right && c.top <= y && y < c.bottom)
    const [, cell] = cellAt(under)
    const along = { x: under.x + 2 * (cell.right - cell.left), y: under.y }
    const [row, column] = cellAt(along)[0].split(',').map(Number)
    const id = await page.evaluate(([row, column]) => row * pu.nx0 + column, [row, column])
    return { under, below: { x: under.x, y: view.top + 200 }, along, id, view }
  }
  const boardState = (page) => page.evaluate(() => JSON.stringify({ marks: pu.pu_a, selection: pu.selection, cursor: pu.cursol }))
  const scrollPlace = (page) => page.evaluate(() => { const body = document.querySelector('section[aria-label="Board"] .ui-body'); return [body.scrollLeft, body.scrollTop] })
  const SURFACE = { mode: 'surface', submode: null }

  async function drag (page, [from, ...path], button = 'left') {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down({ button })
    for (const to of path) await page.mouse.move(to.x, to.y, { steps: 12 })
    await page.mouse.up({ button })
    await afterChange(page)
  }

  for (const [name, tool] of [['Surface', SURFACE], ['Sudoku', SELECT_TOOL]]) {
    it(`takes a press on a band, by either button, and leaves the cell under it alone in ${name}`, async () => {
      const { context, page } = await openZoomed()
      await useTool(page, tool)
      const { under } = await acrossTopBand(page)
      await page.evaluate(() => document.addEventListener('contextmenu', (e) => { window.menuPrevented = e.defaultPrevented }))
      const before = await boardState(page)
      for (const button of ['left', 'right']) {
        await page.mouse.click(under.x, under.y, { button })
        await afterChange(page)
        assert.equal(await boardState(page), before, `a ${button} press on the band`)
      }
      assert.equal(await page.evaluate(() => window.menuPrevented), true, 'no browser menu over a band')
      await context.close()
    })
  }

  for (const button of ['left', 'right']) {
    it(`lets a ${button}-button paint drag that began on the board pass over a band, and takes presses again after it`, async () => {
      const { context, page } = await openZoomed()
      await useTool(page, SURFACE)
      const { under, below, along, id } = await acrossTopBand(page)
      await drag(page, [below, under, along], button)
      assert.equal(await page.evaluate((id) => id in pu.pu_a.surface, id), true, 'the cell under the band is painted')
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
      const { under, below, along, id } = await acrossTopBand(page)
      await page.keyboard.down(key)
      await drag(page, [below, under, along])
      await page.keyboard.up(key)
      assert.equal(await page.evaluate((id) => pu.selection.includes(id), id), true, 'the cell under the band is selected')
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

  const cursorBox = async (page) => {
    const { cells } = await readCells(page)
    return cells[await page.evaluate(() => `${Math.floor(pu.cursol / pu.nx0)},${pu.cursol % pu.nx0}`)]
  }

  for (const farLabels of [true, false]) {
    it(`leaves the cell clear of the bands as the arrow keys move it to every edge, labels on ${farLabels ? 'all four sides' : 'the top and left'}`, async () => {
      const { context, page } = await openZoomed()
      if (!farLabels) await flipSettingsSwitch(page, FAR_SWITCH)
      await useTool(page, SELECT_TOOL)
      await scrollBoard(page, 0.5, 0.5)
      const view = await page.evaluate(bodyViewInPage)
      await page.mouse.click((view.left + view.right) / 2, (view.top + view.bottom) / 2)
      await afterChange(page)
      for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
        for (let step = 1; step <= 8; step++) {
          await page.keyboard.press(key)
          await afterChange(page)
          await afterChange(page)
          const cell = await cursorBox(page)
          for (const [edge, b] of Object.entries((await page.evaluate(bandsInPage)).bands)) {
            const overlap = Math.min(Math.min(cell.right, b.right) - Math.max(cell.left, b.left), Math.min(cell.bottom, b.bottom) - Math.max(cell.top, b.top))
            assert.ok(overlap <= SLACK_PX, `${key} ${step}: the cell reaches ${overlap} into the ${edge} band`)
          }
        }
      }
      await context.close()
    })
  }

  it('does not scroll for a mouse press on the showing part of a cell that reaches under a band', async () => {
    const { context, page } = await openZoomed()
    await useTool(page, SELECT_TOOL)
    const view = await alignRowUnderTopBand(page)
    const before = await scrollPlace(page)
    await page.mouse.click((view.left + view.right) / 2, view.top + GUTTER_PX + 8)
    await afterChange(page)
    await afterChange(page)
    const cell = await cursorBox(page)
    assert.ok(cell.top > view.top && cell.top < view.top + GUTTER_PX, 'the pressed cell reaches under the band')
    assert.deepEqual(await scrollPlace(page), before)
    await context.close()
  })

  for (const gridtype of ['hex', 'tri', 'pyramid', 'iso']) {
    it(`bands the labelled edges of a ${gridtype} grid`, async () => {
      const { context, page } = await openZoomed({ columns: 10, rows: 10, gridtype })
      await scrollBoard(page, 0.5, 0.5)
      const sides = await page.evaluate(() => [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((n) => `${n.dataset.axis} ${n.dataset.side}`))])
      const edgeOf = { 'column start': 'top', 'row start': 'left', 'column end': 'bottom', 'row end': 'right' }
      await assertBandsNow(page, gridtype, sides.map((side) => edgeOf[side]))
      await assertBandsPlain(page, GUTTER_TINT, gridtype)
      await context.close()
    })
  }
})
