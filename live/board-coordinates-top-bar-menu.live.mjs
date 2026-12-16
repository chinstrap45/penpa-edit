// The Board coordinates button and its menu (#695): a click on the body toggles the labels, the corner arrow, a right-click or a hold
// opens the menu, whose Sides chips, size slider and color swatch change the labels, save as Settings' fields do, and refit the board.
// Real clicks, presses and drags; the labels are read as drawn.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { typedDigits, cellSize, openSolvePage, useBrowser, useTool, flipSettingsSwitch, openSettings, setTheme, COORDINATE_KEYS, savedSetting } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { boardLinkOf, isMenuShut } from './board-coordinates.mjs'

const browser = useBrowser()

const KEYS = COORDINATE_KEYS
// Labels on, with the one-time migration of an older browser's look already done, so the look is the quiet default.
const ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1' }
const BUTTON = 'Board coordinates'
const ARROW = 'Board coordinates options'

const open = async (storage) => openSolvePage(browser(), await boardLinkOf(browser(), { columns: 25, rows: 25 }), { served: true, look: 'new', storage })
const button = (page) => page.getByRole('button', { name: BUTTON, exact: true })
const arrow = (page) => page.getByRole('button', { name: ARROW, exact: true })
const menu = (page) => page.locator('wa-dropdown.ui-coordinates-menu')
const isOpen = (page) => menu(page).evaluate((node) => node.open)
// Shut for good: Web Awesome ignores an open that comes while its hide animation still runs.
const isClosed = isMenuShut
const pressed = (page) => button(page).getAttribute('aria-pressed')
const sidesOf = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('.ui-grid-coordinate')].map((l) => l.dataset.side))].sort())
const labelSize = (page) => page.evaluate(() => {
  const label = document.querySelector('.ui-grid-coordinate')
  return label ? parseFloat(getComputedStyle(label).fontSize) : null
})
const focused = (page) => page.evaluate(() => {
  let f = document.activeElement
  while (f?.shadowRoot?.activeElement && f.localName !== 'wa-button') f = f.shadowRoot.activeElement
  return f?.getAttribute('aria-label') ?? f?.querySelector('.ui-sr-only')?.textContent ?? f?.textContent?.trim() ?? f?.tagName
})
const swatch = (page) => menu(page).getByLabel('Colour', { exact: true })
const settingsSwitch = (page) => page.locator('wa-dialog[open] wa-switch', { hasText: 'Show board coordinates' })

const openMenuByArrow = async (page) => {
  await arrow(page).click()
  await settleTo(() => isOpen(page), true)
}

describe('the Board coordinates button', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  it('a click toggles the labels, shows pressed, agrees with Settings and survives a reload, and never opens the menu', async () => {
    opened = await open()
    const { page } = opened
    assert.equal(await pressed(page), 'false')
    await button(page).click()
    await settleTo(() => pressed(page), 'true')
    assert.equal(await savedSetting(page, 'coordinates'), true)
    assert.deepEqual(await sidesOf(page), ['start'])
    assert.equal(await isOpen(page), false, 'a plain click does not open the menu')
    await openSettings(page)
    assert.equal(await settingsSwitch(page).evaluate((node) => node.checked), true, 'Settings\' switch agrees')
    await page.keyboard.press('Escape')
    await page.reload()
    await settleTo(() => pressed(page), 'true', 'the state survives a reload')
    await button(page).click()
    await settleTo(() => pressed(page), 'false')
    assert.equal(await savedSetting(page, 'coordinates'), null)
  })

  it('follows Settings\' switch', async () => {
    opened = await open()
    const { page } = opened
    await flipSettingsSwitch(page, 'Show board coordinates')
    await settleTo(() => pressed(page), 'true')
  })

  it('the arrow, a right-click and a hold each open the menu', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await page.keyboard.press('Escape')
    await settleTo(() => isClosed(page), true)

    await button(page).click({ button: 'right' })
    await settleTo(() => isOpen(page), true, 'a right-click opens it')
    assert.equal(await savedSetting(page, 'coordinates'), true, 'a right-click does not toggle')
    await page.keyboard.press('Escape')
    await settleTo(() => isClosed(page), true)

    const box = await button(page).boundingBox()
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2)
    await page.mouse.down()
    await settleTo(() => isOpen(page), true, 'a hold opens it')
    await page.mouse.up()
    assert.equal(await savedSetting(page, 'coordinates'), true, 'the release of a hold does not toggle')
  })

  it('a hold released off the button leaves the next Enter on it a toggle', async () => {
    opened = await open(ON)
    const { page } = opened
    const box = await button(page).boundingBox()
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2)
    await page.mouse.down()
    await settleTo(() => isOpen(page), true, 'a hold opens it')
    await page.mouse.move(box.x - 3 * box.width, box.y + box.height / 2)
    await page.mouse.up()
    await page.keyboard.press('Escape')
    await settleTo(() => isClosed(page), true)
    assert.equal(await pressed(page), 'true')
    await button(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => pressed(page), 'false', 'the first Enter turns the labels off')
  })

  it('a Sides chip changes the sides at once, saves, and leaves the menu open', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    const two = page.getByRole('button', { name: '2 sides', exact: true })
    const four = page.getByRole('button', { name: '4 sides', exact: true })
    assert.equal(await two.getAttribute('aria-pressed'), 'true')
    assert.equal(await four.getAttribute('aria-pressed'), 'false')
    const before = await cellSize(page)
    await four.click()
    await settleTo(() => sidesOf(page), ['end', 'start'])
    assert.equal(await savedSetting(page, 'farLabels'), true)
    assert.equal(await four.getAttribute('aria-pressed'), 'true')
    assert.equal(await two.getAttribute('aria-pressed'), 'false')
    await settleTo(async () => (await cellSize(page)) < before, true, 'the board refits in the room the far labels take')
    assert.equal(await isOpen(page), true)
    await two.click()
    await settleTo(() => sidesOf(page), ['start'])
    assert.equal(await savedSetting(page, 'farLabels'), null)
  })

  it('dragging the slider resizes the labels and refits the board live, and saves once, on release', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    const slider = menu(page).getByRole('slider', { name: 'Size' })
    assert.equal(await slider.inputValue(), '11')
    assert.deepEqual(await slider.evaluate((node) => [node.min, node.max, node.step]), ['8', '24', '1'])
    assert.match(await slider.getAttribute('title'), /at normal page size/)
    assert.equal(await menu(page).getByText('11 px', { exact: true }).count(), 1, 'the readout shows px')
    const box = await slider.boundingBox()
    const sizeBefore = await labelSize(page)
    const cellBefore = await cellSize(page)
    // The thumb at 11 of 8..24 sits 3/16 along the track.
    await page.mouse.move(box.x + box.width * 3 / 16, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.95, box.y + box.height / 2, { steps: 5 })
    await settleTo(async () => (await labelSize(page)) > sizeBefore, true, 'the labels grow while dragging')
    await settleTo(async () => (await cellSize(page)) < cellBefore, true, 'the board refits while dragging')
    assert.equal(await savedSetting(page, 'coordinatesSize'), null, 'nothing is saved mid-drag')
    await page.mouse.up()
    const saved = await savedSetting(page, 'coordinatesSize')
    assert.ok(saved > 11 && saved <= 24 && Number.isInteger(saved), `saved ${saved}`)
    assert.equal(await menu(page).getByText(`${saved} px`, { exact: true }).count() > 0, true, 'the readout shows the px')
    await settleTo(() => isOpen(page), true, 'the menu stays open')
  })

  it('after the slider is released a digit key enters a digit in the selected cell', async () => {
    opened = await open(ON)
    const { page } = opened
    await useTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, 12)
    await openMenuByArrow(page)
    const slider = menu(page).getByRole('slider', { name: 'Size' })
    const box = await slider.boundingBox()
    await page.mouse.move(box.x + box.width * 3 / 16, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 3 })
    await page.mouse.up()
    assert.notEqual(await focused(page), 'Size', 'the slider no longer holds the focus')
    await page.keyboard.press('7')
    await settleTo(() => typedDigits(page), ['7'])
  })

  it('shows on with the bar\'s lift fill and no accent outline, and the keyboard focus ring still shows', async () => {
    opened = await open(ON)
    const { page } = opened
    const base = () => page.locator('.ui-coordinates-toggle').evaluate((node) => {
      const b = getComputedStyle(node.shadowRoot.querySelector('[part~="base"]'))
      const probe = Object.assign(document.createElement('i'), { style: 'background:var(--ui-bar-lift)' })
      node.parentElement.append(probe)
      const liftColor = getComputedStyle(probe).backgroundColor
      probe.remove()
      return { background: b.backgroundColor, liftColor, shadow: b.boxShadow, outlineStyle: b.outlineStyle, outlineWidth: b.outlineWidth }
    })
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme)
      await page.mouse.click(1, 1)
      await page.evaluate(() => document.activeElement?.blur())
      const rest = await base()
      assert.equal(rest.background, rest.liftColor, `${theme}: the lift fill shows while on`)
      assert.equal(rest.shadow, 'none', `${theme}: no accent outline while on and unfocused`)
      await button(page).focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await settleTo(() => focused(page), BUTTON)
      const ring = await base()
      assert.ok(ring.outlineStyle !== 'none' && parseFloat(ring.outlineWidth) > 0, `${theme}: the focus ring shows on keyboard focus`)
    }
  })

  it('a swatch choice recolors the labels, is saved, and shows in Settings', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await swatch(page).fill('#ff0000')
    assert.equal(await savedSetting(page, 'coordinatesInk'), '#ff0000')
    const color = () => page.evaluate(() => getComputedStyle(document.querySelector('.ui-grid-coordinate')).color)
    await settleTo(color, 'rgb(255, 0, 0)')
    await setTheme(page, 'dark')
    await settleTo(color, 'rgb(255, 0, 0)', 'a chosen color holds in both themes')
    await page.getByRole('button', { name: 'More settings…' }).click()
    await page.getByRole('dialog', { name: 'Settings' }).waitFor()
    const field = page.locator('wa-dialog[open] input[type=color][aria-label="Coordinate colour"]')
    assert.equal(await field.inputValue(), '#ff0000')
  })

  it('shows the quiet default in the swatch while no color is saved', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    assert.equal(await swatch(page).inputValue(), '#8a8a8a')
    assert.equal(await swatch(page).getAttribute('title'), 'Colour: default. The default colour is set in More settings.')
  })

  it('More settings… closes the menu and opens Settings on the section holding the switch', async () => {
    opened = await open()
    const { page } = opened
    await openMenuByArrow(page)
    await page.getByRole('button', { name: 'More settings…' }).click()
    await page.getByRole('dialog', { name: 'Settings' }).waitFor()
    await settleTo(() => isClosed(page), true)
    assert.equal(await settingsSwitch(page).isVisible(), true, 'the Board coordinates switch is on show')
  })

  it('opens from the keyboard on its first control, moves with the arrow keys, and Escape returns the focus to the button', async () => {
    opened = await open(ON)
    const { page } = opened
    await arrow(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => isOpen(page), true)
    await settleTo(() => focused(page), '2 sides')
    await page.keyboard.press('ArrowRight')
    await settleTo(() => focused(page), '4 sides')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Colour')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Size')
    await page.keyboard.press('ArrowRight')
    assert.equal(await savedSetting(page, 'coordinatesSize'), 12, 'an arrow key on the slider steps and saves it')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Pick')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Reset')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Pick range')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Reset range')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'More settings…')
    await page.keyboard.press('Escape')
    await settleTo(() => isClosed(page), true)
    await settleTo(() => focused(page), BUTTON)

    await page.keyboard.press('ContextMenu')
    await settleTo(() => isOpen(page), true, 'the Menu key opens it')
    await settleTo(() => focused(page), '2 sides')
    await page.keyboard.press('Space')
    await page.keyboard.press('Escape')
    await settleTo(() => isClosed(page), true)

    await arrow(page).focus()
    await page.keyboard.press('Space')
    await settleTo(() => isOpen(page), true, 'Space on the arrow opens it')
  })

  it('a press outside closes it and the focus returns to the button', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await page.mouse.click(3, 30)
    await settleTo(() => isClosed(page), true)
    await settleTo(() => focused(page), BUTTON)
  })

  it('a lost focus closes it', async () => {
    opened = await open(ON)
    const { page } = opened
    await arrow(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => isOpen(page), true)
    await page.getByRole('button', { name: 'Settings', exact: true }).focus()
    await settleTo(() => isClosed(page), true)
  })
})

describe('Pick, Reset, Pick range and Reset range in the menu (#696, #697)', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })
  const pickButtons = (page) => ['Pick', 'Reset', 'Pick range', 'Reset range'].map((name) => page.getByRole('button', { name, exact: true }))

  it('are enabled on a square-cell grid with the coordinates on', async () => {
    opened = await open(ON)
    await openMenuByArrow(opened.page)
    for (const b of pickButtons(opened.page)) assert.equal(await b.isDisabled(), false)
  })

  it('are disabled, with a tooltip saying why, while the coordinates are off', async () => {
    opened = await open()
    await openMenuByArrow(opened.page)
    for (const b of pickButtons(opened.page)) {
      assert.equal(await b.isDisabled(), true)
      assert.match(await b.getAttribute('title'), /coordinates on/)
    }
  })

  it('are disabled on a hex grid', async () => {
    const link = await boardLinkOf(browser(), { columns: 6, rows: 6, gridtype: 'hex' })
    opened = await openSolvePage(browser(), link, { served: true, look: 'new', storage: ON })
    await openMenuByArrow(opened.page)
    for (const b of pickButtons(opened.page)) {
      assert.equal(await b.isDisabled(), true)
      assert.match(await b.getAttribute('title'), /square cells/)
    }
  })
})
