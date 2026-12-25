// The board coordinates' look (#694): the quiet defaults, the one-time migration of a browser that had them on, the five fields
// in Settings, and each field's Default button. `look: 'new'` opens a browser that never saw the old look.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openSolvePage, useBrowser, flipSettingsSwitch, openSettings, closeSettings, showSection, waitForDesk, useTool, COORDINATE_KEYS, savedSetting } from './page.mjs'
import { settleTo } from './settle.mjs'
import { SWITCH, boardLinkOf, showTheme, readLook } from './board-coordinates.mjs'

const browser = useBrowser()
const open = async (storage) => openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true, look: 'new', storage })

const KEYS = COORDINATE_KEYS

const BLACK = 'rgb(0, 0, 0)'

describe('the board coordinates\' look', () => {
  it('is quiet on a fresh browser: top and left, 11 px, #8a8a8a, not bold, no band in light', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    const look = await readLook(page)
    assert.deepEqual(look.sides, ['start'])
    assert.equal(look.fontSize, 11)
    assert.equal(look.color, 'rgb(138, 138, 138)')
    assert.equal(look.weight, '400')
    assert.equal(look.ground, look.card, 'the gutter is the board card\'s own background, so no band shows')
    await showTheme(page, 'dark')
    assert.equal((await readLook(page)).color, 'rgb(243, 244, 246)', 'dark keeps today\'s ink')
    await context.close()
  })

  it('keeps an earlier "Labels on all four sides" off after the migration', async () => {
    const { context, page } = await open({ [KEYS.coordinates]: '1', [KEYS.sidesV1]: 'off' })
    assert.deepEqual((await readLook(page)).sides, ['start'])
    await context.close()
  })

  it('saves no look for a browser with the coordinates off', async () => {
    const { context, page } = await open()
    assert.equal(await savedSetting(page, 'coordinatesSize'), null)
    assert.equal(await savedSetting(page, 'coordinatesInk'), null)
    assert.equal(await savedSetting(page, 'farLabels'), null)
    await context.close()
  })

  for (const px of [8, 11, 24]) {
    it(`sizes the label and the gutter together at ${px} px, clipping no label`, async () => {
      const { context, page } = await open()
      await flipSettingsSwitch(page, SWITCH)
      await page.evaluate((p) => window.boardView.setLook('size', p), px)
      await settleTo(async () => (await readLook(page)).fontSize, px, 'the label takes the size')
      const look = await readLook(page)
      assert.ok(Math.abs(look.gutter / look.fontSize - 30 / 19) < 0.02, 'the gutter keeps 30/19 of the font size')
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

  it('multiplies the size by the page\'s text scale', async () => {
    const { context, page } = await openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true, look: 'new', contextOptions: { viewport: { width: 3840, height: 2160 } } })
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setLook('size', 20))
    await settleTo(async () => (await readLook(page)).fontSize, 45, '20 px at text scale 2.25')
    assert.ok(Math.abs((await readLook(page)).gutter - 20 * 2.25 * 30 / 19) < 0.05, 'the gutter scales with it')
    await context.close()
  })

  // A browser that already had its look migrated and then chose a size in percent.
  const percentSaved = (percent) => ({ [KEYS.coordinates]: '1', [KEYS.marker]: '1', [KEYS.sizePercentV1]: String(percent) })

  for (const [percent, px] of [[60, 11], [100, 19], [20, 8], [120, 23]]) {
    it(`converts a saved ${percent}% to ${px} px`, async () => {
      const { context, page } = await open(percentSaved(percent))
      assert.equal(await savedSetting(page, 'coordinatesSize'), px)
      assert.equal((await readLook(page)).fontSize, px)
      await context.close()
    })
  }

  it('converts no percent the old control could not have saved', async () => {
    for (const percent of [0, 63, 1000]) {
      const { context, page } = await open(percentSaved(percent))
      assert.equal(await savedSetting(page, 'coordinatesSize'), null, `${percent}%`)
      assert.equal((await readLook(page)).fontSize, 11, `${percent}%`)
      await context.close()
    }
  })

  it('does not read the percent again after the conversion, even once the size is back at its default', async () => {
    const { context, page } = await open(percentSaved(100))
    await page.evaluate(() => window.boardView.resetLook('size'))
    await page.reload()
    await waitForDesk(page)
    assert.equal(await savedSetting(page, 'coordinatesSize'), null)
    assert.equal((await readLook(page)).fontSize, 11)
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
    assert.equal((await readLook(page)).ground, BLACK, 'dark keeps its own gutter')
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
    const visibleFields = (page) => page.evaluate(() => [...document.querySelectorAll('wa-dialog[open] .ui-colour-field, wa-dialog[open] wa-select[label="Coordinate font size"]')].filter((n) => n.getClientRects().length > 0).length)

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

    it('offers 8 to 24 px, shows 11 px on a fresh browser and says the size is at normal page size', async () => {
      const { context, page } = await open()
      await flipSettingsSwitch(page, SWITCH)
      await openSettings(page)
      await showSection(page, 'Page')
      const size = page.locator('wa-dialog[open] wa-select[label="Coordinate font size"]')
      const read = await size.evaluate((node) => ({ value: node.value, options: [...node.querySelectorAll('wa-option')].map((o) => o.textContent), title: node.title }))
      assert.equal(read.value, '11')
      assert.deepEqual(read.options, Array.from({ length: 17 }, (_, i) => `${i + 8} px`))
      assert.match(read.title, /at normal page size/)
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
