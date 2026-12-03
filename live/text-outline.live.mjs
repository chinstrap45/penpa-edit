// The outline is read as white pixels around a black digit on a black cell, where nothing else on the board is white.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { GIVEN_CELL, makeNumberSolveLink, openNumberBoard, openPenpa, openSolvePage, setTool, shadeInPage, useBrowser, waitForDesk, flipSettingsSwitch } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

// Penpa+'s surface style 4 is black (`engine.SURFACE_COLOURS`, which index.html does not have).
const BLACK_SURFACE = 4
// How much of the cell, from its centre, the pixel count covers, in cell widths: clear of the grid lines.
const CELL_REACH = 0.4
const NEAR_WHITE = 200
// The outline's width per px of font: on a full-size digit, and on smaller text.
const FULL_SIZE_OUTLINE = 0.06
const SMALL_TEXT_OUTLINE = 0.1
// The share of the cell a font must reach to count as full size.
const FULL_SIZE_FONT_PER_CELL = 0.55
// Three cells of the number board with nothing in them.
const FULL_CELL = 5
const CORNER_CELL = 6
const CENTRE_CELL = 9
// The Sudoku tool's sub-modes for a full-size digit, a corner mark and a centre mark.
const MARKS = [
  { name: 'full', tool: { mode: 'sudoku', submode: '1' }, index: FULL_CELL, digit: '5' },
  { name: 'corner', tool: { mode: 'sudoku', submode: '2' }, index: CORNER_CELL, digit: '6' },
  { name: 'centre', tool: { mode: 'sudoku', submode: '3' }, index: CENTRE_CELL, digit: '7' }
]

function whitePixelsInPage ({ index, cellReach, nearWhite }) {
  const { x, y } = pu.point[pu.centerlist[index]]
  const reach = pu.size * pu.resol * cellReach
  const left = Math.round(x * pu.resol - reach)
  const top = Math.round(y * pu.resol - reach)
  const side = Math.round(reach * 2)
  const { data } = pu.ctx.getImageData(left, top, side, side)
  let white = 0
  for (let i = 0; i < data.length; i += 4) if (data[i] > nearWhite && data[i + 1] > nearWhite && data[i + 2] > nearWhite) white++
  return white
}

const whitePixels = (page) => page.evaluate(whitePixelsInPage, { index: GIVEN_CELL, cellReach: CELL_REACH, nearWhite: NEAR_WHITE })

async function shadeGiven (page) {
  await page.evaluate(shadeInPage, { index: GIVEN_CELL, style: BLACK_SURFACE })
}

// Runs in the page: types `digit` into the cell with the tool in use.
function markCellInPage ({ index, digit }) {
  pu.cursol = pu.centerlist[index]
  pu.selection = [pu.cursol]
  pu.key_number(digit)
  pu.redraw()
}

// Runs in the page: redraws the board and gives each text of `digits` the width it was stroked at, per px of its font.
function outlinePerFontInPage (digits) {
  const stroke = pu.ctx.strokeText
  const seen = {}
  pu.ctx.strokeText = function (text, ...at) {
    if (digits.includes(text)) seen[text] = Math.round(this.lineWidth / parseFloat(this.font) * 1000) / 1000
    return stroke.call(this, text, ...at)
  }
  try {
    pu.redraw()
  } finally {
    delete pu.ctx.strokeText
  }
  return seen
}

const outlineSetting = (page) => page.evaluate(() => engine.getSettings().outline_text)

describe('the outline on board text of solve.html', () => {
  let link
  before(async () => { link = await makeNumberSolveLink(browser()) })

  it('is on by default and draws white around a digit on a shaded cell', async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    assert.equal(await outlineSetting(page), true)
    await shadeGiven(page)
    assert.notEqual(await whitePixels(page), 0, 'white pixels around the digit')
  })

  it('goes off and on from the Settings dialog at once, and stays as chosen after a reload', async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    await shadeGiven(page)
    await flipSettingsSwitch(page, 'Outline on text')
    assert.equal(await outlineSetting(page), false)
    assert.equal(await whitePixels(page), 0, 'no white pixels with the switch off, and no reload')

    await page.reload()
    await waitForDesk(page)
    assert.equal(await outlineSetting(page), false, 'off survives a reload')

    await flipSettingsSwitch(page, 'Outline on text')
    await shadeGiven(page)
    assert.notEqual(await whitePixels(page), 0, 'white pixels with the switch back on')
    await page.reload()
    await waitForDesk(page)
    assert.equal(await outlineSetting(page), true, 'on survives a reload')
  })

  it(`strokes a full-size digit at ${FULL_SIZE_OUTLINE} of its font, and a corner and a centre mark at ${SMALL_TEXT_OUTLINE}`, async (t) => {
    const { context, page } = await openNumberBoard(browser(), { served: true })
    t.after(() => context.close())
    for (const { tool, index, digit } of MARKS) {
      await setTool(page, tool)
      await page.evaluate(markCellInPage, { index, digit })
    }
    const [full, corner, centre] = MARKS.map((mark) => mark.digit)
    assert.deepEqual(await page.evaluate(outlinePerFontInPage, [full, corner, centre]),
      { [full]: FULL_SIZE_OUTLINE, [corner]: SMALL_TEXT_OUTLINE, [centre]: SMALL_TEXT_OUTLINE })
  })

  it('draws the Mode card\'s text sample with a full-size digit\'s outline', async (t) => {
    const { context, page } = await openNumberBoard(browser(), { served: true })
    t.after(() => context.close())
    const ratios = await page.evaluate(() => engine.listTools().find((tool) => tool.mode === 'number' && tool.submode === '1')
      .styles.filter((style) => style.sample && style.style !== 0)
      .map(({ sample }) => Math.round(sample.text.lineWidth / sample.fontSize * 1000) / 1000))
    assert.notEqual(ratios.length, 0, 'the Number tool has text samples (the premise)')
    assert.deepEqual(ratios, ratios.map(() => FULL_SIZE_OUTLINE))
  })

  it('strokes at a width that grows with the font size, rounds the joins, and gives both back after the text', async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    const strokes = await page.evaluate((fullShare) => {
      const ctx = document.createElement('canvas').getContext('2d')
      let seen = null
      ctx.strokeText = () => { seen = { width: ctx.lineWidth, join: ctx.lineJoin, stroke: ctx.strokeStyle } }
      const drawn = (size, style) => {
        set_font_style(ctx, size, style)
        ctx.lineWidth = 7
        ctx.lineJoin = 'bevel'
        const own = { width: 7, join: 'bevel' }
        seen = null
        ctx.text('1', 0, 0)
        return { seen, own, after: { width: ctx.lineWidth, join: ctx.lineJoin } }
      }
      const full = pu.size * fullShare
      return { small: drawn(full / 8, 1), large: drawn(full / 2, 1), hollow: drawn(full / 2, 0), under: drawn(full - 1, 1), at: drawn(full, 1), full }
    }, FULL_SIZE_FONT_PER_CELL)
    assert.ok(strokes.small.seen.width > 0, `a thin outline on small marks, got ${strokes.small.seen.width}`)
    assert.equal(strokes.large.seen.width, strokes.small.seen.width * 4, 'the width follows the font size')
    assert.ok(Math.abs(strokes.under.seen.width - (strokes.full - 1) * SMALL_TEXT_OUTLINE) < 1e-5, `under full size, got ${strokes.under.seen.width}`)
    assert.ok(Math.abs(strokes.at.seen.width - strokes.full * FULL_SIZE_OUTLINE) < 1e-5, `at full size, got ${strokes.at.seen.width}`)
    assert.equal(strokes.small.seen.join, 'round')
    assert.deepEqual(strokes.small.after, { width: 7, join: 'bevel' }, 'the context gets its own width and join back')
    assert.equal(strokes.hollow.seen.width, 7, 'a hollow text keeps Penpa+\'s own width')
    assert.equal(strokes.hollow.seen.join, 'bevel', 'and its own join')
    assert.equal(strokes.hollow.seen.stroke, '#000000', 'and its black stroke')
  })

  it('is kept in a cookie of its own, so index.html does not follow it and a cookie of index.html does not turn it off', async (t) => {
    const { context, page } = await openSolvePage(browser(), link, { served: true })
    t.after(() => context.close())
    // Any setting makes Penpa+ save every setting on its cookie list, the shared outline_text cookie among them.
    await page.evaluate(() => engine.setSetting('sudoku_normal_size', 2))
    const solvePage = page.url()
    await page.goto(new URL('/', solvePage).href)
    await page.waitForFunction(() => typeof pu !== 'undefined')
    assert.equal(await page.evaluate(() => UserSettings.outline_text), false, 'index.html draws as before')

    await page.evaluate(() => { document.cookie = 'outline_text=false; path=/' })
    await page.goto(solvePage)
    await waitForDesk(page)
    assert.equal(await outlineSetting(page), true, 'solve.html still starts with the outline on')
  })
})

describe('the outline on board text of index.html', () => {
  let opened
  before(async () => { opened = await openPenpa(browser(), await makeNumberSolveLink(browser()), { served: true }) })
  after(async () => { await opened?.context.close() })

  it('is off by default and draws no white around a digit on a shaded cell', async () => {
    const { page } = opened
    await settleTo(() => page.evaluate((index) => Boolean(pu.pu_q.number[pu.centerlist[index]]), GIVEN_CELL), true, 'the given digit is loaded (the premise)')
    assert.equal(await page.evaluate(() => UserSettings.outline_text), false)
    await shadeGiven(page)
    assert.equal(await whitePixels(page), 0)
  })
})
