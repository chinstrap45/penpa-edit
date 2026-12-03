// The solve page in both themes: the board's ground is dark in the dark theme, the Board label and every card's text
// meet WCAG AA (4.5:1), and the top-bar buttons keep a visible shape, disabled ones included. Colours are read from the
// page's computed styles and the board's pixels, so a CSS change that looks wrong fails here.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { animationsDone, boardCanvasInPage, computedColour, contrastHelpersInPage, groundOfInPage, makeNumberSolveLink, opacityOfInPage, openSolvePage, useBrowser, showSection, useTool, waitForDesk, WCAG_AA_TEXT, WCAG_GRAPHIC, setTheme } from './page.mjs'
import { DARK_LETTER, FIRST_SIX } from './pin-colour-values.mjs'
import { openList, presetList } from './pin-card.mjs'
import { settle, settleTo } from './settle.mjs'

const browser = useBrowser()

const BUTTON_AGAINST_BAR = 1.25
const HOVER_AGAINST_REST = 1.15
const DARK_BUTTON_LUMINANCE = 0.15
const MIN_MARK_SHARE = 0.005
const DARK_GROUND_LUMINANCE = 0.1

const TOOLS = [{ mode: 'surface' }, { mode: 'multicolor' }, { mode: 'number', submode: '1' }]

async function openIn (theme) {
  const opened = await openSolvePage(browser(), await makeNumberSolveLink(browser()))
  await opened.page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}; window.__groundOf = ${groundOfInPage}; window.__opacityOf = ${opacityOfInPage}; window.__boardCanvas = ${boardCanvasInPage}` })
  await setTheme(opened.page, theme)
  // The colours ease to the new theme's; read them only once the easing is over.
  await animationsDone(opened.page)
  return opened
}

describe('the board in the dark theme', () => {
  it('has a dark ground, and its grid still stands out from it', async () => {
    const { context, page } = await openIn('dark')
    const read = await page.evaluate((graphic) => {
      const { parse, over, luminance, ratio } = window.__helpers()
      const canvas = window.__boardCanvas()
      const ground = window.__groundOf(canvas, parse, over)
      // The canvas is transparent where nothing is drawn, so the picture is the canvas over its ground.
      const flat = document.createElement('canvas')
      flat.width = canvas.width
      flat.height = canvas.height
      const ctx = flat.getContext('2d')
      ctx.fillStyle = `rgb(${ground.slice(0, 3).join(',')})`
      ctx.fillRect(0, 0, flat.width, flat.height)
      ctx.drawImage(canvas, 0, 0)
      const data = ctx.getImageData(0, 0, flat.width, flat.height).data
      let sampled = 0
      let marks = 0
      for (let i = 0; i < data.length; i += 28) {
        sampled++
        if (ratio([data[i], data[i + 1], data[i + 2]], ground) >= graphic) marks++
      }
      return { ground: luminance(ground), markShare: marks / sampled }
    }, WCAG_GRAPHIC)
    assert.ok(read.ground < DARK_GROUND_LUMINANCE, `board ground luminance ${read.ground}`)
    assert.ok(read.markShare >= MIN_MARK_SHARE, `only ${read.markShare} of the board stands out from its ground at ${WCAG_GRAPHIC}:1`)
    await context.close()
  })

  it('stays white in the light theme', async () => {
    const { context, page } = await openIn('light')
    const ground = await page.evaluate(() => {
      const { parse, over } = window.__helpers()
      return window.__groundOf(window.__boardCanvas(), parse, over)
    })
    assert.deepEqual(ground, [255, 255, 255, 255])
    await context.close()
  })
})

function lowContrastTextInPage (minRatio) {
  const { parse, over, ratio } = window.__helpers()
  const texts = [...document.querySelectorAll('.ui-card *, .ui-bar *')].filter((n) =>
    n.checkVisibility({ opacityProperty: true }) && !n.closest('.ui-sr-only') && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) &&
    // A card header button's one glyph is an icon, held to a graphic's contrast (solve-polish.live.mjs).
    !(n.closest('.ui-head wa-button') && n.textContent.trim().length === 1))
  return texts.flatMap((n) => {
    const ground = window.__groundOf(n, parse, over)
    const [red, green, blue, alpha] = parse(getComputedStyle(n).color)
    const r = ratio(over([red, green, blue, alpha * window.__opacityOf(n)], ground), ground)
    return r < minRatio ? [`${n.className || n.tagName} "${n.textContent.trim().slice(0, 30)}" ${r.toFixed(2)}`] : []
  })
}

for (const theme of ['light', 'dark']) {
  describe(`text contrast in the ${theme} theme`, () => {
    it('the Board label and every card text meet 4.5:1, for each style of three tools', async () => {
      const { context, page } = await openIn(theme)
      await page.addScriptTag({ content: `window.__lowContrast = ${lowContrastTextInPage}` })
      const lowContrast = async () => {
        // A tool change flashes its name in and out; the flash is not the card's text.
        await animationsDone(page)
        return settle(() => page.evaluate((min) => window.__lowContrast(min), WCAG_AA_TEXT), [])
      }
      assert.deepEqual(await lowContrast(), [], 'on opening')
      for (const tool of TOOLS) {
        await page.evaluate((t) => engine.setTool(t), tool)
        const styles = page.locator('.ui-stylebtn')
        for (let i = 0, n = await styles.count(); i < n; i++) {
          await styles.nth(i).click()
          assert.deepEqual(await lowContrast(), [], `${JSON.stringify(tool)}, style button ${i}`)
        }
      }
      await context.close()
    })
  })
}

describe('top-bar buttons', () => {
  for (const theme of ['light', 'dark']) {
    it(`keep a visible shape, a findable disabled icon and a hover change in the ${theme} theme`, async () => {
      const { context, page } = await openIn(theme)
      const buttons = page.locator('.ui-bar wa-button')
      const count = await buttons.count()
      assert.ok(count >= 4, 'the bar has its buttons')
      const read = (i) => buttons.nth(i).evaluate((node) => {
        const { parse, over, ratio } = window.__helpers()
        const base = node.shadowRoot.querySelector('[part~="base"]')
        const bar = document.querySelector('.ui-bar')
        const barGround = window.__groundOf(bar, parse, over)
        // A disabled button is dimmed on the host, not on the base.
        const dim = (c) => [c[0], c[1], c[2], c[3] * window.__opacityOf(base)]
        const fill = over(dim(parse(getComputedStyle(base).backgroundColor)), barGround)
        const icon = over(dim(parse(getComputedStyle(base).color)), fill)
        return { name: node.textContent.trim(), disabled: node.hasAttribute('disabled'), shape: ratio(fill, barGround), icon: ratio(icon, fill) }
      })
      const icons = { disabled: [], enabled: [] }
      for (let i = 0; i < count; i++) {
        const b = await read(i)
        icons[b.disabled ? 'disabled' : 'enabled'].push(b.icon)
        if (b.name === 'Undo' || b.name === 'Redo') assert.ok(b.disabled, `${b.name} starts disabled`)
        assert.ok(b.shape >= BUTTON_AGAINST_BAR, `${b.name}: fill against the bar ${b.shape.toFixed(2)}:1 (${theme})`)
        assert.ok(b.icon >= WCAG_GRAPHIC, `${b.name}${b.disabled ? ' (disabled)' : ''}: icon against its fill ${b.icon.toFixed(2)}:1 (${theme})`)
      }
      assert.ok(icons.disabled.length > 0, 'a disabled button was measured')
      assert.ok(Math.max(...icons.disabled) < Math.min(...icons.enabled), `a disabled icon (${icons.disabled}) looks dimmer than every enabled one (${icons.enabled})`)

      const restart = page.locator('.ui-bar wa-button', { hasText: 'Restart' })
      const fillOf = () => restart.evaluate((node) => {
        const { parse } = window.__helpers()
        const fill = parse(getComputedStyle(node.shadowRoot.querySelector('[part~="base"]')).backgroundColor)
        return fill.slice(0, 3)
      })
      const rest = await fillOf()
      await restart.hover()
      const hoverRatio = () => fillOf().then((hovered) => page.evaluate(([a, b]) => window.__helpers().ratio(a, b), [rest, hovered]))
      // The fill eases to its hover colour, so wait for the ratio to arrive rather than for the first change.
      const reached = await settle(async () => (await hoverRatio()) >= HOVER_AGAINST_REST, true)
      assert.ok(reached, `hover fill against rest ${(await hoverRatio()).toFixed(2)}:1 (${theme})`)
      await context.close()
    })
  }
})

// The least relative luminance a pin colour may have: under it hues darken toward one another and are hard to tell apart at chip
// size. The darkest of Chris's six, plum, is about 0.137.
const PIN_MIN_LUMINANCE = 0.13
const PINS = 24
// An unclipped channel this far outside 0 to 1 is rounding.
const GAMUT_SLACK = 0.001

async function openWithPins (theme) {
  const opened = await openIn(theme)
  const { page } = opened
  await page.evaluate((n) => {
    const keys = Object.keys(localStorage).filter((key) => localStorage.getItem(key).includes('"pins"'))
    if (keys.length !== 1) throw new Error(`expected one saved pin set, found ${keys.length}`)
    const pins = engine.listTools().slice(0, n).map(({ mode, submode }) => ({ mode, submode, style: null }))
    localStorage.setItem(keys[0], JSON.stringify({ pins }))
  }, PINS)
  await page.reload()
  await waitForDesk(page)
  await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}; window.__groundOf = ${groundOfInPage}` })
  await animationsDone(page)
  return opened
}

const readPinsInPage = () => {
  const { parse, over, luminance, ratio } = window.__helpers()
  return [...document.querySelectorAll('.ui-pins .ui-chip')].map((chip) => {
    const value = getComputedStyle(chip).getPropertyValue('--ui-pin-colour').trim()
    if (!value) throw new Error('a chip has no --ui-pin-colour')
    // A colour converted to sRGB keeps its channels unclipped, so one outside the gamut shows below 0 or above 1.
    const probe = chip.appendChild(document.createElement('i'))
    probe.style.color = `color(from ${value} srgb r g b)`
    const channels = getComputedStyle(probe).color.match(/^color\(srgb (\S+) (\S+) (\S+)\)$/).slice(1).map(Number)
    probe.remove()
    const ground = window.__groundOf(chip, parse, over)
    const text = over(parse(getComputedStyle(chip.querySelector('.ui-chip-main')).color), ground)
    const tab = getComputedStyle(chip.querySelector('.ui-chip-num'))
    return {
      name: chip.innerText,
      channels,
      luminance: luminance(parse(value)),
      letter: ratio(parse(tab.color), parse(tab.backgroundColor)),
      text: ratio(text, ground),
      tab: tab.backgroundColor,
      ink: tab.color
    }
  })
}

describe('pin colours', () => {
  for (const theme of ['light', 'dark']) {
    it(`are mid-light, inside sRGB, hold a letter on their tabs, and leave each chip's text readable, for ${PINS} pins in the ${theme} theme`, async () => {
      const { context, page } = await openWithPins(theme)
      const chips = await page.evaluate(readPinsInPage)
      assert.equal(chips.length, PINS, 'every pin has a chip')
      assert.deepEqual(chips.filter((c) => c.letter < WCAG_AA_TEXT).map((c) => `${c.name} ${c.letter.toFixed(2)}`), [], 'the letter on each tab')
      assert.deepEqual(chips.filter((c) => c.channels.some((v) => v < -GAMUT_SLACK || v > 1 + GAMUT_SLACK)).map((c) => `${c.name} ${c.channels}`), [], 'every colour is one sRGB holds')
      assert.deepEqual(chips.filter((c) => c.luminance < PIN_MIN_LUMINANCE).map((c) => `${c.name} ${c.luminance.toFixed(3)}`), [], 'no pin colour is dark')
      assert.deepEqual(chips.filter((c) => c.text < WCAG_AA_TEXT).map((c) => `${c.name} ${c.text.toFixed(2)}`), [], 'each chip\'s text on its own ground')
      assert.equal(new Set(chips.map((c) => c.tab)).size, chips.length, 'each chip\'s tab is its own colour')
      await context.close()
    })

    it(`shows the first six, in order, on the chips, the Board label's tab and the board frame in the ${theme} theme`, async () => {
      const { context, page } = await openWithPins(theme)
      const want = []
      for (const [colour, letter] of FIRST_SIX) {
        want.push([await computedColour(page, colour), await computedColour(page, letter)])
      }
      const chips = await page.evaluate(readPinsInPage)
      assert.deepEqual(chips.slice(0, FIRST_SIX.length).map((c) => [c.tab, c.ink]), want)
      const pins = await page.evaluate(() => window.pinList.list.snapshot())
      for (const [i, [colour, letter]] of want.entries()) {
        await useTool(page, { mode: pins[i].mode, submode: pins[i].submode })
        const readBoard = () => page.evaluate(() => {
          const tab = getComputedStyle(document.querySelector('[data-testid="board-tool-name"] .ui-chip-num'))
          return [tab.backgroundColor, tab.color, getComputedStyle(document.querySelector('.ui-card-board')).outlineColor]
        })
        await settleTo(readBoard, [colour, letter, colour], `pin ${i}`)
      }
      await context.close()
    })

    it(`writes the flashed name of a dark-letter pin in that letter, at ${WCAG_AA_TEXT}:1 over the white board, in the ${theme} theme`, async () => {
      const { context, page } = await openWithPins(theme)
      const pins = await page.evaluate(() => window.pinList.list.snapshot())
      const dark = await computedColour(page, DARK_LETTER)
      for (const [i, [, letter]] of FIRST_SIX.entries()) {
        if (letter !== DARK_LETTER) continue
        await useTool(page, { mode: pins[i].mode, submode: pins[i].submode })
        const flash = await page.evaluate(() => {
          const { parse, over, ratio } = window.__helpers()
          const style = getComputedStyle(document.querySelector('.ui-flash'))
          const ground = over(parse(style.backgroundColor), [255, 255, 255, 255])
          return { ink: style.color, ratio: ratio(parse(style.color), ground) }
        })
        assert.equal(flash.ink, dark, `pin ${i}`)
        assert.ok(flash.ratio >= WCAG_AA_TEXT, `pin ${i}: ${flash.ratio.toFixed(2)}:1`)
      }
      await context.close()
    })

    it(`holds the note beside "Puzzle defaults" in the preset list at ${WCAG_AA_TEXT}:1 in the ${theme} theme`, async () => {
      const { context, page } = await openIn(theme)
      await openList(page)
      const note = await presetList(page).locator('.ui-entry-note').evaluate((node) => {
        const { parse, over, ratio } = window.__helpers()
        const ground = window.__groundOf(node, parse, over)
        return ratio(over(parse(getComputedStyle(node).color), ground), ground)
      })
      assert.ok(note >= WCAG_AA_TEXT, `${note.toFixed(2)}:1`)
      await context.close()
    })
  }

  it('are measured right by the UI\'s own luminance, which reads an oklch() colour', async () => {
    const { context, page } = await openIn('light')
    const [gold, white] = await page.evaluate(() => ['oklch(0.64 0.13 82)', 'oklch(1 0 0)'].map(window.uiKit.luminance))
    assert.equal(gold.toFixed(2), '0.26')
    assert.equal(white.toFixed(2), '1.00')
    await context.close()
  })
})

describe('the dark theme elsewhere', () => {
  it('rings every colour swatch in light, so a dark one shows on its button', async () => {
    const { context, page } = await openIn('dark')
    await page.evaluate(() => engine.setTool({ mode: 'surface' }))
    const rings = await page.evaluate(() => {
      const { parse, over, ratio } = window.__helpers()
      return [...document.querySelectorAll('.ui-stylebtn .ui-swatch')].map((swatch) => {
        const button = swatch.closest('.ui-stylebtn')
        const ground = window.__groundOf(button, parse, over)
        return ratio(over(parse(getComputedStyle(swatch).stroke), ground), ground)
      })
    })
    assert.ok(rings.length > 0, 'the Surface tool has swatches')
    assert.deepEqual(rings.filter((r) => r < WCAG_GRAPHIC), [], 'every ring against its button')
    await context.close()
  })

  function dialogButtonsInPage () {
    const { parse, over, luminance, ratio } = window.__helpers()
    const buttons = [...document.querySelectorAll('wa-dialog[open] wa-button')].filter((b) => b.checkVisibility())
    return buttons.map((node) => {
      const base = node.shadowRoot.querySelector('[part~="base"]')
      const opacity = window.__opacityOf(base)
      const dim = (c) => [c[0], c[1], c[2], c[3] * opacity]
      const ground = window.__groundOf(node, parse, over)
      const fill = over(dim(parse(getComputedStyle(base).backgroundColor)), ground)
      const text = over(dim(parse(getComputedStyle(base).color)), fill)
      return { name: node.textContent.trim(), variant: node.getAttribute('variant'), disabled: node.hasAttribute('disabled'), fill: luminance(fill), text: ratio(text, fill) }
    })
  }

  it('the Settings dialog buttons, and the confirm dialog that Clear opens, are not light slabs and read at 4.5:1', async () => {
    const { context, page } = await openIn('dark')
    await page.addScriptTag({ content: `window.__dialogButtons = ${dialogButtonsInPage}` })
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialogButtons = () => settle(() => page.evaluate(() => window.__dialogButtons()), null)
    const inSettings = []
    for (const section of ['Progress', 'Page', 'Help']) {
      await showSection(page, section)
      await animationsDone(page)
      inSettings.push(...await dialogButtons())
    }
    const neutral = inSettings.filter((b) => !b.variant || b.variant === 'neutral')
    assert.ok(neutral.length >= 2, `the dialog has neutral buttons: ${JSON.stringify(inSettings)}`)
    assert.deepEqual(neutral.filter((b) => b.fill >= DARK_BUTTON_LUMINANCE).map((b) => b.name), [], 'no neutral button is a light slab')
    // A disabled button is dimmed on purpose, so it is held to the graphic bar, as in the top bar.
    assert.deepEqual(inSettings.filter((b) => b.text < (b.disabled ? WCAG_GRAPHIC : WCAG_AA_TEXT)).map((b) => `${b.name} ${b.text.toFixed(2)}`), [], 'settings button text at 4.5:1')

    await showSection(page, 'Progress')
    await page.locator('wa-dialog[open] wa-button[variant="danger"]').first().click()
    await page.locator('wa-dialog[open][label*="Clear"] wa-button').first().waitFor()
    await animationsDone(page)
    const confirm = await page.evaluate(() => [...document.querySelectorAll('wa-dialog[label*="Clear"] wa-button')].length)
    assert.equal(confirm, 2, 'the confirm dialog has Cancel and Clear')
    const inConfirm = (await dialogButtons()).filter((b) => b.name === 'Clear progress' || b.name === 'Cancel' || /^Keep|^Cancel/.test(b.name))
    assert.equal(inConfirm.length, 2, 'the confirm dialog buttons were measured')
    assert.deepEqual(inConfirm.filter((b) => b.text < WCAG_AA_TEXT).map((b) => `${b.name} ${b.text.toFixed(2)}`), [], 'confirm button text at 4.5:1')
    await context.close()
  })
})
