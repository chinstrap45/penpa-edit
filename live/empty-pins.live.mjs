// The Pinned card with nothing pinned: four empty slots in place of the chips, a line in the header saying how to pin,
// and no Unpin all button. Also what "Z, X, C, V, B and N shortcuts" off takes away: every Z X C V B N letter the page shows.
// Found by role and accessible name; the slots, which are only a picture, are read by their boxes and computed styles.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, animationsDone, afterChange, ANSWER_CELL, cardBodyButtons, computedColour, makeNumberSolveLink, openSolvePage, setShortcuts, setTheme, setTool, useBrowser, useTool, WCAG_AA_TEXT, recentCard } from './page.mjs'
import { clickCell } from './replay.mjs'
import { pinChips, pinnedCard, withPinnedPage } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const inPinnedPage = (body) => withPinnedPage(browser, body)

const HINT = 'Click the pin button beside a tool in Mode to pin it'
const SLOT_COLOURS = {
  light: { border: 'oklch(0.82 0.018 90)', tab: 'oklch(0.93 0.01 90)' },
  dark: { border: 'oklch(0.42 0.022 264)', tab: 'oklch(0.29 0.015 264)' }
}

const slots = (page) => pinnedCard(page).locator('.ui-slot')
const slotTabs = (page) => slots(page).locator('.ui-chip-num').allInnerTexts().then((texts) => texts.map((t) => t.trim()))
const hint = (page) => pinnedCard(page).getByTitle(HINT, { exact: true })
const unpinAll = (page) => pinnedCard(page).getByRole('button', { name: 'Unpin all', exact: true })
const empty = async (page) => {
  await page.evaluate(() => window.pinList.list.replace([]))
  await settleTo(() => slots(page).count(), 6)
}
const pinFirst = (page, count) => page.evaluate((n) => window.pinList.list.replace(engine.listTools().slice(0, n)), count)
const rounded = (box) => Object.fromEntries(Object.entries(box).map(([edge, value]) => [edge, Math.round(value)]))

describe('the Pinned card with nothing pinned', () => {
  it('draws six empty slots in two columns, lettered Z X C V B N, that nothing can click and assistive tech does not read', inPinnedPage(async (page) => {
    await empty(page)
    assert.deepEqual(await slotTabs(page), ['Z', 'X', 'C', 'V', 'B', 'N'])
    const boxes = await slots(page).evaluateAll((nodes) => nodes.map((n) => { const r = n.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)] }))
    assert.equal(new Set(boxes.map(([x]) => x)).size, 2, `two columns: ${JSON.stringify(boxes)}`)
    assert.equal(new Set(boxes.map(([, y]) => y)).size, 3, `three rows: ${JSON.stringify(boxes)}`)
    assert.equal(await slots(page).locator('button, a, input, [tabindex]').count(), 0)
    assert.deepEqual(await slots(page).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-hidden'))), Array(6).fill('true'))
    assert.doesNotMatch(await pinnedCard(page).locator('.ui-body').innerText(), /Nothing pinned/)
  }))

  it('says in the header how to pin, with the Mode card\'s pin icon at 12px, which assistive tech reads as "the pin button"', inPinnedPage(async (page) => {
    await empty(page)
    const line = hint(page)
    const drawn = await line.evaluate((node) => {
      const style = getComputedStyle(node)
      const head = getComputedStyle(node.closest('.ui-head'))
      const icon = node.querySelector('svg')
      const modeIcon = document.querySelector('.ui-picker-row > .ui-pin-toggle svg')
      return {
        size: style.fontSize,
        weight: style.fontWeight,
        transform: style.textTransform,
        isHeadColour: style.color === head.color,
        icon: [icon.getBoundingClientRect().width, icon.getBoundingClientRect().height],
        isModeIcon: icon.innerHTML === modeIcon.innerHTML && icon.getAttribute('fill') === modeIcon.getAttribute('fill'),
        read: [...node.childNodes].filter((n) => !n.querySelector?.('svg')).map((n) => n.textContent).join('')
      }
    })
    assert.deepEqual(drawn, { size: '11px', weight: '400', transform: 'none', isHeadColour: true, icon: [12, 12], isModeIcon: true, read: HINT })
    const snapshot = await pinnedCard(page).ariaSnapshot()
    assert.match(snapshot, /Click the pin button beside a tool in Mode to pin it/)
  }))

  it('cuts the line with an ellipsis in a narrow card, its tooltip the full text', inPinnedPage(async (page) => {
    await empty(page)
    await page.getByRole('region', { name: 'Pinned' }).evaluate((card) => { card.style.width = '220px' })
    const cut = await hint(page).evaluate((node) => ({ overflows: node.scrollWidth > node.clientWidth, ellipsis: getComputedStyle(node).textOverflow, lines: Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)) }))
    assert.deepEqual(cut, { overflows: true, ellipsis: 'ellipsis', lines: 1 })
    const [card, close] = await Promise.all([pinnedCard(page).boundingBox(), pinnedCard(page).getByRole('button', { name: /close/i }).boundingBox()])
    assert.ok(close.x + close.width <= card.x + card.width, 'the close button stays inside the card')
  }))

  it('hides Unpin all, and the first pin brings it back and removes the line, and takes the first slot', inPinnedPage(async (page) => {
    await unpinAll(page).click()
    await settleTo(() => slots(page).count(), 6)
    assert.equal(await unpinAll(page).count(), 0, 'no Unpin all with nothing pinned')
    await setTool(page, { mode: 'wall', submode: null })
    await page.getByRole('region', { name: 'Mode' }).getByRole('button', { name: 'Pin Wall' }).click()
    await settleTo(() => pinChips(page).count(), 1)
    assert.equal(await unpinAll(page).isVisible(), true)
    assert.equal(await hint(page).isVisible(), false)
  }))

  const chipTabs = (page) => pinChips(page).locator('.ui-chip-num').allInnerTexts().then((texts) => texts.map((t) => t.trim()))

  for (const [pins, empties] of [[0, 'ZXCVBN'], [1, 'XCVBN'], [3, 'VBN'], [5, 'N'], [6, ''], [7, '']]) {
    it(`with ${pins} pins the strip holds ${empties.length} empty slots, lettered ${empties || 'none'}`, inPinnedPage(async (page) => {
      await pinFirst(page, pins)
      await settleTo(() => pinChips(page).count(), pins)
      assert.deepEqual(await slotTabs(page), [...empties])
      assert.deepEqual((await chipTabs(page)).slice(0, 6), [...'ZXCVBN'].slice(0, Math.min(pins, 6)))
      assert.deepEqual(await slots(page).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-hidden'))), [...empties].map(() => 'true'))
    }))
  }

  it('pads to six slots with no letter when shortcuts are off and one pin', inPinnedPage(async (page) => {
    await pinFirst(page, 1)
    await setShortcuts(page, false)
    await settleTo(() => slotTabs(page), ['', '', '', '', ''])
    assert.deepEqual(await chipTabs(page), [''])
  }))

  it('keeps the card as tall with one pin as with none', inPinnedPage(async (page) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await empty(page)
    const height = async () => Math.round((await pinnedCard(page).boundingBox()).height)
    const none = await height()
    await pinFirst(page, 1)
    await settleTo(() => pinChips(page).count(), 1)
    assert.equal(await height(), none)
  }))

  it('drags a chip past another chip, and never onto an empty slot', inPinnedPage(async (page) => {
    await pinFirst(page, 2)
    await settleTo(() => pinChips(page).count(), 2)
    const names = () => pinChips(page).locator('.ui-chip-label').allInnerTexts()
    const before = await names()
    await pinChips(page).first().dragTo(slots(page).first())
    await afterChange(page)
    assert.deepEqual(await names(), before)
    const second = pinChips(page).nth(1)
    await pinChips(page).first().dragTo(second, { targetPosition: { x: (await second.boundingBox()).width - 3, y: 5 } })
    await settleTo(() => names(), [...before].reverse())
  }))

  const PIN_FROM = {
    'the Mode card': async (page) => {
      await setTool(page, { mode: 'wall', submode: null })
      await page.getByRole('region', { name: 'Mode' }).locator('.ui-picker-row > .ui-pin-toggle').click()
    },
    'a row of the Mode card\'s list': async (page) => {
      const mode = page.getByRole('region', { name: 'Mode' })
      await mode.getByRole('combobox', { name: 'Tool' }).click()
      await mode.getByRole('button', { name: 'Everything', exact: true }).click()
      await page.locator('.ui-trow[data-mode="wall"] .ui-pin-toggle').click()
    },
    Recent: async (page) => {
      await useTool(page, { mode: 'wall', submode: null })
      await useTool(page, { mode: 'number', submode: '1' })
      await recentCard(page).getByRole('button', { name: 'Pin Wall' }).click()
    }
  }
  for (const [from, pin] of Object.entries(PIN_FROM)) {
    it(`puts a real pin in the first slot's place from ${from}`, inPinnedPage(async (page) => {
      await empty(page)
      const slot = rounded(await slots(page).first().boundingBox())
      await pin(page)
      await settleTo(() => pinChips(page).count(), 1)
      assert.deepEqual(rounded(await pinChips(page).first().boundingBox()), slot)
    }))
  }

  for (const theme of ['light', 'dark']) {
    it(`draws the slots in the ticket's colours, dashed, with text at 4.5:1 or more, in the ${theme} theme`, inPinnedPage(async (page) => {
      await empty(page)
      await setTheme(page, theme)
      await animationsDone(page)
      const drawn = await slots(page).first().evaluate((node) => {
        const style = getComputedStyle(node)
        return { style: style.borderTopStyle, border: style.borderTopColor, tab: getComputedStyle(node.querySelector('.ui-chip-num')).backgroundColor }
      })
      const want = SLOT_COLOURS[theme]
      assert.deepEqual(drawn, { style: 'dashed', border: await computedColour(page, want.border), tab: await computedColour(page, want.tab) })
      await addContrastHelpers(page)
      const ratios = await page.evaluate(() => {
        const { parse, over, ratio } = window.__helpers()
        return [...document.querySelectorAll('.ui-slot .ui-chip-num, .ui-pins-hint')].map((node) => {
          const ground = window.__groundOf(node, parse, over)
          return ratio(over(parse(getComputedStyle(node).color), ground), ground)
        })
      })
      assert.equal(ratios.length, 7)
      assert.deepEqual(ratios.filter((r) => r < WCAG_AA_TEXT), [])
    }))
  }
})

describe('with the Z X C V B N shortcuts off in Settings', () => {
  const pinTabs = (page) => pinChips(page).locator('.ui-chip-num').evaluateAll((nodes) => nodes.map((n) => ({ text: n.textContent, shown: n.getBoundingClientRect().width > 0 })))
  const pinNames = (page) => cardBodyButtons(page, 'Pinned', { name: /^(?!Undo|Unpin|Save pins)/ }).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')))
  const boardTab = (page) => page.evaluate(() => {
    const tab = document.querySelector('[data-testid="board-tool-name"] .ui-chip-num')
    return { hidden: tab.hidden, text: tab.textContent }
  })
  const letters = async (page) => ({ tabs: (await pinTabs(page)).map((t) => t.text), names: await pinNames(page), board: await boardTab(page) })
  const NAMES = ['Line Normal', 'Sudoku Corner', 'Surface']
  const ON = { tabs: ['Z', 'X', 'C'], names: NAMES.map((name, i) => `${'ZXC'[i]} ${name}`), board: { hidden: false, text: 'Z' } }
  const OFF = { tabs: ['', '', ''], names: NAMES, board: { hidden: false, text: '' } }

  it('takes the letters off the pins, their names and the Board header\'s chip at once, and puts them back', inPinnedPage(async (page) => {
    await pinChips(page).first().locator('.ui-chip-main').click()
    await settleTo(() => letters(page), ON)
    await setShortcuts(page, false)
    await settleTo(() => letters(page), OFF)
    assert.deepEqual((await pinTabs(page)).map((t) => t.shown), [true, true, true], 'the blank tabs keep their room')
    await setShortcuts(page, true)
    await settleTo(() => letters(page), ON)
  }))

  // A running clock rewrites the page every second, which wakes a `change` of its own; paused, only the setting can.
  it('takes the letters off within two frames with the clock paused', inPinnedPage(async (page) => {
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await page.getByRole('region', { name: 'Paused' }).waitFor()
    await afterChange(page)
    const tabs = () => page.locator('.ui-pins .ui-chip .ui-chip-num').allTextContents()
    assert.deepEqual(await tabs(), ['Z', 'X', 'C'])
    await setShortcuts(page, false)
    await afterChange(page)
    assert.deepEqual(await tabs(), ['', '', ''])
  }))

  it('takes the letters off the empty slots at once, and puts them back', inPinnedPage(async (page) => {
    await empty(page)
    await setShortcuts(page, false)
    await settleTo(() => slotTabs(page), ['', '', '', '', '', ''])
    await setShortcuts(page, true)
    await settleTo(() => slotTabs(page), ['Z', 'X', 'C', 'V', 'B', 'N'])
  }))
})

describe('the B and N keys, slots 5 and 6', () => {
  const currentChip = (page) => pinChips(page).evaluateAll((nodes) => nodes.findIndex((n) => n.classList.contains('is-current')))

  it('B jumps to pin 5 and N to pin 6', inPinnedPage(async (page) => {
    await pinFirst(page, 6)
    await settleTo(() => pinChips(page).count(), 6)
    await page.keyboard.press('b')
    await settleTo(() => currentChip(page), 4)
    await page.keyboard.press('n')
    await settleTo(() => currentChip(page), 5)
  }))

  it('B does nothing with shortcuts off or with Caps Lock on', inPinnedPage(async (page) => {
    await pinFirst(page, 6)
    await settleTo(() => pinChips(page).count(), 6)
    const start = await currentChip(page)
    await setShortcuts(page, false)
    await page.keyboard.press('b')
    await afterChange(page)
    assert.equal(await currentChip(page), start)
    await setShortcuts(page, true)
    await page.keyboard.press('B')
    await afterChange(page)
    assert.equal(await currentChip(page), start)
  }))
})

describe('typing b on the board while shortcuts are on', () => {
  const SUDOKU = { mode: 'sudoku', submode: '1' }
  const NUMBER = { mode: 'number', submode: '1' }
  // Opens a number board with six pins, selects its answer cell in `mode`, presses `key`, and reads what the cell holds and the tool in use.
  const press = async (mode, key) => {
    const opened = await openSolvePage(browser(), await makeNumberSolveLink(browser()))
    try {
      const { page } = opened
      await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 6)))
      await page.evaluate((m) => engine.setTool(m), mode)
      await clickCell(page, ANSWER_CELL)
      await page.keyboard.press(key)
      await afterChange(page)
      return await page.evaluate(() => ({
        typed: Object.values(pu.pu_a.number).map((entry) => entry[0]),
        tool: engine.getTool(),
        pin5: window.pinList.list.snapshot()[4]
      }))
    } finally {
      await opened.context.close()
    }
  }
  const sameTool = (a, b) => a.mode === b.mode && (a.submode ?? null) === (b.submode ?? null)

  it('b in Sudoku mode jumps to pin 5 and types nothing', async () => {
    const { typed, tool, pin5 } = await press(SUDOKU, 'b')
    assert.deepEqual(typed, [])
    assert.equal(sameTool(tool, pin5), true, `the tool is pin 5, not ${JSON.stringify(tool)}`)
  })

  it('B with Caps Lock on types B and stays on the tool', async () => {
    const { typed, tool } = await press(SUDOKU, 'B')
    assert.deepEqual(typed, ['B'])
    assert.equal(sameTool(tool, SUDOKU), true)
  })

  it('b in Number mode types b and stays on Number mode', async () => {
    const { typed, tool } = await press(NUMBER, 'b')
    assert.deepEqual(typed, ['b'])
    assert.equal(sameTool(tool, NUMBER), true)
  })
})
