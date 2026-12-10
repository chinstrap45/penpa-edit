// The dimmed board of the dark theme and its Settings choice, "Board brightness in the dark theme" (#629). What is drawn is read
// from screenshots: the dimming is a CSS filter, so no canvas pixel holds it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardCanvasInPage, BRIGHTNESS_KEY, closeSettings, DESK_SIZE, flipSettingsSwitch, openSettings, openSolvePage, showSection, useBrowser, waitForDesk, WCAG_AA_TEXT } from './page.mjs'
import { SLACK_PX, SWITCH, bodyViewInPage, boardLinkOf, drawnContrasts, screenshotPixels, shownLabels, showTheme, zoomIn, scrollThird } from './board-coordinates.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const FIELD = 'Board brightness in the dark theme'
const CHOICES = ['100%', '92%', '84%', '76%']
const WHITE = 255
// A screenshot's channel may round either way.
const CHANNEL_SLACK = 1

async function open (t, { colorScheme = 'light', theme } = {}) {
  const link = await boardLinkOf(browser(), { columns: 9, rows: 9 })
  const { context, page } = await openSolvePage(browser(), link, { served: true, contextOptions: { ...DESK_SIZE, colorScheme } })
  t.after(() => context.close())
  if (theme) await showTheme(page, theme)
  return page
}

const shownBandBoxesInPage = () => [...document.querySelectorAll('.ui-gutter-band:not([hidden])')].map((band) => band.getBoundingClientRect().toJSON())

// A point of the board's own white margin, outside the grid: 4px in from the canvas's top left corner.
async function marginPoint (page) {
  const box = await page.evaluate(() => {
    const { left, top } = document.querySelector('section[aria-label="Board"] .ui-body > *').getBoundingClientRect()
    return { left, top }
  })
  return { x: Math.ceil(box.left) + 4, y: Math.ceil(box.top) + 4 }
}

// The red channel drawn at `point`; every ground read here is grey.
const drawnAt = async (page, { x, y }) => (await screenshotPixels(page, { x, y, width: 1, height: 1 }))[0][0]

// Waits until the board's white is drawn at `percent` of white.
async function assertBoardAt (page, percent, message) {
  const point = await marginPoint(page)
  const want = Math.round(WHITE * percent / 100)
  await settleTo(async () => {
    const drawn = await drawnAt(page, point)
    return Math.abs(drawn - want) <= CHANNEL_SLACK ? want : drawn
  }, want, `${message ?? 'the board'}: white drawn at ${percent}%`)
}

async function brightnessField (page) {
  return (await showSection(page, 'Page')).getByRole('combobox', { name: FIELD })
}

async function choose (page, name) {
  await openSettings(page)
  await (await brightnessField(page)).click()
  await page.getByRole('option', { name, exact: true }).click()
  await closeSettings(page)
}

async function chosen (page) {
  await openSettings(page)
  const value = await (await brightnessField(page)).inputValue()
  await closeSettings(page)
  return value
}

async function canvasData (page) {
  const canvas = await page.evaluateHandle(boardCanvasInPage)
  try { return await canvas.evaluate((node) => node.toDataURL()) } finally { await canvas.dispose() }
}

describe('the board\'s brightness in the dark theme', () => {
  it('is 92% on a first visit, and full in the light theme', async (t) => {
    const page = await open(t)
    await assertBoardAt(page, 100, 'light')
    await showTheme(page, 'dark')
    await assertBoardAt(page, 92, 'dark')
    assert.equal(await chosen(page), '92%')
    await showTheme(page, 'light')
    await assertBoardAt(page, 100, 'light again')
  })

  it('follows a change of the system\'s theme', async (t) => {
    const page = await open(t)
    await assertBoardAt(page, 100)
    await page.emulateMedia({ colorScheme: 'dark' })
    await assertBoardAt(page, 92)
    await page.emulateMedia({ colorScheme: 'light' })
    await assertBoardAt(page, 100)
  })

  it('is chosen in Settings under Page, after Theme, and applies at once', async (t) => {
    const page = await open(t, { theme: 'dark' })
    await openSettings(page)
    const panel = await showSection(page, 'Page')
    assert.deepEqual((await panel.locator('wa-select').evaluateAll((all) => all.map((s) => s.label))).slice(0, 2), ['Theme', FIELD])
    assert.deepEqual(await panel.locator(`wa-select[label="${FIELD}"] wa-option`).allTextContents(), CHOICES)
    await closeSettings(page)
    for (const name of ['76%', '84%', '100%', '92%']) {
      await choose(page, name)
      await assertBoardAt(page, parseInt(name, 10))
    }
  })

  it('has no filter at 100%', async (t) => {
    const page = await open(t, { theme: 'dark' })
    const filter = () => page.evaluate(() => getComputedStyle(document.querySelector('section[aria-label="Board"] .ui-body > *')).filter)
    await settleTo(filter, 'brightness(0.92)')
    await choose(page, '100%')
    await settleTo(filter, 'none')
  })

  it('is kept through a theme switch, Reset layout, a reload and another puzzle', async (t) => {
    const page = await open(t, { theme: 'dark' })
    await choose(page, '76%')
    await showTheme(page, 'light')
    await assertBoardAt(page, 100, 'light')
    await showTheme(page, 'dark')
    await assertBoardAt(page, 76, 'after a theme switch')
    await openSettings(page)
    await (await showSection(page, 'Page')).getByRole('button', { name: 'Reset layout' }).click()
    await assertBoardAt(page, 76, 'after Reset layout')
    await page.reload()
    await waitForDesk(page)
    await assertBoardAt(page, 76, 'after a reload')
    const other = await boardLinkOf(browser(), { columns: 6, rows: 6 })
    await page.goto('about:blank')
    await page.goto(`https://penpa.test/solve.html${other}`)
    await waitForDesk(page)
    await assertBoardAt(page, 76, 'on another puzzle')
    assert.equal(await chosen(page), '76%')
  })

  for (const stored of ['50', '"76"', 'dim']) {
    it(`reads a stored ${stored} as 92%`, async (t) => {
      const page = await open(t, { theme: 'dark' })
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [BRIGHTNESS_KEY, stored])
      await page.reload()
      await waitForDesk(page)
      await assertBoardAt(page, 92)
      assert.equal(await chosen(page), '92%')
    })
  }

  it('changes no canvas pixel, and a click still lands', async (t) => {
    const page = await open(t, { theme: 'dark' })
    await choose(page, '100%')
    const full = await canvasData(page)
    await choose(page, '76%')
    await assertBoardAt(page, 76)
    assert.equal(await canvasData(page), full)
    await page.evaluate(() => engine.setTool({ mode: 'surface' }))
    const box = await page.locator('section[aria-label="Board"] .ui-body > *').boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await settleTo(() => page.evaluate(() => engine.getState().canUndo), true)
  })

  it('leaves the Paused cover undimmed', async (t) => {
    const page = await open(t, { theme: 'dark' })
    await page.evaluate(() => engine.pauseTimer())
    const cover = page.getByRole('region', { name: 'Paused' })
    await cover.waitFor()
    const box = await cover.boundingBox()
    const point = { x: Math.ceil(box.x) + 20, y: Math.ceil(box.y) + 40 }
    await choose(page, '100%')
    const full = await drawnAt(page, point)
    await choose(page, '76%')
    assert.equal(await drawnAt(page, point), full)
  })

  it('dims the coordinate gutter and its bands as one piece, and the labels stay at WCAG AA, at 76%', async (t) => {
    const page = await open(t, { theme: 'dark' })
    await flipSettingsSwitch(page, SWITCH)
    await choose(page, '76%')
    // A white ground for the gutter, so its dimming shows: the dark theme's own is black, which no brightness changes.
    await page.addStyleTag({ content: '.ui-dark .ui-card-board .ui-body > * { --ui-gutter-ground: #fff !important } .ui-grid-coordinate { color: #000 !important }' })
    const want = Math.round(WHITE * 0.76)
    const isDimmed = async (point) => Math.abs(await drawnAt(page, point) - want) <= CHANNEL_SLACK
    // The gutter itself, in its top left corner, while the board is at rest and no band lies over it.
    const corner = await page.locator('section[aria-label="Board"] .ui-body > *').boundingBox()
    assert.ok(await isDimmed({ x: Math.ceil(corner.x) + 2, y: Math.ceil(corner.y) + 2 }), 'the gutter is dimmed')
    await zoomIn(page)
    await scrollThird(page)
    // The boxes are read in one evaluate: a redraw replaces the bands, and a locator's evaluateAll queries and measures in two round
    // trips, so a band replaced between them measures 0,0.
    const view = await page.evaluate(bodyViewInPage)
    const isPlaced = (box) => box.left >= view.left - SLACK_PX && box.top >= view.top - SLACK_PX && box.right <= view.right + SLACK_PX && box.bottom <= view.bottom + SLACK_PX
    let bands
    await settleTo(async () => {
      bands = (await page.evaluate(shownBandBoxesInPage)).filter(isPlaced)
      return bands.length
    }, 4, 'every band is placed inside the card')
    const points = bands.map(({ left, top }) => ({ x: Math.ceil(left) + 2, y: Math.ceil(top) + 2 }))
    for (const point of points) assert.ok(await isDimmed(point), `a band at ${point.x},${point.y} is dimmed`)
    await page.locator('style').last().evaluate((node) => node.remove())
    const contrasts = await drawnContrasts(page, await shownLabels(page))
    assert.ok(contrasts.length > 0, 'labels are shown')
    for (const { label, ratio } of contrasts) assert.ok(ratio >= WCAG_AA_TEXT, `${label} has contrast ${ratio.toFixed(2)}`)
  })
})
