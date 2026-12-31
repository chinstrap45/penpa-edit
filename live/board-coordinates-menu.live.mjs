import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { board, currentTool, typedDigits, cellSize, openSolvePage, useBrowser, useTool, flipSettingsSwitch, setTheme, COORDINATE_KEYS, savedSetting, openView, viewIsOpen, narrowBoard, controlButton, openSettings } from './page.mjs'
import { settleTo } from './settle.mjs'
import { clickCell } from './replay.mjs'
import { boardLinkOf, BUTTON, button, arrow, menu, isOpen, pressed, settingsSwitch, openMenuByArrow, setSize, sidesOf } from './board-coordinates.mjs'
import { newBoardSolveLink } from './boards.mjs'

const browser = useBrowser()
const boardLink = (options) => boardLinkOf(browser(), options)

const KEYS = COORDINATE_KEYS
// Labels on, with the one-time migration of an older browser's look already done, so the look is the quiet default.
const ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1' }

const open = async (storage) => {
  const opened = await openSolvePage(browser(), await boardLinkOf(browser(), { columns: 25, rows: 25 }), { served: true, look: 'new', storage })
  await openView(opened.page)
  return opened
}
// Narrows the Board past room for the header's controls, so they are in View, and opens it.
const openNarrowedView = async (page) => {
  await narrowBoard(page)
  await controlButton(page, 'View').waitFor()
  await openView(page)
}

const CONTROLS = ['On', 'Off', '2 sides', '4 sides', 'Colour', 'Size', 'Pick', 'Reset', 'Pick range', 'Reset range', 'More settings…']
const labelSize = (page) => page.evaluate(() => {
  const label = document.querySelector('.ui-grid-coordinate')
  return label ? parseFloat(getComputedStyle(label).fontSize) : null
})
const focused = (page) => page.evaluate(() => {
  let f = document.activeElement
  while (f?.shadowRoot?.activeElement && f.localName !== 'wa-button') f = f.shadowRoot.activeElement
  // The button's icon has digits of its own.
  if (f?.matches('.ui-coordinates-toggle')) return f.querySelector(':scope > span').textContent
  return f?.getAttribute('aria-label') ?? f?.querySelector('.ui-sr-only')?.textContent ?? f?.textContent?.trim() ?? f?.tagName
})
const swatch = (page) => menu(page).getByLabel('Colour', { exact: true })

describe('the Board coordinates button', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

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
    await settleTo(() => isOpen(page), false)

    await button(page).click({ button: 'right' })
    await settleTo(() => isOpen(page), true, 'a right-click opens it')
    assert.equal(await savedSetting(page, 'coordinates'), true, 'a right-click does not toggle')
    await page.keyboard.press('Escape')
    await settleTo(() => isOpen(page), false)

    const box = await button(page).boundingBox()
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2)
    await page.mouse.down()
    await settleTo(() => isOpen(page), true, 'a hold opens it')
    await page.mouse.up()
    assert.equal(await savedSetting(page, 'coordinates'), true, 'the release of a hold does not toggle')
  })

  it('its panel is a dialog, not a menu', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await settleTo(() => page.getByRole('dialog', { name: 'Board coordinates', exact: true }).count(), 1)
    assert.equal(await page.getByRole('menu').count(), 0)
  })

  it('a hold released over the menu leaves it open', async () => {
    opened = await open(ON)
    const { page } = opened
    const box = await button(page).boundingBox()
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2)
    await page.mouse.down()
    await settleTo(() => isOpen(page), true, 'a hold opens it')
    await menu(page).getByText('Sides', { exact: true }).hover()
    await page.mouse.up()
    // A "nothing happened" check: a close would follow the release's click.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 150)))
    assert.equal(await isOpen(page), true)
  })

  it('pin keys and digits pressed in it do not reach the board', async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal', 'Sudoku Corner']), { served: true, look: 'new', storage: ON })
    const { page } = opened
    const boardAndTool = async () => [await board(page), await currentTool(page)]
    await useTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, 12)
    const before = await boardAndTool()
    const pressKeys = async () => { for (const key of ['7', 'z', 'x']) await page.keyboard.press(key) }
    await openMenuByArrow(page)
    await settleTo(() => focused(page), 'On')
    await pressKeys()
    assert.deepEqual(await boardAndTool(), before, 'from a control')
    await menu(page).getByText('Sides', { exact: true }).click()
    await pressKeys()
    assert.deepEqual(await boardAndTool(), before, 'after a press on the panel itself')
    await arrow(page).focus()
    await pressKeys()
    assert.deepEqual([await isOpen(page), await boardAndTool()], [true, before], 'from the arrow, with the menu open')
    await page.keyboard.press('Escape')
    await settleTo(() => isOpen(page), false)
    await clickCell(page, 12)
    await pressKeys()
    assert.notDeepEqual(await boardAndTool(), before, 'the same keys do reach it once the menu is closed')
  })

  it('a hold released off the button leaves the next Enter on it a toggle', async () => {
    opened = await open(ON)
    const { page } = opened
    const box = await button(page).boundingBox()
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2)
    await page.mouse.down()
    await settleTo(() => isOpen(page), true, 'a hold opens it')
    await page.mouse.move(box.x - box.width / 2, box.y + box.height / 2)
    await page.mouse.up()
    await page.keyboard.press('Escape')
    await settleTo(() => isOpen(page), false)
    assert.equal(await pressed(page), 'true')
    await button(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => pressed(page), 'false', 'the first Enter turns the labels off')
  })

  it('dragging the slider resizes the labels and refits the board live, and saves once, on release', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    const slider = menu(page).getByRole('slider', { name: 'Size' })
    assert.equal(await slider.inputValue(), '60')
    assert.deepEqual(await slider.evaluate((node) => [node.min, node.max, node.step]), ['20', '140', '5'])
    assert.match(await slider.getAttribute('title'), /100% is half a cell/)
    assert.equal(await menu(page).getByText('60%', { exact: true }).count(), 1, 'the readout shows the percent')
    const box = await slider.boundingBox()
    const sizeBefore = await labelSize(page)
    const cellBefore = await cellSize(page)
    // The thumb at 60 of 20..140 sits a third along the track.
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.95, box.y + box.height / 2, { steps: 5 })
    await settleTo(async () => (await labelSize(page)) > sizeBefore, true, 'the labels grow while dragging')
    await settleTo(async () => (await cellSize(page)) < cellBefore, true, 'the board refits while dragging')
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), null, 'nothing is saved mid-drag')
    await page.mouse.up()
    const saved = await savedSetting(page, 'coordinatesLabelPercent')
    assert.ok(saved > 60 && saved <= 140 && saved % 5 === 0, `saved ${saved}`)
    assert.equal(await menu(page).getByText(`${saved}%`, { exact: true }).count() > 0, true, 'the readout shows the percent')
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
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 3 })
    await page.mouse.up()
    await settleTo(async () => (await focused(page)) === 'Size', false, 'the slider no longer holds the focus')
    await page.keyboard.press('7')
    await settleTo(() => typedDigits(page), ['7'])
  })

  for (const [place, fill, narrowed] of [['View', '--ui-bar-lift', true], ['the header', '--ui-head-on', false]]) {
    it(`shows on in ${place} with its fill and no accent outline, and the keyboard focus ring still shows`, async () => {
      opened = await open(ON)
      const { page } = opened
      if (narrowed) await openNarrowedView(page)
      const base = () => page.locator('.ui-coordinates-toggle').evaluate((node, name) => {
        const b = getComputedStyle(node.shadowRoot.querySelector('[part~="base"]'))
        const probe = Object.assign(document.createElement('i'), { style: `background:var(${name})` })
        node.parentElement.append(probe)
        const onColor = getComputedStyle(probe).backgroundColor
        probe.remove()
        return { background: b.backgroundColor, onColor, shadow: b.boxShadow, outlineStyle: b.outlineStyle, outlineWidth: b.outlineWidth }
      }, fill)
      for (const theme of ['light', 'dark']) {
        await setTheme(page, theme)
        await page.evaluate(() => document.activeElement?.blur())
        await openView(page)
        await settleTo(async () => { const read = await base(); return read.background === read.onColor }, true, `${theme}: the fill shows while on`)
        assert.equal((await base()).shadow, 'none', `${theme}: no accent outline while on and unfocused`)
        await button(page).focus()
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Tab')
        await settleTo(() => focused(page), BUTTON)
        const ring = await base()
        assert.ok(ring.outlineStyle !== 'none' && parseFloat(ring.outlineWidth) > 0, `${theme}: the focus ring shows on keyboard focus`)
      }
    })
  }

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
    await settleTo(() => isOpen(page), false)
    assert.equal(await settingsSwitch(page).isVisible(), true, 'the Board coordinates switch is on show')
  })

  it('opens from the keyboard on its first control, moves with the arrow keys, and Escape returns the focus to the button', async () => {
    opened = await open(ON)
    const { page } = opened
    await arrow(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => isOpen(page), true)
    await settleTo(() => focused(page), 'On')
    await page.keyboard.press('ArrowRight')
    await settleTo(() => focused(page), 'Off')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), '2 sides')
    await page.keyboard.press('ArrowRight')
    await settleTo(() => focused(page), '4 sides')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Colour')
    await page.keyboard.press('ArrowDown')
    await settleTo(() => focused(page), 'Size')
    await page.keyboard.press('ArrowRight')
    assert.equal(await savedSetting(page, 'coordinatesLabelPercent'), 65, 'an arrow key on the slider steps and saves it')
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
    await settleTo(() => isOpen(page), false)
    await settleTo(() => focused(page), BUTTON)

    await page.keyboard.press('ContextMenu')
    await settleTo(() => isOpen(page), true, 'the Menu key opens it')
    await settleTo(() => focused(page), 'On')
    await page.keyboard.press('Space')
    await page.keyboard.press('Escape')
    // The focus comes back once the menu has finished hiding, so a focus moved before that would be lost.
    await settleTo(() => focused(page), BUTTON)

    await arrow(page).focus()
    await page.keyboard.press('Space')
    await settleTo(() => isOpen(page), true, 'Space on the arrow opens it')
  })

  it('the Show chips turn the labels on and off, the pressed one saying which', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    const chip = (name) => menu(page).getByRole('button', { name, exact: true })
    const states = async () => [await chip('On').getAttribute('aria-pressed'), await chip('Off').getAttribute('aria-pressed')]
    assert.deepEqual(await states(), ['true', 'false'])
    await chip('Off').click()
    await settleTo(() => labelSize(page), null, 'Off takes the labels away')
    assert.deepEqual(await states(), ['false', 'true'])
    await chip('On').click()
    await settleTo(async () => (await labelSize(page)) !== null, true, 'On brings them back')
    assert.deepEqual(await states(), ['true', 'false'])
  })

  it('Tab walks every control with the menu open, and a Tab past the last closes it (#939, #1054)', async () => {
    opened = await open(ON)
    const { page } = opened
    await arrow(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => focused(page), 'On')
    await page.keyboard.press('Shift+Tab')
    assert.deepEqual([await focused(page), await isOpen(page)], ['Board coordinates options', true])
    for (const control of CONTROLS) {
      await page.keyboard.press('Tab')
      assert.deepEqual([await focused(page), await isOpen(page)], [control, true])
    }
    await page.keyboard.press('Tab')
    await settleTo(() => isOpen(page), false, 'a Tab past the last control closes it')

    await openMenuByArrow(page)
    await settleTo(() => focused(page), 'On', 'a mouse open')
    for (const control of CONTROLS.slice(1)) {
      await page.keyboard.press('Tab')
      assert.deepEqual([await focused(page), await isOpen(page)], [control, true])
    }
    await page.keyboard.press('Tab')
    await settleTo(() => isOpen(page), false, 'a Tab past the last control closes it after a mouse open')
  })

  it('a Shift+Tab past the arrow closes it', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await arrow(page).focus()
    await page.keyboard.press('Shift+Tab')
    await settleTo(() => isOpen(page), false)
    assert.equal(await focused(page), BUTTON)
  })

  it('opened again while it is still hiding, it shows and Escape still closes it', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await menu(page).evaluate((node) => {
      window.reopened = new Promise((resolve) => node.addEventListener('wa-hide', () => setTimeout(() => {
        node.addEventListener('wa-after-show', () => resolve(node.open), { once: true })
        document.querySelector('.ui-coordinates-arrow').click()
      }), { once: true }))
    })
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => window.reopened), true)
    assert.equal(await menu(page).getByText('Sides', { exact: true }).isVisible(), true)
    await page.keyboard.press('Escape')
    await settleTo(() => isOpen(page), false)
  })

  it('an open cut short returns the focus to the button', async () => {
    opened = await open(ON)
    const { page } = opened
    await menu(page).evaluate((node) => node.addEventListener('wa-show', () => setTimeout(() => { node.open = false }), { once: true }))
    await arrow(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => focused(page), BUTTON)
  })

  it('a press outside closes it and View, and the focus returns to the View button', async () => {
    opened = await open(ON)
    const { page } = opened
    await openNarrowedView(page)
    await openMenuByArrow(page)
    await page.mouse.click(3, 30)
    await settleTo(async () => [await isOpen(page), await viewIsOpen(page)], [false, false])
    await settleTo(() => focused(page), 'View')
  })

  it('a press outside closes it in the header, and the focus returns to the coordinates button', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await page.mouse.click(3, 30)
    await settleTo(() => isOpen(page), false)
    await settleTo(() => focused(page), BUTTON)
  })

  it('a right press outside closes it', async () => {
    opened = await open(ON)
    const { page } = opened
    await openMenuByArrow(page)
    await page.mouse.click(3, 30, { button: 'right' })
    await settleTo(() => isOpen(page), false)
  })

  it('a lost focus closes it', async () => {
    opened = await open(ON)
    const { page } = opened
    await arrow(page).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => isOpen(page), true)
    await page.getByRole('button', { name: 'Settings', exact: true }).focus()
    await settleTo(() => isOpen(page), false)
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
    assert.equal(await menu(opened.page).getByText('Turn the board coordinates on to pick.').isVisible(), true, 'the reason shows in the menu')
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

describe('the Board coordinates button and its menu (#695)', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })
  const ON = { [KEYS.coordinates]: '1', [KEYS.marker]: '1' }
  const open = async (storage) => openSolvePage(browser(), await boardLink({ columns: 25, rows: 25 }), { served: true, look: 'new', storage })

  it('a click toggles the labels, shows pressed, agrees with Settings and survives a reload, and never opens the menu', async () => {
    opened = await open()
    const { page } = opened
    assert.equal(await pressed(page), 'false')
    await openView(page)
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
    await openView(page)
    await button(page).click()
    await settleTo(() => pressed(page), 'false')
    assert.equal(await savedSetting(page, 'coordinates'), null)
  })

  it('a Sides chip changes the sides at once, saves, and leaves the menu open', async () => {
    opened = await open(ON)
    const { page } = opened
    // A large label's gutter is more than the px a whole-pixel cell leaves spare.
    await setSize(page, 140)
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
})
