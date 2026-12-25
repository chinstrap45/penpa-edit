// The cue that names the new tool on a change of pinned tool (#957): its words, its place in the white margin above the grid, its
// life and its contrast, and the Board card's label that drops the family word.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { addContrastHelpers, afterChange, boardCanvasInPage, openSolvePage, setTheme, setTool, useBrowser, useTool, waitForTool, WCAG_AA_TEXT } from './page.mjs'
import { readRecording } from './recordings.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const NORMAL = { mode: 'sudoku', submode: '1' }
const CORNER = { mode: 'sudoku', submode: '2' }
const LINE = { mode: 'line', submode: '1' }
const SURFACE = { mode: 'surface', submode: null }
const PINS = [CORNER, LINE, NORMAL, SURFACE]
const FULL_PX = 34
const FLOOR = 0.75
const GAP_PX = 3
// Half a device pixel's rounding, on each of two edges.
const ROUND_PX = 1
const TOOL_WORD_PX = 18
const PIN_HUES = 24

// Runs in the page: notes every cue as it is put up, since it lives under a second.
function watchCuesInPage (canvas) {
  window.__cues = []
  const seen = (node) => {
    const style = getComputedStyle(node)
    const box = node.getBoundingClientRect()
    const family = node.querySelector('.ui-mode')
    const area = engine.getGridArea()
    const body = document.querySelector('section[aria-label="Board"] .ui-body').getBoundingClientRect()
    const dark = document.querySelector('.ui-root').classList.contains('ui-dark')
    const whiteTop = Math.max(body.top, dark ? canvas.parentElement.getBoundingClientRect().top : body.top)
    // The first row of drawn ink above or on the grid's top edge, read off the canvas itself.
    const rect = canvas.getBoundingClientRect()
    const k = canvas.width / rect.width
    const left = Math.round((area.left - rect.left) * k)
    const width = Math.round((area.right - area.left) * k)
    const height = Math.round((area.top - rect.top + 4) * k)
    const data = canvas.getContext('2d').getImageData(left, 0, width, height).data
    let ink = area.top
    for (let y = Math.max(0, Math.round((whiteTop - rect.top) * k)); y < height && ink === area.top; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4
        if (data[i + 3] > 20 && Math.min(data[i], data[i + 1], data[i + 2]) < 235) {
          ink = Math.min(area.top, rect.top + y / k)
          break
        }
      }
    }
    const { parse, ratio } = window.__helpers()
    const labels = [...document.querySelectorAll('.ui-grid-coordinate[data-axis="column"]')].map((label) => label.getBoundingClientRect())
    window.__cues.push({
      text: node.textContent,
      family: family?.textContent ?? null,
      familyRatio: family && parseFloat(getComputedStyle(family).fontSize) / parseFloat(style.fontSize),
      familyWeight: family && getComputedStyle(family).fontWeight,
      familyOpacity: family && getComputedStyle(family).opacity,
      weight: style.fontWeight,
      size: parseFloat(style.fontSize),
      ink: parse(style.color),
      fill: parse(style.backgroundColor),
      contrast: ratio(parse(style.color), parse(style.backgroundColor)),
      overLabels: labels.filter((l) => l.left < box.right && l.right > box.left && l.top < box.bottom && l.bottom > box.top).length,
      labelCount: labels.length,
      labelsTop: Math.min(...labels.map((l) => l.top)),
      labelsBottom: Math.max(...labels.filter((l) => l.top < area.top).map((l) => l.bottom)),
      left: box.left,
      right: box.right,
      viewLeft: body.left,
      viewRight: body.right,
      animation: style.animationName,
      lifeS: parseFloat(style.animationDelay) + parseFloat(style.animationDuration),
      top: box.top,
      bottom: box.bottom,
      height: box.height,
      centre: (box.left + box.right) / 2,
      gridCentre: (area.left + area.right) / 2,
      gridTop: area.top,
      inkTop: ink,
      whiteTop,
      headBottom: document.querySelector('section[aria-label="Board"] .ui-head').getBoundingClientRect().bottom
    })
  }
  new MutationObserver((records) => records.flatMap((r) => [...r.addedNodes]).filter((n) => n.classList?.contains('ui-cue')).forEach(seen))
    .observe(document.querySelector('.ui-root'), { childList: true, subtree: true })
}

const cueCount = (page) => page.locator('.ui-cue').count()
const cues = (page) => page.evaluate(() => window.__cues)

async function open (recording, contextOptions) {
  const { source } = (await readRecording(recording)).header
  const opened = await openSolvePage(browser(), source, { contextOptions })
  await addContrastHelpers(opened.page)
  await opened.page.evaluate(watchCuesInPage, await opened.page.evaluateHandle(boardCanvasInPage))
  await opened.page.evaluate((pins) => window.pinList.list.replace(pins), PINS.map((t) => ({ ...t, style: null })))
  return opened
}

// Puts the page on `tool` with no cue up and none noted.
async function rest (page, tool) {
  await useTool(page, tool)
  await page.evaluate(() => document.activeElement?.blur())
  await settleTo(() => cueCount(page), 0)
  await page.evaluate(() => { window.__cues = [] })
}

// Makes `change` from `from` and returns the one cue it put up.
async function cueOf (page, from, want, change) {
  await rest(page, from)
  await change(page)
  await waitForTool(page, want)
  await page.waitForFunction(() => window.__cues.length > 0)
  const all = await cues(page)
  assert.equal(all.length, 1, 'one change, one cue')
  return all[0]
}

const pinnedChip = (page, index) => page.getByRole('region', { name: 'Pinned' }).locator('.ui-chip-main').nth(index)

// From Line, the second pin.
const WAYS = {
  'a pin\'s jump key': { want: CORNER, words: 'Sudoku Corner', change: (page) => page.keyboard.press('z') },
  Tab: { want: NORMAL, words: 'Sudoku Normal', change: (page) => page.keyboard.press('Tab') },
  'Shift+Tab': { want: CORNER, words: 'Sudoku Corner', change: (page) => page.keyboard.press('Shift+Tab') },
  'the wheel': { want: NORMAL, words: 'Sudoku Normal', change: (page) => page.mouse.wheel(0, 100) },
  'a click on a pin': { want: CORNER, words: 'Sudoku Corner', change: (page) => pinnedChip(page, 0).click() }
}

// Whether the white margin above the grid is too short for the floor, which only the dark theme's Arukone is.
const CASES = [
  { name: 'sudoku-9x9', recording: 'solve/sudoku-9x9', short: { light: false, dark: false }, underLabels: true },
  { name: 'the Arukone', recording: 'genre/arukone', short: { light: false, dark: true }, underLabels: false }
]

for (const { name, recording, short } of CASES) {
  describe(`the tool cue on ${name}`, () => {
    let opened
    before(async () => { opened = await open(recording) })
    after(async () => { await opened?.context.close() })

    for (const theme of ['light', 'dark']) {
      for (const [way, { want, words, change }] of Object.entries(WAYS)) {
        it(`by ${way} names the tool above the grid, then goes, in the ${theme} theme`, async () => {
          const { page } = opened
          await setTheme(page, theme)
          const cue = await cueOf(page, LINE, want, change)
          assert.equal(cue.text, words)
          assert.equal(cue.family, 'Sudoku')
          const margin = cue.inkTop - cue.whiteTop
          const scale = Math.min(1, Math.max(FLOOR, (margin - 2 * GAP_PX) / FULL_PX))
          assert.ok(Math.abs(cue.height - FULL_PX * scale) <= ROUND_PX, `${cue.height}px tall in a ${margin}px margin`)
          assert.ok(Math.abs(cue.size - TOOL_WORD_PX * cue.height / FULL_PX) < 0.5, `${cue.size}px text`)
          assert.deepEqual([cue.weight, cue.familyWeight, cue.familyOpacity, Math.round(cue.familyRatio * 100)], ['500', '400', '1', 78])
          assert.ok(Math.abs(cue.centre - cue.gridCentre) <= ROUND_PX, 'centred on the grid')
          assert.ok(cue.inkTop < cue.gridTop, `the border ink reaches above the cells: ${cue.inkTop}, ${cue.gridTop}`)
          assert.ok(cue.bottom <= cue.inkTop - GAP_PX, `${cue.inkTop - cue.bottom}px clear of the border ink`)
          assert.ok(cue.top >= cue.headBottom, 'under the title bar')
          assert.equal(margin < FLOOR * FULL_PX + 2 * GAP_PX, short[theme], `a ${margin}px margin`)
          if (short[theme]) {
            assert.equal(cue.height, FULL_PX * FLOOR)
          } else {
            assert.ok(cue.top >= cue.whiteTop, 'inside the white')
            assert.ok(Math.abs((cue.top - cue.whiteTop) - (cue.inkTop - cue.bottom)) <= 2 * ROUND_PX, 'equal space above and below')
          }
          assert.equal(cue.animation, 'ui-cue-out')
          assert.ok(cue.lifeS <= 1, `gone by 1s: ${cue.lifeS}`)
          await settleTo(() => cueCount(page), 0, 'gone after the fade')
        })
      }
    }
  })
}

describe('the tool cue', () => {
  let opened
  before(async () => { opened = await open('solve/sudoku-9x9') })
  after(async () => { await opened?.context.close() })

  it('names a tool with no family word by its one word', async () => {
    const cue = await cueOf(opened.page, LINE, SURFACE, (page) => page.keyboard.press('v'))
    assert.deepEqual([cue.text, cue.family], ['Surface', null])
  })

  it('comes again, alone, on a change to the same tool', async () => {
    const { page } = opened
    await rest(page, CORNER)
    await page.keyboard.press('z')
    await page.keyboard.press('z')
    await page.waitForFunction(() => window.__cues.length === 2)
    assert.equal(await cueCount(page), 1)
  })

  it('leaves only the newest up after quick changes', async () => {
    const { page } = opened
    await rest(page, CORNER)
    await page.keyboard.press('x')
    await page.keyboard.press('c')
    await waitForTool(page, NORMAL)
    await page.waitForFunction(() => window.__cues.at(-1)?.text === 'Sudoku Normal')
    assert.deepEqual(await page.locator('.ui-cue').allTextContents(), ['Sudoku Normal'])
  })

  for (const theme of ['light', 'dark']) {
    it(`holds ${WCAG_AA_TEXT}:1 with near-black text for the first pin colours in the ${theme} theme`, async () => {
      const { page } = opened
      await setTheme(page, theme)
      const tools = await page.evaluate((n) => engine.listTools().slice(0, n).map(({ mode, submode }) => ({ mode, submode })), PIN_HUES)
      await page.evaluate((pins) => window.pinList.list.replace(pins), tools.map((t) => ({ ...t, style: null })))
      try {
        const low = []
        const fills = new Set()
        for (const tool of tools) {
          await page.evaluate(() => { window.__cues = [] })
          await setTool(page, tool)
          await waitForTool(page, tool)
          await page.waitForFunction(() => window.__cues.length > 0)
          const { ink, fill, contrast } = (await cues(page)).at(-1)
          assert.equal(fill[3], 255, 'the fill is drawn over the margin\'s own colour')
          assert.deepEqual(ink.slice(0, 3), [20, 23, 28])
          fills.add(fill.join())
          if (contrast < WCAG_AA_TEXT) low.push(`${tool.mode} ${tool.submode}: ${contrast.toFixed(2)}`)
        }
        assert.deepEqual(low, [])
        assert.ok(fills.size >= PIN_HUES / 2, `the pins' own colours: ${fills.size}`)
      } finally {
        await page.evaluate((pins) => window.pinList.list.replace(pins), PINS.map((t) => ({ ...t, style: null })))
      }
    })
  }

  // The Mode list and every other pick of a pinned tool change the tool this way.
  it('shows for a landing on a pin that no pin control made', async () => {
    const cue = await cueOf(opened.page, LINE, SURFACE, (p) => setTool(p, SURFACE))
    assert.equal(cue.text, 'Surface')
  })

  // In one page task each, so the cue cannot have expired on its own between the two changes.
  it('goes with its tool on a change to an unpinned one', async () => {
    const { page } = opened
    await rest(page, LINE)
    const counts = await page.evaluate(async ([pinned, loose]) => {
      const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const seen = []
      for (const tool of [pinned, loose]) {
        engine.setTool(tool)
        await frames()
        seen.push(document.querySelectorAll('.ui-cue').length)
      }
      return seen
    }, [CORNER, { mode: 'sudoku', submode: '3' }])
    assert.deepEqual(counts, [1, 0])
  })

  it('dims its ground with the dark theme\'s board', async () => {
    const { page } = opened
    await setTheme(page, 'dark')
    const fills = []
    for (const percent of [100, 76]) {
      await page.evaluate((value) => window.boardView.setBrightness(value), percent)
      fills.push((await cueOf(page, LINE, CORNER, (p) => p.keyboard.press('z'))).fill)
    }
    await page.evaluate(() => window.boardView.setBrightness(92))
    await setTheme(page, 'light')
    // 70% of the fill is the ground, which is 24% of white darker at 76%.
    assert.ok(fills[0][2] - fills[1][2] > 35, `${fills[0]} then ${fills[1]}`)
  })

  it('stays inside the Board card on a zoomed board, and off a grid scrolled past its top', async () => {
    const { page } = opened
    await page.evaluate(() => window.boardView.zoomBoardTo(140))
    const scrollTo = (top) => page.locator('section[aria-label="Board"] .ui-body').evaluate((body, y) => { body.scrollTop = y; body.scrollLeft = 0 }, top)
    await scrollTo(0)
    const cue = await cueOf(page, LINE, CORNER, (p) => p.keyboard.press('z'))
    assert.ok(cue.left >= cue.viewLeft && cue.right <= cue.viewRight, `${cue.left}-${cue.right} in ${cue.viewLeft}-${cue.viewRight}`)
    await rest(page, LINE)
    await scrollTo(600)
    await page.keyboard.press('z')
    await waitForTool(page, CORNER)
    await afterChange(page)
    assert.deepEqual(await cues(page), [])
    await page.evaluate(() => window.boardView.fitBoard())
  })

  it('leaves the Board card\'s label the tool word alone', async () => {
    const { page } = opened
    const label = page.getByTestId('board-tool-name').locator('.ui-tool-text')
    await useTool(page, NORMAL)
    await settleTo(() => label.textContent(), 'Normal')
    await useTool(page, SURFACE)
    await settleTo(() => label.textContent(), 'Surface')
  })
})

for (const { name, recording, underLabels } of CASES) {
  describe(`the tool cue on ${name} with coordinates on`, () => {
    let opened
    before(async () => {
      opened = await open(recording)
      await opened.page.evaluate(() => window.boardView.setWanted('coordinates', true))
    })
    after(async () => { await opened?.context.close() })

    for (const theme of ['light', 'dark']) {
      it(`covers no column label and stays clear of the ink in the ${theme} theme`, async () => {
        const { page } = opened
        await setTheme(page, theme)
        const cue = await cueOf(page, LINE, CORNER, (p) => p.keyboard.press('z'))
        assert.ok(cue.labelCount > 0, 'the columns are labelled')
        assert.equal(cue.overLabels, 0)
        // Between the labels and the grid where the canvas's margin holds it, else above the labels.
        assert.equal(cue.top >= cue.labelsBottom, underLabels, `cue ${cue.top}-${cue.bottom}, labels to ${cue.labelsBottom}`)
        assert.ok(cue.bottom <= cue.inkTop - GAP_PX, `${cue.inkTop - cue.bottom}px clear of the border ink`)
        assert.ok(cue.top >= cue.headBottom, 'under the title bar')
      })
    }
  })
}

describe('the tool cue with reduced motion', () => {
  let opened
  before(async () => { opened = await open('solve/sudoku-9x9', { viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' }) })
  after(async () => { await opened?.context.close() })

  it('shows and goes with no fade', async () => {
    const cue = await cueOf(opened.page, LINE, CORNER, (page) => page.keyboard.press('z'))
    assert.equal(cue.animation, 'none')
    await settleTo(() => cueCount(opened.page), 0)
  })
})
