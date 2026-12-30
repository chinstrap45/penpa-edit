import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, addContrastHelpers, animationsDone, controlButton, closeSettings, computedColour, hoverUntilTooltip, openSettings, openSolvePage, setTheme, useBrowser, WCAG_AA_TEXT, openView, pointerAway } from './page.mjs'
import { settleTo } from './settle.mjs'
import { button, isOpen, openMenuByArrow } from './board-coordinates.mjs'
import { inFirefox } from './firefox.mjs'
import { openCardsMenu } from './cards-menu.mjs'

// Longer than a tooltip takes to show, and than the quiet window after a dialog or menu closes.
const NO_TOOLTIP_MS = 700

const browser = useBrowser()

const COLOURS = {
  light: { ground: 'oklch(1 0 0)', ink: 'oklch(0.3 0.015 90)', edge: 'oklch(0.85 0.018 90)' },
  dark: { ground: 'oklch(0.32 0.016 264)', ink: 'oklch(0.93 0.008 264)', edge: 'oklch(0.46 0.02 264)' }
}
// The Mouse card's keycap colours.
const KEYCAP_COLOURS = {
  light: { ground: 'oklch(1 0 0)', ink: 'oklch(0.36 0.02 90)', edge: 'oklch(0.8 0.02 90)' },
  dark: { ground: 'oklch(0.32 0.016 264)', ink: 'oklch(0.9 0.008 264)', edge: 'oklch(0.46 0.02 264)' }
}
const MAX_WIDTH_PX = 260

async function open (t, options) {
  const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, options)
  t.after(() => context.close())
  return page
}

async function hoverTooltip (page, target) {
  await pointerAway(page)
  await hoverUntilTooltip(page, () => target.hover({ force: true }))
  await settleTo(() => page.locator('wa-tooltip[open]').count(), 1)
  await animationsDone(page)
  return page.locator('wa-tooltip[open]')
}

function lookInPage (host) {
  const body = host.shadowRoot.querySelector('[part~="body"]')
  const style = getComputedStyle(body)
  const arrow = host.shadowRoot.querySelector('wa-popup').shadowRoot.querySelector('[part~="arrow"]')
  return {
    fontSize: style.fontSize,
    padding: style.padding,
    radius: style.borderRadius,
    border: `${style.borderTopWidth} ${style.borderTopStyle}`,
    // Offsets, not the drawn box, which the tooltip's showing animation scales.
    width: body.offsetWidth,
    height: body.offsetHeight,
    ground: style.backgroundColor,
    ink: style.color,
    edge: style.borderTopColor,
    shadow: style.boxShadow,
    arrow: Boolean(arrow) && arrow.getClientRects().length > 0
  }
}

function keycapsInPage (host) {
  return {
    caps: [...host.querySelectorAll('kbd')].map((node) => {
      const style = getComputedStyle(node)
      return { ground: style.backgroundColor, ink: style.color, edge: style.borderTopColor }
    }),
    joins: [...host.querySelectorAll('.ui-key-join')].map((node) => node.getBoundingClientRect().width)
  }
}

const computedColours = async (page, colours) => Object.fromEntries(await Promise.all(
  Object.entries(colours).map(async ([part, colour]) => [part, await computedColour(page, colour)])))

function contrastsInPage (host) {
  const { parse, over, ratio } = window.__helpers()
  const body = host.shadowRoot.querySelector('[part~="body"]')
  const ground = parse(getComputedStyle(body).backgroundColor)
  return [body, ...host.querySelectorAll('kbd')].map((node) => {
    const own = parse(getComputedStyle(node).backgroundColor)
    const under = own[3] ? over(own, ground) : ground
    const ink = getComputedStyle(node === body ? host : node).color
    return ratio(parse(ink), under)
  })
}

async function spokenNames (page) {
  const session = await page.context().newCDPSession(page)
  const { nodes } = await session.send('Accessibility.getFullAXTree')
  await session.detach()
  return nodes.filter((node) => !node.ignored && node.name).map((node) => node.name.value)
}

describe('the solve page\'s tooltips', () => {
  for (const theme of ['light', 'dark']) {
    it(`look like the cards and read at WCAG AA, in the ${theme} theme`, async (t) => {
      const page = await open(t)
      await setTheme(page, theme)
      await addContrastHelpers(page)
      const tooltip = await hoverTooltip(page, controlButton(page, 'Try'))
      const { width, height, ground, ink, edge, shadow, ...look } = await tooltip.evaluate(lookInPage)
      assert.deepEqual(look, { fontSize: '13px', padding: '4px 8px', radius: '6px', border: '1px solid', arrow: false })
      assert.ok(width <= MAX_WIDTH_PX, `${width}px wide`)
      assert.deepEqual({ ground, ink, edge }, await computedColours(page, COLOURS[theme]))
      assert.notEqual(shadow, 'none')
      const keyed = await hoverTooltip(page, controlButton(page, 'Undo'))
      const cap = await computedColours(page, KEYCAP_COLOURS[theme])
      assert.deepEqual(await keyed.evaluate(keycapsInPage), { caps: [cap, cap], joins: [0] })
      for (const ratio of await keyed.evaluate(contrastsInPage)) assert.ok(ratio >= WCAG_AA_TEXT, `contrast ${ratio.toFixed(2)}`)
    })
  }

  it('draws a shortcut as keycaps, and assistive tech still reads it', inFirefox('spoken-keycaps'), async (t) => {
    const page = await open(t)
    const buttons = [['Undo', ['Ctrl', 'Z'], 'Undo Ctrl+Z'], ['Redo', ['Ctrl', 'Y'], 'Redo Ctrl+Y'], ['Pause', ['F4'], 'Pause F4']]
    for (const [name, keys, spoken] of buttons) {
      const host = controlButton(page, name)
      const tooltip = page.locator(`wa-tooltip[for="${await host.getAttribute('id')}"]`)
      assert.deepEqual(await tooltip.locator('kbd').allTextContents(), keys, name)
      assert.equal(await tooltip.textContent(), spoken, name)
      // A closed tooltip is in no accessibility tree, so each is read while it shows.
      await hoverTooltip(page, host)
      const names = await spokenNames(page)
      assert.ok(names.includes(spoken), `${spoken} is in ${names.filter(Boolean).join(' | ')}`)
    }
  })

  // Each closes with the focus handed back to a control and the pointer on it.
  const CLOSED = {
    'the Settings dialog': async (page) => {
      await openSettings(page)
      await closeSettings(page)
    },
    'the Cards menu': async (page) => {
      await openCardsMenu(page)
      // An Escape before the menu has taken the focus leaves no hand-back to check.
      await settleTo(() => page.evaluate(() => document.activeElement.localName), 'wa-dropdown-item')
      await page.keyboard.press('Escape')
      await page.locator('wa-dropdown-item').first().waitFor({ state: 'hidden' })
    },
    'the Board coordinates menu': async (page) => {
      await openMenuByArrow(page)
      await button(page).hover()
      await page.keyboard.press('Escape')
      await settleTo(() => isOpen(page), false)
    }
  }
  for (const [name, openAndClose] of Object.entries(CLOSED)) {
    it(`shows no tooltip once ${name} has closed`, async (t) => {
      const page = await open(t)
      // A tooltip that does show proves the page is past the welcome's quiet window.
      await hoverTooltip(page, controlButton(page, 'Try'))
      await openAndClose(page)
      // A "nothing happened" check.
      await new Promise((resolve) => setTimeout(resolve, NO_TOOLTIP_MS))
      assert.equal(await page.locator('wa-tooltip[open]').count(), 0)
    })
  }

  it('shows no tooltip for the button View focuses as it opens', async (t) => {
    const page = await open(t)
    await hoverTooltip(page, controlButton(page, 'Try'))
    await page.mouse.move(0, 0)
    await openView(page)
    // A "nothing happened" check.
    await new Promise((resolve) => setTimeout(resolve, NO_TOOLTIP_MS))
    assert.equal(await page.locator('wa-tooltip[open]').count(), 0)
  })

  it('shows a tooltip again on a hover after the dialog has closed', async (t) => {
    const page = await open(t)
    await openSettings(page)
    await closeSettings(page)
    await page.mouse.move(0, 0)
    // The quiet window is the rule under test, so it is waited out and then hovered once. Load only makes the wait longer.
    await new Promise((resolve) => setTimeout(resolve, NO_TOOLTIP_MS))
    await controlButton(page, 'Try').hover()
    await settleTo(() => page.locator('wa-tooltip[open]').count(), 1)
  })

  it('leaves a click to what it lies over', async (t) => {
    const page = await open(t)
    const tooltip = await hoverTooltip(page, controlButton(page, 'Try'))
    const under = await tooltip.evaluate((host) => {
      const { x, y, width, height } = host.shadowRoot.querySelector('[part~="body"]').getBoundingClientRect()
      return document.elementFromPoint(x + width / 2, y + height / 2).localName
    })
    assert.notEqual(under, 'wa-tooltip')
  })

  it('says what Try does', async (t) => {
    const page = await open(t)
    const tooltip = await hoverTooltip(page, controlButton(page, 'Try'))
    assert.equal(await tooltip.textContent(), 'Enter a guess you can keep or discard')
  })
})
