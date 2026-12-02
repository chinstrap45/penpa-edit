// One name per tool across the Mode card (the picker rows add the plain name before the Penpa+ one), the Board card's label, the Mouse card's headline, the Pinned chips and the Recent chips,
// the tool-change banner and the Board card's colour cue, which mirrors the current pin's chip; a chip shortens that name by meaning. The UI is found by role and accessible name where it has one, else by its class or test id; the tool is set through `engine`.
import assert from 'node:assert/strict'
import { before, after, describe, it } from 'node:test'
import { animationsDone, chipName, chipTextOf, listedTools, newBoardSolveLink, openSolvePage, setTool, shareOf, useBrowser, waitForDesk, WCAG_AA_TEXT, useTool } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { readPageState } from './ui-fuzz/page-state.mjs'

const browser = useBrowser()

const region = (page, name) => page.getByRole('region', { name })
const boardLabel = (page) => page.getByTestId('board-tool-name')
const mouseName = (page) => region(page, 'Mouse').getByRole('heading', { level: 3 }).locator('.ui-hname')
const modeName = (page) => region(page, 'Mode').getByRole('combobox', { name: 'Tool' }).inputValue()
const pickerRow = (page, { mode, submode }) => page.locator(`[role=tree] [role=treeitem][data-mode="${mode}"][data-submode="${submode ?? ''}"]`)
// The Penpa+ name a picker row shows: the part in parentheses, or the whole name when the row shows one name. It drops the "Mode > " the
// row's branch shows, which `pickerName` puts back when the tool's shared name has it.
const pickerPenpa = async (page, tool) => {
  const row = pickerRow(page, tool)
  const penpa = await row.locator('.ui-tpenpa').allTextContents()
  return penpa.length ? penpa[0].slice(1, -1) : row.locator('.ui-tname').textContent()
}
const pickerName = async (page, tool) => {
  const penpa = await pickerPenpa(page, tool)
  const branch = await pickerRow(page, tool).evaluate((row) => row.parentElement.parentElement.previousElementSibling?.querySelector('.ui-tname')?.textContent)
  return (await labelOf(page, tool)).startsWith(`${branch} > `) ? `${branch} > ${penpa}` : penpa
}
const labelOf = (page, tool) => page.evaluate((t) => window.toolGuide.chipLabel(engine.listTools().find((x) => x.mode === t.mode && x.submode === t.submode)), tool)
const recentChipOf = async (page, tool) => {
  const text = chipTextOf(tool, await labelOf(page, tool))
  await settleTo(async () => (await chipTexts(region(page, 'Recent')))[0], text)
  return region(page, 'Recent').locator('.ui-chip-main').first()
}
const chipTexts = async (card) => (await card.locator('.ui-chip-main').allInnerTexts()).map(chipName)

const pin = (page, entries) => page.evaluate((e) => window.pinList.list.replace(e), entries)

const BOARD_SHARES = 8
const RECENT_SHARES = 4

describe('one name per tool', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal'])) })
  after(async () => { await opened?.context.close() })

  it('offers over a hundred tools, and the shares each loop is split into hold every one of them once', async () => {
    const tools = await listedTools(opened.page)
    assert.ok(tools.length > 100, `${tools.length} tools listed`)
    for (const count of [BOARD_SHARES, RECENT_SHARES]) {
      const shares = Array.from({ length: count }, (_, share) => shareOf(tools, share, count))
      assert.deepEqual(shares.flat().sort((a, b) => tools.indexOf(a) - tools.indexOf(b)), tools, `${count} shares hold every tool once`)
    }
  })

  // Each share of the tools is its own test, so the loop over every tool stays inside the per-test timeout.
  for (let share = 0; share < BOARD_SHARES; share++) {
    it(`reads the same on the Board label, the Mouse headline, the Mode card, the picker row Penpa+ name and the Pinned chip, for every tool (share ${share + 1} of ${BOARD_SHARES})`, async () => {
      const { page } = opened
      const tools = shareOf(await listedTools(page), share, BOARD_SHARES)
      assert.ok(tools.length > 0, 'the share holds tools')
      await pin(page, tools.map(({ mode, submode }) => ({ mode, submode, style: null })))
      const chips = await settle(async () => (await chipTexts(region(page, 'Pinned'))).length, tools.length)
      assert.equal(chips, tools.length, 'a chip per tool')
      const texts = await chipTexts(region(page, 'Pinned'))
      const unequal = []
      for (const [i, tool] of tools.entries()) {
        await setTool(page, tool)
        const label = await labelOf(page, tool)
        const want = chipTextOf(tool, label, texts.toSpliced(i, 1))
        const seen = await settle(async () => [await boardLabel(page).textContent(), await mouseName(page).textContent(), await modeName(page), await pickerName(page, tool)],
          [label, label, label, label])
        if (texts[i] !== want || seen.some((text) => text !== label)) unequal.push({ tool, name: label, chip: texts[i], board: seen[0], mouse: seen[1], mode: seen[2], picker: seen[3] })
      }
      assert.deepEqual(unequal, [])
    })
  }

  for (let share = 0; share < RECENT_SHARES; share++) {
    it(`reads the same on a Recent chip as the shared name gives, for every tool (share ${share + 1} of ${RECENT_SHARES})`, async () => {
      const { page } = opened
      await pin(page, [])
      const unequal = []
      for (const tool of shareOf(await listedTools(page), share, RECENT_SHARES)) {
        await setTool(page, tool)
        const label = await labelOf(page, tool)
        const want = async () => chipTextOf(tool, label, (await chipTexts(region(page, 'Recent'))).slice(1))
        const first = await settle(async () => (await chipTexts(region(page, 'Recent')))[0] === await want(), true)
        if (!first) unequal.push({ tool, name: label, recent: await chipTexts(region(page, 'Recent')) })
      }
      assert.deepEqual(unequal, [])
    })
  }

  it('names each Composite tool by the text of its combisub_ span on the page, on the chip and the picker row parentheses, with the plain name and its jump key as the chip\'s hover text', async () => {
    const { page } = opened
    const composites = await page.evaluate(() => engine.listTools().filter((t) => t.mode === 'combi')
      .map(({ submode }) => ({ submode, penpa: document.getElementById(`combisub_${submode}`).textContent.replace(/\s+/g, ' ').trim() })))
    assert.ok(composites.length > 15, `${composites.length} Composite tools listed`)
    await pin(page, composites.map(({ submode }) => ({ mode: 'combi', submode, style: null })))
    await settleTo(async () => (await chipTexts(region(page, 'Pinned'))).length, composites.length)
    assert.deepEqual(await chipTexts(region(page, 'Pinned')), composites.map((c) => c.penpa))
    const leaves = []
    for (const { submode, penpa } of composites) leaves.push([penpa, await pickerPenpa(page, { mode: 'combi', submode })])
    assert.deepEqual(leaves.filter(([want, got]) => want !== got), [])
    const blpo = composites.findIndex((c) => c.submode === 'blpo')
    assert.equal(composites[blpo].penpa, 'Black / dot')
    assert.equal(await region(page, 'Pinned').locator('.ui-chip-main').nth(blpo).getAttribute('title'), 'Shade + dot (Z)', 'the plain name, then the jump key, is the chip\'s hover text')
  })

  it('shows a picker row as the plain name, then Penpa+\'s name in smaller parentheses, once when they match, without the mode its branch shows', async () => {
    const { page } = opened
    const rowOf = async (tool) => {
      const row = pickerRow(page, tool)
      return {
        plain: await row.locator('.ui-tname').textContent(),
        penpa: await row.locator('.ui-tpenpa').allTextContents(),
        smaller: await row.evaluate((r) => {
          const part = r.querySelector('.ui-tpenpa')
          return part ? parseFloat(getComputedStyle(part).fontSize) < parseFloat(getComputedStyle(r.querySelector('.ui-tname')).fontSize) : null
        })
      }
    }
    assert.deepEqual(await rowOf({ mode: 'surface' }), { plain: 'Shade cells', penpa: ['(Surface)'], smaller: true })
    assert.deepEqual(await rowOf({ mode: 'combi', submode: 'blpo' }), { plain: 'Shade + dot', penpa: ['(Black / dot)'], smaller: true })
    assert.deepEqual(await rowOf({ mode: 'line', submode: '1' }), { plain: 'Normal', penpa: [], smaller: null }, 'under the Line branch, the plain name "Line" and "Line >" both give way')
    assert.deepEqual(await rowOf({ mode: 'wall' }), { plain: 'Wall', penpa: [], smaller: null }, 'matching names show once')
    assert.equal(await pickerRow(page, { mode: 'surface' }).getAttribute('title'), 'Click paints the chosen colour, right the 2nd colour; drag paints many.')
  })

  it('keeps Penpa+\'s name, shortened on the Pinned chip, on a tool the picker shows by its plain name', async () => {
    const { page } = opened
    await pin(page, [{ mode: 'line', submode: '1', style: null }])
    await setTool(page, { mode: 'line', submode: '1' })
    await settleTo(async () => (await chipTexts(region(page, 'Pinned')))[0], 'Line')
    await settleTo(() => boardLabel(page).textContent(), 'Line > Normal')
  })

  it('keeps a hand name for the Number sub-modes whose Penpa+ label is an icon', async () => {
    const { page } = opened
    const names = await page.evaluate(() => engine.listTools().filter((t) => t.mode === 'number' && ['3', '9'].includes(t.submode)).map((t) => t.submodeName))
    assert.deepEqual(names, ['quarter', 'side'])
  })

  it('gives a chip the tool\'s plain name as its tooltip, and only its keys when the plain names do not know the tool', async () => {
    const { page } = opened
    const [surface] = (await listedTools(page)).filter((t) => t.mode === 'surface')
    await pin(page, [{ ...surface, style: null }])
    await setTool(page, { mode: 'line', submode: '1' })
    await settleTo(async () => (await chipTexts(region(page, 'Pinned'))).length, 1)
    const lineChip = await recentChipOf(page, { mode: 'line', submode: '1' })
    assert.equal(await region(page, 'Pinned').locator('.ui-chip-main').getAttribute('title'), 'Shade cells (Z)')
    assert.equal(await lineChip.getAttribute('title'), 'Line: Line > Normal', 'a shortened Recent chip adds its full label')
    const unknown = await page.evaluate(() => engine.listTools().find((t) => !window.toolGuide.tooltipAttrs(t).title))
    assert.ok(unknown, 'some listed tool has no plain name')
    await pin(page, [{ mode: unknown.mode, submode: unknown.submode, style: null }])
    await settleTo(async () => (await chipTexts(region(page, 'Pinned'))).length, 1)
    const unknownLabel = await page.evaluate((t) => window.toolGuide.chipLabel(engine.listTools().find((l) => l.mode === t.mode && l.submode === t.submode)), unknown)
    assert.equal(await region(page, 'Pinned').locator('.ui-chip-main').getAttribute('title'), `${unknownLabel} (Z)`, 'the label, since a jump key is all it has to add')
    await pin(page, [])
    await setTool(page, { mode: unknown.mode, submode: unknown.submode })
    const unknownChip = await recentChipOf(page, unknown)
    assert.equal(await unknownChip.getAttribute('title'), null, 'a Recent chip too')
  })

  it('shows the same name in the tool-change banner', async () => {
    const { page } = opened
    await pin(page, [])
    await setTool(page, { mode: 'line', submode: '1' })
    await setTool(page, { mode: 'sudoku', submode: '2' })
    const banner = await settle(() => page.locator('.ui-flash').textContent(), 'Sudoku > Corner')
    assert.equal(banner, 'Sudoku > Corner')
  })

  it('keeps a name\'s × apart from the chip\'s remove button', async () => {
    const { page } = opened
    await pin(page, [{ mode: 'symbol', submode: 'ox_B', style: null }])
    const chip = region(page, 'Pinned').locator('.ui-chip').first()
    await settleTo(async () => (await chip.locator('.ui-chip-main').innerText()).includes('×'), true, 'the chip\'s name holds a ×')
    assert.equal(await chip.getByRole('button', { name: /^Unpin/ }).innerText(), '', 'the remove button has no × text')
    assert.equal(await chip.getByRole('button', { name: /^Unpin/ }).locator('svg').count(), 1, 'the remove button is an icon')
  })
})

describe('chip text shortened by meaning', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal'])) })
  after(async () => { await opened?.context.close() })

  const SIX = [['sudoku', '1'], ['sudoku', '2'], ['line', '1'], ['wall', null], ['number', '1'], ['surface', null]]
    .map(([mode, submode]) => ({ mode, submode }))
  const SIX_LABELS = ['Sudoku > Normal', 'Sudoku > Corner', 'Line > Normal', 'Wall', 'Number > Normal', 'Surface']
  const SIX_TEXTS = ['Sudoku', 'Corner', 'Line', 'Wall', 'Number', 'Surface']
  const SUDOKU_SYMBOL = { mode: 'symbol', submode: 'sudokuetc' }
  const pinTools = (page, tools) => pin(page, tools.map((t) => ({ ...t, style: null })))
  const mains = (page, card) => region(page, card).locator('.ui-chip-main')

  it('shortens the Pinned chips, and keeps the full label as each one\'s name, tooltip and unpin label', async () => {
    const { page } = opened
    await pinTools(page, SIX)
    await settleTo(() => chipTexts(region(page, 'Pinned')), SIX_TEXTS)
    const keys = ['Z ', 'X ', 'C ', 'V ', '', '']
    for (const [i, label] of SIX_LABELS.entries()) {
      const named = region(page, 'Pinned').getByRole('button', { name: `${keys[i]}${label}`, exact: true })
      assert.equal(await named.count(), 1, `${label} names its chip`)
      assert.equal(await region(page, 'Pinned').getByRole('button', { name: `Unpin ${label}`, exact: true }).getAttribute('title'), `Unpin ${label}`)
    }
    const titles = await mains(page, 'Pinned').evaluateAll((nodes) => nodes.map((n) => n.title))
    assert.deepEqual(titles, ['Digits: Sudoku > Normal (Z)', 'Corner marks: Sudoku > Corner (X, hold Shift)', 'Line: Line > Normal (C)', 'Wall (V)',
      'Number: Number > Normal', 'Shade cells'])
  })

  it('gives the UI fuzz each chip\'s full label, so two tools that read the same stay apart', async () => {
    const { page } = opened
    await pinTools(page, [SUDOKU_SYMBOL, { mode: 'line', submode: '1' }])
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await settleTo(async () => (await chipTexts(region(page, 'Recent')))[0], 'Sudoku')
    const { pins, recent } = await readPageState(page, [])
    assert.deepEqual(pins.map((chip) => [chip.shortcut, chip.label]), [['Z', 'Sudoku'], ['X', 'Line > Normal']])
    assert.equal(recent[0].label, 'Sudoku > Normal')
  })

  it('keeps the mode of a sub-mode that needs it', async () => {
    const { page } = opened
    await pinTools(page, [{ mode: 'line', submode: '2' }])
    await settleTo(() => chipTexts(region(page, 'Pinned')), ['Line > Diagonal'])
    assert.equal(await mains(page, 'Pinned').getAttribute('aria-label'), null, 'its text names it')
  })

  it('shows both full labels when two Pinned chips would read the same', async () => {
    const { page } = opened
    await pinTools(page, [SUDOKU_SYMBOL, { mode: 'sudoku', submode: '1' }])
    await settleTo(() => chipTexts(region(page, 'Pinned')), ['Sudoku', 'Sudoku > Normal'])
    await pinTools(page, [{ mode: 'sudoku', submode: '1' }])
    await settleTo(() => chipTexts(region(page, 'Pinned')), ['Sudoku'])
  })

  it('applies the same rules among the Recent chips, a clash with a Pinned chip aside', async () => {
    const { page } = opened
    await pinTools(page, [])
    await page.reload()
    await waitForDesk(page)
    await pinTools(page, [])
    const use = async (tool, first) => {
      await setTool(page, tool)
      await settleTo(async () => (await chipTexts(region(page, 'Recent')))[0], first)
    }
    await use({ mode: 'sudoku', submode: '2' }, 'Corner')
    await use({ mode: 'sudoku', submode: '1' }, 'Sudoku')
    const normal = region(page, 'Recent').getByRole('button', { name: 'Sudoku > Normal', exact: true })
    assert.equal(await normal.getAttribute('title'), 'Digits: Sudoku > Normal')
    assert.equal(await region(page, 'Recent').getByRole('button', { name: 'Pin Sudoku > Normal', exact: true }).count(), 1)
    await use(SUDOKU_SYMBOL, 'Sudoku')
    await settleTo(async () => (await chipTexts(region(page, 'Recent'))).slice(0, 3), ['Sudoku', 'Sudoku > Normal', 'Corner'])
    await pinTools(page, [SUDOKU_SYMBOL])
    await settleTo(async () => (await chipTexts(region(page, 'Recent'))).slice(0, 2), ['Sudoku', 'Corner'])
    await settleTo(() => chipTexts(region(page, 'Pinned')), ['Sudoku'])
  })
})

describe('the Board card\'s colour cue', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Sudoku Normal', 'Sudoku Corner', 'Sudoku Centre'])) })
  after(async () => { await opened?.context.close() })

  const cue = (page) => page.evaluate(() => {
    const label = document.querySelector('[data-testid="board-tool-name"]')
    return {
      text: getComputedStyle(label).color,
      pill: getComputedStyle(label).backgroundColor,
      frame: getComputedStyle(label.closest('section, [role=region]')).outlineColor
    }
  })
  const labelDot = (page) => boardLabel(page).evaluate((label) => {
    const dot = label.querySelector('.ui-dot')
    return dot && getComputedStyle(dot).backgroundColor
  })
  const currentChipFill = async (page, name) => {
    const chip = region(page, 'Pinned').locator('.ui-chip.is-current', { hasText: name })
    await chip.waitFor()
    await animationsDone(page)
    return chip.evaluate((node) => getComputedStyle(node).backgroundColor)
  }
  const rgbOf = (page, css) => page.evaluate((c) => {
    const probe = document.createElement('i')
    probe.style.color = c
    document.body.append(probe)
    const rgb = getComputedStyle(probe).color
    probe.remove()
    return rgb
  }, css)

  it('takes the current pin\'s chip colour for the label\'s pill and the frame, with white text, for each of three Sudoku pins', async () => {
    const { page } = opened
    const seen = []
    for (const [submode, name] of [['1', 'Sudoku'], ['2', 'Corner'], ['3', 'Centre']]) {
      await setTool(page, { mode: 'sudoku', submode })
      const fill = await currentChipFill(page, name)
      const want = { text: 'rgb(255, 255, 255)', pill: fill, frame: fill }
      await settleTo(() => cue(page), want, name)
      seen.push(fill)
    }
    assert.equal(new Set(seen).size, 3, `three pins, three colours: ${seen}`)
  })

  it('puts a dot in the selected style\'s colour before the name', async () => {
    const { page } = opened
    const green = await page.evaluate(() => engine.listTools().find((x) => x.mode === 'sudoku' && x.submode === '1').styles.find((s) => s.name === 'green'))
    await useTool(page, { mode: 'sudoku', submode: '1' })
    await setTool(page, { mode: 'sudoku', submode: '1', style: green.style })
    const want = await rgbOf(page, green.swatch)
    await settleTo(() => labelDot(page), want)
  })

  it('shows a neutral grey pill and frame for a tool that is not pinned', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    const grey = await rgbOf(page, '#585d68')
    const want = { text: 'rgb(255, 255, 255)', pill: grey, frame: grey }
    await settleTo(() => cue(page), want)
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
    it(`shows ${title} as the Mode card's sample (a dark text ink in the label's colour on the Board chip), scaled to the label's text, with no dot, and a tooltip of the name alone`, async () => {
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

  // WCAG's contrast ratio of two `rgb(r, g, b)` colours.
  const contrast = (a, b) => {
    const lum = (rgb) => rgb.match(/\d+/g).slice(0, 3).map(Number).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }

  it('inks every disc-less text sample clearly against the Board chip\'s pill', async () => {
    const { page } = opened
    const names = await page.evaluate(() => engine.listTools().find((t) => t.mode === 'number' && t.submode === '1').styles.filter((s) => s.sample && !s.sample.disc).map((s) => s.name))
    assert.ok(names.length > 0, 'Number has a text sample with no disc')
    for (const name of names) {
      await chooseStyle(page, { mode: 'number', submode: '1' }, await plainStyle(page, 'number', '1', name))
      await animationsDone(page)
      const { pill, ink } = await boardLabel(page).evaluate((label) => {
        const glyph = getComputedStyle(label.querySelector('.ui-mark svg text'))
        // A clear fill leaves the stroke as the glyph's ink.
        return { pill: getComputedStyle(label).backgroundColor, ink: /, 0\)$/.test(glyph.fill) ? glyph.stroke : glyph.fill }
      })
      assert.ok(contrast(ink, pill) >= WCAG_AA_TEXT, `${name}: ink ${ink} on pill ${pill} is ${contrast(ink, pill).toFixed(2)}:1`)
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
