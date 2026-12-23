// How a tool's name is drawn on `solve.html`: no " > ", the mode part smaller and muted, a chip's full name wherever it fits,
// the Board card's label in the current pin's chip's colours, on one line, the style mark beside it, the Mouse headline on one line, and the contrast of all of it in both themes.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { addContrastHelpers, animationsDone, computedColour, contrastHelpersInPage, DESK_SIZE, groundOfInPage, labelOf, NEUTRAL_COLOUR, newBoardSolveLink, openSolvePage, setTheme, setTool, useBrowser, useTool, WCAG_AA_TEXT, WCAG_GRAPHIC } from './page.mjs'
import { SHOWN_MINUS_OPACITY, pinChips, resizePinned } from './pin-card.mjs'
import { settle, settleTo } from './settle.mjs'
import { readPageState } from './ui-fuzz/page-state.mjs'

const browser = useBrowser()

// Under any text that fits: a range's box and its label's differ by less where nothing is cut.
const CUT_SLACK_PX = 0.01
const HEADER_PX = 28
const LABEL_PX = 24

const tool = (mode, submode = null) => ({ mode, submode })
const SIX = [tool('sudoku', '1'), tool('sudoku', '2'), tool('sudoku', '3'), tool('line', '1'), tool('number', '1'), tool('surface')]
const SIX_NAMES = ['Sudoku Normal', 'Sudoku Corner', 'Sudoku Centre', 'Line Normal', 'Number Normal', 'Surface']
const CANDIDATES = tool('number', '7')
const WALL = tool('wall')
// Not in any pin list below: its Board label and Recent chip are the neutral ones.
const UNPINNED = tool('line', '2')

const region = (page, name) => page.getByRole('region', { name })
const boardLabel = (page) => page.getByTestId('board-tool-name')
const mains = (page, card) => region(page, card).locator('.ui-chip-main')
const pin = async (page, tools) => {
  await page.evaluate((list) => window.pinList.list.replace(list.map((t) => ({ ...t, style: null }))), tools)
  await settleTo(() => pinChips(page).count(), tools.length)
}

const open = async () => openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal']), { contextOptions: DESK_SIZE })

// What a chip's label draws: its text, whether the ellipsis cuts it, and the sizes of its two parts.
const readChips = (page, card) => mains(page, card).evaluateAll((nodes, slack) => nodes.map((main) => {
  const label = main.querySelector('.ui-chip-label')
  const mode = label.querySelector('.ui-mode')
  const range = document.createRange()
  range.selectNodeContents(label)
  return {
    text: label.textContent,
    cut: range.getBoundingClientRect().width > label.getBoundingClientRect().width + slack,
    mode: mode && mode.textContent,
    modeSize: mode && parseFloat(getComputedStyle(mode).fontSize),
    size: parseFloat(getComputedStyle(label).fontSize),
    title: main.title,
    name: main.getAttribute('aria-label')
  }
}), CUT_SLACK_PX)

describe('a tool\'s name on the page', () => {
  let opened
  before(async () => { opened = await open() })
  after(async () => { await opened?.context.close() })

  it('holds no " > " in any text, field, tooltip or accessible name, the Undo line included', async () => {
    const { page } = opened
    await pin(page, SIX)
    await useTool(page, UNPINNED)
    await useTool(page, SIX[1])
    await region(page, 'Pinned').getByRole('button', { name: /^Unpin Sudoku/ }).first().click()
    await region(page, 'Pinned').getByText(/^Unpinned Sudoku/).waitFor()
    const found = await page.evaluate(() => {
      const root = document.querySelector('.ui-root')
      const names = new Set(engine.listTools().map((t) => window.toolGuide.chipLabel(t)))
      const attributes = [...document.querySelectorAll('.ui-root [title], .ui-root [aria-label], wa-tooltip')]
        .flatMap((node) => [node.getAttribute('title'), node.getAttribute('aria-label'), node.localName === 'wa-tooltip' ? node.textContent : null])
      const texts = [root.textContent, ...[...root.querySelectorAll('input')].map((input) => input.value), ...attributes, ...names]
      // The one " > " the page writes that is no tool name: a path into Settings.
      return texts.filter(Boolean).map((text) => text.replaceAll('Settings > ', '')).filter((text) => /\S > \S/.test(text)).map((text) => text.slice(0, 80))
    })
    assert.deepEqual(found, [])
    assert.equal(await region(page, 'Mode').getByRole('combobox', { name: 'Tool' }).inputValue(), 'Sudoku Corner')
  })

  it('draws the mode smaller and muted on a chip, the Mouse heading and the Board label', async () => {
    const { page } = opened
    await pin(page, SIX)
    await useTool(page, UNPINNED)
    await useTool(page, SIX[1])
    await settleTo(() => boardLabel(page).locator('.ui-tool-text').textContent(), 'Sudoku Corner')
    const read = await page.evaluate(() => ['.ui-pins .ui-chip-label', '.ui-recent .ui-chip-label', '.ui-hname', '.ui-tool-text'].map((selector) => {
      const mode = document.querySelector(`${selector} .ui-mode`)
      const style = getComputedStyle(mode)
      return { selector, em: Math.round(parseFloat(style.fontSize) / parseFloat(getComputedStyle(mode.parentElement).fontSize) * 100) / 100, opacity: style.opacity }
    }))
    assert.deepEqual(read.map((r) => [r.selector, r.em, r.opacity]), [
      // Pinned draws the mode as a line of its own, smaller still.
      ['.ui-pins .ui-chip-label', 0.78, '0.72'], ['.ui-recent .ui-chip-label', 0.86, '0.72'], ['.ui-hname', 0.86, '0.72'],
      ['.ui-tool-text', 0.86, '0.72']])
  })

  it('leaves a one-part name whole', async () => {
    const { page } = opened
    await pin(page, [tool('surface'), tool('symbol', 'ox_B')])
    assert.deepEqual((await readChips(page, 'Pinned')).map((c) => c.mode), [null, null])
  })
})

describe('a chip\'s name', () => {
  let opened
  before(async () => { opened = await open() })
  after(async () => { await opened?.context.close() })

  it('shows in full, uncut, for six pins at the desk size, the mode part the smaller', async () => {
    const { page } = opened
    await pin(page, SIX)
    await settleTo(async () => (await readChips(page, 'Pinned')).map((c) => c.text), SIX_NAMES)
    const chips = await readChips(page, 'Pinned')
    assert.deepEqual(chips.filter((c) => c.cut).map((c) => c.text), [])
    assert.deepEqual(chips.filter((c) => c.mode && !(c.modeSize < c.size)).map((c) => c.text), [])
    assert.deepEqual(chips.map((c) => c.mode), ['Sudoku', 'Sudoku', 'Sudoku', 'Line', 'Number', null])
    assert.deepEqual(chips.map((c) => c.name), SIX_NAMES.map((name, i) => [['Z', 'X', 'C', 'V', 'B', 'N'][i], name].filter(Boolean).join(' ')))
    assert.deepEqual(chips.map((c) => c.title.includes(':')), SIX_NAMES.map(() => false), 'a chip that shows its name adds none to its tooltip')
  })

  const texts = async (page, card) => (await readChips(page, card)).map((c) => c.text)

  it('is filled in by a redraw that leaves the strip its size, on Pinned and on Recent', async () => {
    const { page } = opened
    await pin(page, [SIX[0], SIX[3]])
    await settleTo(() => texts(page, 'Pinned'), ['Sudoku Normal', 'Line Normal'])
    await pin(page, [SIX[3], SIX[0]])
    await settleTo(() => texts(page, 'Pinned'), ['Line Normal', 'Sudoku Normal'])
    await pin(page, [])
    await useTool(page, SIX[1])
    await useTool(page, SIX[2])
    await settleTo(async () => (await texts(page, 'Recent')).slice(0, 2), ['Sudoku Centre', 'Sudoku Corner'])
    await useTool(page, SIX[1])
    await settleTo(async () => (await texts(page, 'Recent')).slice(0, 2), ['Sudoku Corner', 'Sudoku Centre'])
  })

  const scaleText = (page, scale) => page.evaluate((s) => document.querySelector('.ui-desk').style.setProperty('--ui-text-scale', s), scale)
  const candidates = async (page) => {
    const [{ text, cut, title, name }] = await readChips(page, 'Pinned')
    return { text, cut, title, name }
  }
  const FULL = { text: 'Number Candidates', cut: false, title: 'Candidates: Number Candidates (Z)', name: 'Z Number Candidates' }

  it('never shortens Number Candidates on a Pinned chip, as the card is resized and the text scaled', async () => {
    const { page } = opened
    await pin(page, [CANDIDATES, WALL])
    for (const [width, scale] of [[700, '1'], [240, '1'], [360, '1.5'], [700, '1']]) {
      await resizePinned(page, width)
      await scaleText(page, scale)
      await settleTo(() => candidates(page), FULL, `in a card ${width}px wide at text scale ${scale}`)
    }
  })

  it('says "Candidates" on a Recent chip too narrow for the full name', async () => {
    const { page } = opened
    await pin(page, [])
    await useTool(page, CANDIDATES)
    const first = async () => (await readChips(page, 'Recent'))[0].text
    await settleTo(first, 'Number Candidates')
    // The strip is narrowed itself: the desk holds the Recent card's width.
    const resizeRecent = (width) => region(page, 'Recent').locator('.ui-recent').evaluate((strip, w) => { strip.style.width = w }, width)
    await resizeRecent('140px')
    await settleTo(first, 'Candidates')
    assert.equal(await region(page, 'Recent').getByRole('button', { name: 'Number Candidates', exact: true }).getAttribute('title'), 'Candidates: Number Candidates')
    await resizeRecent('')
    await settleTo(first, 'Number Candidates')
  })

  it('cut by an ellipsis on a Recent chip carries its full name in its tooltip', async () => {
    const { page } = opened
    await pin(page, [])
    const longest = await page.evaluate(() => {
      const { chipLabel, tooltipAttrs } = window.toolGuide
      const t = engine.listTools().filter((x) => !window.toolGuide.nameParts(x).short && tooltipAttrs(x).title && tooltipAttrs(x).title !== chipLabel(x)).reduce((a, b) => (chipLabel(b).length > chipLabel(a).length ? b : a))
      return { mode: t.mode, submode: t.submode, label: chipLabel(t), plain: tooltipAttrs(t).title }
    })
    await useTool(page, tool(longest.mode, longest.submode))
    const strip = region(page, 'Recent').locator('.ui-recent')
    await strip.evaluate((node) => { node.style.width = '140px' })
    try {
      await settleTo(async () => {
        const [{ cut, title }] = await readChips(page, 'Recent')
        return { cut, title }
      }, { cut: true, title: `${longest.plain}: ${longest.label}` })
    } finally {
      await strip.evaluate((node) => { node.style.width = '' })
    }
  })
})

// Runs in the page: the Board label as drawn, beside the current Pinned chip.
const readLabel = () => {
  // From the end of the mode's box to the start of the sub-mode's letters, in whole tenths of a pixel.
  const gapOf = (name) => {
    const [mode, rest] = [name.querySelector('.ui-mode'), name.querySelector('.ui-mode')?.nextSibling]
    if (!mode) return null
    const range = document.createRange()
    range.setStart(rest, rest.textContent.search(/\S/))
    range.setEnd(rest, rest.textContent.length)
    return Math.round((range.getBoundingClientRect().left - mode.getBoundingClientRect().right) * 10) / 10
  }
  const label = document.querySelector('[data-testid="board-tool-name"]')
  const tab = label.querySelector('.ui-chip-num')
  const chip = document.querySelector('.ui-pins .ui-chip.is-current')
  const style = getComputedStyle(label)
  const dot = label.querySelector('.ui-dot')
  return {
    tab: tab.hidden ? null : { text: tab.textContent, fill: getComputedStyle(tab).backgroundColor },
    chipTab: chip && { text: chip.querySelector('.ui-chip-num').textContent, fill: getComputedStyle(chip.querySelector('.ui-chip-num')).backgroundColor },
    sameAsChip: chip && ['borderTopColor', 'boxShadow', 'backgroundColor', 'color'].filter((key) => getComputedStyle(chip)[key] !== style[key]),
    ring: style.borderTopColor,
    shadow: style.boxShadow,
    height: label.getBoundingClientRect().height,
    header: label.closest('.ui-head').getBoundingClientRect().height,
    text: label.querySelector('.ui-tool-text').textContent,
    dotBeforeName: dot ? Boolean(dot.compareDocumentPosition(label.querySelector('.ui-tool-text')) & Node.DOCUMENT_POSITION_FOLLOWING) : null,
    gap: gapOf(label.querySelector('.ui-tool-text'))
  }
}

describe('the Board card\'s label', () => {
  let opened
  before(async () => { opened = await open() })
  after(async () => { await opened?.context.close() })

  const label = async (page) => {
    await animationsDone(page)
    return page.evaluate(readLabel)
  }
  // Waits for the keycap tab to read `want` (null: none), then returns the whole label.
  const withKeycapTab = async (page, want) => {
    await settleTo(async () => (await label(page)).tab?.text ?? null, want)
    return label(page)
  }

  for (const theme of ['light', 'dark']) {
    it(`is a ${LABEL_PX}px copy of the current pin's chip in a ${HEADER_PX}px header, in the ${theme} theme`, async () => {
      const { page } = opened
      await setTheme(page, theme)
      await pin(page, [...SIX, WALL])
      await useTool(page, SIX[1])
      const lettered = await withKeycapTab(page, 'X')
      assert.deepEqual(lettered.tab, lettered.chipTab, 'the pin\'s letter on its colour')
      assert.deepEqual(lettered.sameAsChip, [], 'ring, tint and ink')
      assert.deepEqual([lettered.height, lettered.header, lettered.text, lettered.dotBeforeName], [LABEL_PX, HEADER_PX, 'Sudoku Corner', true])
      assert.ok(lettered.gap > 0, `a gap between the words: ${lettered.gap}`)
      await useTool(page, WALL)
      const blank = await withKeycapTab(page, '')
      assert.deepEqual(blank.tab, blank.chipTab, 'a pin past the keys has a blank keycap tab')
      assert.deepEqual(blank.sameAsChip, [])
      await useTool(page, UNPINNED)
      const loose = await withKeycapTab(page, null)
      const neutral = await computedColour(page, NEUTRAL_COLOUR)
      assert.equal(loose.ring === neutral, theme === 'light', `the neutral ring, lightened in dark: ${loose.ring}`)
      assert.equal(loose.shadow, `${loose.ring} 0px 0px 0px 1px inset`)
      assert.deepEqual([loose.height, loose.header], [LABEL_PX, HEADER_PX])
    })
  }

  it('follows a pin being added, reordered and removed', async () => {
    const { page } = opened
    await pin(page, [SIX[0]])
    await useTool(page, UNPINNED)
    await withKeycapTab(page, null)
    await region(page, 'Mode').getByRole('button', { name: 'Pin Line Diagonal', exact: true }).click()
    await withKeycapTab(page, 'X')
    await page.evaluate(([a, b]) => window.pinList.list.move(a, b, true), [UNPINNED, SIX[0]])
    const moved = await withKeycapTab(page, 'Z')
    assert.deepEqual(moved.tab, moved.chipTab)
    await region(page, 'Pinned').getByRole('button', { name: 'Unpin Line Diagonal', exact: true }).click()
    await withKeycapTab(page, null)
  })

  it('is counted by the UI fuzz as one line, its smaller mode included, and as two once wrapped', async () => {
    const { page } = opened
    await useTool(page, SIX[1])
    const lines = async () => (await readPageState(page, [])).boardLabel.lines
    assert.equal(await lines(), 1)
    const text = boardLabel(page).locator('.ui-tool-text')
    await text.evaluate((node) => { node.style.cssText = 'display:block; white-space:normal; width:1px' })
    assert.equal(await lines(), 2)
    await text.evaluate((node) => { node.style.cssText = '' })
  })

  it('stays one header tall for the longest name', async () => {
    const { page } = opened
    const longest = await page.evaluate(() => engine.listTools().reduce((a, b) => (window.toolGuide.chipLabel(b).length > window.toolGuide.chipLabel(a).length ? b : a)))
    await page.setViewportSize({ width: 1366, height: 768 })
    await useTool(page, { mode: longest.mode, submode: longest.submode })
    const read = await label(page)
    assert.deepEqual([read.height, read.header], [LABEL_PX, HEADER_PX])
  })
})

// Runs in the page. The contrast of every muted mode name, drawn chip icon and current ring on the page against what is behind it.
const readContrast = () => {
  const { parse, over, ratio } = window.__helpers()
  const ground = (node) => window.__groundOf(node, parse, over)
  const inked = (node, colour) => {
    const [r, g, b, a] = parse(colour)
    return over([r, g, b, a * window.__opacityOf(node)], ground(node))
  }
  const where = (node) => `${node.closest('section').getAttribute('aria-label')} ${node.closest('.ui-chip, .ui-tool-name, .ui-headline').textContent}`
  const muted = [...document.querySelectorAll('.ui-chip .ui-mode, .ui-tool-name .ui-mode, .ui-headline .ui-mode')]
    .map((node) => ({ what: `mode of ${where(node)}`, got: ratio(inked(node, getComputedStyle(node).color), ground(node)) }))
  const icons = [...document.querySelectorAll('.ui-chip:is(:hover, :focus-within) .ui-chip-unpin, .ui-chip .ui-pin-toggle')]
    .map((node) => ({ what: `icon of ${where(node)}`, minus: node.matches('.ui-chip-unpin'), got: ratio(inked(node, getComputedStyle(node).color), ground(node)) }))
  const rings = [...document.querySelectorAll('.ui-chip.is-current, .ui-tool-name')].flatMap((node) => {
    const ring = parse(getComputedStyle(node).borderTopColor)
    return [['its body', ground(node)], ['what surrounds it', ground(node.parentElement)]]
      .map(([side, behind]) => ({ what: `ring of ${where(node)} against ${side}`, got: ratio(ring, behind) }))
  })
  return { muted, icons, rings }
}

const PIN_HUES = 24

describe('contrast', () => {
  for (const theme of ['light', 'dark']) {
    it(`holds muted text at ${WCAG_AA_TEXT}:1 and rings and icons at ${WCAG_GRAPHIC}:1, on plain, tinted and hovered chips in the ${theme} theme`, async () => {
      const { context, page } = await open()
      await addContrastHelpers(page)
      await setTheme(page, theme)
      const tools = await page.evaluate(([n, loose]) => engine.listTools()
        .filter((t) => window.toolGuide.nameParts(t).mode && window.toolGuide.toolKey(t) !== window.toolGuide.toolKey(loose))
        .slice(0, n).map(({ mode, submode }) => ({ mode, submode })), [PIN_HUES, UNPINNED])
      assert.equal(tools.length, PIN_HUES)
      await pin(page, tools)
      const low = []
      const seen = { muted: 0, icons: 0, rings: 0 }
      const hues = new Set()
      let minuses = 0
      const check = async (state) => {
        await animationsDone(page)
        const read = await page.evaluate(readContrast)
        minuses += read.icons.filter((r) => r.minus).length
        for (const [kind, least] of [['muted', WCAG_AA_TEXT], ['icons', WCAG_GRAPHIC], ['rings', WCAG_GRAPHIC]]) {
          seen[kind] += read[kind].length
          low.push(...read[kind].filter((r) => r.got < least).map((r) => `${state}: ${r.what} ${r.got.toFixed(2)}`))
        }
      }
      // Each pin in turn is the tinted chip and the Board label, so every hue's tint is measured; then a tool that is not
      // pinned, for the neutral ring on Recent and the label.
      for (const [i, current] of [...tools, UNPINNED].entries()) {
        await useTool(page, current)
        await settleTo(() => page.locator('.ui-chip.is-current').count(), 1)
        hues.add(await page.locator('.ui-chip.is-current').evaluate((node) => getComputedStyle(node).borderTopColor))
        await page.mouse.move(0, 0)
        await check(`tool ${i}`)
      }
      for (const card of ['Pinned', 'Recent']) {
        await mains(page, card).first().hover()
        await check(`${card} hovered`)
      }
      assert.deepEqual(low, [])
      assert.ok(Object.values(seen).every((n) => n > 0), JSON.stringify(seen))
      assert.ok(minuses > 0, 'a pin\'s minus was measured')
      assert.equal(hues.size, PIN_HUES + 1, 'every pin\'s own ring, and the neutral one')
      await mains(page, 'Pinned').first().hover()
      assert.equal(await page.locator('.ui-chip-unpin').first().evaluate((node) => getComputedStyle(node).opacity), SHOWN_MINUS_OPACITY)
      await context.close()
    })
  }
})

describe('the Board card\'s colour cue', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Sudoku Normal', 'Sudoku Corner', 'Sudoku Centre'])) })
  after(async () => { await opened?.context.close() })

  const cue = (page) => page.evaluate(() => {
    const label = document.querySelector('[data-testid="board-tool-name"]')
    return {
      ring: getComputedStyle(label).borderTopColor,
      frame: getComputedStyle(label.closest('section, [role=region]')).outlineColor
    }
  })
  const labelDot = (page) => boardLabel(page).evaluate((label) => {
    const dot = label.querySelector('.ui-dot')
    return dot && getComputedStyle(dot).backgroundColor
  })
  // The current chip's ring, which a light colour darkens, and its tab's fill.
  const currentChip = async (page, name) => {
    const chip = region(page, 'Pinned').locator('.ui-chip.is-current', { hasText: name })
    await chip.waitFor()
    await animationsDone(page)
    return chip.evaluate((node) => ({ ring: getComputedStyle(node).borderTopColor, fill: getComputedStyle(node.querySelector('.ui-chip-num')).backgroundColor }))
  }

  it('takes the current chip\'s ring for the label and its tab\'s colour for the frame, for each of three Sudoku pins', async () => {
    const { page } = opened
    const seen = []
    for (const [submode, name] of [['1', 'Sudoku Normal'], ['2', 'Sudoku Corner'], ['3', 'Sudoku Centre']]) {
      await setTool(page, { mode: 'sudoku', submode })
      const { ring, fill } = await currentChip(page, name)
      await settleTo(() => cue(page), { ring, frame: fill }, name)
      seen.push(fill)
    }
    assert.equal(new Set(seen).size, 3, `three pins, three colours: ${seen}`)
  })

  it('puts a dot in the selected style\'s colour before the name', async () => {
    const { page } = opened
    const green = await page.evaluate(() => engine.listTools().find((x) => x.mode === 'sudoku' && x.submode === '1').styles.find((s) => s.name === 'green'))
    await useTool(page, { mode: 'sudoku', submode: '1' })
    await setTool(page, { mode: 'sudoku', submode: '1', style: green.style })
    const want = await computedColour(page, green.swatch)
    await settleTo(() => labelDot(page), want)
  })

  it('shows a neutral grey ring and frame for a tool that is not pinned', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    const grey = await computedColour(page, NEUTRAL_COLOUR)
    await settleTo(() => cue(page), { ring: grey, frame: grey })
  })
})

describe('the style mark beside the tool name', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal', 'Sudoku Normal'])) })
  after(async () => { await opened?.context.close() })

  // The em height desk.css gives the mark's drawing.
  const MARK_EM = 1.1

  const plainStyle = (page, mode, submode, name) => page.evaluate(([m, sm, n]) => engine.listTools().find((t) => t.mode === m && t.submode === sm)
    .styles.find((s) => !s.swatch && (n ? s.name === n : Boolean(s.sample))), [mode, submode, name])
  // Makes the tool current, then picks the style: landing on a pin restores the pin's style, so the style is chosen once the tool is current.
  const chooseStyle = async (page, { mode, submode }, style) => {
    await useTool(page, { mode, submode })
    await setTool(page, { mode, submode, style: style.style })
    const pressed = region(page, 'Mode').getByRole('group', { name: 'Style' }).locator('.ui-stylebtn[aria-pressed=true]')
    await settleTo(() => pressed.getAttribute('aria-label'), style.name)
  }
  const mouseHeading = (page) => region(page, 'Mouse').getByRole('heading', { level: 3 })
  const places = (page) => [boardLabel(page), mouseHeading(page)]
  const markOf = (place) => place.evaluate((node) => ({
    mark: node.querySelector('.ui-mark svg')?.innerHTML ?? null,
    dots: node.querySelectorAll('.ui-dot').length,
    drawn: node.querySelector('.ui-mark svg')?.getBoundingClientRect().height ?? 0,
    text: parseFloat(getComputedStyle(node).fontSize)
  }))
  const selectedSample = (page) => region(page, 'Mode').getByRole('group', { name: 'Style' }).locator('.ui-stylebtn[aria-pressed=true] svg').innerHTML()

  for (const [title, mode, submode, name, boardInk] of [['a dotted line style', 'line', '1', 'dotted', null], ['a number text style', 'number', '1', 'outline', ['stroke="#000000"', 'stroke="currentColor"']]]) {
    it(`shows ${title} as the Mode card's sample (a dark text ink in the label's colour on the Board label), scaled to the label's text, with no dot, and a tooltip of the name alone`, async () => {
      const { page } = opened
      const style = await plainStyle(page, mode, submode, name)
      assert.ok(style, `${mode} > ${submode} has the style`)
      await chooseStyle(page, { mode, submode }, style)
      const want = await selectedSample(page)
      for (const [place, expected] of [[boardLabel(page), boardInk ? want.replace(...boardInk) : want], [mouseHeading(page), want]]) {
        await settleTo(async () => (await markOf(place)).mark, expected)
        const { dots, drawn, text } = await markOf(place)
        assert.equal(dots, 0, 'no colour dot')
        assert.ok(Math.abs(drawn - text * MARK_EM) < 0.5, `the mark is ${drawn}px tall beside ${text}px text, not ${MARK_EM}em`)
      }
      assert.equal(await boardLabel(page).getAttribute('title'), await labelOf(page, { mode, submode }))
    })
  }

  it('inks every disc-less text sample clearly against the Board label\'s ground', async () => {
    const { page } = opened
    const names = await page.evaluate(() => engine.listTools().find((t) => t.mode === 'number' && t.submode === '1').styles.filter((s) => s.sample && !s.sample.disc).map((s) => s.name))
    assert.ok(names.length > 0, 'Number has a text sample with no disc')
    await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}; window.__groundOf = ${groundOfInPage}` })
    for (const name of names) {
      await chooseStyle(page, { mode: 'number', submode: '1' }, await plainStyle(page, 'number', '1', name))
      await animationsDone(page)
      const { ground, ink, got } = await boardLabel(page).evaluate((label) => {
        const { parse, over, ratio } = window.__helpers()
        const glyph = getComputedStyle(label.querySelector('.ui-mark svg text'))
        // A clear fill leaves the stroke as the glyph's ink.
        const ink = /, 0\)$/.test(glyph.fill) ? glyph.stroke : glyph.fill
        const ground = window.__groundOf(label, parse, over)
        return { ground: ground.join(), ink, got: ratio(over(parse(ink), ground), ground) }
      })
      assert.ok(got >= WCAG_AA_TEXT, `${name}: ink ${ink} on ${ground} is ${got.toFixed(2)}:1`)
    }
  })

  it('keeps a colour style\'s dot and shows no mark with it; a tool with no style shows neither', async () => {
    const { page } = opened
    const green = await page.evaluate(() => engine.listTools().find((x) => x.mode === 'sudoku' && x.submode === '1').styles.find((s) => s.name === 'green'))
    await chooseStyle(page, { mode: 'sudoku', submode: '1' }, green)
    for (const place of places(page)) {
      const { mark, dots } = await settle(() => markOf(place).then(({ mark, dots }) => ({ mark, dots })), { mark: null, dots: 1 })
      assert.deepEqual({ mark, dots }, { mark: null, dots: 1 })
    }
    const bare = await page.evaluate(() => engine.listTools().find((t) => t.styles.length === 0))
    await setTool(page, { mode: bare.mode, submode: bare.submode })
    for (const place of places(page)) {
      const { mark, dots } = await settle(() => markOf(place).then(({ mark, dots }) => ({ mark, dots })), { mark: null, dots: 0 })
      assert.deepEqual({ mark, dots }, { mark: null, dots: 0 })
    }
  })
})

describe('the Mouse headline at 1366x768', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal'])) })
  after(async () => { await opened?.context.close() })

  it('stays on one line for the longest tool name, and when the card is narrow', async () => {
    const { page } = opened
    await page.setViewportSize({ width: 1366, height: 768 })
    const longest = await page.evaluate(() => {
      const tools = engine.listTools()
      return tools.reduce((a, b) => (window.toolGuide.chipLabel(b).length > window.toolGuide.chipLabel(a).length ? b : a))
    })
    await setTool(page, { mode: longest.mode, submode: longest.submode })
    const heading = region(page, 'Mouse').getByRole('heading', { level: 3 })
    const lines = () => heading.evaluate((h) => Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)))
    await settleTo(lines, 1)
    await heading.evaluate((h) => { h.style.maxWidth = '60px' })
    assert.equal(await lines(), 1, 'a narrow headline stays on one line')
    assert.equal(await heading.getAttribute('title'), await heading.locator('.ui-hname').textContent())
  })
})
