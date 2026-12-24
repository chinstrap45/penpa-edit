// The solve page's tooltips: the cards' look in both themes, and a shortcut drawn as keycaps that assistive tech still reads
// as the keys' names joined by "+" (#629).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, addContrastHelpers, animationsDone, barButton, closeSettings, computedColour, hoverUntilTooltip, NO_TOOLTIP_MS, openCardsMenu, openSettings, openSolvePage, setTheme, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { settleTo } from './settle.mjs'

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
// 100 characters of title and 30 of author: more than one line of the widest tooltip.
const LONG_HEADING = { title: 'The extraordinarily long and winding title of a small puzzle that goes on and on past any tooltip', author: 'Bartholomew Featherstonehaugh3' }

async function open (t, options) {
  const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, options)
  t.after(() => context.close())
  return page
}

// Hovers `target` and returns once its tooltip is the one open and has faded in.
async function hoverTooltip (page, target) {
  await page.mouse.move(0, 0)
  await settleTo(() => page.locator('wa-tooltip[open]').count(), 0)
  await hoverUntilTooltip(page, () => target.hover({ force: true }))
  await settleTo(() => page.locator('wa-tooltip[open]').count(), 1)
  await animationsDone(page)
  return page.locator('wa-tooltip[open]')
}

// Runs in the page, on a wa-tooltip: what its box is drawn as.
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

// Runs in the page, on a wa-tooltip: how each keycap is coloured, and how wide each "+" between them is drawn.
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

// Runs in the page: the contrast of each tooltip text against the ground it is drawn on.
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

// Every name Chromium's accessibility tree gives a node it does not ignore.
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
      const tooltip = await hoverTooltip(page, barButton(page, 'Try'))
      const { width, height, ground, ink, edge, shadow, ...look } = await tooltip.evaluate(lookInPage)
      assert.deepEqual(look, { fontSize: '13px', padding: '4px 8px', radius: '6px', border: '1px solid', arrow: false })
      assert.ok(width <= MAX_WIDTH_PX, `${width}px wide`)
      assert.deepEqual({ ground, ink, edge }, await computedColours(page, COLOURS[theme]))
      assert.notEqual(shadow, 'none')
      const keyed = await hoverTooltip(page, barButton(page, 'Undo'))
      const cap = await computedColours(page, KEYCAP_COLOURS[theme])
      assert.deepEqual(await keyed.evaluate(keycapsInPage), { caps: [cap, cap], joins: [0] })
      for (const ratio of await keyed.evaluate(contrastsInPage)) assert.ok(ratio >= WCAG_AA_TEXT, `contrast ${ratio.toFixed(2)}`)
    })
  }

  it('draws a shortcut as keycaps, and assistive tech still reads it', async (t) => {
    const page = await open(t)
    const buttons = [['Undo', ['Ctrl', 'Z'], 'Undo Ctrl+Z'], ['Redo', ['Ctrl', 'Y'], 'Redo Ctrl+Y'], ['Pause', ['F4'], 'Pause F4']]
    for (const [name, keys, spoken] of buttons) {
      const host = barButton(page, name)
      const tooltip = page.locator(`wa-tooltip[for="${await host.getAttribute('id')}"]`)
      assert.deepEqual(await tooltip.locator('kbd').allTextContents(), keys, name)
      assert.equal(await tooltip.textContent(), spoken, name)
      // A closed tooltip is in no accessibility tree, so each is read while it shows.
      await hoverTooltip(page, host)
      const names = await spokenNames(page)
      assert.ok(names.includes(spoken), `${spoken} is in ${names.filter(Boolean).join(' | ')}`)
    }
  })

  // Both close with the focus handed back to what opened them and the pointer still on it.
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
    }
  }
  for (const [name, openAndClose] of Object.entries(CLOSED)) {
    it(`shows no tooltip once ${name} has closed`, async (t) => {
      const page = await open(t)
      // A tooltip that does show proves the page is past the welcome's quiet window.
      await hoverTooltip(page, barButton(page, 'Try'))
      await openAndClose(page)
      // A "nothing happened" check.
      await new Promise((resolve) => setTimeout(resolve, NO_TOOLTIP_MS))
      assert.equal(await page.locator('wa-tooltip[open]').count(), 0)
    })
  }

  it('shows a tooltip again on a hover after the dialog has closed', async (t) => {
    const page = await open(t)
    await openSettings(page)
    await closeSettings(page)
    await page.mouse.move(0, 0)
    // The quiet window is the rule under test, so it is waited out and then hovered once. Load only makes the wait longer.
    await new Promise((resolve) => setTimeout(resolve, NO_TOOLTIP_MS))
    await barButton(page, 'Try').hover()
    await settleTo(() => page.locator('wa-tooltip[open]').count(), 1)
  })

  it('says what Try does', async (t) => {
    const page = await open(t)
    const tooltip = await hoverTooltip(page, barButton(page, 'Try'))
    assert.equal(await tooltip.textContent(), 'Enter a guess you can keep or discard')
  })

  it('wraps a long heading within the same width', async (t) => {
    const page = await open(t, { contextOptions: { viewport: { width: 900, height: 700 } } })
    await page.evaluate(({ title, author }) => {
      document.querySelector('.ui-heading h1').classList.remove('ui-sr-only')
      document.querySelector('.ui-heading h1').textContent = title
      document.querySelector('.ui-author').textContent = `by ${author}`
    }, LONG_HEADING)
    await settleTo(() => page.locator('.ui-heading.is-cut').count(), 1)
    const tooltip = await hoverTooltip(page, page.locator('.ui-heading'))
    const { width, height } = await tooltip.evaluate(lookInPage)
    assert.equal(width, MAX_WIDTH_PX, 'a wrapped heading fills the width')
    assert.ok(height > 40, `${height}px high: the heading takes more than one line`)
  })
})
