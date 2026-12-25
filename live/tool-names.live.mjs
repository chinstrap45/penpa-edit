// One name per tool across the Mode card (the picker rows add the plain name before the Penpa+ one), the Mouse card's headline text, the Pinned chips and the Recent chips (how they are drawn is `tool-name-look.live.mjs`'s). The UI is found by role and accessible name where it has one, else by its class or test id; the tool is set through `engine`.
import assert from 'node:assert/strict'
import { before, after, describe, it } from 'node:test'
import { chipName, labelOf, listedTools, newBoardSolveLink, openSolvePage, setTool, shareOf, useBrowser, withPage } from './page.mjs'
import { settle, settleTo } from './settle.mjs'
import { readPageState } from './ui-fuzz/page-state.mjs'

const browser = useBrowser()

const region = (page, name) => page.getByRole('region', { name })
const boardLabel = (page) => page.getByTestId('board-tool-name')
const boardName = (page) => boardLabel(page).locator('.ui-tool-text')
const mouseName = (page) => region(page, 'Mouse').getByRole('heading', { level: 3 }).locator('.ui-hname')
const modeName = (page) => region(page, 'Mode').getByRole('combobox', { name: 'Tool' }).inputValue()
const pickerRow = (page, { mode, submode }) => page.locator(`[role=tree] [role=treeitem][data-mode="${mode}"][data-submode="${submode ?? ''}"]`)
// The Penpa+ name a picker row shows: the part in parentheses, or the whole name when the row shows one name. It drops the mode the
// row's branch shows, which `pickerName` puts back when the tool's shared name has it.
const pickerPenpa = async (page, tool) => {
  const row = pickerRow(page, tool)
  const penpa = await row.locator('.ui-tpenpa').allTextContents()
  return penpa.length ? penpa[0].slice(1, -1) : row.locator('.ui-tname').textContent()
}
const pickerName = async (page, tool) => {
  const penpa = await pickerPenpa(page, tool)
  const branch = await pickerRow(page, tool).evaluate((row) => row.parentElement.parentElement.previousElementSibling?.querySelector('.ui-tname')?.textContent)
  const mode = await page.evaluate((t) => window.toolGuide.nameParts(engine.listTools().find((x) => x.mode === t.mode && x.submode === t.submode)).mode, tool)
  return mode !== null && mode === branch ? `${branch} ${penpa}` : penpa
}
const recentChipOf = async (page, tool) => {
  const label = await labelOf(page, tool)
  await settleTo(async () => (await chipTexts(region(page, 'Recent')))[0], label)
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
    it(`reads the same on the Board label (less its family word), the Mouse headline, the Mode card, the picker row Penpa+ name and the Pinned chip, for every tool (share ${share + 1} of ${BOARD_SHARES})`, async () => {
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
        // The Board label drops the family word the others keep.
        const word = await page.evaluate((t) => window.toolGuide.nameParts(engine.listTools().find((x) => x.mode === t.mode && x.submode === t.submode)).name, tool)
        const seen = await settle(async () => [await boardName(page).textContent(), await mouseName(page).textContent(), await modeName(page), await pickerName(page, tool)],
          [word, label, label, label])
        if (texts[i] !== label || label.includes(' > ') || seen.some((text, k) => text !== (k === 0 ? word : label))) unequal.push({ tool, name: label, chip: texts[i], board: seen[0], mouse: seen[1], mode: seen[2], picker: seen[3] })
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
        const first = await settle(async () => (await chipTexts(region(page, 'Recent')))[0], label)
        if (first !== label) unequal.push({ tool, name: label, recent: await chipTexts(region(page, 'Recent')) })
      }
      assert.deepEqual(unequal, [])
    })
  }

  it('names each Composite tool by the text of its combisub_ span on the page, on the chip and the picker row parentheses, with the plain name and its jump key as the chip\'s hover text', async () => {
    const { page } = opened
    const submodes = await page.evaluate(() => engine.listTools().filter((t) => t.mode === 'combi').map((t) => t.submode))
    // The built pages have no menus, so the spans are read off index.html.
    const composites = await withPage(browser(), '', (penpa) => penpa.evaluate((listed) => listed.map((submode) =>
      ({ submode, penpa: document.getElementById(`combisub_${submode}`).textContent.replace(/\s+/g, ' ').trim() })), submodes))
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
    assert.equal(await pickerRow(page, { mode: 'surface' }).getAttribute('title'), 'Click paints the chosen colour, right the second colour; drag paints many.')
  })

  it('keeps Penpa+\'s name on the chip and the Board label of a tool the picker shows by its plain name', async () => {
    const { page } = opened
    await pin(page, [{ mode: 'line', submode: '1', style: null }])
    await setTool(page, { mode: 'line', submode: '1' })
    await settleTo(async () => (await chipTexts(region(page, 'Pinned')))[0], 'Line Normal')
    await settleTo(() => boardName(page).textContent(), 'Normal')
  })

  it('keeps a hand name for the Number sub-modes whose Penpa+ label is an icon', async () => {
    const { page } = opened
    const names = await page.evaluate(() => engine.listTools().filter((t) => t.mode === 'number' && ['3', '9'].includes(t.submode)).map((t) => t.submodeName))
    assert.deepEqual(names, ['quarter', 'side'])
  })

  it('gives a chip the tool\'s plain name as its tooltip, or its label when the plain names do not know the tool', async () => {
    const { page } = opened
    const [surface] = (await listedTools(page)).filter((t) => t.mode === 'surface')
    await pin(page, [{ ...surface, style: null }])
    await setTool(page, { mode: 'line', submode: '1' })
    await settleTo(async () => (await chipTexts(region(page, 'Pinned'))).length, 1)
    const lineChip = await recentChipOf(page, { mode: 'line', submode: '1' })
    assert.equal(await region(page, 'Pinned').locator('.ui-chip-main').getAttribute('title'), 'Shade cells (Z)')
    assert.equal(await lineChip.getAttribute('title'), 'Line', 'a Recent chip that shows its full name has the plain name alone')
    const unknown = await page.evaluate(() => engine.listTools().find((t) => !window.toolGuide.tooltipAttrs(t).title))
    assert.ok(unknown, 'some listed tool has no plain name')
    await pin(page, [{ mode: unknown.mode, submode: unknown.submode, style: null }])
    await settleTo(async () => (await chipTexts(region(page, 'Pinned'))).length, 1)
    const unknownLabel = await labelOf(page, unknown)
    assert.equal(await region(page, 'Pinned').locator('.ui-chip-main').getAttribute('title'), `${unknownLabel} (Z)`, 'the label, since a jump key is all it has to add')
    await pin(page, [])
    await setTool(page, { mode: unknown.mode, submode: unknown.submode })
    const unknownChip = await recentChipOf(page, unknown)
    assert.equal(await unknownChip.getAttribute('title'), unknownLabel, 'a Recent chip too')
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

describe('chip text', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal'])) })
  after(async () => { await opened?.context.close() })

  const SIX = [['sudoku', '1'], ['sudoku', '2'], ['line', '1'], ['wall', null], ['number', '1'], ['surface', null]]
    .map(([mode, submode]) => ({ mode, submode }))
  const SIX_LABELS = ['Sudoku Normal', 'Sudoku Corner', 'Line Normal', 'Wall', 'Number Normal', 'Surface']
  const pinTools = (page, tools) => pin(page, tools.map((t) => ({ ...t, style: null })))
  const mains = (page, card) => region(page, card).locator('.ui-chip-main')

  it('is the full name on the Pinned chips, as each one\'s accessible name and unpin label too, with the plain name and keys as its tooltip', async () => {
    const { page } = opened
    await pinTools(page, SIX)
    await settleTo(() => chipTexts(region(page, 'Pinned')), SIX_LABELS)
    const keys = ['Z ', 'X ', 'C ', 'V ', 'B ', 'N ']
    for (const [i, label] of SIX_LABELS.entries()) {
      const named = region(page, 'Pinned').getByRole('button', { name: `${keys[i]}${label}`, exact: true })
      assert.equal(await named.count(), 1, `${label} names its chip`)
      assert.equal(await region(page, 'Pinned').getByRole('button', { name: `Unpin ${label}`, exact: true }).getAttribute('title'), `Unpin ${label}`)
    }
    const titles = await mains(page, 'Pinned').evaluateAll((nodes) => nodes.map((n) => n.title))
    assert.deepEqual(titles, ['Digits (Z)', 'Corner marks (X, hold Shift)', 'Line (C)', 'Wall (V)', 'Number (B)', 'Shade cells (N)'])
  })

  it('is the full name on a Recent chip, as its accessible name and pin label too', async () => {
    const { page } = opened
    await pinTools(page, [])
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await settleTo(async () => (await chipTexts(region(page, 'Recent')))[0], 'Sudoku Normal')
    const normal = region(page, 'Recent').getByRole('button', { name: 'Sudoku Normal', exact: true })
    assert.equal(await normal.getAttribute('title'), 'Digits')
    assert.equal(await region(page, 'Recent').getByRole('button', { name: 'Pin Sudoku Normal', exact: true }).count(), 1)
  })

  it('gives the UI fuzz each chip\'s full label, a shortened chip\'s too', async () => {
    const { page } = opened
    await pinTools(page, [])
    await setTool(page, { mode: 'number', submode: '7' })
    const strip = region(page, 'Recent').locator('.ui-recent')
    await strip.evaluate((node) => { node.style.width = '140px' })
    try {
      await settleTo(async () => (await chipTexts(region(page, 'Recent')))[0], 'Candidates')
      const { recent } = await readPageState(page, [])
      assert.equal(recent[0].label, 'Number Candidates')
    } finally {
      await strip.evaluate((node) => { node.style.width = '' })
    }
  })
})
