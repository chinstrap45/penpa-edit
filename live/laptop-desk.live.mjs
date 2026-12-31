import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { BOARD_MIN_PX, CARD_GAP_PX, CORNER_GAP_PX, MOUSE_MIN_HEIGHT_PX, MOUSE_SLACK_PX, overlapping, outside, readHeaderInPage, RULES_SHARE, SLACK_PX, steady, CARDS, TOP_MARGIN_PX, overlappingCards, leftColumnBottom } from './desk-layout.mjs'
import { controlButton, cellSize, hoverUntilTooltip, openView, openSolvePage, resetLayoutInSettings, useBrowser, waitForDesk, useUnpinnedTool, pressInView } from './page.mjs'
import { pinChips } from './pin-card.mjs'
import { settle, settleTo } from './settle.mjs'
import { linkFor } from './sweep-cases.mjs'
import { LONG_RULES_PUZZLE } from './boards.mjs'

const browser = useBrowser()

const LAPTOPS = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1536, height: 864 }]
const WIDE = { width: 1920, height: 1080 }
const HUGE = { width: 2560, height: 1440 }
// desk.css's header heights, the Board's and a side card's.
const BOARD_HEAD_PX = 28
const SIDE_HEAD_PX = 22

const LONG_RULES_FOURFOLD = { ...LONG_RULES_PUZZLE, rules: Array(4).fill(LONG_RULES_PUZZLE.rules).join('\n\n') }
const LONG_LINE_RULES = { ...LONG_RULES_FOURFOLD, tabs: ['Line Normal'] }
// Shape's Mouse rows stand taller than the card's least height at the left column's width, so Mouse is sized to them.
const LONG_SHAPE_RULES = { ...LONG_RULES_FOURFOLD, tabs: ['Shape'] }

function readDeskInPage (names) {
  const rect = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const section = (name) => document.querySelector(`section[aria-label="${name}"]`)
  const body = (name) => section(name).querySelector('.ui-body')
  return {
    desk: rect(document.querySelector('.ui-desk')),
    footer: document.querySelector('.ui-footer').checkVisibility() ? rect(document.querySelector('.ui-footer')) : null,
    cards: Object.fromEntries(names.map((name) => [name, rect(section(name))])),
    corner: rect(document.querySelector('.ui-corner-right')),
    heads: Object.fromEntries(names.map((name) => [name, rect(section(name).querySelector('.ui-head'))])),
    rulesButtons: [...section('Rules').querySelectorAll('.ui-head .ui-rules-text wa-button')].map(rect),
    headButtonsFit: [...document.querySelectorAll('.ui-head')].every((head) => [...head.querySelectorAll('wa-button, .ui-tool-name')].filter((node) => node.checkVisibility()).every((node) => {
      const outer = head.getBoundingClientRect()
      const inner = node.getBoundingClientRect()
      return inner.top >= outer.top && inner.bottom <= outer.bottom
    })),
    groupCorners: [...document.querySelectorAll('.ui-zoom, .ui-rules-text')].map((group) => [...group.querySelectorAll('wa-button')].map((button) => {
      const base = getComputedStyle(button.shadowRoot.querySelector('[part~="base"]'))
      return [parseFloat(base.borderTopLeftRadius) > 0, parseFloat(base.borderTopRightRadius) > 0]
    })),
    overflowY: Object.fromEntries(['Board', 'Rules', 'Mouse'].map((name) => [name, body(name).scrollHeight - body(name).clientHeight]))
  }
}

const deskSettled = (page) => steady(page, readDeskInPage, CARDS)
const near = (a, b) => Math.abs(a - b) <= SLACK_PX

const shownTooltips = async (page) => (await page.locator('wa-tooltip[open]').allTextContents()).map((t) => t.trim())
describe('the header and corner buttons on a laptop screen', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (puzzle, viewport) {
    opened = await openSolvePage(browser(), await linkFor(browser(), puzzle), { contextOptions: { viewport } })
    return opened.page
  }

  it('shows each button\'s label on hover, with its shortcut, and the current one after it changes', async () => {
    const page = await open(LONG_RULES_PUZZLE, LAPTOPS[1])
    const hoverLabel = async (name, label) => {
      const target = ['Keep', 'Discard', 'Keep all', 'Discard all'].includes(name) ? page.getByRole('button', { name, exact: true }) : controlButton(page, name)
      await hoverUntilTooltip(page, () => target.hover())
      return settle(() => shownTooltips(page), [label])
    }
    const want = {
      Undo: 'Undo Ctrl+Z',
      Redo: 'Redo Ctrl+Y',
      Try: 'Enter a guess you can keep or discard',
      Keep: 'End this trial and keep what you entered in it',
      Discard: 'Undo everything entered since this trial began, and end it',
      'Keep all': 'End every trial and keep everything',
      'Discard all': 'Undo everything entered since the first trial began, and end every trial',
      Pause: 'Pause F4',
      Cards: 'Cards',
      Restart: 'Restart',
      'Copy replay link': 'Copy replay link',
      'Save image': 'Save image',
      'Set a puzzle': 'Set a puzzle',
      'Add or remove rows and columns': 'Add or remove rows and columns',
      'Open in Penpa+': 'Open in Penpa+',
      Help: 'Help ?',
      Settings: 'Settings'
    }
    // Two trials on, so the strip's buttons that show only during one are there to hover. The strip's menu is left out: this
    // Board card is wide enough for both "all" buttons.
    await controlButton(page, 'Try').click()
    await controlButton(page, 'Try').click()
    await page.mouse.move(0, 0)
    const buttons = page.locator(':is(.ui-corner, .ui-board-left, .ui-trial) wa-button:visible')
    const names = await buttons.evaluateAll((hosts) => hosts.map((host) => host.querySelector('.ui-sr-only')?.textContent ?? host.textContent.trim()))
    assert.equal(names.length, await buttons.count(), 'every button of the header, the corner and the strip has a name')
    assert.deepEqual(names.sort(), Object.keys(want).sort(), 'every one of them is listed here')
    for (const [name, label] of Object.entries(want)) {
      assert.deepEqual(await hoverLabel(name, label), [label], `hovering ${name}`)
    }
    await controlButton(page, 'Pause').click()
    // The pointer is still on the button after the click, so the next hover starts off it.
    await page.mouse.move(0, 0)
    assert.deepEqual(await hoverLabel('Resume', 'Resume F4'), ['Resume F4'])
  })
})

describe('the desk on a laptop screen', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport, puzzle = LONG_RULES_PUZZLE) {
    opened = await openSolvePage(browser(), await linkFor(browser(), puzzle), { contextOptions: { viewport } })
    return opened.page
  }

  for (const viewport of LAPTOPS) {
    describe(`at ${viewport.width}x${viewport.height}`, () => {
      it('puts no card over another, and keeps the right column in order, Recent below Mode, down to the desk\'s bottom', async () => {
        const page = await open(viewport)
        await useUnpinnedTool(page)
        const read = await deskSettled(page)
        assert.deepEqual(overlappingCards(read.cards), [])
        const { Pinned, Mode, Recent } = read.cards
        assert.equal(near(Pinned.y, read.desk.y + TOP_MARGIN_PX + read.corner.h + CORNER_GAP_PX), true, `Pinned at ${Pinned.y}`)
        assert.equal(Mode.y >= Pinned.y + Pinned.h + CARD_GAP_PX - SLACK_PX, true, `Mode at ${Mode.y}, Pinned ends at ${Pinned.y + Pinned.h}`)
        assert.equal(Recent.y >= Mode.y + Mode.h + CARD_GAP_PX - SLACK_PX, true, `Recent at ${Recent.y}, Mode ends at ${Mode.y + Mode.h}`)
        assert.equal(near(Recent.y + Recent.h, read.desk.y + read.desk.h - TOP_MARGIN_PX), true, `Recent ends at ${Recent.y + Recent.h}`)
      })

      it('puts Rules over Mouse, Rules showing its whole text or taking the larger share', async () => {
        const read = await deskSettled(await open(viewport))
        const { Rules, Mouse } = read.cards
        assert.equal(Rules.y < Mouse.y, true, `Rules at ${Rules.y}, Mouse at ${Mouse.y}`)
        assert.equal(read.overflowY.Rules <= 0 || Rules.h > Mouse.h, true, `Rules ${Rules.h}px hides ${read.overflowY.Rules}px; Mouse ${Mouse.h}px`)
        assert.equal(Mouse.h >= MOUSE_MIN_HEIGHT_PX - SLACK_PX, true, `Mouse is ${Mouse.h}px`)
      })

      it('gives every side card one slim header height, the titled Rules card its own, and joins the Rules card\'s - and +', async () => {
        const page = await open(viewport)
        await useUnpinnedTool(page)
        const read = await deskSettled(page)
        assert.equal(read.rulesButtons.length, 2)
        const { Board, Rules, ...sides } = Object.fromEntries(Object.entries(read.heads).map(([name, head]) => [name, head.h]))
        assert.equal(Board, BOARD_HEAD_PX)
        assert.deepEqual([...new Set(Object.values(sides))], [SIDE_HEAD_PX], JSON.stringify(sides))
        assert.equal(Rules > SIDE_HEAD_PX, true, `the Rules header is ${Rules}px`)
        assert.equal(read.headButtonsFit, true, 'every header control fits inside its header')
        const [smaller, bigger] = read.rulesButtons
        assert.equal(bigger.x - (smaller.x + smaller.w) <= SLACK_PX, true, `joined: ${JSON.stringify(read.rulesButtons)}`)
        for (const corners of read.groupCorners) {
          assert.deepEqual(corners, corners.map((_, i) => [i === 0, i === corners.length - 1]), 'rounded only at the group\'s outer corners')
        }
      })
    })
  }

  it('puts Rules over Mouse in the default layout too, after a window resize', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await page.setViewportSize(LAPTOPS[0])
    const read = await deskSettled(page)
    assert.equal(read.cards.Rules.y < read.cards.Mouse.y, true, `Rules at ${read.cards.Rules.y}, Mouse at ${read.cards.Mouse.y}`)
    assert.deepEqual(overlappingCards(read.cards), [])
  })

  it('gives Rules the larger share when its text cannot fit', async () => {
    const read = await deskSettled(await open(LAPTOPS[0], LONG_RULES_FOURFOLD))
    const { Rules, Mouse } = read.cards
    assert.equal(read.overflowY.Rules > 0, true, 'the long rules do not fit')
    assert.equal(Rules.h > Mouse.h, true, `Rules ${Rules.h}px, Mouse ${Mouse.h}px`)
  })

  it('moves the cards under Pinned down when Pinned grows', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await page.evaluate(() => {
      const taller = document.createElement('div')
      taller.style.height = '120px'
      document.querySelector('section[aria-label="Pinned"] .ui-body').append(taller)
    })
    const read = await deskSettled(page)
    const { Pinned, Mode } = read.cards
    assert.equal(Mode.y >= Pinned.y + Pinned.h + CARD_GAP_PX - SLACK_PX, true, `Mode at ${Mode.y}, Pinned ends at ${Pinned.y + Pinned.h}`)
    assert.deepEqual(overlappingCards(read.cards), [])
  })

  it('names each zoom button and each button of the Rules card\'s header on hover', async () => {
    const page = await open(LAPTOPS[1])
    const want = { Board: { 'Zoom out': 'Zoom out', 'Zoom in': 'Zoom in', Fit: 'Fit board', 'Board coordinates': 'Board coordinates' }, Rules: { 'Smaller rules text': 'Smaller rules text', 'Bigger rules text': 'Bigger rules text' } }
    for (const [card, labels] of Object.entries(want)) {
      if (card === 'Board') await openView(page)
      for (const [name, label] of Object.entries(labels)) {
        await hoverUntilTooltip(page, () => page.getByRole('region', { name: card }).getByRole('button', { name, exact: true }).hover())
        await settleTo(() => shownTooltips(page), [label], `hovering ${card}'s ${name}`)
      }
    }
  })

  it('keeps the tool label on one line, cut short with its whole text as its tooltip, in a narrow Board card, and fits the header in one at its narrowest', async () => {
    const page = await open(LAPTOPS[0])
    const label = page.getByTestId('board-tool-name')
    const text = label.locator('.ui-tool-text')
    await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'surface')))
    const oneLine = (await label.boundingBox()).height
    const longest = await page.evaluate(() => {
      const length = (tool) => toolGuide.nameParts(tool).name.length
      const tool = engine.listTools().filter((t) => t.mode === 'combi').reduce((a, b) => (length(b) > length(a) ? b : a))
      engine.setTool(tool)
      return toolGuide.chipLabel(tool)
    })
    // The name gets the room the left group leaves, so the width that cuts it follows the fonts: narrow the window until one does.
    const isCut = () => text.evaluate((node) => node.scrollWidth > node.clientWidth)
    for (let width = 970; width >= 850 && !(await isCut()); width -= 10) {
      await page.setViewportSize({ width, height: 720 })
      await deskSettled(page)
    }
    assert.equal(await isCut(), true, 'the label is cut short')
    assert.equal(await text.evaluate((node) => getComputedStyle(node).textOverflow), 'ellipsis', 'with an ellipsis')
    assert.equal((await label.boundingBox()).height, oneLine, 'the label stays one line')
    assert.equal(await label.getAttribute('title'), longest, 'its whole name is its tooltip')
    await page.setViewportSize({ width: 750, height: 720 })
    const read = await deskSettled(page)
    assert.equal(read.cards.Board.w <= BOARD_MIN_PX + SLACK_PX, true, `the Board card is ${read.cards.Board.w}px wide`)
    const head = await steady(page, readHeaderInPage)
    assert.deepEqual([overlapping(head), outside(head)], [[], []], 'no control of the header reaches out of it or onto another')
    assert.equal(read.overflowY.Board, 0, 'the board body does not scroll')
  })

  for (const viewport of LAPTOPS) {
    it(`keeps the Board card's tool label on one line at ${viewport.width}x${viewport.height}, so a Composite tool never makes the board scroll`, async () => {
      const page = await open(viewport)
      const label = page.getByTestId('board-tool-name')
      const name = label.locator('.ui-tool-text')
      await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'surface')))
      const oneLine = (await label.boundingBox()).height
      const composites = await page.evaluate(() => {
        const all = engine.listTools().filter((tool) => tool.mode === 'combi')
        const longest = all.reduce((a, b) => (b.submodeName.length > a.submodeName.length ? b : a))
        return [...new Set(['linex', longest.submode])]
      })
      for (const submode of composites) {
        await page.evaluate((sub) => engine.setTool(engine.listTools().find((tool) => tool.mode === 'combi' && tool.submode === sub)), submode)
        const read = await deskSettled(page)
        const text = await name.textContent()
        const want = await page.evaluate((sub) => { const tool = engine.listTools().find((tool) => tool.mode === 'combi' && tool.submode === sub); return [toolGuide.nameParts(tool).name, toolGuide.chipLabel(tool)] }, submode)
        assert.equal(text, want[0], 'the label names the Composite tool')
        assert.equal(read.overflowY.Board, 0, `${text}: the board body does not scroll`)
        assert.equal((await label.boundingBox()).height, oneLine, `${text}: the label stays one line`)
        // The header's controls after the name, or View where they are in it.
        const after = await page.locator('.ui-card-board .ui-view').boundingBox()
        const box = await label.boundingBox()
        assert.equal(box.x + box.width <= after.x + SLACK_PX, true, `${text}: the label ends before the controls`)
        assert.equal(await label.getAttribute('title'), want[1], `${text}: the full name is its tooltip`)
      }
    })
  }
})

describe('the desk holds together', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport, puzzle = LONG_RULES_PUZZLE) {
    opened = await openSolvePage(browser(), await linkFor(browser(), puzzle), { contextOptions: { viewport } })
    return opened.page
  }

  const cardsOf = async (page) => (await page.evaluate(readDeskInPage, CARDS)).cards
  // A resize to a smaller laptop shows in the Board's height: its width holds while the side columns have room to give.
  const boardShrunk = (page, fresh) => settleTo(async () => (await cardsOf(page)).Board.h < fresh.Board.h, true)

  it('gives the same boxes after the window is resized and back', async () => {
    const page = await open(LAPTOPS[1])
    const fresh = (await deskSettled(page)).cards
    await page.setViewportSize(LAPTOPS[0])
    await boardShrunk(page, fresh)
    await page.setViewportSize(LAPTOPS[1])
    await settleTo(() => cardsOf(page), fresh)
  })

  it('keeps a zoom the solver set through a window resize', async () => {
    const page = await open(LAPTOPS[1])
    const fresh = (await deskSettled(page)).cards
    await pressInView(page, 'Zoom in')
    const zoomed = await cellSize(page)
    await page.setViewportSize(LAPTOPS[0])
    await boardShrunk(page, fresh)
    assert.equal(await cellSize(page), zoomed)
  })

  it('keeps the right column in order when nine pins make Pinned taller', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 9)))
    const read = await deskSettled(page)
    assert.deepEqual(overlappingCards(read.cards), [])
    assert.equal(read.cards.Mode.y >= read.cards.Pinned.y + read.cards.Pinned.h + CARD_GAP_PX - SLACK_PX, true, `Mode at ${read.cards.Mode.y}, Pinned ends at ${read.cards.Pinned.y + read.cards.Pinned.h}`)
  })

  const mouseSpare = (page) => page.evaluate(async () => {
    const body = document.querySelector('section[aria-label="Mouse"] .ui-body')
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    let lowest = 0
    for (const tool of window.pinList.list.snapshot()) {
      engine.setTool({ mode: tool.mode, submode: tool.submode })
      await frames()
      lowest = Math.max(lowest, body.querySelector('.ui-mrows').lastElementChild.getBoundingClientRect().bottom)
    }
    return { spare: body.getBoundingClientRect().bottom - lowest, padding: parseFloat(getComputedStyle(body).paddingBottom) }
  })

  it('sizes Mouse to the puzzle\'s own tools, with no room to spare, and gives Rules the rest when its text cannot fit', async () => {
    const page = await open(LAPTOPS[1], LONG_SHAPE_RULES)
    const read = await deskSettled(page)
    assert.equal(read.overflowY.Rules > 0, true, 'the long rules scroll')
    const { spare, padding } = await mouseSpare(page)
    assert.equal(Math.abs(spare - padding) <= MOUSE_SLACK_PX, true, `Mouse has ${spare}px below the tallest tool's last row, its padding ${padding}px`)
  })

  // The controller's reading of Chris's ruling: the cap guarantees Mouse the lesser of its tallest tool and 45%.
  it('stops Rules at 55% of the column on the long-rules puzzle, whose tools need the rest', async () => {
    const page = await open(LAPTOPS[1], LONG_RULES_FOURFOLD)
    const read = await deskSettled(page)
    const column = leftColumnBottom(read) - read.desk.y - TOP_MARGIN_PX
    assert.equal(Math.abs(read.cards.Rules.h - Math.floor(RULES_SHARE * column)) <= SLACK_PX, true, `Rules is ${read.cards.Rules.h}px of a ${column}px column`)
    assert.equal(read.overflowY.Rules > 0, true, 'and scrolls')
    const { spare, padding } = await mouseSpare(page)
    assert.equal(spare <= padding + MOUSE_SLACK_PX, true, `Mouse has ${spare}px below the tallest tool's last row`)
  })

  it('sizes Mouse for a pin added before a reload, the same as after a window resize', async () => {
    const page = await open(LAPTOPS[1], LONG_LINE_RULES)
    // The page opens on Surface, outside the pins; on the Line pin, Mouse is sized for Line alone. Enter, since Tab steps nothing with one pin.
    await page.keyboard.press('Enter')
    const lineOnly = (await deskSettled(page)).cards
    await page.evaluate(() => {
      const rows = (tool) => window.toolGuide.mouseRows(tool).more.length
      window.pinList.list.replace([...window.pinList.list.snapshot(), [...engine.listTools()].sort((a, b) => rows(b) - rows(a))[0]])
    })
    await page.reload()
    await waitForDesk(page)
    const fresh = (await deskSettled(page)).cards
    assert.equal(fresh.Mouse.h > lineOnly.Mouse.h, true, `Mouse is ${fresh.Mouse.h}px with the pin, ${lineOnly.Mouse.h}px without`)
    await page.setViewportSize(LAPTOPS[0])
    await boardShrunk(page, fresh)
    await page.setViewportSize(LAPTOPS[1])
    await settleTo(() => cardsOf(page), fresh)
  })

  it('stops Rules at about 55% of the column, scrolling, when six pinned tools with many rows fill Mouse', async () => {
    const page = await open(LAPTOPS[1], LONG_RULES_FOURFOLD)
    await deskSettled(page)
    await page.evaluate(() => {
      const rows = (tool) => window.toolGuide.mouseRows(tool).more.length
      window.pinList.list.replace([...engine.listTools()].sort((a, b) => rows(b) - rows(a)).slice(0, 6))
    })
    await settleTo(() => pinChips(page).count(), 6)
    await resetLayoutInSettings(page)
    const read = await deskSettled(page)
    const column = leftColumnBottom(read) - read.desk.y - TOP_MARGIN_PX
    assert.equal(Math.abs(read.cards.Rules.h - Math.floor(RULES_SHARE * column)) <= SLACK_PX, true, `Rules is ${read.cards.Rules.h}px of a ${column}px column`)
    assert.equal(read.overflowY.Rules > 0, true, 'and scrolls')
  })

  it('gives a wide desk\'s spare width to the side columns, and their text grows with the desk', async () => {
    const sizes = {}
    for (const viewport of [LAPTOPS[1], WIDE, HUGE]) {
      const page = await open(viewport)
      const read = await deskSettled(page)
      const { Rules, Board, Pinned } = read.cards
      const fonts = await page.evaluate(() => ['Rules', 'Mouse'].map((n) => parseFloat(getComputedStyle(document.querySelector(`section[aria-label="${n}"] ${n === 'Rules' ? '.ui-body' : '.ui-mrow'}`)).fontSize)))
      sizes[viewport.width] = { gaps: [Board.x - (Rules.x + Rules.w), Pinned.x - (Board.x + Board.w)], fonts }
      await opened.context.close()
      opened = null
    }
    const small = sizes[LAPTOPS[1].width]
    const huge = sizes[HUGE.width]
    assert.equal(Math.max(...huge.gaps) <= Math.max(...small.gaps) + SLACK_PX, true, `gaps ${huge.gaps} at ${HUGE.width}, ${small.gaps} at ${LAPTOPS[1].width}`)
    huge.fonts.forEach((px, i) => assert.equal(px > small.fonts[i], true, `${['Rules', 'Mouse'][i]} text ${px}px at ${HUGE.width}, ${small.fonts[i]}px at ${LAPTOPS[1].width}`))
  })
})
