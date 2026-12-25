// The solve page's cards: one accent blue, shared text and corner sizes, a preset list as wide as its row with a fade
// while there is more to scroll, and a white Board card in the light theme.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, animationsDone, computedColour, newBoardSolveLink, openCardsMenu, openSettings, showSection, openSolvePage, SELECTION_BLUE, setTheme, textRatio, useBrowser, WCAG_AA_TEXT, WCAG_GRAPHIC, SITE_NAME } from './page.mjs'
import { choosePreset, closed, openList, pinnedCard, presetList, PIN_TAB_SET, saveButton, savePreset, nameField } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const ACCENT = SELECTION_BLUE
const ACCENT_LIGHT = 'oklch(0.7 0.11 255)'
const RING = { light: ACCENT, dark: ACCENT_LIGHT }
const FADE_PX = '36px'
// Too short for the whole preset list under the Pinned card, so it has more to scroll.
const SHORT_DESK = { contextOptions: { viewport: { width: 1400, height: 700 } } }

async function open (t, theme, options) {
  const opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), PIN_TAB_SET), options)
  t.after(() => opened.context.close())
  await addContrastHelpers(opened.page)
  await setTheme(opened.page, theme)
  await animationsDone(opened.page)
  return opened.page
}

const styleOf = (locator, props, part) => locator.evaluate((node, [keys, name]) => {
  const target = name ? node.shadowRoot.querySelector(`[part~="${name}"]`) : node
  return Object.fromEntries(keys.map((k) => [k, getComputedStyle(target)[k]]))
}, [props, part])

// Focuses `locator` as a keyboard does, and waits for its ring in `want`, at a graphic's contrast against what it is drawn
// on: the element's own ground for a ring drawn inside it, its parent's for one drawn outside.
async function assertRing (page, locator, want, name, part) {
  await page.keyboard.press('Shift')
  // A control not yet drawn takes no focus, so focus is tried until it lands. One the page then takes away is not given back.
  await settleTo(async () => {
    await locator.focus()
    return locator.evaluate((node) => node.matches(':focus-within'))
  }, true, `${name} takes focus`, { patient: true })
  let ring
  await settleTo(async () => {
    await animationsDone(page)
    ring = await locator.evaluate((node, shadowPart) => {
      const target = shadowPart ? node.shadowRoot.querySelector(`[part~="${shadowPart}"]`) : node
      const style = getComputedStyle(target)
      const { parse, over, ratio } = window.__helpers()
      const inside = parseFloat(style.outlineOffset) < 0
      const ground = window.__groundOf(inside ? target : target.parentElement ?? target.getRootNode().host, parse, over)
      return { style: style.outlineStyle, colour: style.outlineColor, ratio: ratio(over(parse(style.outlineColor), ground), ground) }
    }, part)
    return [ring.style, ring.colour]
  }, ['solid', await computedColour(page, want)], name, { patient: true })
  assert.ok(ring.ratio >= WCAG_GRAPHIC, `${name}: the ring is ${ring.ratio.toFixed(2)}:1`)
}

for (const theme of ['light', 'dark']) {
  describe(`the accent blue, ${theme} theme`, () => {
    it('fills a brand button and a switch that is on', async (t) => {
      const page = await open(t, theme, { welcome: true })
      const accent = await computedColour(page, ACCENT)
      const start = page.locator('wa-button[variant="brand"]', { hasText: 'Start solving' })
      await page.getByRole('dialog', { name: `Welcome to ${SITE_NAME}` }).waitFor()
      await animationsDone(page)
      assert.deepEqual(await styleOf(start, ['backgroundColor', 'color'], 'base'), { backgroundColor: accent, color: await computedColour(page, 'oklch(1 0 0)') })
      await start.click()
      await page.getByRole('dialog', { name: `Welcome to ${SITE_NAME}` }).waitFor({ state: 'hidden' })
      await openSettings(page)
      await animationsDone(page)
      const on = (await showSection(page, 'Board')).locator('wa-switch').first()
      await on.evaluate(async (node) => { node.checked = true; await node.updateComplete })
      await animationsDone(page)
      assert.equal((await styleOf(on, ['backgroundColor'], 'control')).backgroundColor, accent)
    })

    it('fills the preset name form\'s Save in the accent', async (t) => {
      const page = await open(t, theme)
      await saveButton(page).click()
      await nameField(page).fill('Pair')
      const save = pinnedCard(page).locator('wa-button[variant="brand"]')
      await save.waitFor()
      await animationsDone(page)
      assert.deepEqual(await styleOf(save, ['backgroundColor', 'color'], 'base'), { backgroundColor: await computedColour(page, ACCENT), color: await computedColour(page, 'oklch(1 0 0)') })
    })

    it('rings a Cards menu item in the theme\'s ring accent at 3:1 or more', async (t) => {
      const page = await open(t, theme)
      await openCardsMenu(page)
      await animationsDone(page)
      await page.keyboard.press('ArrowDown')
      const item = page.locator('wa-dropdown-item:focus')
      await item.waitFor()
      const ring = await item.evaluate((node) => {
        const style = getComputedStyle(node)
        const { parse, over, ratio } = window.__helpers()
        const menu = node.parentElement.shadowRoot.querySelector('[part~="menu"]')
        const ground = window.__groundOf(menu, parse, over)
        return { style: style.outlineStyle, colour: style.outlineColor, ratio: ratio(over(parse(style.outlineColor), ground), ground) }
      })
      assert.deepEqual([ring.style, ring.colour], ['solid', await computedColour(page, RING[theme])])
      assert.ok(ring.ratio >= WCAG_GRAPHIC, `the ring is ${ring.ratio.toFixed(2)}:1`)
    })

    it('rings keyboard focus on the bar, the cards and a dialog at 3:1 or more', async (t) => {
      const page = await open(t, theme)
      const ring = RING[theme]
      // The bar is dark in both themes, so its rings are the light accent in both.
      await assertRing(page, page.locator('.ui-bar wa-button:not([disabled]):visible').first(), ACCENT_LIGHT, 'a bar button', 'base')
      await assertRing(page, pinnedCard(page).locator('.ui-chip-main').first(), ring, 'a pin')
      await assertRing(page, page.getByRole('region', { name: 'Mode' }).getByRole('combobox', { name: 'Tool' }), ring, 'the tool field')
      await page.keyboard.press('Escape')
      const dialog = await openSettings(page)
      await animationsDone(page)
      await assertRing(page, dialog.locator('wa-switch').first(), ring, 'a switch', 'control')
    })

    it('draws the chosen style\'s ring in the ring accent', async (t) => {
      const page = await open(t, theme)
      await page.evaluate(() => engine.setTool({ mode: 'line', submode: '1' }))
      const chosen = page.getByRole('region', { name: 'Mode' }).locator('.ui-stylebtn[aria-pressed="true"]').first()
      await chosen.waitFor()
      await animationsDone(page)
      const want = await computedColour(page, RING[theme])
      await settleTo(async () => (await styleOf(chosen, ['borderTopColor'])).borderTopColor, want)
    })

    it('keeps the preset undo\'s link at 4.5:1 or more', async (t) => {
      const page = await open(t, theme)
      await choosePreset(page, 'Slitherlink')
      const undo = pinnedCard(page).locator('.ui-undo-btn')
      const ratio = await textRatio(undo)
      assert.ok(ratio >= WCAG_AA_TEXT, `the link is ${ratio.toFixed(2)}:1`)
    })
  })
}

const fadeOf = (page) => presetList(page).evaluate((list) => {
  const after = getComputedStyle(list, '::after')
  return after.content === 'none' ? null : { height: after.height, clicks: after.pointerEvents }
})

describe('the preset list', () => {
  const GROUND = { light: 'oklch(1 0 0)', dark: 'oklch(0.2844 0.0158 264.28)' }
  for (const theme of ['light', 'dark']) {
    it(`fades into its own ground in the ${theme} theme`, async (t) => {
      const page = await open(t, theme, SHORT_DESK)
      await openList(page)
      const ground = await computedColour(page, GROUND[theme])
      await settleTo(async () => (await fadeOf(page))?.height, FADE_PX)
      const read = await presetList(page).evaluate((list) => ({ ground: getComputedStyle(list).backgroundColor, fade: getComputedStyle(list, '::after').backgroundImage }))
      assert.equal(read.ground, ground)
      assert.ok(read.fade.includes(`${ground} 85%`), read.fade)
    })
  }

  it('opens as wide as the whole preset row, with a shadow', async (t) => {
    const page = await open(t, 'light')
    await openList(page)
    const row = await pinnedCard(page).locator('.ui-preset-row').first().boundingBox()
    const list = await presetList(page).boundingBox()
    assert.deepEqual([Math.round(list.x), Math.round(list.width)], [Math.round(row.x), Math.round(row.width)])
    assert.match((await styleOf(presetList(page), ['boxShadow'])).boxShadow, / 0px 8px 24px/)
  })

  it('fades its last 36px only while there is more to scroll, and its last row takes a click', async (t) => {
    const page = await open(t, 'light', SHORT_DESK)
    await savePreset(page, 'Mine')
    await openList(page)
    await settleTo(() => fadeOf(page), { height: FADE_PX, clicks: 'none' })
    await presetList(page).evaluate((list) => { list.scrollTop = list.scrollHeight })
    await settleTo(() => fadeOf(page), null)
    await presetList(page).evaluate((list) => { list.scrollTop = 0 })
    await settleTo(() => fadeOf(page), { height: FADE_PX, clicks: 'none' })
    const last = presetList(page).getByRole('option').last()
    const name = await last.innerText()
    await last.click()
    await closed(page)
    await pinnedCard(page).locator('.ui-undo-bar').getByText(`Loaded “${name}”.`).waitFor()
  })

  it('has no fade when everything shows', async (t) => {
    const page = await open(t, 'light')
    await openList(page)
    await pinnedCard(page).getByRole('combobox', { name: 'Pin presets' }).fill('masyu')
    await settleTo(() => fadeOf(page), null)
  })
})

describe('the cards\' sizes and grounds', () => {
  const radius = async (locator) => (await styleOf(locator, ['borderTopLeftRadius'])).borderTopLeftRadius
  const size = async (locator) => (await styleOf(locator, ['fontSize'])).fontSize

  it('draw the Board\'s frame 2px wide', async (t) => {
    const page = await open(t, 'light')
    assert.equal((await styleOf(page.locator('.ui-card-board'), ['outlineWidth'])).outlineWidth, '2px')
  })

  it('use the shared text sizes and corners', async (t) => {
    const page = await open(t, 'light')
    const mouse = page.getByRole('region', { name: 'Mouse' })
    assert.deepEqual({
      heading: await size(mouse.getByRole('heading', { level: 3 })),
      clock: await size(page.getByRole('timer')),
      card: await radius(page.locator('.ui-card-board')),
      chip: await radius(pinnedCard(page).locator('.ui-chip').first())
    }, { heading: '16px', clock: '16px', card: '10px', chip: '6px' })
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    const paused = page.getByRole('region', { name: 'Paused' })
    await paused.waitFor()
    assert.deepEqual([await size(paused), await radius(paused)], ['22px', '10px'])
  })

  const boardGround = (page) => page.locator('.ui-card-board .ui-body').evaluate((body) => {
    const { parse, over } = window.__helpers()
    return window.__groundOf(body, parse, over)
  })

  it('put the board on a white card body in the light theme, and leave the dark theme\'s alone', async (t) => {
    const page = await open(t, 'light')
    assert.deepEqual(await boardGround(page), [255, 255, 255, 255])
    await setTheme(page, 'dark')
    await animationsDone(page)
    assert.deepEqual(await boardGround(page), [34, 37, 44, 255])
  })
})
