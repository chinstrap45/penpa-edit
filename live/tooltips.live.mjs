// The solve page's tooltips: the cards' look in both themes, and a shortcut drawn as keycaps that assistive tech still reads
// as the keys' names joined by "+" (#629).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, addContrastHelpers, animationsDone, computedColour, openSolvePage, setTheme, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const COLOURS = {
  light: { ground: 'oklch(1 0 0)', ink: 'oklch(0.3 0.015 90)', edge: 'oklch(0.85 0.018 90)' },
  dark: { ground: 'oklch(0.32 0.016 264)', ink: 'oklch(0.93 0.008 264)', edge: 'oklch(0.46 0.02 264)' }
}
const MAX_WIDTH_PX = 260
// 100 characters of title and 30 of author: more than one line of the widest tooltip.
const LONG_HEADING = { title: 'The extraordinarily long and winding title of a small puzzle that goes on and on past any tooltip', author: 'Bartholomew Featherstonehaugh3' }

async function open (t, options) {
  const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, options)
  t.after(() => context.close())
  return page
}

const barButton = (page, name) => page.locator('.ui-bar').getByRole('button', { name })

// Hovers `target` and returns once its tooltip is the one open and has faded in.
async function hoverTooltip (page, target) {
  await page.mouse.move(0, 0)
  await settleTo(() => page.locator('wa-tooltip[open]').count(), 0)
  await target.hover({ force: true })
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
    width: body.getBoundingClientRect().width,
    height: body.getBoundingClientRect().height,
    ground: style.backgroundColor,
    ink: style.color,
    edge: style.borderTopColor,
    shadow: style.boxShadow,
    arrow: Boolean(arrow) && arrow.getClientRects().length > 0
  }
}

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
      assert.deepEqual({ ground, ink, edge }, {
        ground: await computedColour(page, COLOURS[theme].ground),
        ink: await computedColour(page, COLOURS[theme].ink),
        edge: await computedColour(page, COLOURS[theme].edge)
      })
      assert.notEqual(shadow, 'none')
      const keyed = await hoverTooltip(page, barButton(page, 'Pause'))
      for (const ratio of await keyed.evaluate(contrastsInPage)) assert.ok(ratio >= WCAG_AA_TEXT, `contrast ${ratio.toFixed(2)}`)
    })
  }

  it('draws a shortcut as keycaps, and assistive tech still reads it', async (t) => {
    const page = await open(t)
    const buttons = [['Undo', ['Ctrl', 'Z'], 'Undo Ctrl+Z'], ['Redo', ['Ctrl', 'Y'], 'Redo Ctrl+Y'], ['Pause', ['F4'], 'Pause F4']]
    for (const [name, keys, spoken] of buttons) {
      const host = page.locator('.ui-bar wa-button', { has: page.locator('.ui-sr-only', { hasText: name }) })
      const tooltip = page.locator(`wa-tooltip[for="${await host.getAttribute('id')}"]`)
      assert.deepEqual(await tooltip.locator('kbd').allTextContents(), keys, name)
      assert.equal(await tooltip.textContent(), spoken, name)
      // A closed tooltip is in no accessibility tree, so each is read while it shows.
      await hoverTooltip(page, host)
      const names = await spokenNames(page)
      assert.ok(names.includes(spoken), `${spoken} is in ${names.filter(Boolean).join(' | ')}`)
    }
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
    assert.ok(width <= MAX_WIDTH_PX, `${width}px wide`)
    assert.ok(height > 40, `${height}px high: the heading takes more than one line`)
  })
})
