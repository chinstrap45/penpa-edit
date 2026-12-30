// Its later `describe` blocks test Pick and Pick range and stay here to keep CI's live parts spread.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, boardCanvasInPage, openSolvePage, useBrowser, useTool, typedDigits, waitForDesk, openSettings, showSection, flipSwitch, flipSettingsSwitch, closeSettings, cellSize, setTool, afterChange, COORDINATE_KEYS, saveSetting, pressInView, openView, viewIsOpen, contrastHelpersInPage, WCAG_AA_TEXT } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { framedGridLink, SWITCH, FAR_SWITCH, SELECTION_SWITCH, SLACK_PX, DRAWN_SLACK_PX, readCells, screenshotPixels, MAX_CLEARANCE_PER_LABEL, labelFontPx, GUTTER_TINT_CSS, bodyViewInPage, gutterPx, assertLabelsReadable, zoomIn, scrollThird, showTheme, boardBoxesInPage, size, isCropped, assertLabelsOffTheCells, CROP_SWITCH, isCropSwitchChecked, openInsetBoard, cellOf, pressOf, textsOf, range, openMenuByArrow, startPick, startRange, openNumberedInsetBoard, SELECT_TOOL, keepNodes, keptNodes, bandsInPage, isShownInPage, CROSS, frameBoxInPage, placesOf, assertBandEven, setSize, labelsInPage } from './board-coordinates.mjs'
import { LONG_RULES_PUZZLE, insetFrameBoardInPage, linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'
const browser = useBrowser()

const SUB_SWITCHES = ['Number the inner grid only', FAR_SWITCH, SELECTION_SWITCH]
const drawnSides = async (page) => [...new Set((await page.evaluate(labelsInPage)).map((l) => l.side))]

describe('"Number the inner grid only" on a grid inside a thick frame with outside clues around it (#348)', () => {
  it('numbers the whole canvas on all four sides when the option is off, the far labels outside the clue margin', async () => {
    const { context, page } = await openSolvePage(browser(), await framedGridLink(browser()), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await flipSettingsSwitch(page, 'Number the inner grid only')
    const labels = await page.evaluate(labelsInPage)
    assert.equal(labels.length, 48, 'twelve columns and twelve rows, two sides each')
    const { canvas } = await readCells(page)
    for (const l of labels.filter((x) => x.side === 'end')) {
      if (l.axis === 'column') assert.ok(l.top >= canvas.bottom - SLACK_PX, `column ${l.text} is below the canvas`)
      else assert.ok(l.left >= canvas.right - SLACK_PX, `row ${l.text} is right of the canvas`)
    }
    await context.close()
  })

  it('leaves the far labels off when "Labels on all four sides" is off, whichever way "Number the inner grid only" is set', async () => {
    const { context, page } = await openSolvePage(browser(), await framedGridLink(browser()), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await flipSettingsSwitch(page, FAR_SWITCH)
    assert.deepEqual(await drawnSides(page), ['start'], 'the grid numbered only: top and left')
    await flipSettingsSwitch(page, 'Number the inner grid only')
    assert.deepEqual(await drawnSides(page), ['start'], 'the whole canvas numbered: top and left')
    await context.close()
  })

  it('hides the coordinates\' sub-options while the coordinates are off and shows them when they are on', async () => {
    const { context, page } = await openSolvePage(browser(), await framedGridLink(browser()), { served: true })
    const visible = async () => {
      await openSettings(page)
      await showSection(page, 'Page')
      const shown = await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible()))
      await closeSettings(page)
      return shown
    }
    assert.deepEqual(await visible(), [false, false, false], 'hidden while the coordinates are off')
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await visible(), [true, true, true], 'shown once they are on')
    await flipSettingsSwitch(page, SWITCH)
    assert.deepEqual(await visible(), [false, false, false], 'hidden again when they are turned off')
    await openSettings(page)
    await showSection(page, 'Page')
    await flipSwitch(page, SWITCH)
    assert.deepEqual(await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible())), [true, true, true], 'shown at once in the open dialog')
    await flipSwitch(page, SWITCH)
    assert.deepEqual(await Promise.all(SUB_SWITCHES.map((name) => page.getByRole('switch', { name }).isVisible())), [false, false, false], 'hidden at once in the open dialog')
    await closeSettings(page)
    await context.close()
  })

  it('keeps the setting across a reload and refits the board when it is flipped', async () => {
    const { context, page } = await openSolvePage(browser(), await framedGridLink(browser()), { served: true })
    await flipSettingsSwitch(page, SWITCH)
    const gutters = () => page.evaluate(() => { const box = document.querySelector('.ui-card-board .ui-body > *.ui-coordinates-on'); const s = getComputedStyle(box); return { right: parseFloat(s.paddingRight), bottom: parseFloat(s.paddingBottom), four: box.classList.contains('ui-coordinates-four-sides') } })
    const before = await gutters()
    assert.ok(before.four && before.right > 0 && before.bottom > 0, `the far gutters are there by default: ${JSON.stringify(before)}`)
    const sizeBefore = await cellSize(page)
    await flipSettingsSwitch(page, FAR_SWITCH)
    const after = await gutters()
    assert.deepEqual([after.four, after.right, after.bottom], [false, 0, 0], 'the far gutters go')
    assert.ok(await cellSize(page) > sizeBefore, 'the board refits larger into the room the far gutters gave back')
    await page.reload()
    await waitForDesk(page)
    assert.equal((await gutters()).four, false, 'the switch off survives a reload')
    assert.deepEqual(await drawnSides(page), ['start'], 'and still draws top and left only')
    await flipSettingsSwitch(page, FAR_SWITCH)
    assert.equal((await gutters()).four, true, 'flipped on again, the far gutters return')
    await context.close()
  })
})

describe('"Number the inner grid only" on a thick frame inset in the grid by an unframed ring of cells (#362, #502)', () => {
  async function gapsToFrame (page) {
    const frame = await page.evaluate(frameBoxInPage)
    const labels = await page.evaluate(labelsInPage)
    const nearest = (axis, side, gap) => Math.min(...labels.filter((l) => l.axis === axis && l.side === side).map(gap))
    return {
      top: nearest('column', 'start', (l) => frame.top - l.bottom),
      bottom: nearest('column', 'end', (l) => l.top - frame.bottom),
      left: nearest('row', 'start', (l) => frame.left - l.right),
      right: nearest('row', 'end', (l) => l.left - frame.right)
    }
  }

  const openBoard = (options) => openNumberedInsetBoard(browser(), options)

  // Penpa+'s cell ids on the 11 x 11 boards below: `row * NX0 + column`, the grid proper starting two cells in (see `insetFrameBoardInPage`'s margin).
  const NX0 = 15
  const RING_TOP_CELL = 2 * NX0 + 3
  const FRAMED_CELL = { row: 5, column: 6 }

  it('crops an empty ring, so the board, its cells and its label gutter match an ordinary 9 x 9 board (#502)', async () => {
    const ordinary = await openBoard({ columns: 9, rows: 9, ring: 0 })
    const want = { boxes: await ordinary.page.evaluate(boardBoxesInPage), gaps: await gapsToFrame(ordinary.page) }
    await ordinary.context.close()
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const boxes = await page.evaluate(boardBoxesInPage)
    const gaps = await gapsToFrame(page)
    assert.ok(isCropped(boxes), `the empty ring is cropped: ${JSON.stringify(boxes)}`)
    assert.ok(Math.abs(boxes.cellPx - want.boxes.cellPx) <= 1, `the cells are the size an ordinary board has: ${boxes.cellPx} vs ${want.boxes.cellPx}`)
    for (const axis of ['width', 'height']) assert.ok(Math.abs(size(boxes.shown)[axis] - size(want.boxes.shown)[axis]) <= DRAWN_SLACK_PX, `the board's ${axis} is an ordinary board's: ${JSON.stringify([boxes.shown, want.boxes.shown])}`)
    for (const side of Object.keys(gaps)) assert.ok(Math.abs(gaps[side] - want.gaps[side]) <= SLACK_PX, `${side} labels are ${gaps[side]} px from the frame, an ordinary board has ${want.gaps[side]}`)
    await assertLabelsOffTheCells(page, 'cropped board')
    await context.close()
  })

  for (const theme of ['light', 'dark']) {
    it(`puts the labels against an ordinary grid's frame, over Penpa+'s margin painted as gutter, which still takes a press (${theme} theme, #1200)`, async () => {
      const { context, page } = await openBoard({ columns: 9, rows: 9, ring: 0 })
      await saveSetting(page, 'farLabels', true)
      await saveSetting(page, 'coordinatesBand', GUTTER_TINT_CSS)
      await saveSetting(page, 'theme', theme)
      await page.reload()
      await waitForDesk(page)
      const gaps = await gapsToFrame(page)
      const most = MAX_CLEARANCE_PER_LABEL * await labelFontPx(page)
      for (const side of ['top', 'left', 'bottom', 'right']) assert.ok(gaps[side] >= 2 && gaps[side] <= most, `${side} labels are ${gaps[side]} px from the frame`)
      const { shown, cellPx } = await page.evaluate(boardBoxesInPage)
      const { box } = await placesOf(page)
      const inMargin = { x: Math.round(shown.left + cellPx / 4), y: Math.round(shown.top + cellPx / 4) }
      const [outside, margin] = await Promise.all([{ x: Math.round(box.left) + 3, y: Math.round(box.top) + 3 }, inMargin].map(({ x, y }) => screenshotPixels(page, { x, y, width: 1, height: 1 })))
      assert.deepEqual(margin, outside, 'the margin has the gutter\'s colour')
      assert.notDeepEqual(margin, [[255, 255, 255]], 'which is not the canvas\'s')
      assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, inMargin), 'canvas', 'a press in the margin reaches the board')
      const aboveFrame = await screenshotPixels(page, { x: Math.round(shown.left + cellPx), y: Math.round(shown.top + cellPx / 2) - 6, width: 1, height: 6 })
      assert.ok(aboveFrame.some(([r, g, b]) => r === g && g === b && r > 200), `a light rim shows the frame: ${JSON.stringify(aboveFrame)}`)
      await context.close()
    })
  }

  it('moves the labels off a given digit on the frame, and leaves them for a solver\'s, for an X on it, a line along it or a corner digit in a cell (#1200, #1230, #1261)', async () => {
    const { context, page } = await openBoard({ columns: 9, rows: 9, ring: 0 })
    // Draws one entry on or by the frame, and answers whether the labels stay against it, then whether they are back.
    const staysWith = (what, layer) => page.evaluate(async ([what, layer, cross]) => {
      const [edge] = Object.entries(pu.frame).find(([, style]) => style === 2)
      const [a, b] = edge.split(',').map(Number)
      const middle = pu.point.findIndex((p) => Math.abs(p.x - (pu.point[a].x + pu.point[b].x) / 2) < 1 && Math.abs(p.y - (pu.point[a].y + pu.point[b].y) / 2) < 1)
      // A small number's point in the first cell, a quarter cell in from the frame.
      const first = pu.point[pu.centerlist[0]]
      const small = pu.point.findIndex((p) => p.type !== 0 && Math.abs(first.x - p.x - pu.size / 4) < 2 && Math.abs(first.y - p.y - pu.size / 4) < 2)
      if (small === -1) throw new Error('no small-number point in the first cell')
      const [feature, key, value] = {
        middle: ['number', middle, ['5', 2, '1']], corner: ['number', a, ['5', 2, '1']], x: ['lineE', middle, cross], line: ['lineE', edge, 3], small: ['numberS', small, ['5', 2]]
      }[what]
      const gap = () => Math.round(pu.canvas.getBoundingClientRect().left + Math.min(...pu.centerlist.map((id) => pu.point[id].x)) - pu.size / 2 -
        Math.max(...[...document.querySelectorAll('.ui-grid-coordinate[data-axis="row"][data-side="start"]')].map((node) => node.getBoundingClientRect().right)))
      const rest = gap()
      pu[layer][feature][key] = value
      pu.redraw()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const stays = gap() === rest
      delete pu[layer][feature][key]
      pu.redraw()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return [stays, gap() === rest]
    }, [what, layer, CROSS])
    for (const what of ['middle', 'corner']) assert.deepEqual(await staysWith(what, 'pu_q'), [false, true], `a given, ${what}: the labels move off the mark, and back once it is gone`)
    for (const what of ['x', 'line', 'small']) assert.deepEqual(await staysWith(what, 'pu_q'), [true, true], `a given, ${what}: the labels stay`)
    for (const what of ['middle', 'corner', 'x', 'line', 'small']) assert.deepEqual(await staysWith(what, 'pu_a'), [true, true], `the solver's, ${what}: the labels stay`)
    await context.close()
  })

  for (const farLabels of [false, true]) {
    it(`leaves as much band outside the labels as inside, at one size whatever the fit starts from, with labels on ${farLabels ? 'four' : 'two'} sides (#1261)`, async () => {
      for (const [columns, rows] of [[9, 9], [15, 7]]) {
        const { context, page } = await openBoard({ columns, rows, ring: 0 })
        await saveSetting(page, 'farLabels', farLabels)
        for (const cornerName of [false, true]) {
          await saveSetting(page, 'cornerName', cornerName)
          for (const percent of [20, 60, 130]) {
            const what = `${columns}x${rows} at ${percent}%${cornerName ? ', named corner' : ''}`
            await setSize(page, percent)
            await assertBandEven(page, what)
            const fitted = await cellSize(page)
            await pressInView(page, 'Zoom out', 2)
            await assertBandEven(page, `${what}, zoomed out`)
            await pressInView(page, 'Fit')
            assert.equal(await cellSize(page), fitted, `${what}: the fit settles on one size`)
          }
        }
        await context.close()
      }
    })
  }

  // The middles of six frame edges: one on each side, and both edges of the first cell. Point ids and viewport px.
  const crossPlacesInPage = () => {
    const canvas = pu.canvas.getBoundingClientRect()
    const cells = pu.centerlist.map((id) => pu.point[id])
    const [xs, ys] = ['x', 'y'].map((axis) => [...new Set(cells.map((p) => p[axis]))].sort((a, b) => a - b))
    const half = (xs[1] - xs[0]) / 2
    const at = { topCorner: [xs[0], ys[0] - half], leftCorner: [xs[0] - half, ys[0]], top: [xs[2], ys[0] - half], left: [xs[0] - half, ys[2]], bottom: [xs[1], ys.at(-1) + half], right: [xs.at(-1) + half, ys[3]] }
    return Object.entries(at).map(([name, [x, y]]) => {
      const id = pu.point.findIndex((p) => Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1)
      if (id === -1) throw new Error(`no point on the ${name} edge`)
      return { name, id, x: canvas.left + x, y: canvas.top + y, cell: 2 * half }
    })
  }

  // A given Edge X on the top and left sides, a solver's Line X on the first cell's edges and a solver's Edge X on the others.
  const putCrosses = async (page, places) => {
    await page.evaluate(([places, cross]) => {
      for (const { name, id } of places) (['top', 'left'].includes(name) ? pu.pu_q : pu.pu_a)[name.endsWith('Corner') ? 'line' : 'lineE'][id] = cross
      pu.redraw()
    }, [places, CROSS])
    await afterChange(page)
  }

  const clearCrosses = async (page) => {
    await page.evaluate(() => { for (const entries of [pu.pu_q, pu.pu_a]) Object.assign(entries, { line: {}, lineE: {} }); pu.redraw() })
    await afterChange(page)
  }

  const crossCount = (page) => page.evaluate((cross) => [pu.pu_q, pu.pu_a].flatMap((entries) => [entries.line, entries.lineE].flatMap(Object.values)).filter((v) => v === cross).length, CROSS)

  const showLayer = (page, isShown) => page.evaluate((isShown) => { document.querySelector('.ui-grid-coordinates').style.visibility = isShown ? '' : 'hidden' }, isShown)

  // The pixels of `clip` as shown, and as the bare canvas has them.
  async function shownAndBare (page, clip) {
    const shown = await screenshotPixels(page, clip)
    await showLayer(page, false)
    const bare = await screenshotPixels(page, clip)
    await showLayer(page, true)
    return { shown, bare }
  }

  // Penpa+ draws an X's arms 0.2 of a cell long, on the diagonals; the line and its square ends reach past that.
  const crossReach = (cell) => (0.2 * cell + Math.max(1, cell / 38)) * Math.SQRT1_2

  // Round a mark, `reach` px each way.
  const clipRound = ({ x, y }, reach) => ({ x: Math.round(x) - reach, y: Math.round(y) - reach, width: 2 * reach, height: 2 * reach })

  async function assertCrossesShow (page, places, message) {
    for (const { name, x, y, cell } of places) {
      const reach = Math.ceil(crossReach(cell)) + 1
      const clip = clipRound({ x, y }, reach)
      const { shown, bare } = await shownAndBare(page, clip)
      const inked = bare.flatMap((pixel, i) => (Math.min(...pixel) < 128 ? [i] : []))
      assert.ok(inked.length > 2 * reach, `${message}: the ${name} X is drawn (${inked.length} pixels)`)
      // Penpa+'s green; one missing from a black band is no lighter there than on the canvas.
      const greenness = ([r, g]) => g - r
      const lost = inked.filter((i) => shown[i].some((channel, c) => channel > bare[i][c] + 8) || (greenness(bare[i]) > 70 && greenness(shown[i]) < 35))
      assert.equal(lost.length, 0, `${message}: pixels of the ${name} X that do not show, of ${inked.length}`)
    }
  }

  // Whether a pixel of the bare canvas holds no ink: it has the lightest colour, which a dimmed board does not leave white.
  const paperOf = (bare) => {
    const paper = Math.max(...bare.map((pixel) => Math.min(...pixel)))
    return (pixel) => Math.min(...pixel) === paper
  }

  // Every pixel round each X that the X leaves blank is as `before` has it, and the numbers in it still read at AA. Returns how many labels the Xs reach.
  async function assertBandKept (page, places, before, reach) {
    const { ratio } = contrastHelpersInPage()
    const labels = await page.evaluate(labelsInPage)
    let reached = 0
    for (const [n, place] of places.entries()) {
      const clip = clipRound(place, reach)
      const { shown, bare } = await shownAndBare(page, clip)
      const isPaper = paperOf(bare)
      const isBlank = (i) => isPaper(bare[i])
      const changed = shown.flatMap((pixel, i) => (isBlank(i) && pixel.join() !== before[n][i].join() ? [i] : []))
      assert.equal(changed.length, 0, `pixels beside the ${place.name} X that it changes, of ${shown.length}`)
      const arm = crossReach(place.cell)
      for (const label of labels) {
        const depth = [Math.min(label.right, place.x + arm) - Math.max(label.left, place.x - arm), Math.min(label.bottom, place.y + arm) - Math.max(label.top, place.y - arm)]
        if (Math.min(...depth) < 3) continue
        reached++
        const inLabel = shown.filter((_, i) => {
          const [x, y] = [clip.x + i % clip.width + 0.5, clip.y + Math.floor(i / clip.width) + 0.5]
          return isBlank(i) && x > label.left && x < label.right && y > label.top && y < label.bottom
        })
        const [ground] = shown
        const best = Math.max(...inLabel.map((pixel) => ratio(ground, pixel)))
        assert.ok(best >= WCAG_AA_TEXT, `the ${label.axis} ${label.text} under the ${place.name} X has contrast ${best.toFixed(2)}`)
      }
    }
    return reached
  }

  const shotHash = async (page, clip) => createHash('sha256').update(await page.screenshot({ clip })).digest('hex')

  // The light theme's default grey is below AA by choice (#694), so light is judged in the page text's colour.
  for (const [theme, look] of [['light', 'page text\'s colour'], ['dark', 'default look']]) {
    for (const farLabels of [false, true]) {
      it(`shows a whole X on every side of the frame, moving nothing, changing no pixel of the band beside its arms, and keeps the number under it at WCAG AA (${theme} theme in the ${look}, labels on ${farLabels ? 'four' : 'two'} sides, #1230, #1261)`, async () => {
        const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
        await saveSetting(page, 'farLabels', farLabels)
        if (theme === 'dark') for (const name of ['coordinatesInk', 'coordinatesBold', 'coordinatesBand']) await saveSetting(page, name, undefined)
        // Near enough the frame for an X's arms to reach its number.
        await saveSetting(page, 'coordinatesLabelPercent', 60)
        await saveSetting(page, 'theme', theme)
        await page.reload()
        await waitForDesk(page)
        await showTheme(page, theme)
        const before = await placesOf(page)
        const places = await page.evaluate(crossPlacesInPage)
        const reach = Math.ceil(places[0].cell / 2) - 2
        const shots = []
        for (const place of places) shots.push(await screenshotPixels(page, clipRound(place, reach)))
        await putCrosses(page, places)
        assert.deepEqual(await placesOf(page), before, 'the labels and the canvas stay where they were')
        await assertCrossesShow(page, places, 'fitted')
        const reached = await assertBandKept(page, places, shots, reach)
        assert.ok(reached >= (farLabels ? 3 : 2), `the Xs reach the numbers: ${reached}`)
        await pressInView(page, 'Zoom out', 15)
        await afterChange(page)
        await assertCrossesShow(page, await page.evaluate(crossPlacesInPage), 'zoomed out')
        await context.close()
      })
    }
  }

  it('shows an X in its own colour, a custom one included, over a coloured band (#1261)', async () => {
    const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
    await saveSetting(page, 'coordinatesBand', '#ffe0b0')
    await showTheme(page, 'light')
    const places = await page.evaluate(crossPlacesInPage)
    const [top] = places.filter((p) => p.name === 'top')
    await putCrosses(page, [top])
    const colourCount = async (wanted) => (await screenshotPixels(page, clipRound(top, Math.ceil(crossReach(top.cell)) + 1))).filter((_, i, all) => i < all.length / 2 - all.length / 8)
      .filter((pixel) => pixel.every((v, c) => Math.abs(v - wanted[c]) < 12)).length
    assert.ok(await colourCount([32, 128, 32]) > 10, 'Penpa+\'s green')
    await page.evaluate((id) => { UserSettings.custom_colors_on = true; pu.pu_q_col.lineE[id] = '#c000c0'; pu.redraw() }, top.id)
    await afterChange(page)
    assert.ok(await colourCount([192, 0, 192]) > 10, 'the custom colour')
    await context.close()
  })

  // On the middles of a top, left, bottom and right edge: a digit, a disc, a long text and a digit, all black; on the bottom right corner a circled digit.
  const putMarks = async (page) => {
    const places = await page.evaluate(crossPlacesInPage)
    const at = Object.fromEntries(places.map((p) => [p.name, p]))
    const corner = await page.evaluate(() => {
      const canvas = pu.canvas.getBoundingClientRect()
      const cell = pu.point[pu.centerlist.at(-1)]
      const [x, y] = [cell.x + pu.size / 2, cell.y + pu.size / 2]
      return { name: 'corner', id: pu.point.findIndex((p) => Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1), x: canvas.left + x, y: canvas.top + y, cell: pu.size }
    })
    const marks = [
      { ...at.top, feature: 'number', value: ['8', 1, '1'] }, { ...at.left, feature: 'symbol', value: [2, 'circle_M', 2] },
      { ...at.bottom, feature: 'number', value: ['long', 1, '8'] }, { ...at.right, feature: 'number', value: ['5', 1, '1'] }, { ...corner, feature: 'number', value: ['3', 6, '1'] }
    ]
    for (const mark of marks) {
      mark.clip = clipRound(mark, Math.ceil(mark.cell / 2) - 1)
      mark.unmarked = (await shownAndBare(page, mark.clip)).bare
    }
    await page.evaluate((marks) => { for (const [id, feature, value] of marks) pu.pu_a[feature][id] = value; pu.redraw() }, marks.map(({ id, feature, value }) => [id, feature, value]))
    await afterChange(page)
    return marks
  }

  // Each pixel of the canvas a mark inks shows as it is, and so does paper beside it. `unmarked` is the canvas in `clip` before the mark.
  async function assertMarksShow (page, marks) {
    for (const { name, clip, unmarked } of marks) {
      const { shown, bare } = await shownAndBare(page, clip)
      const isPaper = paperOf(bare)
      const inked = bare.flatMap((pixel, i) => (Math.min(...pixel) < 128 && isPaper(unmarked[i]) ? [i] : []))
      assert.ok(inked.length > 100, `the mark on the ${name} is drawn`)
      const lost = inked.filter((i) => shown[i].some((channel, c) => Math.abs(channel - bare[i][c]) > 40))
      assert.equal(lost.length, 0, `pixels of the mark on the ${name} that do not show, of ${inked.length}`)
      const beside = new Set(inked.flatMap((i) => [...[i - 2, i + 2].filter((j) => Math.floor(j / clip.width) === Math.floor(i / clip.width)), i - 2 * clip.width, i + 2 * clip.width]).filter((i) => bare[i] && isPaper(bare[i])))
      const dim = [...beside].filter((i) => Math.min(...shown[i]) < 200)
      assert.equal(dim.length, 0, `pixels beside the mark on the ${name} that are not light, of ${beside.size}`)
    }
  }

  for (const theme of ['light', 'dark']) {
    for (const [farLabels, percent] of [[true, 60], [false, 20]]) {
      it(`shows a solver's digit and symbol on the frame whole, on white, moving and resizing nothing (${theme} theme, ${percent}%, #1261)`, async () => {
        const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
        await saveSetting(page, 'farLabels', farLabels)
        await saveSetting(page, 'coordinatesBand', '#203040')
        await setSize(page, percent)
        await showTheme(page, theme)
        const before = await placesOf(page)
        const marks = await putMarks(page)
        assert.deepEqual(await placesOf(page), before)
        await assertMarksShow(page, marks)
        await page.evaluate(() => window.boardView.fitBoard())
        assert.deepEqual(await placesOf(page), before, 'nor does a new fit')
        await context.close()
      })
    }
  }

  it('lands a press on the band outside an edge or a corner on that edge or corner (#1261)', async () => {
    const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
    const outward = { top: [0, -1], left: [-1, 0], bottom: [0, 1], right: [1, 0] }
    await useTool(page, { mode: 'lineE', submode: '4' })
    const sides = (await page.evaluate(crossPlacesInPage)).filter(({ name }) => outward[name])
    for (const { name, id, x, y, cell } of sides) {
      const [dx, dy] = outward[name]
      await page.mouse.click(x + dx * cell / 4, y + dy * cell / 4)
      await settleTo(() => page.evaluate(([id, cross]) => pu.pu_a.lineE[id] === cross, [id, CROSS]), true, `the X is on the ${name} edge`)
    }
    assert.equal(await crossCount(page), sides.length)
    // A line drawn from outside the frame's top left corner to outside the next corner runs between those two.
    await useTool(page, { mode: 'lineE', submode: '1' })
    const { ends, key } = await page.evaluate(() => {
      const canvas = pu.canvas.getBoundingClientRect()
      const first = pu.point[pu.centerlist[0]]
      const [left, right, y] = [first.x - pu.size / 2, first.x + pu.size / 2, first.y - pu.size / 2]
      const at = (x) => pu.point.findIndex((p) => p.type === 1 && Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1)
      const out = pu.size / 5
      return { ends: [[left - out, y - out], [right, y - out]].map(([x, y]) => ({ x: canvas.left + x, y: canvas.top + y })), key: `${at(left)},${at(right)}` }
    })
    await page.mouse.move(ends[0].x, ends[0].y)
    await page.mouse.down()
    await page.mouse.move(ends[1].x, ends[1].y, { steps: 8 })
    await page.mouse.up()
    await settleTo(() => page.evaluate(() => Object.keys(pu.pu_a.lineE).filter((k) => k.includes(','))), [key], 'the line runs from the corner')
    await context.close()
  })

  it('shows an X whole at the right and bottom of a zoomed board with labels on two sides, where no gutter lies (#1261)', async () => {
    const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
    await saveSetting(page, 'farLabels', false)
    await showTheme(page, 'dark')
    await zoomIn(page)
    // The top edge of the last column and the left edge of the last row.
    const places = () => page.evaluate(() => {
      const canvas = pu.canvas.getBoundingClientRect()
      const [first, last] = [pu.point[pu.centerlist[0]], pu.point[pu.centerlist.at(-1)]]
      const at = { top: [last.x, first.y - pu.size / 2], left: [first.x - pu.size / 2, last.y] }
      return Object.entries(at).map(([name, [x, y]]) => (
        { name, id: pu.point.findIndex((p) => Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1), x: canvas.left + x, y: canvas.top + y, cell: pu.size }))
    })
    await putCrosses(page, await places())
    const toEdge = async (name, axis) => {
      const view = await page.evaluate(bodyViewInPage)
      const place = (await places()).find((p) => p.name === name)
      const by = place[axis] + crossReach(place.cell) + 4 - (axis === 'x' ? view.right : view.bottom)
      await page.evaluate(([axis, by]) => { document.querySelector('section[aria-label="Board"] .ui-body')[axis === 'x' ? 'scrollLeft' : 'scrollTop'] += by }, [axis, by])
      await afterChange(page)
      const now = (await places()).find((p) => p.name === name)
      const end = axis === 'x' ? view.right : view.bottom
      assert.ok(now[axis] < end && now[axis] + await gutterPx(page) > end, `the ${name} X is nearer the card's edge than a gutter is deep`)
      await assertCrossesShow(page, [now], 'at the card\'s edge')
    }
    await toEdge('top', 'x')
    await page.evaluate(() => { document.querySelector('section[aria-label="Board"] .ui-body').scrollTo(0, 0) })
    await afterChange(page)
    await toEdge('left', 'y')
    await context.close()
  })

  it('keeps the marks on the frame shown while a range is picked, and leaves out a solution the page hides (#1261)', async () => {
    const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
    const places = await page.evaluate(crossPlacesInPage)
    const [top] = places.filter((p) => p.name === 'top')
    await page.evaluate(([id, cross]) => { pu.pu_a.lineE[id] = cross; pu.redraw() }, [top.id, CROSS])
    await afterChange(page)
    await startRange(page)
    // Two rows in, since the pick's shade lies over an X on its own cell.
    await page.mouse.move(top.x, top.y + top.cell * 2.5)
    await settleTo(() => page.locator('.ui-pick-shade').count(), 1, 'the pick follows the pointer')
    await assertCrossesShow(page, [top], 'while picking')
    await page.keyboard.press('Escape')
    const drawn = (qa, isShown) => page.evaluate(([qa, isShown]) => {
      const kept = [pu.mode.qa, UserSettings._show_solution]
      pu.mode.qa = qa
      UserSettings._show_solution = isShown
      try {
        return engine.drawFrameMarks(document.createElement('canvas'))
      } finally {
        [pu.mode.qa, UserSettings._show_solution] = kept
      }
    }, [qa, isShown])
    assert.deepEqual([await drawn('pu_a', false), await drawn('pu_q', true), await drawn('pu_q', false)], [true, true, false])
    await context.close()
  })

  it('leaves the labels in a blank outside-clue margin for the solver\'s digit there, which shows over them (#1261)', async () => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, outsideClues: [1, 2, 3, 4, 5, 6, 7, 8] })
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    await flipSettingsSwitch(page, SWITCH)
    await showTheme(page, 'dark')
    const before = await placesOf(page)
    const { id, ...at } = await page.evaluate(() => {
      const label = document.querySelector('.ui-grid-coordinate[data-axis="column"][data-side="start"]').getBoundingClientRect()
      const canvas = pu.canvas.getBoundingClientRect()
      const [x, y] = [(label.left + label.right) / 2 - canvas.left, (label.top + label.bottom) / 2 - canvas.top]
      const id = pu.point.findIndex((p) => p.type === 0 && Math.abs(p.x - x) <= pu.size / 2 && Math.abs(p.y - y) <= pu.size / 2)
      return { id, x: canvas.left + pu.point[id].x, y: canvas.top + pu.point[id].y, cell: pu.size }
    })
    const clip = clipRound(at, Math.ceil(at.cell / 2) - 1)
    const { bare: unmarked } = await shownAndBare(page, clip)
    await page.evaluate((id) => { pu.pu_a.number[id] = ['8', 1, '1']; pu.redraw() }, id)
    await afterChange(page)
    assert.deepEqual(await placesOf(page), before)
    await assertMarksShow(page, [{ name: 'margin', clip, unmarked }])
    await context.close()
  })

  it('shows an X in the highlighted column whole, redraws no label while the X stays, and leaves nothing on Undo and on a second press (#1230)', async () => {
    const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
    await saveSetting(page, 'coordinatesHighlight', '#ffd0d0')
    await showTheme(page, 'dark')
    const shot = async () => shotHash(page, await page.evaluate(() => { const r = document.querySelector('.ui-coordinates-on').getBoundingClientRect(); return { x: Math.ceil(r.left), y: Math.ceil(r.top), width: Math.floor(r.width) - 1, height: Math.floor(r.height) - 1 } }))
    await useTool(page, { mode: 'lineE', submode: '4' })
    const [top] = (await page.evaluate(crossPlacesInPage)).filter((p) => p.name === 'top')
    // Marks the column, as the X's own press does.
    await page.mouse.click(top.x, top.y)
    await afterChange(page)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await page.mouse.move(0, 0)
    await afterChange(page)
    const before = await shot()
    const press = async () => { await page.mouse.click(top.x, top.y); await page.mouse.move(0, 0); await afterChange(page) }
    await press()
    assert.equal(await crossCount(page), 1, 'the press puts an X')
    assert.ok(await page.locator('.ui-grid-coordinate-selected').count() > 0, 'its column is highlighted')
    await assertCrossesShow(page, [top], 'highlighted')
    await keepNodes(page)
    await page.evaluate(() => pu.redraw())
    await afterChange(page)
    const kept = await keptNodes(page)
    assert.deepEqual([kept.same, kept.added], [kept.labels, 0], 'a redraw with the same X keeps every label')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await page.mouse.move(0, 0)
    await afterChange(page)
    assert.equal(await crossCount(page), 0, 'Undo takes the X')
    assert.equal(await shot(), before, 'the strip is as it was before the X')
    await press()
    await press()
    assert.equal(await crossCount(page), 0, 'a second press erases the X')
    assert.equal(await shot(), before, 'the strip is closed again')
    await context.close()
  })

  it('shows an X whole over a number of two digits, whose ink its arms cross, in the light theme\'s default grey (#1230)', async () => {
    const { context, page } = await openBoard({ columns: 12, rows: 12, ring: 0 })
    await saveSetting(page, 'coordinatesInk', undefined)
    // A large one, whose 12 beside its row is wide enough for an arm to cross the foot of the 2.
    await saveSetting(page, 'coordinatesLabelPercent', 125)
    await page.reload()
    await waitForDesk(page)
    await showTheme(page, 'light')
    await pressInView(page, 'Zoom in', 30)
    // To the board's bottom, with its left edge at rest.
    await page.evaluate(() => { const body = document.querySelector('section[aria-label="Board"] .ui-body'); body.scrollTo(0, body.scrollHeight) })
    await afterChange(page)
    const cross = await page.evaluate(() => {
      const cell = pu.point[pu.centerlist.at(-12)]
      const at = { x: cell.x - pu.size / 2, y: cell.y }
      const canvas = pu.canvas.getBoundingClientRect()
      return { name: 'left', id: pu.point.findIndex((p) => Math.abs(p.x - at.x) < 1 && Math.abs(p.y - at.y) < 1), x: canvas.left + at.x, y: canvas.top + at.y, cell: pu.size }
    })
    await putCrosses(page, [cross])
    await assertCrossesShow(page, [cross], 'over 12')
    await context.close()
  })

  it('draws the gutter bands of a scrolled board as with no X, over a number\'s own place or a number hidden in a corner (#1230)', async () => {
    const { context, page } = await openBoard({ columns: 5, rows: 5, ring: 0 })
    // Not dark, whose black band would hide a number multiplied onto it.
    await showTheme(page, 'light')
    await zoomIn(page)
    const scrollBy = async (x, y) => {
      await page.evaluate(([x, y]) => { document.querySelector('section[aria-label="Board"] .ui-body').scrollBy(x, y) }, [x, y])
      await afterChange(page)
    }
    const firstColumn = async () => (await page.evaluate(labelsInPage)).find((l) => l.axis === 'column' && l.side === 'start' && l.text === '1')
    const assertBandAsWithNoX = async (edge) => {
      const band = (await page.evaluate(bandsInPage)).bands[edge]
      const view = await page.evaluate(bodyViewInPage)
      const [left, top, right, bottom] = [Math.max(view.left, band.left), Math.max(view.top, band.top), Math.min(view.right, band.right), Math.min(view.bottom, band.bottom)]
      const clip = { x: left, y: top, width: right - left, height: bottom - top }
      const crossed = await shotHash(page, clip)
      await clearCrosses(page)
      assert.equal(crossed, await shotHash(page, clip), `the ${edge} band looks as it does with no X`)
    }
    const { layer } = await page.evaluate(bandsInPage)
    const view = await page.evaluate(bodyViewInPage)
    const places = (await page.evaluate(crossPlacesInPage)).filter((p) => p.name.startsWith('top'))
    // Little enough that the number's place at the board's edge is still in view.
    await scrollBy(layer.left - view.left + 6, layer.top - view.top + 6)
    await putCrosses(page, places)
    assert.equal(await crossCount(page), 2, 'the Xs are on the board')
    await assertBandAsWithNoX('top')
    // The top edge at rest and column 1's number under the left band.
    await scrollBy((await firstColumn()).cx - await gutterPx(page) / 2 - view.left, -6)
    await putCrosses(page, places)
    assert.equal((await page.evaluate(isShownInPage))[0], false, 'the number of column 1 is hidden in the corner')
    await assertBandAsWithNoX('left')
    await context.close()
  })

  it('puts the labels where a given digit does for a given X beyond the frame, on the edge of an unframed ring (#1230)', async () => {
    const { context, page } = await openBoard({ columns: 7, rows: 7, ring: 1 })
    // The middle of the grid's top edge over its second column, a cell beyond the frame.
    const labelsWith = async (feature, value) => {
      await page.evaluate(([feature, value]) => {
        const cell = pu.point[pu.centerlist[0]]
        const id = pu.point.findIndex((p) => Math.abs(p.x - cell.x) < 1 && Math.abs(p.y - (cell.y - 1.5 * pu.size)) < 1)
        if (id === -1) throw new Error('no point on the grid\'s top edge')
        pu.pu_q.number = {}
        pu.pu_q.lineE = {}
        if (feature) pu.pu_q[feature][id] = value
        pu.redraw()
      }, [feature, value])
      await afterChange(page)
      assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), !feature, 'the ring is in view for a mark on it')
      return page.evaluate(() => document.querySelector('.ui-margin-cover') === null)
    }
    assert.deepEqual([await labelsWith(null), await labelsWith('lineE', CROSS), await labelsWith('number', ['5', 2, '1'])], [false, true, true], 'the labels keep off Penpa+\'s margin for either mark')
    await context.close()
  })

  it('reads at WCAG AA in both themes on an 11 x 11 grid framed round its inner 9 x 9, once #502 has cropped its empty ring', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await assertLabelsReadable(page)
    await context.close()
  })

  for (const [name, options, cropped] of [['cropped', { columns: 11, rows: 11, ring: 1 }, true], ['uncropped', { columns: 11, rows: 11, ring: 1, clue: true }, false]]) {
    it(`keeps the labels off the cells of the ${name} board, in the dark theme (#502)`, async () => {
      const { context, page } = await openBoard(options)
      await saveSetting(page, 'theme', 'dark')
      await page.reload()
      await waitForDesk(page)
      assert.equal(await page.evaluate(() => document.querySelector('.ui-dark') !== null), true, 'the page is dark')
      assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), cropped, `the ring is ${name}`)
      await assertLabelsOffTheCells(page, 'dark theme')
      await context.close()
    })
  }

  it('paints no part of the canvas in the gutter round a cropped board (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const { shown } = await page.evaluate(boardBoxesInPage)
    // In the gutter, where the cropped ring's canvas would reach.
    const hit = (x, y) => page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.id, [x, y])
    assert.notEqual(await hit(shown.left - 10, (shown.top + shown.bottom) / 2), 'canvas', 'left gutter')
    assert.notEqual(await hit((shown.left + shown.right) / 2, shown.top - 10), 'canvas', 'top gutter')
    await context.close()
  })

  it('numbers a cropped board 1 to 9 when "Number the inner grid only" is off (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await flipSettingsSwitch(page, 'Number the inner grid only')
    const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
    const { shown } = await page.evaluate(boardBoxesInPage)
    const oneToNine = Array.from({ length: 9 }, (_, i) => String(i + 1))
    assert.deepEqual(labels.filter((l) => l.axis === 'column').map((l) => l.text), oneToNine, 'column labels')
    assert.deepEqual(labels.filter((l) => l.axis === 'row').map((l) => l.text), oneToNine, 'row labels')
    for (const l of labels) assert.ok((l.cx > shown.left && l.cx < shown.right) || (l.cy > shown.top && l.cy < shown.bottom), `${l.axis} ${l.text} is over a column or row the board shows`)
    await context.close()
  })

  it('crops nothing when a given is in the ring, and keeps the labels off the cells on all four sides (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.equal(isCropped(boxes), false, `nothing is cropped: ${JSON.stringify(boxes)}`)
    await assertLabelsOffTheCells(page, 'uncropped board')
    const labels = await page.evaluate(labelsInPage)
    for (const side of ['start', 'end']) for (const axis of ['column', 'row']) assert.ok(labels.some((l) => l.axis === axis && l.side === side), `${axis} labels on the ${side} side`)
    await context.close()
  })

  // The review page's Long rules board: outside-clue margins Penpa+ adds, blank since the clues sit inside the frame.
  for (const theme of ['light', 'dark']) {
    it(`puts the labels against the grid frame on a board with a blank outside-clue margin, in the light theme's ink (${theme} theme, #939)`, async () => {
      const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, outsideClues: [1, 2, 3, 4, 5, 6, 7, 8] })
      const { context, page } = await openSolvePage(browser(), link, { served: true, look: 'new', storage: { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.marker]: '1' }, contextOptions: { viewport: { width: 1366, height: 768 } } })
      await saveSetting(page, 'theme', theme)
      await saveSetting(page, 'farLabels', true)
      await page.reload()
      await waitForDesk(page)
      assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'the margin is not cropped')
      const gaps = await gapsToFrame(page)
      const most = MAX_CLEARANCE_PER_LABEL * await labelFontPx(page)
      for (const side of ['top', 'left', 'bottom', 'right']) assert.ok(gaps[side] >= 0 && gaps[side] <= most, `${side} labels are ${gaps[side]} px from the frame`)
      const inks = await page.evaluate(() => [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((node) => getComputedStyle(node).color))])
      assert.deepEqual(inks, ['rgb(138, 138, 138)'])
      await context.close()
    })
  }

  // The Long rules board with the coordinates on, opened at 1366x768.
  const openLongRules = async (storage = {}) => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, outsideClues: [1, 2, 3, 4, 5, 6, 7, 8] })
    return openSolvePage(browser(), link, { served: true, look: 'new', storage: { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.marker]: '1', ...storage }, contextOptions: { viewport: { width: 1366, height: 768 } } })
  }
  const topGap = async (page) => (await gapsToFrame(page)).top

  it('keeps the labels of a blank margin at the board\'s edge when they number it: "Number the inner grid only" off, or a pick (#939)', async () => {
    const { context, page } = await openLongRules()
    assert.ok(await topGap(page) <= 8, 'against the frame first')
    await flipSettingsSwitch(page, 'Number the inner grid only')
    assert.ok(await topGap(page) > 30, `inner grid only off: the top labels are ${await topGap(page)} px from the frame`)
    await flipSettingsSwitch(page, 'Number the inner grid only')
    await settleTo(async () => await topGap(page) <= 8, true, 'back against the frame')
    await startPick(page)
    await pressOf(cellOf(10))(page, 3, 3)
    await settleTo(async () => await topGap(page) > 30, true, 'a pick: the labels are at the edge')
    await context.close()
  })

  it('never leaves a label straddling the board\'s edge, where the margin is narrower than the gutter (#939)', async () => {
    const { context, page } = await openLongRules()
    await saveSetting(page, 'coordinatesLabelPercent', 125)
    await page.reload()
    await waitForDesk(page)
    await openView(page)
    const zoomOut = page.getByRole('button', { name: 'Zoom out' })
    for (let i = 0; i < 12 && await zoomOut.isEnabled(); i++) await zoomOut.click()
    const { shown } = await page.evaluate(boardBoxesInPage)
    for (const l of await page.evaluate(labelsInPage)) {
      const inside = l.left >= shown.left && l.right <= shown.right && l.top >= shown.top && l.bottom <= shown.bottom
      const outside = l.left >= shown.right || l.right <= shown.left || l.top >= shown.bottom || l.bottom <= shown.top
      assert.ok(inside || outside, `${l.axis} ${l.text} straddles the edge: ${JSON.stringify([l, shown])}`)
    }
    await context.close()
  })

  it('keeps "Crop a blank border" off across a reload, and turning it on crops again (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await flipSettingsSwitch(page, CROP_SWITCH)
    await page.reload()
    await waitForDesk(page)
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'the ring is still shown after a reload')
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await isCropSwitchChecked(page), false, 'the switch is still off after a reload')
    await flipSwitch(page, CROP_SWITCH)
    await closeSettings(page)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), true, 'the ring is cropped again')
    await context.close()
  })

  it('uncrops a zoomed board at its size, and does not refit it, when "Crop a blank border" goes off (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await pressInView(page, 'Zoom in')
    const zoomed = await page.evaluate(boardBoxesInPage)
    assert.ok(isCropped(zoomed), 'the ring is cropped while zoomed')
    await flipSettingsSwitch(page, CROP_SWITCH)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), false, 'the ring is shown')
    assert.equal((await page.evaluate(boardBoxesInPage)).cellPx, zoomed.cellPx, 'the zoom is kept')
    await context.close()
  })

  // The labels stay at the edge of Penpa+'s own margin with the switch off, so the board gives up the room it has under them (#1261).
  it('shows the whole ring with "Crop a blank border" on or off when nothing can be cropped (#508)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'the ring is shown with the switch on')
    await flipSettingsSwitch(page, CROP_SWITCH)
    // The switch is read back, so the flip has been applied before the board is compared.
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await isCropSwitchChecked(page), false, 'the switch is off')
    await closeSettings(page)
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'and with it off')
    await context.close()
  })

  it('says the crop depth on getState().croppedCells, through an entry in the ring and the switch (#551)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const depth = () => page.evaluate(() => engine.getState().croppedCells)
    await settleTo(depth, 1, 'the blank ring of 1 cell is cropped')
    await page.evaluate((id) => { pu.pu_a.number[id] = ['5', 2, '1']; pu.redraw() }, RING_TOP_CELL)
    await settleTo(depth, 0, 'an entry in the ring ends the crop')
    await page.evaluate((id) => { delete pu.pu_a.number[id]; pu.redraw() }, RING_TOP_CELL)
    await settleTo(depth, 1, 'the crop is back once the entry is gone')
    await flipSettingsSwitch(page, CROP_SWITCH)
    await settleTo(depth, 0, 'the switch off crops nothing')
    await context.close()
  })

  // The depth is read in the same task as the call, before any change frame could crop the board (a zoomed board is never refitted).
  it('crops or grows the board back in the setCropWanted call itself (#551)', async (t) => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    t.after(() => context.close())
    await settleTo(() => page.evaluate(() => engine.getState().croppedCells), 1, 'the blank ring of 1 cell is cropped')
    const depthRightAfter = (wanted) => page.evaluate((on) => { engine.setCropWanted(on); return engine.getState().croppedCells }, wanted)
    assert.equal(await depthRightAfter(false), 0, 'cropping off grows the board back at once')
    assert.equal(await depthRightAfter(true), 1, 'cropping on crops it again at once')
  })

  it('crops the same depth from every side: a given in the second row of a 2-cell ring leaves one cell cropped (#502)', async () => {
    const { context, page } = await openBoard({ columns: 13, rows: 13, ring: 2, clue: [1, 2] })
    const boxes = await page.evaluate(boardBoxesInPage)
    assert.equal(isCropped(boxes), true, 'the ring is blank to depth 1 on every side, so a cell is cropped')
    for (const axis of ['width', 'height']) assert.equal(Math.round((size(boxes.canvas)[axis] - size(boxes.shown)[axis]) / 2 / boxes.cellPx), 1, `one cell comes off each ${axis === 'width' ? 'side' : 'end'} of the ${axis}`)
    await assertLabelsOffTheCells(page, 'one cell cropped')
    await context.close()
  })

  it('does not crop a ring that holds a solver\'s entry, and crops it again when the entry is gone (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the empty ring is cropped at first')
    await page.evaluate((id) => { pu.pu_a.number[id] = ['5', 2, '1']; pu.redraw() }, RING_TOP_CELL)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), false, 'the entry in the ring brings the board back')
    await assertLabelsOffTheCells(page, 'a solver entry in the ring')
    await page.evaluate((id) => { delete pu.pu_a.number[id]; pu.redraw() }, RING_TOP_CELL)
    await settleTo(async () => isCropped(await page.evaluate(boardBoxesInPage)), true, 'the ring is cropped again once the entry is gone')
    await context.close()
  })

  it('crops a ring whose grid lines are hidden, which is blank all the same (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, hideLines: true })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'hidden lines are not content')
    await context.close()
  })

  it('puts a digit into the framed cell that is clicked, after the crop (#502)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
    await page.evaluate(() => pu.mode_set('number'))
    const { cells } = await readCells(page)
    const cell = cells[`${FRAMED_CELL.row},${FRAMED_CELL.column}`]
    await page.mouse.click((cell.left + cell.right) / 2, (cell.top + cell.bottom) / 2)
    await page.keyboard.press('7')
    const entered = await settle(() => page.evaluate(() => Object.entries(pu.pu_a.number).map(([id, v]) => [Number(id), v[0]])), [[FRAMED_CELL.row * NX0 + FRAMED_CELL.column, '7']])
    assert.deepEqual(entered, [[FRAMED_CELL.row * NX0 + FRAMED_CELL.column, '7']], 'the digit is in the cell that was clicked')
    await context.close()
  })

  // A cropped ring cell's inner half still shows: a click there reaches the canvas, and its nearest point is the hidden cell.
  // Spots are in cells from the canvas's left and top edge; a negative number counts from its right or bottom.
  async function canvasSpot (page, [across, down]) {
    const cell = await cellSize(page)
    const canvas = await page.evaluateHandle(boardCanvasInPage)
    try {
      return await canvas.evaluate((node, [x, y]) => {
        const r = node.getBoundingClientRect()
        return { x: r.left + (x < 0 ? r.width + x : x), y: r.top + (y < 0 ? r.height + y : y) }
      }, [across * cell, down * cell])
    } finally { await canvas.dispose() }
  }
  // Point-grid indexes (`row * NX0 + column`): a cell's centre lies `index - 1` cells from the canvas's edge, as the ring cell's lies one.
  const centreOf = ({ row, column }) => [column - 1, row - 1]
  const SIDES = {
    left: { framed: { row: 4, column: 3 }, margin: [1.25, 3] },
    top: { framed: { row: 3, column: 4 }, margin: [3, 1.25] },
    right: { framed: { row: 4, column: 11 }, margin: [-1.25, 3] },
    bottom: { framed: { row: 11, column: 4 }, margin: [3, -1.25] }
  }
  const entered = (page) => page.evaluate(() => Object.fromEntries(['surface', 'number', 'line'].map((kind) => [kind, Object.keys(pu.pu_a[kind])])))
  const NOTHING = { surface: [], number: [], line: [] }

  for (const [name, tool, key] of [['Surface', { mode: 'surface' }, null], ['Number', { mode: 'number', submode: '1' }, '5']]) {
    it(`ignores a ${name} click on a cropped ring cell on every side: nothing is entered and the board keeps its size (#507)`, async () => {
      const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
      assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
      await setTool(page, tool)
      const before = await page.evaluate(boardBoxesInPage)
      for (const [side, { margin }] of Object.entries(SIDES)) {
        const spot = await canvasSpot(page, margin)
        await page.mouse.click(spot.x, spot.y)
        if (key) await page.keyboard.press(key)
        await afterChange(page)
        assert.deepEqual(await entered(page), NOTHING, `nothing is entered by a click on the ${side} side`)
      }
      assert.deepEqual(await page.evaluate(boardBoxesInPage), before, 'the board keeps its size')
      await context.close()
    })
  }

  it('draws no Line segment when a drag from the grid ends in a cropped ring cell, on every side (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await setTool(page, { mode: 'line', submode: '1' })
    const drag = async (from, to) => {
      const start = await canvasSpot(page, from)
      const end = await canvasSpot(page, to)
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(end.x, end.y, { steps: 6 })
      await page.mouse.up()
    }
    for (const [side, { framed, margin }] of Object.entries(SIDES)) {
      await drag(centreOf(framed), margin)
      assert.deepEqual(await entered(page), NOTHING, `no segment is drawn into the ${side} side`)
    }
    await drag(centreOf({ row: 6, column: 6 }), centreOf({ row: 6, column: 7 }))
    assert.equal((await entered(page)).line.length, 1, 'the same drag inside the grid draws')
    await page.getByRole('button', { name: 'Undo' }).click()
    await settleTo(() => entered(page), NOTHING)
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the board is still cropped')
    await context.close()
  })

  it('reads a ring cell and its corner on the cropped side as cropped, and the frame line and the framed cell as not (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    const ids = await page.evaluate((nx0) => {
      const ring = 4 * nx0 + 2
      const framed = 4 * nx0 + 3
      return {
        ring: engine.isPointCropped(ring),
        ringCorner: engine.isPointCropped(pu.point[ring].surround[0]),
        framed: engine.isPointCropped(framed),
        frameLine: engine.isPointCropped(pu.point[framed].surround[0])
      }
    }, NX0)
    assert.deepEqual(ids, { ring: true, ringCorner: true, framed: false, frameLine: false })
    await context.close()
  })

  it('still enters a Surface click on the framed cell next to the margin, on every side (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    await setTool(page, { mode: 'surface' })
    for (const [side, { framed }] of Object.entries(SIDES)) {
      const spot = await canvasSpot(page, centreOf(framed))
      await page.mouse.click(spot.x, spot.y)
      const id = String(framed.row * NX0 + framed.column)
      await settleTo(() => page.evaluate((want) => Object.keys(pu.pu_a.surface).includes(want), id), true, `the framed cell on the ${side} side is shaded`)
    }
    await context.close()
  })

  it('still enters a click on a ring cell when the ring holds a given and nothing is cropped (#507)', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1, clue: true })
    assert.equal(isCropped(await page.evaluate(boardBoxesInPage)), false, 'nothing is cropped')
    await setTool(page, { mode: 'surface' })
    const spot = await canvasSpot(page, centreOf({ row: 4, column: 2 }))
    await page.mouse.click(spot.x, spot.y)
    await settleTo(() => page.evaluate(() => Object.keys(pu.pu_a.surface)), [String(4 * NX0 + 2)], 'the ring cell is shaded')
    await context.close()
  })

  it('keeps the labels at the card\'s edges when the cropped board is zoomed past its card and scrolled', async () => {
    const { context, page } = await openBoard({ columns: 11, rows: 11, ring: 1 })
    assert.ok(isCropped(await page.evaluate(boardBoxesInPage)), 'the ring is cropped')
    await zoomIn(page)
    await scrollThird(page)
    const view = await page.evaluate(bodyViewInPage)
    const labels = await page.evaluate(labelsInPage)
    const gutter = await gutterPx(page)
    const column = labels.find((l) => l.axis === 'column' && l.side === 'start' && l.cx > view.left + gutter && l.cx < view.right)
    const row = labels.find((l) => l.axis === 'row' && l.side === 'start' && l.cy > view.top + gutter && l.cy < view.bottom)
    assert.ok(column && row, 'a column label and a row label are in view')
    assert.ok(column.top >= view.top - SLACK_PX && column.top <= view.top + gutter + SLACK_PX, `column ${column.text} sits at the card's top edge: ${column.top} vs ${view.top}`)
    assert.ok(row.left >= view.left - SLACK_PX && row.left <= view.left + gutter + SLACK_PX, `row ${row.text} sits at the card's left edge: ${row.left} vs ${view.left}`)
    const farColumn = labels.find((l) => l.axis === 'column' && l.side === 'end' && l.cx > view.left + gutter && l.cx < view.right)
    const farRow = labels.find((l) => l.axis === 'row' && l.side === 'end' && l.cy > view.top + gutter && l.cy < view.bottom)
    assert.ok(farColumn && farRow, 'a far column label and a far row label are in view')
    assert.ok(farColumn.bottom <= view.bottom + SLACK_PX && farColumn.bottom >= view.bottom - gutter - SLACK_PX, `column ${farColumn.text} sits at the card's bottom edge: ${farColumn.bottom} vs ${view.bottom}`)
    assert.ok(farRow.right <= view.right + SLACK_PX && farRow.right >= view.right - gutter - SLACK_PX, `row ${farRow.text} sits at the card's right edge: ${farRow.right} vs ${view.right}`)
    await context.close()
  })
})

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
})
