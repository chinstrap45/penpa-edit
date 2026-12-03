import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { afterChange, animationsDone, computedColour, DESK_SIZE, listedTools, NEUTRAL_COLOUR, newBoardSolveLink, openSolvePage, setTheme, setTool, useBrowser, useTool, waitForTool } from './page.mjs'
import { PIN_TAB_SET, pinChips, pinnedCard } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const LAPTOP = { viewport: { width: 1366, height: 768 } }
const MIN_CHIP_HEIGHT_PX = 32
const LABEL_FONT = '14px'
const GAP_PX = 6
const PINNED_CARD_WIDTH_PX = 410
const EDGE_PX = 2
const RECENT_TOOLS = [{ mode: 'wall', submode: null }, { mode: 'surface', submode: null }]

const readChipsInPage = (card) => [...document.querySelectorAll(`section[aria-label="${card}"] .ui-chip`)].map((chip) => {
  const box = chip.getBoundingClientRect()
  const main = chip.querySelector('.ui-chip-main')
  const tab = chip.querySelector('.ui-chip-num')
  const label = chip.querySelector('.ui-chip-label')
  const last = chip.lastElementChild.getBoundingClientRect()
  const style = getComputedStyle(chip)
  return {
    current: chip.classList.contains('is-current'),
    border: style.borderTopColor,
    ring: style.boxShadow,
    ground: style.backgroundColor,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    right: box.right,
    clipped: chip.parentElement.closest('.ui-body').getBoundingClientRect().bottom < box.bottom,
    font: getComputedStyle(label).fontSize,
    mainGap: chip.clientHeight - main.getBoundingClientRect().height,
    tab: tab && { text: tab.textContent, width: tab.getBoundingClientRect().width, height: tab.getBoundingClientRect().height, fill: getComputedStyle(tab).backgroundColor, inner: chip.clientHeight },
    pinColour: chip.style.getPropertyValue('--ui-pin-colour'),
    pinRing: chip.style.getPropertyValue('--ui-pin-ring'),
    cut: label.scrollWidth > label.clientWidth,
    overflow: getComputedStyle(label).textOverflow,
    labelRight: label.getBoundingClientRect().right,
    lastLeft: last.left,
    lastRight: last.right
  }
})

const readChips = (page, card) => page.evaluate(readChipsInPage, card)

const pinFirst = async (page, tools) => {
  await page.evaluate((list) => window.pinList.list.replace(list.map((tool) => ({ ...tool, style: null }))), tools)
  await settleTo(() => pinChips(page).count(), tools.length)
}

for (const [desk, size] of [['the desk', DESK_SIZE], ['the laptop desk', LAPTOP]]) {
  describe(`chips on ${desk}`, () => {
    let opened
    before(async () => {
      opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), PIN_TAB_SET), { contextOptions: size })
      await pinFirst(opened.page, (await listedTools(opened.page)).slice(0, 6))
      for (const tool of RECENT_TOOLS) {
        await useTool(opened.page, tool)
      }
    })
    after(async () => { await opened?.context.close() })

    for (const card of ['Pinned', 'Recent']) {
      it(`draws each ${card} chip at least ${MIN_CHIP_HEIGHT_PX}px tall with a ${LABEL_FONT} label, none clipped`, async () => {
        await settleTo(async () => (await readChips(opened.page, card)).length > 0, true, `${card} has chips`)
        for (const chip of await readChips(opened.page, card)) {
          assert.ok(chip.height >= MIN_CHIP_HEIGHT_PX, `a ${card} chip is ${chip.height}px tall`)
          assert.equal(chip.font, LABEL_FONT)
          assert.equal(chip.mainGap, 0, 'the label button is the chip\'s whole height')
          assert.equal(chip.clipped, false)
        }
      })
    }

    it(`sets 6 pins in two equal columns, ${GAP_PX}px apart`, async () => {
      const chips = await readChips(opened.page, 'Pinned')
      const lefts = [...new Set(chips.map((c) => Math.round(c.x)))]
      assert.equal(lefts.length, 2)
      assert.equal(new Set(chips.map((c) => Math.round(c.width))).size, 1)
      assert.equal(new Set(chips.map((c) => Math.round(c.y))).size, 3)
      assert.equal(Math.round(chips[1].x - chips[0].right), GAP_PX)
      assert.equal(Math.round(chips[2].y - (chips[0].y + chips[0].height)), GAP_PX)
    })

    it('gives every pin a full-height tab in its colour, blank past the four keys', async () => {
      const chips = await readChips(opened.page, 'Pinned')
      assert.deepEqual(chips.map((c) => c.tab.text), ['Z', 'X', 'C', 'V', '', ''])
      assert.equal(new Set(chips.map((c) => c.tab.width)).size, 1, 'the labels\' left edges line up')
      for (const { tab, pinColour } of chips) {
        assert.equal(tab.height, tab.inner)
        assert.equal(tab.fill, await computedColour(opened.page, pinColour))
      }
    })

    it('gives Recent chips no tab', async () => {
      assert.deepEqual((await readChips(opened.page, 'Recent')).filter((c) => c.tab), [])
    })
  })
}

describe('a chip', () => {
  let opened
  before(async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), PIN_TAB_SET))
  })
  after(async () => { await opened?.context.close() })

  it('picks its tool from its top edge, its bottom edge and its tab', async () => {
    const { page } = opened
    const [first, second] = await page.evaluate(() => window.pinList.list.snapshot())
    const chip = pinChips(page).nth(1)
    for (const pointIn of [
      (box) => [box.x + 48, box.y + EDGE_PX],
      (box) => [box.x + 48, box.y + box.height - EDGE_PX],
      (box) => [box.x + 14, box.y + box.height / 2]
    ]) {
      await setTool(page, { mode: first.mode, submode: first.submode })
      await waitForTool(page, { mode: first.mode, submode: first.submode })
      await afterChange(page)
      const [x, y] = pointIn(await chip.boundingBox())
      await page.mouse.click(x, y)
      await waitForTool(page, { mode: second.mode, submode: second.submode }, `a click at ${x}, ${y}`)
    }
  })

  it('cuts a label longer than its column with an ellipsis, the minus staying inside', async () => {
    const { page } = opened
    const longest = await page.evaluate(() => {
      const { chipLabel } = window.toolGuide
      const [tool] = engine.listTools().sort((a, b) => chipLabel(b).length - chipLabel(a).length)
      return { mode: tool.mode, submode: tool.submode }
    })
    const short = { mode: 'wall', submode: null }
    await pinFirst(page, [longest, short])
    const [long, other] = await readChips(page, 'Pinned')
    assert.deepEqual({ cut: long.cut, overflow: long.overflow }, { cut: true, overflow: 'ellipsis' })
    assert.equal(Math.round(long.width), Math.round(other.width))
    assert.ok(long.labelRight <= long.lastLeft, `label ends at ${long.labelRight}, minus starts at ${long.lastLeft}`)
    assert.ok(long.lastRight <= long.right, `minus ends at ${long.lastRight}, chip at ${long.right}`)
    const title = await pinChips(page).first().locator('.ui-chip-main').getAttribute('title')
    assert.ok(title?.length > 0, 'the cut chip has a tooltip')
  })

  it('has a tooltip with its name when it has neither a plain name nor a key', async () => {
    const { page } = opened
    const { tools, unplain } = await page.evaluate(() => {
      const { tooltipAttrs, chipLabel } = window.toolGuide
      const hasPlain = (t) => Boolean(tooltipAttrs(t).title)
      const odd = engine.listTools().find((t) => !hasPlain(t))
      const four = engine.listTools().filter(hasPlain).slice(0, 4)
      return { tools: [...four, odd].map(({ mode, submode }) => ({ mode, submode })), unplain: chipLabel(odd) }
    })
    await pinFirst(page, tools)
    assert.equal(await pinChips(page).nth(4).locator('.ui-chip-main').getAttribute('title'), unplain)
  })

  for (const theme of ['light', 'dark']) {
    it(`rings and tints the current chip, in the pin's ring colour or the neutral one, in the ${theme} theme`, async () => {
      const { page } = opened
      await setTheme(page, theme)
      const [first, second] = (await listedTools(page)).slice(0, 2)
      await pinFirst(page, [first, second])
      for (const [card, tool] of [['Pinned', first], ['Recent', { mode: 'wall', submode: null }]]) {
        await useTool(page, tool)
        await settleTo(async () => (await readChips(page, card)).filter((c) => c.current).length, 1, `${card} marks the current tool`)
        await animationsDone(page)
        const chips = await readChips(page, card)
        const marked = chips.find((c) => c.current)
        const colour = await computedColour(page, card === 'Pinned' ? marked.pinRing : NEUTRAL_COLOUR)
        // The dark ring is lightened from the pin's colour; live/tool-name-look.live.mjs measures its contrast.
        assert.equal(marked.border === colour, theme === 'light', `${card} border is ${marked.border}, the colour is ${colour}`)
        assert.equal(marked.ring, `${marked.border} 0px 0px 0px 1px inset`, `${card} inner ring`)
        for (const other of chips.filter((c) => !c.current)) {
          assert.notEqual(marked.ground, other.ground, `${card} tint`)
        }
      }
    })
  }

  it(`sits in a Pinned card ${PINNED_CARD_WIDTH_PX}px wide on the desk`, async () => {
    assert.equal(Math.round((await pinnedCard(opened.page).boundingBox()).width), PINNED_CARD_WIDTH_PX)
  })
})
