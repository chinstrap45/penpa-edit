// How a tool's name is drawn on `solve.html`: no " > ", the mode part smaller and muted, a chip's full name wherever it fits,
// the Board card's label as a small copy of the current pin's chip, and the contrast of all of it in both themes.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { animationsDone, computedColour, contrastHelpersInPage, DESK_SIZE, groundOfInPage, NEUTRAL_COLOUR, newBoardSolveLink, opacityOfInPage, openSolvePage, setTheme, useBrowser, useTool, WCAG_AA_TEXT, WCAG_GRAPHIC } from './page.mjs'
import { pinChips } from './pin-card.mjs'
import { settleTo } from './settle.mjs'
import { readPageState } from './ui-fuzz/page-state.mjs'

const browser = useBrowser()

// Under any text that fits: a range's box and its label's differ by less where nothing is cut.
const CUT_SLACK_PX = 0.01
const HEADER_PX = 28
const LABEL_PX = 24
// A pin's minus is drawn only on a pin that is pointed at or focused.
const SHOWN_MINUS_OPACITY = '0.6'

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

  it('draws the mode smaller and muted on a chip, the Mouse heading and the Board label, and smaller but not muted over the board', async () => {
    const { page } = opened
    await pin(page, SIX)
    await useTool(page, UNPINNED)
    await useTool(page, SIX[1])
    await settleTo(() => boardLabel(page).locator('.ui-tool-text').textContent(), 'Sudoku Corner')
    const read = await page.evaluate(() => ['.ui-pins .ui-chip-label', '.ui-recent .ui-chip-label', '.ui-hname', '.ui-tool-text', '.ui-flash'].map((selector) => {
      const mode = document.querySelector(`${selector} .ui-mode`)
      const style = getComputedStyle(mode)
      return { selector, em: Math.round(parseFloat(style.fontSize) / parseFloat(getComputedStyle(mode.parentElement).fontSize) * 100) / 100, opacity: style.opacity }
    }))
    assert.deepEqual(read.map((r) => [r.selector, r.em, r.opacity]), [
      ['.ui-pins .ui-chip-label', 0.86, '0.72'], ['.ui-recent .ui-chip-label', 0.86, '0.72'], ['.ui-hname', 0.86, '0.72'],
      ['.ui-tool-text', 0.86, '0.72'], ['.ui-flash', 0.86, '1']])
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
    assert.deepEqual(chips.map((c) => c.name), SIX_NAMES.map((name, i) => [['Z', 'X', 'C', 'V'][i], name].filter(Boolean).join(' ')))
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

  const resizePinned = (page, width) => region(page, 'Pinned').evaluate((card, w) => { card.style.width = w }, width)
  const scaleText = (page, scale) => page.evaluate((s) => document.querySelector('.ui-desk').style.setProperty('--ui-text-scale', s), scale)
  const candidates = async (page) => {
    const [{ text, cut, title, name }] = await readChips(page, 'Pinned')
    return { text, cut, title, name }
  }
  const FULL = { text: 'Number Candidates', cut: false, title: 'Candidates: Number Candidates (Z)', name: 'Z Number Candidates' }
  const SHORT = { text: 'Candidates', cut: false, title: 'Candidates: Number Candidates (Z)', name: 'Z Number Candidates' }

  it('says "Candidates" for Number Candidates only while the full name does not fit, as the card is resized', async () => {
    const { page } = opened
    await pin(page, [CANDIDATES, WALL])
    for (const [width, want] of [['700px', FULL], ['360px', SHORT], ['700px', FULL]]) {
      await resizePinned(page, width)
      await settleTo(() => candidates(page), want, `in a card ${width} wide`)
    }
  })

  it('follows the text scale too', async () => {
    const { page } = opened
    await pin(page, [CANDIDATES, WALL])
    await resizePinned(page, '480px')
    for (const [scale, want] of [['1', FULL], ['1.6', SHORT], ['1', FULL]]) {
      await scaleText(page, scale)
      await settleTo(() => candidates(page), want, `at text scale ${scale}`)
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

  it('cut by an ellipsis carries its full name in its tooltip', async () => {
    const { page } = opened
    await resizePinned(page, '360px')
    const longest = await page.evaluate(() => {
      const { chipLabel, tooltipAttrs } = window.toolGuide
      const t = engine.listTools().filter((x) => !window.toolGuide.nameParts(x).short && tooltipAttrs(x).title && tooltipAttrs(x).title !== chipLabel(x)).reduce((a, b) => (chipLabel(b).length > chipLabel(a).length ? b : a))
      return { mode: t.mode, submode: t.submode, label: chipLabel(t), plain: tooltipAttrs(t).title }
    })
    await pin(page, [{ mode: longest.mode, submode: longest.submode }, WALL])
    const want = `${longest.plain}: ${longest.label} (Z)`
    await settleTo(async () => {
      const [{ cut, title }] = await readChips(page, 'Pinned')
      return { cut, title }
    }, { cut: true, title: want })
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
    gap: gapOf(label.querySelector('.ui-tool-text')),
    chipGap: chip && gapOf(chip.querySelector('.ui-chip-label'))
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
      await pin(page, SIX)
      await useTool(page, SIX[1])
      const lettered = await withKeycapTab(page, 'X')
      assert.deepEqual(lettered.tab, lettered.chipTab, 'the pin\'s letter on its colour')
      assert.deepEqual(lettered.sameAsChip, [], 'ring, tint and ink')
      assert.deepEqual([lettered.height, lettered.header, lettered.text, lettered.dotBeforeName], [LABEL_PX, HEADER_PX, 'Sudoku Corner', true])
      assert.ok(lettered.gap > 0, `a gap between the words: ${lettered.gap}`)
      assert.equal(lettered.gap, lettered.chipGap, 'as wide as the chip\'s')
      await useTool(page, SIX[5])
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

// Runs in the page. The contrast of every muted mode name, chip icon and current ring on the page against what is behind it.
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
    .map((node) => ({ what: `icon of ${where(node)}`, got: ratio(inked(node, getComputedStyle(node).color), ground(node)) }))
  const rings = [...document.querySelectorAll('.ui-chip.is-current, .ui-tool-name')].flatMap((node) => {
    const ring = parse(getComputedStyle(node).borderTopColor)
    return [['its body', ground(node)], ['what surrounds it', ground(node.parentElement)]]
      .map(([side, behind]) => ({ what: `ring of ${where(node)} against ${side}`, got: ratio(ring, behind) }))
  })
  return { muted, icons, rings }
}

const PIN_HUES = 12

describe('contrast', () => {
  for (const theme of ['light', 'dark']) {
    it(`holds muted text at ${WCAG_AA_TEXT}:1 and rings and icons at ${WCAG_GRAPHIC}:1, on plain, tinted and hovered chips in the ${theme} theme`, async () => {
      const { context, page } = await open()
      await page.addScriptTag({ content: `window.__helpers = ${contrastHelpersInPage}; window.__groundOf = ${groundOfInPage}; window.__opacityOf = ${opacityOfInPage}` })
      await setTheme(page, theme)
      const tools = await page.evaluate(([n, loose]) => engine.listTools()
        .filter((t) => window.toolGuide.nameParts(t).mode && window.toolGuide.toolKey(t) !== window.toolGuide.toolKey(loose))
        .slice(0, n).map(({ mode, submode }) => ({ mode, submode })), [PIN_HUES, UNPINNED])
      assert.equal(tools.length, PIN_HUES)
      await pin(page, tools)
      const low = []
      const seen = { muted: 0, icons: 0, rings: 0 }
      const hues = new Set()
      const check = async (state) => {
        await animationsDone(page)
        const read = await page.evaluate(readContrast)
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
      assert.equal(hues.size, PIN_HUES + 1, 'every pin\'s own ring, and the neutral one')
      await mains(page, 'Pinned').first().hover()
      assert.equal(await page.locator('.ui-chip-unpin').first().evaluate((node) => getComputedStyle(node).opacity), SHOWN_MINUS_OPACITY)
      await context.close()
    })
  }
})
