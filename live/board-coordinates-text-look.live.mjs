// The board coordinates' look (#694): the quiet defaults, the one-time migration of a browser that had them on, the five fields
// in Settings, and each field's Default button. `look: 'new'` opens a browser that never saw the old look.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openSolvePage, useBrowser, flipSettingsSwitch, openSettings, closeSettings, showSection, waitForDesk, useTool } from './page.mjs'
import { settleTo } from './settle.mjs'
import { SWITCH, boardLinkOf, showTheme } from './board-coordinates.mjs'

const browser = useBrowser()
const open = async (setup, look = 'new') => openSolvePage(browser(), await boardLinkOf(browser(), { columns: 9, rows: 9 }), { served: true, look, setup })
const seedOnce = (entries) => (context) => context.addInitScript((seed) => {
  // About:blank has no storage; the marker makes it once, so a reload does not undo a later choice.
  if (location.protocol === 'about:' || localStorage.getItem('seeded-by-test') !== null) return
  localStorage.setItem('seeded-by-test', '1')
  for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value)
}, entries)

const KEYS = {
  coordinates: 'chinstrap-solve-grid-numbers-v1',
  sidesV1: 'chinstrap-solve-labels-all-sides-v1',
  sides: 'chinstrap-solve-labels-all-sides-v2',
  size: 'chinstrap-solve-coordinates-size-v1',
  ink: 'chinstrap-solve-coordinates-ink-v1',
  bold: 'chinstrap-solve-coordinates-bold-v1',
  band: 'chinstrap-solve-coordinates-band-v1',
  highlight: 'chinstrap-solve-coordinates-highlight-v1',
  marker: 'chinstrap-solve-coordinates-look-migrated-v1'
}
const stored = (page, key) => page.evaluate((k) => localStorage.getItem(k), key)

// What the first start label and the board box draw now.
const read = (page) => page.evaluate(() => {
  const label = document.querySelector('.ui-grid-coordinate[data-side="start"]')
  const style = getComputedStyle(label)
  const box = getComputedStyle(document.querySelector('.ui-card-board .ui-body > .ui-coordinates-on'))
  return {
    sides: [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((l) => l.dataset.side))].sort(),
    fontSize: parseFloat(style.fontSize),
    color: style.color,
    weight: style.fontWeight,
    gutter: parseFloat(box.paddingLeft),
    ground: box.backgroundColor,
    card: getComputedStyle(document.querySelector('.ui-card-board')).backgroundColor
  }
})

const BLACK = 'rgb(0, 0, 0)'
const OLD_GUTTER = 'rgb(228, 225, 216)'

describe('the board coordinates\' look', () => {
  it('is quiet on a fresh browser: top and left, 60% of 19px, #8a8a8a, not bold, no band in light', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    const look = await read(page)
    assert.deepEqual(look.sides, ['start'])
    assert.ok(Math.abs(look.fontSize - 11.4) < 0.05, `font size ${look.fontSize}`)
    assert.equal(look.color, 'rgb(138, 138, 138)')
    assert.equal(look.weight, '400')
    assert.equal(look.ground, look.card, 'the gutter is the board card\'s own background, so no band shows')
    await showTheme(page, 'dark')
    assert.equal((await read(page)).color, 'rgb(243, 244, 246)', 'dark keeps today\'s ink')
    await context.close()
  })

  it('migrates a browser that had the coordinates on to today\'s look, once', async () => {
    const { context, page } = await open(seedOnce({ [KEYS.coordinates]: '1' }))
    const look = await read(page)
    assert.deepEqual(look.sides, ['end', 'start'])
    assert.equal(look.fontSize, 19)
    assert.equal(look.color, 'rgb(17, 24, 39)')
    assert.equal(look.weight, '700')
    assert.equal(look.ground, OLD_GUTTER)
    assert.equal(look.gutter, 30)
    assert.equal(await stored(page, KEYS.marker), '1')
    await showTheme(page, 'dark')
    assert.equal((await read(page)).color, 'rgb(243, 244, 246)', 'today\'s ink in dark')
    await page.evaluate((k) => window.boardView.setLook('size', 60), KEYS.size)
    await page.reload()
    await waitForDesk(page)
    assert.equal(await page.evaluate(() => window.boardView.getLook('size')), 60, 'a change sticks and the step does not run again')
    await context.close()
  })

  it('keeps an earlier "Labels on all four sides" off after the migration', async () => {
    const { context, page } = await open(seedOnce({ [KEYS.coordinates]: '1', [KEYS.sidesV1]: 'off' }))
    assert.deepEqual((await read(page)).sides, ['start'])
    await context.close()
  })

  it('shows no new key for a browser with the coordinates off', async () => {
    const { context, page } = await open()
    assert.equal(await stored(page, KEYS.size), null)
    assert.equal(await stored(page, KEYS.ink), null)
    assert.equal(await stored(page, KEYS.sides), null)
    await context.close()
  })

  for (const percent of [20, 60, 100, 120]) {
    it(`sizes the label and the gutter together at ${percent}%, clipping no label`, async () => {
      const { context, page } = await open()
      await flipSettingsSwitch(page, SWITCH)
      await page.evaluate((p) => window.boardView.setLook('size', p), percent)
      await settleTo(async () => Math.round((await read(page)).gutter * 100), Math.round(30 * percent), 'the gutter follows the size')
      const look = await read(page)
      assert.ok(Math.abs(look.fontSize - 19 * percent / 100) < 0.05, `font size ${look.fontSize}`)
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

  describe('the label colour has three states, in both themes', () => {
    it('reads the quiet default, a chosen colour and the page text colour', async () => {
      const { context, page } = await open()
      await flipSettingsSwitch(page, SWITCH)
      const set = (value) => page.evaluate((v) => (v === null ? window.boardView.resetLook('ink') : window.boardView.setLook('ink', v)), value)
      const inks = async () => {
        const found = []
        for (const theme of ['light', 'dark']) {
          await showTheme(page, theme)
          found.push((await read(page)).color)
        }
        return found
      }
      assert.deepEqual(await inks(), ['rgb(138, 138, 138)', 'rgb(243, 244, 246)'], 'default')
      await set('#ff0000')
      assert.deepEqual(await inks(), ['rgb(255, 0, 0)', 'rgb(255, 0, 0)'], 'a chosen colour')
      assert.equal(await stored(page, KEYS.ink), '"#ff0000"')
      await set('page-text')
      assert.deepEqual(await inks(), ['rgb(17, 24, 39)', 'rgb(243, 244, 246)'], 'the page text colour')
      await set(null)
      assert.deepEqual(await inks(), ['rgb(138, 138, 138)', 'rgb(243, 244, 246)'], 'default again')
      assert.equal(await stored(page, KEYS.ink), null)
      await context.close()
    })
  })

  it('bolds the labels in both themes and saves nothing when it is off', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setWanted('coordinatesBold', true))
    for (const theme of ['light', 'dark']) {
      await showTheme(page, theme)
      assert.equal((await read(page)).weight, '700', theme)
    }
    await page.evaluate(() => window.boardView.setWanted('coordinatesBold', false))
    assert.equal(await stored(page, KEYS.bold), null)
    assert.equal((await read(page)).weight, '400')
    await context.close()
  })

  it('colours the band in the light theme only', async () => {
    const { context, page } = await open()
    await flipSettingsSwitch(page, SWITCH)
    await page.evaluate(() => window.boardView.setLook('band', '#ff0000'))
    assert.equal((await read(page)).ground, 'rgb(255, 0, 0)')
    await showTheme(page, 'dark')
    assert.equal((await read(page)).ground, BLACK, 'dark keeps its own gutter')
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
    const FIELDS = ['Coordinate color', 'Coordinate band color (light theme)', 'Highlight color']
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

    it('applies a field as it changes, and each Default button puts its field back and removes its key', async () => {
      const { context, page } = await open()
      await flipSettingsSwitch(page, SWITCH)
      await openSettings(page)
      await showSection(page, 'Page')
      const size = page.locator('wa-dialog[open] wa-select[label="Coordinate font size"]')
      await size.evaluate((node) => {
        node.value = '80'
        node.dispatchEvent(new Event('change'))
      })
      await settleTo(async () => Math.round((await read(page)).fontSize * 100) / 100, 15.2, 'the size applies')
      assert.equal(await stored(page, KEYS.size), '80')
      const keys = [KEYS.ink, KEYS.band, KEYS.highlight]
      for (const [i, label] of FIELDS.entries()) {
        const picker = page.locator(`wa-dialog[open] input[aria-label="${label}"]`)
        await picker.fill('#123456')
        assert.equal(await stored(page, keys[i]), '"#123456"', label)
        await picker.locator('xpath=..').getByRole('button', { name: 'Default' }).click()
        assert.equal(await stored(page, keys[i]), null, `${label}: Default removes the key`)
      }
      assert.equal((await read(page)).color, 'rgb(138, 138, 138)')
      await context.close()
    })

    it('says which colour state is in force', async () => {
      const { context, page } = await open(seedOnce({ [KEYS.coordinates]: '1' }))
      await openSettings(page)
      await showSection(page, 'Page')
      const field = page.locator('wa-dialog[open] .ui-colour-field', { hasText: 'Coordinate color' })
      assert.equal(await field.locator('.ui-colour-state').textContent(), 'page text color')
      await field.getByRole('button', { name: 'Default' }).click()
      assert.equal(await field.locator('.ui-colour-state').textContent(), 'default')
      await context.close()
    })
  })
})
