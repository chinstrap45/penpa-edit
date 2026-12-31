import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openSolvePage, useBrowser, flipSettingsSwitch, openSettings, closeSettings, showSection, waitForDesk, useTool, COORDINATE_KEYS, savedSetting, pressInView, afterChange } from './page.mjs'
import { settleTo } from './settle.mjs'
import { SWITCH, boardLinkOf, showTheme, readLook, gutterPx, expectedGutter, screenshotPixels } from './board-coordinates.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)
const open = async (storage) => openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true, look: 'new', storage })

const KEYS = COORDINATE_KEYS

const openBoard = async (columns, options = {}) => {
  const opened = await openSolvePage(browser(), await boardLinkOf(browser(), { columns, rows: columns, ...options }), { served: true, look: 'new' })
  await flipSettingsSwitch(opened.page, SWITCH)
  return opened
}

const labelAt = async (page, percent) => Math.min(64, await page.evaluate(() => engine.getGridArea().cellWidth) * percent / 200)

// Firefox rounds a computed font size (46.8px reads 46.8125px); one step of the size slider changes it by far more.
const ROUNDING_PX = 0.05

async function assertRatio (page, percent, message) {
  await settleTo(async () => Math.abs((await readLook(page)).fontSize - await labelAt(page, percent)) < ROUNDING_PX, true, `${message}: the label's size`)
  assert.equal(await gutterPx(page), await expectedGutter(page), `${message}: the gutter`)
}

describe('the board coordinates\' look', () => {
  it('is quiet on a fresh browser: top and left, 60%, #8a8a8a, not bold, no band in light', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    const look = await readLook(page)
    assert.deepEqual(look.sides, ['start'])
    assert.ok(Math.abs(look.fontSize - await labelAt(page, 60)) < ROUNDING_PX, `60%: ${look.fontSize}`)
    assert.equal(look.color, 'rgb(138, 138, 138)')
    assert.equal(look.weight, '400')
    assert.equal(look.ground, look.card, 'the gutter is the board card\'s own background, so no band shows')
    await showTheme(page, 'dark')
    assert.equal((await readLook(page)).color, 'rgb(243, 244, 246)', 'dark keeps today\'s ink')
    await context.close()
  })

  for (const [name, options] of [['square', { columns: 9, rows: 9 }], ['hexagonal', { columns: 6, rows: 6, gridtype: 'hex' }]]) {
    it(`draws the band in the dark theme as the card's ground at every brightness, on a ${name} grid`, async () => {
      const { context, page } = await openSolvePage(browser(), await boardLinkOf(browser(), options), { served: true, look: 'new' })
      await flipSettingsSwitch(page, SWITCH)
      await showTheme(page, 'dark')
      // The band's corner, and the card body's padding beside the board.
      const places = () => page.evaluate(() => {
        const body = document.querySelector('.ui-card-board .ui-body').getBoundingClientRect()
        const box = document.querySelector('.ui-card-board .ui-body > .ui-coordinates-on').getBoundingClientRect()
        return [{ x: Math.round(box.left) + 3, y: Math.round(box.top) + 3 }, { x: Math.round(body.left) + 3, y: Math.round(body.top) + 3 }]
      })
      for (const percent of [76, 92, 100]) {
        await page.evaluate((p) => window.boardView.setBrightness(p), percent)
        const [band, card] = await Promise.all((await places()).map((at) => screenshotPixels(page, { ...at, width: 1, height: 1 })))
        // The raised colour and the filter each round, so a channel may be one level out.
        assert.equal(band[0].every((channel, i) => Math.abs(channel - card[0][i]) <= 1), true, `at ${percent}%: band ${band[0]}, card ${card[0]}`)
      }
      await context.close()
    })
  }

  it('keeps an earlier "Labels on all four sides" off after the migration', async () => {
    const { context, page } = await open({ [KEYS.coordinates]: '1', [KEYS.sidesV1]: 'off' })
    assert.deepEqual((await readLook(page)).sides, ['start'])
    await context.close()
  })

  it('saves no look for a browser with the coordinates off', async () => {
    const { context, page } = await open()
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), null)
    assert.equal(await savedSetting(page, 'coordinatesInk'), null)
    assert.equal(await savedSetting(page, 'farLabels'), null)
    await context.close()
  })

  for (const columns of [4, 9, 12, 20]) {
    it(`sizes the label as a percent of half a cell, at most 64px, with the gutter to match, clipping none, on a ${columns}x${columns}`, async () => {
      const { context, page } = await openBoard(columns)
      for (const percent of [20, 60, 120, 140]) {
        await page.evaluate((p) => window.boardView.setLook('size', p), percent)
        await assertRatio(page, percent, `${percent}%`)
      }
      const clipped = await page.evaluate(() => {
        const box = document.querySelector('.ui-card-board .ui-body > .ui-coordinates-on').getBoundingClientRect()
        return [...document.querySelectorAll('.ui-grid-coordinate')].filter((l) => {
          const r = l.getBoundingClientRect()
          return r.left < box.left - 1 || r.top < box.top - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1
        }).length
      })
      assert.equal(clipped, 0)
      await context.close()
    })
  }

  it('keeps the ratio through a zoom, Fit, a window resize and a new puzzle, and the fit settles on one size', async () => {
    const { context, page } = await openBoard(9)
    await page.evaluate(() => window.boardView.setLook('size', 140))
    const cell = () => page.evaluate(() => engine.getGridArea().cellWidth)
    const fitted = await cell()
    await pressInView(page, 'Zoom out')
    await assertRatio(page, 140, 'zoomed out')
    await pressInView(page, 'Fit')
    await assertRatio(page, 140, 'fitted again')
    assert.equal(await cell(), fitted, 'Fit gives the same size from a zoomed board')
    await page.evaluate(() => window.boardView.fitBoard())
    assert.equal(await cell(), fitted, 'a second fit changes nothing')
    await page.setViewportSize({ width: 1100, height: 700 })
    await settleTo(async () => (await cell()) < fitted, true, 'the board refits smaller')
    await assertRatio(page, 140, 'resized')
    await page.evaluate(() => { create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 }); window.boardView.fitBoard() })
    await afterChange(page)
    await assertRatio(page, 140, 'a new puzzle')
    await context.close()
  })

  it('reads a saved percent the slider could not have saved as 60%', async () => {
    for (const percent of [5000, 63]) {
      const { context, page } = await open({ 'chinstrap-settings': JSON.stringify({ version: 1, settings: { coordinates: true, coordinatesLabelPercent: percent } }) })
      await assertRatio(page, 60, `a saved ${percent}`)
      await context.close()
    }
  })

  it('takes the drawn cell on a grid that is not square', async () => {
    const { context, page } = await openBoard(6, { gridtype: 'hex' })
    for (const percent of [60, 120]) {
      await page.evaluate((p) => window.boardView.setLook('size', p), percent)
      await assertRatio(page, percent, `hex at ${percent}%`)
    }
    await context.close()
  })

  it('takes no part of the page\'s text scale', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true, look: 'new', contextOptions: { viewport: { width: 3840, height: 2160 } } })
    await flipSettingsSwitch(page, SWITCH)
    await assertRatio(page, 60, 'at text scale 2.25')
    await context.close()
  })

  // A browser that already had its look migrated and then chose a size in the older percent, which was of a 19px label.
  const percentSaved = (percent) => ({ [KEYS.coordinates]: '1', [KEYS.marker]: '1', [KEYS.sizePercentV1]: String(percent) })

  for (const [percent, now] of [[60, 60], [100, 100], [20, 40], [120, 120]]) {
    it(`converts an older saved ${percent}% to ${now}% of half a cell`, async () => {
      const { context, page } = await open(percentSaved(percent))
      assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), now)
      await context.close()
    })
  }

  it('converts no percent the old control could not have saved', async () => {
    for (const percent of [0, 63, 1000]) {
      const { context, page } = await open(percentSaved(percent))
      assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), null, `${percent}%`)
      await context.close()
    }
  })

  it('does not read the older percent again after the conversion, even once the size is back at its default', async () => {
    const { context, page } = await open(percentSaved(100))
    await page.evaluate(() => window.boardView.resetLook('size'))
    await page.reload()
    await waitForDesk(page)
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), null)
    await context.close()
  })

  describe('the label colour has three states, in both themes', () => {
    it('reads the quiet default, a chosen colour and the page text colour', async () => {
      const { context, page } = await open()
      await flipSettingsSwitch(page, SWITCH)
      const set = (value) => page.evaluate((v) => (v === null ? window.boardView.resetLook('ink') : window.boardView.setLook('ink', v)), value)
      const inks = async () => {
        const found = []
        for (const theme of ['light', 'dark']) {
          await showTheme(page, theme)
          found.push((await readLook(page)).color)
        }
        return found
      }
      assert.deepEqual(await inks(), ['rgb(138, 138, 138)', 'rgb(243, 244, 246)'], 'default')
      await set('#ff0000')
      assert.deepEqual(await inks(), ['rgb(255, 0, 0)', 'rgb(255, 0, 0)'], 'a chosen colour')
      assert.equal(await savedSetting(page, 'coordinatesInk'), '#ff0000')
      await set('page-text')
      assert.deepEqual(await inks(), ['rgb(17, 24, 39)', 'rgb(243, 244, 246)'], 'the page text colour')
      await set(null)
      assert.deepEqual(await inks(), ['rgb(138, 138, 138)', 'rgb(243, 244, 246)'], 'default again')
      assert.equal(await savedSetting(page, 'coordinatesInk'), null)
      await context.close()
    })
  })

  it('bolds the labels in both themes and saves nothing when it is off', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setWanted('coordinatesBold', true))
    for (const theme of ['light', 'dark']) {
      await showTheme(page, theme)
      assert.equal((await readLook(page)).weight, '700', theme)
    }
    await page.evaluate(() => window.boardView.setWanted('coordinatesBold', false))
    assert.equal(await savedSetting(page, 'coordinatesBold'), null)
    assert.equal((await readLook(page)).weight, '400')
    await context.close()
  })

  it('colours the band in the light theme only', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setLook('band', '#ff0000'))
    assert.equal((await readLook(page)).ground, 'rgb(255, 0, 0)')
    await showTheme(page, 'dark')
    assert.notEqual((await readLook(page)).ground, 'rgb(255, 0, 0)', 'dark keeps its own gutter')
    await context.close()
  })

  it('fills the selection band with the highlight colour in both themes', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setLook('highlight', '#00ff00'))
    await useTool(page, { mode: 'sudoku', submode: '1' })
    const point = await page.evaluate(() => {
      const at = (axis) => document.querySelector(`.ui-grid-coordinate[data-axis="${axis}"][data-side="start"]`).getBoundingClientRect()
      return { x: (at('column').left + at('column').right) / 2, y: (at('row').top + at('row').bottom) / 2 }
    })
    await page.mouse.click(point.x, point.y)
    await settleTo(() => page.evaluate(() => document.querySelectorAll('.ui-grid-coordinate-selected').length), 2, 'a band is shown', { patient: true })
    for (const theme of ['light', 'dark']) {
      await showTheme(page, theme)
      const fill = await page.evaluate(() => getComputedStyle(document.querySelector('.ui-grid-coordinate-selected'), '::before').backgroundColor)
      assert.equal(fill, 'rgb(0, 255, 0)', theme)
    }
    await context.close()
  })

  describe('Settings', () => {
    const visibleFields = (page) => page.evaluate(() => [...document.querySelectorAll('wa-dialog[open] .ui-colour-field')].filter((n) => n.getClientRects().length > 0).length)

    it('hides the fields while the coordinates are off and shows them while they are on', async () => {
      const { context, page } = await open()
      await openSettings(page)
      await showSection(page, 'Page')
      assert.equal(await visibleFields(page), 0)
      await closeSettings(page)
      await flipSettingsSwitch(page, SWITCH)
      await openSettings(page)
      await showSection(page, 'Page')
      assert.equal(await visibleFields(page), 4)
      const bold = page.locator('wa-dialog[open] wa-switch', { hasText: 'Bold coordinates' })
      assert.equal(await bold.isVisible(), true)
      await context.close()
    })

    it('has a slider from 20 to 140% in steps of 5, shows 60% on a fresh browser and follows the keyboard', async () => {
      const { context, page } = await open()
      await flipSettingsSwitch(page, SWITCH)
      await openSettings(page)
      await showSection(page, 'Page')
      const size = page.getByRole('slider', { name: 'Coordinate font size' })
      assert.deepEqual(await size.evaluate((node) => [node.value, node.min, node.max, node.step]), ['60', '20', '140', '5'])
      assert.match(await size.getAttribute('title'), /100% is half a cell/)
      await size.press('ArrowRight')
      assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), 65)
      assert.equal(await size.getAttribute('aria-valuetext'), '65%')
      await context.close()
    })

    it('says which colour state is in force', async () => {
      const { context, page } = await open({ [KEYS.coordinates]: '1' })
      await openSettings(page)
      await showSection(page, 'Page')
      const field = page.locator('wa-dialog[open] .ui-colour-field', { hasText: 'Coordinate colour' })
      assert.equal(await field.locator('.ui-colour-state').textContent(), 'page text colour')
      await field.getByRole('button', { name: 'Default' }).click()
      assert.equal(await field.locator('.ui-colour-state').textContent(), 'default')
      await context.close()
    })
  })
})

describe('the board coordinates\' look (#694)', () => {
  const OLD_GUTTER = 'rgb(228, 225, 216)'
  const FIELDS = ['Coordinate colour', 'Coordinate background colour (light theme)', 'Highlight colour']
  const open = async (storage) => openSolvePage(browser(), await boardLink({ columns: 9, rows: 9 }), { served: true, look: 'new', storage })

  it('migrates a browser that had the coordinates on to today\'s look, once', async () => {
    const { context, page } = await open({ [KEYS.coordinates]: '1' })
    const look = await readLook(page)
    assert.deepEqual(look.sides, ['end', 'start'])
    const cell = await page.evaluate(() => engine.getGridArea().cellWidth)
    assert.ok(Math.abs(look.fontSize - 0.5 * cell) < 0.01, `the old 19px is 100%: ${look.fontSize}`)
    assert.equal(look.color, 'rgb(17, 24, 39)')
    assert.equal(look.weight, '700')
    assert.equal(look.ground, OLD_GUTTER)
    assert.equal(look.gutter, Math.round(look.fontSize * 30 / 19))
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEYS.coordinates), null, 'the old key is gone')
    await showTheme(page, 'dark')
    assert.equal((await readLook(page)).color, 'rgb(243, 244, 246)', 'today\'s ink in dark')
    await page.evaluate(() => window.boardView.setLook('size', 75))
    await page.reload()
    await waitForDesk(page)
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), 75, 'a change sticks and the step does not run again')
    await context.close()
  })

  it('applies a field as it changes, and each Default button puts its field back and leaves its setting out', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await openSettings(page)
    await showSection(page, 'Page')
    const size = page.getByRole('slider', { name: 'Coordinate font size' })
    const before = (await readLook(page)).fontSize
    await size.fill('125')
    await settleTo(async () => (await readLook(page)).fontSize > before, true, 'the size applies')
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), 125)
    await size.locator('xpath=..').getByRole('button', { name: 'Default' }).click()
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), null, 'Default leaves the setting out')
    assert.equal(await size.inputValue(), '60')
    const keys = ['coordinatesInk', 'coordinatesBand', 'coordinatesHighlight']
    for (const [i, label] of FIELDS.entries()) {
      const picker = page.locator(`wa-dialog[open] input[aria-label="${label}"]`)
      await picker.fill('#123456')
      assert.equal(await savedSetting(page, keys[i]), '#123456', label)
      await picker.locator('xpath=..').getByRole('button', { name: 'Default' }).click()
      assert.equal(await savedSetting(page, keys[i]), null, `${label}: Default leaves the setting out`)
    }
    assert.equal((await readLook(page)).color, 'rgb(138, 138, 138)')
    await context.close()
  })
})
