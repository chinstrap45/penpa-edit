// solve.html on a laptop screen: the top bar keeps its title clear of the controls (centred, else at the left end,
// else with smaller buttons, and only then cut short, the whole of it on hover), every top-bar button names itself on
// hover, and the desk puts Rules over Mouse with no card over another and the right column in order down to the
// desk's bottom. Read through bounding boxes and scroll sizes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { CARD_GAP_PX, MOUSE_SLACK_PX, overlaps, SLACK_PX, steady, CARDS, TOP_MARGIN_PX, overlappingCards } from './desk-layout.mjs'
import { barButton, cellSize, LONG_RULES_PUZZLE, linkFromNewBoard, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, setTheme, useBrowser, waitForDesk, useUnpinnedTool } from './page.mjs'
import { settle, settleTo } from './settle.mjs'

const browser = useBrowser()

const LAPTOPS = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1536, height: 864 }]
const WIDE = { width: 1920, height: 1080 }
const HUGE = { width: 2560, height: 1440 }
// desk.css's least height of the Mouse card.
const MOUSE_MIN_HEIGHT_PX = 140
const TRIAL_NARROW = { width: 1100, height: 720 }
// desk.js's HEADING_GAP_PX: the least room the title keeps to the controls.
const HEADING_GAP_PX = 12
// desk.js's MIN_AUTHOR_PX: the least room a cut author is shown in.
const MIN_AUTHOR_PX = 60
// desk.css's --ui-bar-padding.
const BAR_PADDING_PX = 14
// The Board card's smallest width (desk.css).
const MIN_BOARD_WIDTH_PX = 240
// Longer than a tooltip takes to show.
const NO_TOOLTIP_MS = 600
const HEAD_MAX_PX = 30
// The share of the left column Rules stops at when Mouse needs the rest (Chris, 2026-11-17).
const RULES_SHARE = 0.55

const LONG_RULES_FOURFOLD = { ...LONG_RULES_PUZZLE, rules: Array(4).fill(LONG_RULES_PUZZLE.rules).join('\n\n') }
const LONG_LINE_RULES = { ...LONG_RULES_FOURFOLD, tabs: ['Line Normal'] }
// Shape's Mouse rows stand taller than the card's least height at the left column's width, so Mouse is sized to them.
const LONG_SHAPE_RULES = { ...LONG_RULES_FOURFOLD, tabs: ['Shape'] }

function readBarInPage () {
  const rect = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const bar = document.querySelector('.ui-bar')
  const heading = bar.querySelector('.ui-heading')
  const title = heading.querySelector('.ui-title')
  const author = heading.querySelector('.ui-author')
  const controls = [...bar.children].filter((node) => node !== heading && !node.matches('.ui-spacer') && node.getBoundingClientRect().width > 0)
  return {
    bar: rect(bar),
    heading: rect(heading),
    titleCut: title.scrollWidth > title.clientWidth,
    titleWidth: title.getBoundingClientRect().width,
    authorCut: author.scrollWidth > author.clientWidth,
    authorWidth: author.getBoundingClientRect().width,
    // The clock goes by its role: its digits change every second, so two reads of an unmoved bar would differ.
    controls: controls.map((node) => ({ name: node.getAttribute('role') === 'timer' ? 'timer' : node.textContent.trim(), ...rect(node) })),
    buttonHeight: Math.max(...controls.filter((node) => node.matches('wa-button')).map((node) => node.getBoundingClientRect().height))
  }
}

// Runs in the page. The title grows one narrow letter at a time until the bar goes compact, so the title is the longest the left end takes beside full-size buttons whatever the font.
async function growTitleUntilCompactInPage () {
  const bar = document.querySelector('.ui-bar')
  const title = bar.querySelector('.ui-title')
  const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  for (let letters = 0; letters < 80 && !bar.classList.contains('is-compact'); letters++) {
    title.textContent += 'i'
    await frames()
  }
  return bar.classList.contains('is-compact')
}
const growTitleUntilCompact = (page) => page.evaluate(growTitleUntilCompactInPage)

// Runs in the page, on a card's header: its box and each shown item's.
function headerBoxesInPage (head) {
  const box = (node) => { const r = node.getBoundingClientRect(); return { name: node.className || node.tagName, x: r.x, y: r.y, w: r.width, h: r.height } }
  return { outer: box(head), items: [...head.children].map(box).filter((item) => item.w > 0) }
}

const headerSpill = ({ outer, items }) => items.filter((item, i) => item.x < outer.x - SLACK_PX || item.x + item.w > outer.x + outer.w + SLACK_PX ||
  items.slice(i + 1).some((other) => overlaps(item, other))).map(({ name }) => name)

function readDeskInPage (names) {
  const rect = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const section = (name) => document.querySelector(`section[aria-label="${name}"]`)
  const body = (name) => section(name).querySelector('.ui-body')
  return {
    desk: rect(document.querySelector('.ui-desk')),
    cards: Object.fromEntries(names.map((name) => [name, rect(section(name))])),
    heads: Object.fromEntries(names.map((name) => [name, rect(section(name).querySelector('.ui-head'))])),
    rulesButtons: [...section('Rules').querySelectorAll('.ui-head .ui-rules-text wa-button')].map(rect),
    headButtonsFit: [...document.querySelectorAll('.ui-head')].every((head) => [...head.querySelectorAll('wa-button, .ui-tool-name')].every((node) => {
      const outer = head.getBoundingClientRect()
      const inner = node.getBoundingClientRect()
      return inner.top >= outer.top && inner.bottom <= outer.bottom
    })),
    zoomButtons: [...section('Board').querySelectorAll('.ui-head .ui-zoom wa-button')].map(rect),
    // A joined group rounds only its outer corners.
    groupCorners: [...document.querySelectorAll('.ui-zoom, .ui-rules-text')].map((group) => [...group.querySelectorAll('wa-button')].map((button) => {
      const base = getComputedStyle(button.shadowRoot.querySelector('[part~="base"]'))
      return [parseFloat(base.borderTopLeftRadius) > 0, parseFloat(base.borderTopRightRadius) > 0]
    })),
    overflowY: Object.fromEntries(['Board', 'Rules', 'Mouse'].map((name) => [name, body(name).scrollHeight - body(name).clientHeight]))
  }
}

const deskSettled = (page) => steady(page, readDeskInPage, CARDS)
const near = (a, b) => Math.abs(a - b) <= SLACK_PX

// The tooltips showing now, by text. A Web Awesome tooltip is marked `open` while it shows.
const shownTooltips = async (page) => (await page.locator('wa-tooltip[open]').allTextContents()).map((t) => t.trim())
const links = new Map()
function linkFor (puzzle) {
  const key = JSON.stringify(puzzle)
  if (!links.has(key)) links.set(key, linkFromNewBoard(browser(), puzzleSolveLinkInPage, puzzle))
  return links.get(key)
}

const overlapping = (read) => read.controls.filter((c) => overlaps(read.heading, c)).map((c) => c.name || `control at ${c.x}`)

describe('the top bar on a laptop screen', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (puzzle, viewport) {
    opened = await openSolvePage(browser(), await linkFor(puzzle), { contextOptions: { viewport } })
    return opened.page
  }

  const barAt = async (page, viewport) => {
    await page.setViewportSize(viewport)
    return steady(page, readBarInPage)
  }

  // The fixture's title is short; centring only overlaps the controls at 1366 with a heading this long.
  const LONG_HEADING = { ...LONG_RULES_PUZZLE, title: 'Long rules (lorem ipsum)', author: 'Placeholder' }

  it('centres the title and author when there is room, and moves them to the left end when centring would overlap', async () => {
    const page = await open(LONG_HEADING, WIDE)
    const wide = await barAt(page, WIDE)
    assert.equal(near(wide.heading.x + wide.heading.w / 2, wide.bar.x + wide.bar.w / 2), true, `centred at ${WIDE.width}: ${JSON.stringify(wide.heading)}`)
    assert.deepEqual(overlapping(wide), [])

    const laptop = await barAt(page, LAPTOPS[1])
    const centredRight = laptop.bar.x + (laptop.bar.w + laptop.heading.w) / 2
    assert.equal(centredRight > Math.min(...laptop.controls.map((c) => c.x)), true, 'centred, the heading would reach the controls at 1366')
    assert.equal(near(laptop.heading.x, laptop.bar.x + BAR_PADDING_PX), true, `at the left end: ${JSON.stringify(laptop.heading)}`)
    assert.deepEqual(overlapping(laptop), [])
    assert.equal(laptop.buttonHeight, wide.buttonHeight, 'the buttons keep their size while the left end has room')
    assert.equal(laptop.titleCut, false, 'the title is whole')
  })

  it('moves the heading clear of a control added to the bar after it was placed', async () => {
    const page = await open(LONG_HEADING, WIDE)
    const before = await barAt(page, WIDE)
    assert.equal(near(before.heading.x + before.heading.w / 2, before.bar.x + before.bar.w / 2), true, 'centred to start with')
    await page.evaluate(() => {
      const wide = document.createElement('span')
      Object.assign(wide.style, { display: 'inline-block', width: '600px', height: '20px' })
      document.querySelector('.ui-bar').append(wide)
    })
    const after = await steady(page, readBarInPage)
    assert.deepEqual(overlapping(after), [])
    assert.equal(near(after.heading.x, after.bar.x + BAR_PADDING_PX), true, `at the left end: ${JSON.stringify(after.heading)}`)
  })

  for (const viewport of LAPTOPS) {
    it(`keeps every control clear of the whole title and author at ${viewport.width}x${viewport.height}`, async () => {
      const page = await open(LONG_HEADING, viewport)
      const read = await barAt(page, viewport)
      assert.deepEqual(overlapping(read), [])
      assert.equal(read.titleCut, false, 'the title is whole')
    })
  }

  it('makes the buttons smaller only when the title still overlaps them at the left end', async () => {
    const page = await open(LONG_HEADING, LAPTOPS[0])
    const grown = await growTitleUntilCompact(page)
    assert.equal(grown, true, 'a long enough title makes the bar compact')
    const small = await steady(page, readBarInPage)
    const full = await barAt(page, WIDE)
    assert.equal(small.buttonHeight < full.buttonHeight, true, `buttons ${small.buttonHeight}px at 1280, ${full.buttonHeight}px at ${WIDE.width}`)
    assert.equal(near(small.heading.x, small.bar.x + BAR_PADDING_PX), true, `at the left end: ${JSON.stringify(small.heading)}`)
    assert.deepEqual(overlapping(small), [])
    assert.equal(small.titleCut, false, 'the title is whole')
  })

  it('has the heading clear of a new control before that frame is painted (#630)', async () => {
    const page = await open(LONG_HEADING, WIDE)
    await barAt(page, WIDE)
    // Observers are delivered in the order they were made, so this one reads after the desk's own has run.
    const overlapped = await page.evaluate(async () => {
      const bar = document.querySelector('.ui-bar')
      const spacer = bar.querySelector('.ui-spacer')
      const wide = document.createElement('span')
      Object.assign(wide.style, { display: 'inline-block', width: '600px', height: '20px' })
      const seen = []
      const observer = new ResizeObserver(() => {
        const heading = bar.querySelector('.ui-heading').getBoundingClientRect()
        seen.push(heading.right > bar.querySelector(':scope > wa-button').getBoundingClientRect().left)
      })
      observer.observe(spacer)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      seen.length = 0
      bar.append(wide)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return seen
    })
    assert.deepEqual(overlapped, [false])
  })

  it('reads an unmoved bar the same on both sides of a clock tick', async () => {
    const page = await open(LONG_HEADING, WIDE)
    const clock = () => page.getByRole('timer').textContent()
    const before = await steady(page, readBarInPage)
    const shown = await clock()
    await settleTo(async () => (await clock()) !== shown, true, 'the clock ticks', { patient: true })
    assert.deepEqual(await page.evaluate(readBarInPage), before)
  })

  async function twoDeep (page) {
    await barButton(page, 'Try').click()
    await barButton(page, 'Try').click()
    await page.getByText('Trial 2', { exact: true }).waitFor()
  }

  function assertClear (read) {
    assert.deepEqual(overlapping(read), [])
    const clearance = Math.min(...read.controls.map((c) => c.x)) - (read.heading.x + read.heading.w)
    assert.equal(clearance >= HEADING_GAP_PX - SLACK_PX, true, `the buttons stand ${clearance}px off the heading`)
  }

  // Long enough to be cut beside a two-deep trial on the narrower screens, and to make the bar compact at 1100px.
  const SIXTY_BY_THIRTY = { ...LONG_RULES_PUZZLE, title: 'A sixty character title that no narrow bar can hold in full!', author: 'An author with thirty letters!' }

  const barState = async (page) => {
    const read = await steady(page, readBarInPage)
    return {
      read,
      look: {
        compact: await page.locator('.ui-bar').evaluate((bar) => bar.matches('.is-compact')),
        controls: read.controls.filter((c) => !c.name.startsWith('Trial'))
      }
    }
  }

  for (const viewport of [TRIAL_NARROW, LAPTOPS[0], LAPTOPS[1], WIDE]) {
    for (const [name, puzzle] of [['a short heading', LONG_HEADING], ['a long heading', SIXTY_BY_THIRTY]]) {
      it(`keeps Undo and everything right of it in place and its size through trials, the heading clear, with ${name} at ${viewport.width}px wide (#640)`, async () => {
        const page = await open(puzzle, viewport)
        const none = await barState(page)
        if (puzzle === SIXTY_BY_THIRTY && viewport === TRIAL_NARROW) {
          assert.deepEqual([none.look.compact, none.read.titleCut], [true, true], 'compact, and the title cut, with no trial (the premise)')
        }
        const stays = async (when) => {
          const now = await barState(page)
          assert.deepEqual(now.look, none.look, when)
          assertClear(now.read)
          return now
        }
        for (const depth of [1, 2]) {
          await barButton(page, 'Try').click()
          await page.getByText(`Trial ${depth}`, { exact: true }).waitFor()
          await stays(`with ${depth} deep`)
        }
        await barButton(page, 'Discard').click()
        await page.getByText('Trial 1', { exact: true }).waitFor()
        await stays('back to one deep')
        await barButton(page, 'Discard').click()
        await page.getByText('Trial 1', { exact: true }).waitFor({ state: 'hidden' })
        const closed = await stays('with the trials closed')
        assert.deepEqual(closed.read.heading, none.read.heading, 'and the heading is back as it was')
      })
    }
  }

  it('moves a centred heading to the left end, still whole, when a two-deep trial takes the centre (#640)', async () => {
    const page = await open(LONG_HEADING, WIDE)
    const { read: centred } = await barState(page)
    assert.equal(near(centred.heading.x + centred.heading.w / 2, centred.bar.x + centred.bar.w / 2), true, 'centred with no trial (the premise)')
    await twoDeep(page)
    await settleTo(async () => near((await barState(page)).read.heading.x, centred.bar.x + BAR_PADDING_PX), true, 'at the left end')
    const { read } = await barState(page)
    assert.deepEqual([read.titleCut, read.authorCut], [false, false], 'and whole')
    assertClear(read)
  })

  it('cuts a heading beside a two-deep trial at 1100px wide, leaving the buttons full size, and makes it whole again (#624, #640)', async () => {
    const page = await open(LONG_HEADING, TRIAL_NARROW)
    const whole = await barState(page)
    assert.deepEqual([whole.look.compact, whole.read.titleCut, whole.read.authorCut], [false, false, false], 'whole, beside full-size buttons, with no trial (the premise)')
    await twoDeep(page)
    await settleTo(async () => (await barState(page)).read.titleCut, true, 'the title is cut')
    const { read, look } = await barState(page)
    assert.equal(look.compact, false, 'the buttons keep their size')
    assert.equal(near(read.heading.x, read.bar.x + BAR_PADDING_PX), true, `at the left end: ${JSON.stringify(read.heading)}`)
    assertClear(read)
    assert.deepEqual(read.controls.filter((c) => c.x + c.w > read.bar.x + read.bar.w + SLACK_PX).map((c) => c.name), [], 'and every control is on screen')
    await page.locator('.ui-heading').hover()
    await settleTo(() => shownTooltips(page), [`${LONG_HEADING.title} by ${LONG_HEADING.author}`], 'the whole heading on hover')
    await barButton(page, 'Discard all').click()
    await settleTo(async () => (await barState(page)).read.titleCut, false, 'whole again')
    assert.deepEqual((await barState(page)).read.heading, whole.read.heading)
  })

  it('has no theme button and no Reset layout button, and Penpa+ is a text button', async () => {
    const page = await open(LONG_RULES_PUZZLE, LAPTOPS[1])
    const bar = page.locator('.ui-bar')
    assert.equal(await bar.getByRole('button', { name: /theme/i }).count(), 0, 'the theme is chosen in Settings')
    assert.equal(await bar.getByRole('button', { name: 'Reset layout' }).count(), 0, 'Reset layout is in Settings')
    const penpa = await barButton(page, 'Penpa+').evaluate((host) => ({ icons: host.querySelectorAll('svg').length, text: host.textContent.trim() }))
    assert.deepEqual(penpa, { icons: 0, text: 'Penpa+' })
  })

  it('shows each top-bar button\'s label on hover, with its shortcut, and the current one after it changes', async () => {
    const page = await open(LONG_RULES_PUZZLE, LAPTOPS[1])
    const hoverLabel = async (name, label) => {
      await barButton(page, name).hover()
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
      Restart: 'Restart',
      Pause: 'Pause F4',
      'Penpa+': 'Open this puzzle in Penpa+',
      Cards: 'Cards',
      Settings: 'Settings'
    }
    // Two trials on, so the trial buttons that show only during one are there to hover.
    await barButton(page, 'Try').click()
    await barButton(page, 'Try').click()
    await page.mouse.move(0, 0)
    const buttons = page.locator('.ui-bar wa-button')
    const names = await buttons.evaluateAll((hosts) => hosts.map((host) => host.querySelector('.ui-sr-only')?.textContent ?? host.textContent.trim()))
    assert.equal(names.length, await buttons.count(), 'every top-bar button has a name')
    assert.deepEqual(names.sort(), Object.keys(want).sort(), 'every top-bar button is listed here')
    for (const [name, label] of Object.entries(want)) {
      assert.deepEqual(await hoverLabel(name, label), [label], `hovering ${name}`)
    }
    await barButton(page, 'Pause').click()
    // The pointer is still on the button after the click, so the next hover starts off it.
    await page.mouse.move(0, 0)
    assert.deepEqual(await hoverLabel('Resume', 'Resume F4'), ['Resume F4'])
  })

  // The lengths the ticket names: a 60-character title and a 30-character author.
  const TOO_LONG = { ...LONG_RULES_PUZZLE, title: 'The extraordinarily long and winding title of a small puzzle', author: 'Bartholomew Featherstonehaugh3' }
  const WHOLE_HOVER = `${TOO_LONG.title} by ${TOO_LONG.author}`

  const hoverHeading = async (page) => {
    await page.mouse.move(0, 400)
    const box = await page.locator('.ui-heading').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  }

  for (const theme of ['light', 'dark']) {
    it(`cuts a heading that cannot fit beside a two-deep trial at 1100px, and shows it whole on hover, in ${theme} (#630)`, async () => {
      const page = await open(TOO_LONG, TRIAL_NARROW)
      await setTheme(page, theme)
      await twoDeep(page)
      const read = await steady(page, readBarInPage)
      assertClear(read)
      assert.equal(read.titleCut, true, 'the title is cut')
      assert.equal(read.authorWidth, 0, 'no author text is left beside a cut title')
      assert.equal(near(read.titleWidth, read.heading.w), true, `the title takes the whole room: ${read.titleWidth}px of ${read.heading.w}px`)
      assert.equal(await page.locator('.ui-title').evaluate((node) => getComputedStyle(node).textOverflow), 'ellipsis')
      assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), TOO_LONG.title, 'the h1 keeps its whole text')
      assert.equal(await page.locator('.ui-author').textContent(), `by ${TOO_LONG.author}`)
      await hoverHeading(page)
      await settleTo(() => shownTooltips(page), [WHOLE_HOVER], 'the hover shows both in full')
    })
  }

  it('cuts the author before the title (#630)', async () => {
    const author = 'Bartholomew Featherstonehaugh and Wilhelmina Cholmondeley'
    const page = await open({ ...LONG_RULES_PUZZLE, title: 'Long rules', author }, TRIAL_NARROW)
    await twoDeep(page)
    const read = await steady(page, readBarInPage)
    assertClear(read)
    assert.equal(read.titleCut, false, 'the title is whole')
    assert.equal(read.authorCut, true, 'the author is cut')
    assert.equal(read.authorWidth > 0, true, 'and some of it shows')
    await hoverHeading(page)
    await settleTo(() => shownTooltips(page), [`Long rules by ${author}`], 'the hover shows both in full')
  })

  it('shows a cut author at a width that says something, or not at all, whatever room the title leaves it (#640)', async () => {
    const page = await open({ ...LONG_RULES_PUZZLE, title: 'Long', author: 'An author with thirty letters!' }, TRIAL_NARROW)
    await twoDeep(page)
    await barButton(page, 'Discard').click()
    await page.getByText('Trial 1', { exact: true }).waitFor()
    // The title grows one narrow letter at a time, so the room left to the author passes through every width.
    const widths = await page.evaluate(async () => {
      const title = document.querySelector('.ui-title')
      const author = document.querySelector('.ui-author')
      const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const seen = []
      for (let letters = 0; letters < 80; letters++) {
        title.textContent += 'i'
        await frames()
        if (author.scrollWidth > author.clientWidth || author.getBoundingClientRect().width === 0) seen.push(author.getBoundingClientRect().width)
      }
      return seen
    })
    assert.deepEqual(widths.filter((w) => w > 0 && w < MIN_AUTHOR_PX - SLACK_PX), [], 'no author cut to a stub')
    assert.deepEqual([widths.some((w) => w > 0), widths.includes(0)], [true, true], 'the sweep saw it cut and saw it gone')
  })

  it('brings the heading back as room returns, and settles (#630)', async () => {
    const page = await open(TOO_LONG, TRIAL_NARROW)
    await page.evaluate(() => {
      window.barErrors = []
      window.addEventListener('error', (event) => window.barErrors.push(event.message))
    })
    await twoDeep(page)
    const narrow = await steady(page, readBarInPage)
    await barButton(page, 'Discard all').click()
    const closed = await steady(page, readBarInPage)
    assertClear(closed)
    assert.equal(closed.heading.w > narrow.heading.w, true, `${closed.heading.w}px with the trial closed, ${narrow.heading.w}px with it open`)
    await barAt(page, TRIAL_NARROW)
    await hoverHeading(page)
    await settleTo(async () => (await shownTooltips(page)).length, 1, 'a cut heading has a tooltip')
    const wide = await barAt(page, HUGE)
    await settleTo(() => shownTooltips(page), [], 'which goes when the heading is whole under a still pointer')
    assert.equal(near(wide.heading.x + wide.heading.w / 2, wide.bar.x + wide.bar.w / 2), true, `centred at ${HUGE.width}: ${JSON.stringify(wide.heading)}`)
    assert.deepEqual([wide.titleCut, wide.authorCut], [false, false], 'whole again')
    const back = await barAt(page, TRIAL_NARROW)
    assert.deepEqual(back.heading, closed.heading, 'and cut to the same room again')
    // Each frame's heading, over enough frames to show a placing that goes back and forth.
    const seen = await page.evaluate(async () => {
      const boxes = new Set()
      for (let frame = 0; frame < 30; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        boxes.add(JSON.stringify(document.querySelector('.ui-heading').getBoundingClientRect()))
      }
      return boxes.size
    })
    assert.equal(seen, 1, 'the heading holds still')
    assert.deepEqual(await page.evaluate(() => window.barErrors), [])
  })

  it('has no tooltip on a heading that fits (#630)', async () => {
    const page = await open(LONG_HEADING, TRIAL_NARROW)
    await twoDeep(page)
    await barAt(page, WIDE)
    assert.equal(await page.locator('.ui-heading').evaluate((node) => getComputedStyle(node).pointerEvents), 'none')
    await hoverHeading(page)
    // A "nothing happened" check.
    await sleep(NO_TOOLTIP_MS)
    assert.deepEqual(await shownTooltips(page), [])
  })
})

describe('the desk on a laptop screen', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport, puzzle = LONG_RULES_PUZZLE) {
    opened = await openSolvePage(browser(), await linkFor(puzzle), { contextOptions: { viewport } })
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
        assert.equal(near(Pinned.y, read.desk.y + TOP_MARGIN_PX), true, `Pinned at ${Pinned.y}`)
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

      it('gives every card one slim header height, and the Rules card\'s - and + the Board card\'s header button size', async () => {
        const page = await open(viewport)
        await useUnpinnedTool(page)
        const read = await deskSettled(page)
        assert.equal(read.rulesButtons.length, 2)
        for (const button of read.rulesButtons) {
          assert.deepEqual({ w: button.w, h: button.h }, { w: read.zoomButtons[0].w, h: read.zoomButtons[0].h })
        }
        const heights = Object.values(read.heads).map((head) => head.h)
        assert.deepEqual(new Set(heights).size, 1, `header heights ${heights}`)
        assert.equal(heights[0] <= HEAD_MAX_PX, true, `headers ${heights[0]}px tall`)
        assert.equal(read.headButtonsFit, true, 'every header control fits inside its header')
        for (const buttons of [read.zoomButtons, read.rulesButtons]) {
          buttons.slice(1).forEach((button, i) => assert.equal(button.x - (buttons[i].x + buttons[i].w) <= SLACK_PX, true, `joined: ${JSON.stringify(buttons)}`))
        }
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

  it('names each header button of the Board and Rules cards on hover', async () => {
    const page = await open(LAPTOPS[1])
    const want = { Board: { 'Zoom out': 'Zoom out', 'Zoom in': 'Zoom in', Fit: 'Fit board' }, Rules: { 'Smaller rules text': 'Smaller rules text', 'Bigger rules text': 'Bigger rules text' } }
    for (const [card, labels] of Object.entries(want)) {
      for (const [name, label] of Object.entries(labels)) {
        await page.getByRole('region', { name: card }).getByRole('button', { name, exact: true }).hover()
        await settleTo(() => shownTooltips(page), [label], `hovering ${card}'s ${name}`)
      }
    }
  })

  it('fits the header and keeps the tool label on one line, cut short with its whole text as its tooltip, in a Board card at its narrowest', async () => {
    const page = await open(LAPTOPS[0])
    const label = page.getByTestId('board-tool-name')
    const text = label.locator('.ui-tool-text')
    await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'surface')))
    const oneLine = (await label.boundingBox()).height
    await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'combi' && tool.submode === 'linex')))
    await page.setViewportSize({ width: 800, height: 720 })
    const read = await deskSettled(page)
    assert.equal(read.cards.Board.w <= MIN_BOARD_WIDTH_PX + SLACK_PX, true, `the Board card is ${read.cards.Board.w}px wide`)
    assert.equal((await label.boundingBox()).height, oneLine, 'the label stays one line')
    assert.equal(await text.evaluate((node) => node.scrollWidth > node.clientWidth), true, 'and is cut short')
    assert.equal(await label.getAttribute('title'), await text.textContent(), 'its whole text is its tooltip')
    const head = await page.getByRole('region', { name: 'Board' }).locator('.ui-head').evaluate(headerBoxesInPage)
    assert.deepEqual(headerSpill(head), [], 'no item of the header reaches out of it or onto another')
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
        const want = await page.evaluate((sub) => toolGuide.chipLabel(engine.listTools().find((tool) => tool.mode === 'combi' && tool.submode === sub)), submode)
        assert.equal(text, want, 'the label names the Composite tool')
        assert.equal(read.overflowY.Board, 0, `${text}: the board body does not scroll`)
        assert.equal((await label.boundingBox()).height, oneLine, `${text}: the label stays one line`)
        const zoom = await page.getByRole('region', { name: 'Board' }).locator('.ui-zoom').boundingBox()
        const box = await label.boundingBox()
        assert.equal(box.x + box.width <= zoom.x + SLACK_PX, true, `${text}: the label ends before the zoom buttons`)
        assert.equal(await label.getAttribute('title'), text, `${text}: the full text is its tooltip`)
      }
    })
  }
})

describe('the desk holds together', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport, puzzle = LONG_RULES_PUZZLE) {
    opened = await openSolvePage(browser(), await linkFor(puzzle), { contextOptions: { viewport } })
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
    await page.getByRole('region', { name: 'Board' }).getByRole('button', { name: 'Zoom in' }).click()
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

  // The long-rules puzzle's tools need more than 45% of the column, so Rules stops at 55% and Mouse takes the rest (the controller's
  // reading of Chris's ruling: the cap guarantees Mouse the lesser of its tallest tool and 45%).
  it('stops Rules at 55% of the column on the long-rules puzzle, whose tools need the rest', async () => {
    const page = await open(LAPTOPS[1], LONG_RULES_FOURFOLD)
    const read = await deskSettled(page)
    const column = read.desk.h - 2 * TOP_MARGIN_PX
    assert.equal(Math.abs(read.cards.Rules.h - Math.floor(RULES_SHARE * column)) <= SLACK_PX, true, `Rules is ${read.cards.Rules.h}px of a ${column}px column`)
    assert.equal(read.overflowY.Rules > 0, true, 'and scrolls')
    const { spare, padding } = await mouseSpare(page)
    assert.equal(spare <= padding + MOUSE_SLACK_PX, true, `Mouse has ${spare}px below the tallest tool's last row`)
  })

  it('sizes Mouse for a pin added before a reload, the same as after a window resize', async () => {
    const page = await open(LAPTOPS[1], LONG_LINE_RULES)
    // The page opens on Surface, outside the pins; on the Line pin, Mouse is sized for Line alone.
    await page.keyboard.press('Tab')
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
    await resetLayoutInSettings(page)
    const read = await deskSettled(page)
    const column = read.desk.h - 2 * TOP_MARGIN_PX
    assert.equal(read.cards.Rules.h <= RULES_SHARE * column + SLACK_PX, true, `Rules is ${read.cards.Rules.h}px of a ${column}px column`)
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
