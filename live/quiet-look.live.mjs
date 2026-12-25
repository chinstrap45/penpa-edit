// The solve page's quiet look (#614): card header buttons, a pin's minus, the one frame round the board, the Mouse card's
// greys and keycaps, the title, the soft colour change, the joined On/Off and the timer. Colours are read as computed.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { afterChange, addContrastHelpers, animationsDone, boardCanvasInPage, computedColour, newBoardSolveLink, openSolvePage, setTheme, useBrowser, useTool, WCAG_AA_TEXT, WCAG_GRAPHIC } from './page.mjs'
import { SHOWN_MINUS_OPACITY, pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const SUDOKU = { mode: 'sudoku', submode: '1' }
const LINE = { mode: 'line', submode: '1' }
// Zoom out, Zoom in and Fit.
const ZOOM_BUTTONS = 3
const CLEAR = 'rgba(0, 0, 0, 0)'

const THEMES = {
  light: {
    faint: 'oklch(0.6 0.02 90)',
    strong: 'oklch(0.36 0.02 90)',
    ground: 'oklch(0.36 0.02 90 / 0.1)',
    headline: 'oklch(0.27 0.015 90)',
    more: 'oklch(0.45 0.015 90)',
    moreGesture: 'oklch(0.45 0.02 90)',
    track: 'oklch(0.91 0.012 90)',
    half: 'oklch(0.42 0.015 90)',
    chosenGround: 'oklch(1 0 0)',
    chosen: 'oklch(0.27 0.015 90)',
    chosenShadow: (colour) => `${colour} 0px 1px 2px 0px`,
    capEdge: 'oklch(0.8 0.02 90)',
    capGround: 'oklch(1 0 0)',
    cap: 'oklch(0.36 0.02 90)'
  },
  dark: {
    faint: 'oklch(0.6 0.015 264)',
    strong: 'oklch(0.93 0.008 264)',
    ground: 'oklch(1 0 0 / 0.1)',
    headline: 'oklch(0.93 0.008 264)',
    more: 'oklch(0.8 0.012 264)',
    moreGesture: 'oklch(0.8 0.012 264)',
    track: 'oklch(0.2 0.012 264)',
    half: 'oklch(0.76 0.012 264)',
    chosenGround: 'oklch(0.42 0.02 264)',
    chosen: 'oklch(0.96 0.006 264)',
    chosenShadow: null,
    capEdge: 'oklch(0.46 0.02 264)',
    capGround: 'oklch(0.32 0.016 264)',
    cap: 'oklch(0.9 0.008 264)'
  }
}

const coloursOf = async (page, theme) => {
  const entries = await Promise.all(Object.entries(THEMES[theme]).map(async ([key, value]) =>
    [key, typeof value === 'string' ? await computedColour(page, value) : value]))
  return Object.fromEntries(entries)
}

const open = async (drawEdges) => openSolvePage(browser(), await newBoardSolveLink(browser(), ['Sudoku Normal', 'Line Normal'], 'Put a digit in every cell.', drawEdges))

// The drawn box of a head button: its shadow `base` part.
const partLook = (button) => button.evaluate((node) => {
  const style = getComputedStyle(node.shadowRoot.querySelector('[part~="base"]'))
  return { colour: style.color, ground: style.backgroundColor, edges: [style.borderLeftColor, style.borderTopColor] }
})

const away = async (page) => {
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.activeElement?.blur())
}

// Runs in the page: the contrast of each faint header icon against what is behind it, as drawn.
const faintIconContrast = () => {
  const { parse, over, ratio } = window.__helpers()
  return [...document.querySelectorAll('.ui-head wa-button:not([disabled]):not([data-refused])')]
    .filter((node) => !node.closest('.ui-zoom') && node.getBoundingClientRect().width > 0)
    .map((node) => {
      const base = node.shadowRoot.querySelector('[part~="base"]')
      const ground = window.__groundOf(node, parse, over)
      const ink = parse(getComputedStyle(base).color)
      ink[3] *= window.__opacityOf(node)
      return { what: `${node.closest('section').getAttribute('aria-label')} ${node.textContent}`, got: ratio(over(ink, ground), ground) }
    })
}

// Runs in the page: the contrast of every piece of text in the Mouse card.
const mouseTextContrast = () => {
  const { parse, over, ratio } = window.__helpers()
  return [...document.querySelectorAll('section[aria-label="Mouse"] :is(.ui-headline, .ui-headline .ui-mode, .ui-mg, .ui-md, .ui-mg kbd)')].map((node) => {
    const ground = window.__groundOf(node, parse, over)
    const ink = parse(getComputedStyle(node).color)
    ink[3] *= window.__opacityOf(node)
    return { what: `${node.className || node.localName} ${node.textContent}`, got: ratio(over(ink, ground), ground) }
  })
}

for (const theme of ['light', 'dark']) {
  describe(`the quiet look, ${theme} theme`, () => {
    let opened
    before(async () => {
      opened = await open(true)
      await addContrastHelpers(opened.page)
      await setTheme(opened.page, theme)
      await useTool(opened.page, SUDOKU)
      await animationsDone(opened.page)
    })
    after(async () => { await opened?.context.close() })

    it('draws a header button with no box and a faint icon, full while the card or the button is pointed at or focused', async () => {
      const { page } = opened
      const want = await coloursOf(page, theme)
      const close = page.getByRole('region', { name: 'Rules' }).getByRole('button', { name: 'Close the Rules card' })
      const button = page.locator('section[aria-label="Rules"] wa-button.ui-close')
      const look = async () => { await animationsDone(page); return partLook(button) }
      await away(page)
      const patient = { patient: true }
      await settleTo(look, { colour: want.faint, ground: CLEAR, edges: [CLEAR, CLEAR] }, 'at rest', patient)
      await page.getByRole('region', { name: 'Rules' }).locator('.ui-body').hover()
      await settleTo(look, { colour: want.strong, ground: CLEAR, edges: [CLEAR, CLEAR] }, 'the card pointed at', patient)
      await button.hover()
      await settleTo(look, { colour: want.strong, ground: want.ground, edges: [CLEAR, CLEAR] }, 'the button pointed at', patient)
      await away(page)
      await close.focus()
      await settleTo(look, { colour: want.strong, ground: CLEAR, edges: [CLEAR, CLEAR] }, 'the button focused', patient)
    })

    it('keeps the zoom group\'s icons full, with and without the pointer on the Board card', async () => {
      const { page } = opened
      const want = await coloursOf(page, theme)
      const group = page.locator('.ui-zoom wa-button')
      const colours = async () => {
        await animationsDone(page)
        return Promise.all((await group.all()).map(async (button) => (await partLook(button)).colour))
      }
      const full = Array(ZOOM_BUTTONS).fill(want.strong)
      await away(page)
      await settleTo(colours, full, 'the pointer away')
      await page.getByRole('region', { name: 'Board' }).locator('.ui-body').hover()
      await settleTo(colours, full, 'the pointer on the card')
      await away(page)
      const boxes = await Promise.all((await group.all()).map(partLook))
      assert.deepEqual(boxes.map((b) => [b.ground, ...b.edges]), Array(ZOOM_BUTTONS).fill([CLEAR, CLEAR, CLEAR]))
    })

    it(`holds every faint header icon at ${WCAG_GRAPHIC}:1`, async () => {
      const { page } = opened
      await away(page)
      await animationsDone(page)
      const read = await page.evaluate(faintIconContrast)
      assert.notEqual(read.length, 0, 'there are faint icons')
      assert.deepEqual(read.filter((r) => r.got < WCAG_GRAPHIC), [])
    })

    it('draws the Mouse card\'s greys', async () => {
      const { page } = opened
      const want = await coloursOf(page, theme)
      const read = await page.evaluate(() => {
        const colour = (selector) => getComputedStyle(document.querySelector(`section[aria-label="Mouse"] ${selector}`)).color
        return { headline: colour('.ui-headline'), mode: colour('.ui-headline .ui-mode'), more: colour('.ui-mrow.is-more'), moreGesture: colour('.ui-mrow.is-more .ui-mg') }
      })
      assert.deepEqual(read, { headline: want.headline, mode: want.headline, more: want.more, moreGesture: want.moreGesture })
    })

    it(`holds the Mouse card's text at ${WCAG_AA_TEXT}:1`, async () => {
      const read = await opened.page.evaluate(mouseTextContrast)
      assert.ok(read.some((r) => r.what.startsWith('kbd')), 'a keycap is measured')
      assert.deepEqual(read.filter((r) => r.got < WCAG_AA_TEXT), [])
    })

    it('draws each modifier of a Mouse card gesture as a keycap, the "+" after it a gap', async () => {
      const { page } = opened
      const want = await coloursOf(page, theme)
      const gestures = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Mouse"] .ui-mg')]
        .map((node) => [node.textContent, [...node.querySelectorAll('kbd')].map((cap) => cap.textContent)]))
      assert.deepEqual(gestures.filter(([, caps]) => caps.length), [
        ['Ctrl/Shift+click', ['Ctrl', 'Shift']], ['Ctrl/Shift+drag', ['Ctrl', 'Shift']], ['Alt+drag', ['Alt']],
        ['Shift+digit', ['Shift']], ['Ctrl+digit', ['Ctrl']]])
      const joins = await page.locator('section[aria-label="Mouse"] .ui-mg .ui-key-join').evaluateAll((joins) => joins.map((join) => ({
        plus: getComputedStyle(join).fontSize, gap: getComputedStyle(join, '::after').content
      })))
      assert.deepEqual(joins, Array(5).fill({ plus: '0px', gap: '" "' }), 'each "+" is drawn at no size, with a gap in its place')
      const spilling = await page.locator('section[aria-label="Mouse"] .ui-mg').evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.textContent))
      assert.deepEqual(spilling, [], 'no gesture runs into its effect')
      const cap = await page.locator('section[aria-label="Mouse"] .ui-mg kbd').first().evaluate((node) => {
        const s = getComputedStyle(node)
        return {
          weight: s.fontWeight,
          em: Math.round(parseFloat(s.fontSize) / parseFloat(getComputedStyle(node.parentElement).fontSize) * 100) / 100,
          samePageFont: s.fontFamily === getComputedStyle(node.closest('.ui-root')).fontFamily,
          padding: s.padding,
          radius: s.borderRadius,
          widths: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth],
          edge: s.borderTopColor,
          ground: s.backgroundColor,
          colour: s.color
        }
      })
      assert.deepEqual(cap, { weight: '600', em: 0.9, samePageFont: true, padding: '0px 5px', radius: '4px', widths: ['1px', '1px', '2px', '1px'], edge: want.capEdge, ground: want.capGround, colour: want.cap })
    })

    it('draws "Draw on edges" as one joined control with the chosen half raised', async () => {
      const { page } = opened
      const want = await coloursOf(page, theme)
      await useTool(page, await page.evaluate(() => { const t = engine.listTools().find((x) => x.drawsOnEdges); return { mode: t.mode, submode: t.submode } }))
      await away(page)
      await animationsDone(page)
      const read = await page.evaluate(() => {
        const track = document.querySelector('.ui-edges')
        const t = getComputedStyle(track)
        const halves = [...track.querySelectorAll('.ui-edgebtn')]
        const look = (node) => {
          const s = getComputedStyle(node)
          return { height: node.getBoundingClientRect().height, border: s.borderTopWidth, radius: s.borderRadius, colour: s.color, ground: s.backgroundColor, weight: s.fontWeight, shadow: s.boxShadow }
        }
        return {
          track: { padding: t.padding, radius: t.borderRadius, ground: t.backgroundColor },
          spare: Math.round(track.getBoundingClientRect().width - halves.reduce((sum, h) => sum + h.getBoundingClientRect().width, 0)),
          chosen: look(halves.find((h) => h.getAttribute('aria-pressed') === 'true')),
          other: look(halves.find((h) => h.getAttribute('aria-pressed') === 'false'))
        }
      })
      const half = { height: 24, border: '0px', radius: '6px' }
      const shadowColour = await computedColour(page, 'oklch(0.3 0.02 90 / 0.3)')
      assert.deepEqual(read, {
        track: { padding: '2px', radius: '10px', ground: want.track },
        spare: 4,
        chosen: { ...half, colour: want.chosen, ground: want.chosenGround, weight: '600', shadow: want.chosenShadow?.(shadowColour) ?? 'none' },
        other: { ...half, colour: want.half, ground: CLEAR, weight: '400', shadow: 'none' }
      })
      await page.locator('.ui-edgebtn[aria-pressed="false"]').focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid', 'the keyboard focus ring stays')
    })
  })
}

describe('the quiet look in either theme', () => {
  let opened
  before(async () => { opened = await open() })
  after(async () => { await opened?.context.close() })

  it('shows a pin\'s minus only when wanted, and moves no label for it', async () => {
    const { page } = opened
    await page.evaluate((tool) => window.pinList.list.replace([{ ...tool, style: null }]), SUDOKU)
    await settleTo(() => pinChips(page).count(), 1)
    const chip = pinChips(page).first()
    const minus = chip.locator('.ui-chip-unpin')
    const read = async () => ({
      opacity: await minus.evaluate((node) => getComputedStyle(node).opacity),
      label: await chip.locator('.ui-chip-label').boundingBox()
    })
    await away(page)
    const rest = await read()
    assert.equal(rest.opacity, '0')
    const shownAs = async (opacity, how) => assert.deepEqual(await read(), { opacity, label: rest.label }, how)
    await chip.locator('.ui-chip-main').hover()
    await shownAs(SHOWN_MINUS_OPACITY, 'the pin hovered')
    await minus.hover()
    await shownAs('1', 'the minus hovered')
    await away(page)
    await chip.locator('.ui-chip-main').focus()
    await shownAs(SHOWN_MINUS_OPACITY, 'the pin focused')
    await page.keyboard.press('Tab')
    await shownAs('1', 'the minus focused from the keyboard')
  })

  it('draws one frame round the board and leaves the canvas where it was', async () => {
    const { page } = opened
    const canvas = await page.evaluateHandle(boardCanvasInPage)
    const box = () => canvas.evaluate((node) => { const r = node.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })
    const quiet = await page.locator('.ui-card-board .ui-body > #dvique').evaluate((node) => {
      const s = getComputedStyle(node)
      return { width: s.borderTopWidth, colour: s.borderTopColor, groundUnderIt: s.backgroundClip === 'border-box', shadow: s.boxShadow }
    })
    assert.deepEqual(quiet, { width: '1px', colour: CLEAR, groundUnderIt: false, shadow: 'none' })
    const before = await box()
    const planted = await page.addStyleTag({ content: '.ui-card-board .ui-body > * { border: 1px solid black !important; box-shadow: 0 1px 3px black !important; }' })
    assert.deepEqual(await box(), before)
    await planted.evaluate((node) => node.remove())
    await canvas.dispose()
  })

  it('draws a calmer title', async () => {
    const read = await opened.page.evaluate(() => ['.ui-title', '.ui-author'].map((selector) => {
      const s = getComputedStyle(document.querySelector(selector))
      return [s.fontSize, s.fontWeight]
    }))
    assert.deepEqual(read, [['22px', '600'], ['14px', '400']])
  })

  it('changes the frame and the header tool name over 120ms, and at once under reduced motion', async () => {
    const { page } = opened
    const read = () => page.evaluate(() => ['.ui-card-board', '.ui-tool-name', '.ui-tool-name > .ui-chip-num'].map((selector) => {
      const s = getComputedStyle(document.querySelector(selector))
      return [s.transitionProperty, s.transitionDuration]
    }))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    assert.deepEqual(await read(), [
      ['outline-color', '0.12s'],
      ['background-color, border-color, box-shadow', '0.12s'],
      ['background-color', '0.12s']])
    // Which of the three start a transition as the tool changes between two pins of different colours.
    await page.evaluate((tools) => window.pinList.list.replace(tools), [{ ...SUDOKU, style: null }, { ...LINE, style: null }])
    await useTool(page, SUDOKU)
    await page.evaluate(() => {
      window.__eased = new Set()
      document.addEventListener('transitionrun', (e) => {
        const selector = ['.ui-card-board', '.ui-tool-name', '.ui-tool-name > .ui-chip-num'].find((s) => e.target.matches(s))
        if (selector) window.__eased.add(selector)
      })
    })
    const eased = () => page.evaluate(() => [...window.__eased].sort())
    await useTool(page, LINE)
    await settleTo(eased, ['.ui-card-board', '.ui-tool-name', '.ui-tool-name > .ui-chip-num'], 'all three ease', { patient: true })
    await animationsDone(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.deepEqual((await read()).map(([, duration]) => duration), ['0s', '0s', '0s'])
    await page.evaluate(() => window.__eased.clear())
    const frame = () => page.locator('.ui-card-board').evaluate((node) => getComputedStyle(node).outlineColor)
    const before = await frame()
    await useTool(page, SUDOKU)
    assert.notEqual(await frame(), before, 'the frame changed colour')
    // A transition's events are sent in the frame after the one that started it.
    await afterChange(page)
    assert.deepEqual(await eased(), [])
    await page.emulateMedia({ reducedMotion: null })
  })

  it('sets the timer in the page font, as wide at 11:11 as at 00:00', async () => {
    const read = await opened.page.evaluate(() => {
      const timer = document.querySelector('.ui-timer')
      const widthOf = (text) => {
        timer.textContent = text
        const range = document.createRange()
        range.selectNodeContents(timer)
        return range.getBoundingClientRect().width
      }
      const s = getComputedStyle(timer)
      return {
        font: [s.fontWeight, s.fontSize, s.fontFamily === getComputedStyle(timer.closest('.ui-root')).fontFamily, s.fontVariantNumeric],
        widths: [widthOf('11:11'), widthOf('00:00')]
      }
    })
    assert.deepEqual(read.font, ['600', '16px', true, 'tabular-nums'])
    assert.equal(read.widths[0], read.widths[1])
  })
})
