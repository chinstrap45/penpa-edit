// solve.html on a laptop screen: the top bar keeps its title clear of the controls (centred, else at the left end,
// else with smaller buttons, and only then cut short, the whole of it on hover), every top-bar button names itself on
// hover, and the fitted desk puts Rules over Mouse with no card over another and the right column in order down to the
// desk's bottom. Read through bounding boxes and scroll sizes.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { CARD_GAP_PX, MOUSE_MIN_HEIGHT_PX, MOUSE_SLACK_PX, overlaps, SLACK_PX, steady, CARDS, TOP_MARGIN_PX, dragFrom, handlePoint, headPoint, keepEntries, placedEntry } from './desk-layout.mjs'
import { afterChange, cellSize, LONG_RULES_PUZZLE, LAYOUT_KEY, linkFromNewBoard, openSolvePage, puzzleSolveLinkInPage, resetLayoutInSettings, setTheme, useBrowser, waitForDesk, useUnpinnedTool } from './page.mjs'
import { readRecording } from './recordings.mjs'
import { settle, settleTo } from './settle.mjs'

const KILLER = (await readRecording('solve/killer')).header.source

const browser = useBrowser()

const LAPTOPS = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1536, height: 864 }]
const WIDE = { width: 1920, height: 1080 }
const HUGE = { width: 2560, height: 1440 }
// desk.js's gap between the Board and a card beside it.
const DESK_MARGIN_PX = 14
const TRIAL_NARROW = { width: 1100, height: 720 }
// desk.js's HEADING_GAP_PX: the least room the title keeps to the controls.
const HEADING_GAP_PX = 12
// desk.js's MIN_AUTHOR_PX: the least room a cut author is shown in.
const MIN_AUTHOR_PX = 60
// desk.css's --ui-bar-padding.
const BAR_PADDING_PX = 14
// The Board card's smallest width (desk.js's MIN_SIZE).
const MIN_BOARD_WIDTH_PX = 240
// Longer than a tooltip takes to show.
const NO_TOOLTIP_MS = 600
const HEAD_MAX_PX = 30
// desk.js's EDGE_MARGIN_PX: the least room a dragged card keeps to the desk's edges.
const EDGE_MARGIN_PX = 8
// The share of the left column Rules stops at when Mouse needs the rest (Chris, 2026-11-17).
const RULES_SHARE = 0.55

const LONG_RULES_FOURFOLD = { ...LONG_RULES_PUZZLE, rules: Array(4).fill(LONG_RULES_PUZZLE.rules).join('\n\n') }
const LONG_LINE_RULES = { ...LONG_RULES_FOURFOLD, tabs: ['Line Normal'] }
const OTHER_PUZZLE = { ...LONG_RULES_FOURFOLD, size: 8 }
const ONE_LINE_RULES = { ...LONG_RULES_PUZZLE, rules: 'Shade some cells.' }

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
// The top bar's `wa-button` named `name` to screen readers. Not a role locator, which finds the native button inside its
// shadow root, and which a disabled button (Undo with nothing to undo) does not let the pointer reach.
const barButton = (page, name) => page.locator('.ui-bar wa-button')
  .filter({ hasText: new RegExp(`^\\s*${name.replace(/[+]/g, '\\$&')}\\s*$`) })

const links = new Map()
function linkFor (puzzle) {
  const key = JSON.stringify(puzzle)
  if (!links.has(key)) links.set(key, linkFromNewBoard(browser(), puzzleSolveLinkInPage, puzzle))
  return links.get(key)
}

const overlapping = (read) => read.controls.filter((c) => overlaps(read.heading, c)).map((c) => c.name || `control at ${c.x}`)

function cardOverlaps (read) {
  const found = []
  for (const a of CARDS) for (const b of CARDS) if (a < b && overlaps(read.cards[a], read.cards[b])) found.push(`${a}/${b}`)
  return found
}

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
      Undo: 'Undo (Ctrl+Z)',
      Redo: 'Redo (Ctrl+Y)',
      Try: 'Start a trial: what you enter next can be kept or discarded in one click',
      Keep: 'End this trial and keep what you entered in it',
      Discard: 'Undo everything entered since this trial began, and end it',
      'Keep all': 'End every trial and keep everything',
      'Discard all': 'Undo everything entered since the first trial began, and end every trial',
      Restart: 'Restart',
      Pause: 'Pause (F4)',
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
    assert.deepEqual(await hoverLabel('Resume', 'Resume (F4)'), ['Resume (F4)'])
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
        assert.deepEqual(cardOverlaps(read), [])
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
    assert.deepEqual(cardOverlaps(read), [])
  })

  it('gives Rules the larger share when its text cannot fit', async () => {
    const read = await deskSettled(await open(LAPTOPS[0], LONG_RULES_FOURFOLD))
    const { Rules, Mouse } = read.cards
    assert.equal(read.overflowY.Rules > 0, true, 'the long rules do not fit')
    assert.equal(Rules.h > Mouse.h, true, `Rules ${Rules.h}px, Mouse ${Mouse.h}px`)
  })

  for (const after of ['the fitted layout', 'a window resize']) {
    it(`keeps a right-column card's resize in ${after}`, async () => {
      const page = await open(LAPTOPS[1])
      await deskSettled(page)
      if (after === 'a window resize') {
        await page.setViewportSize(LAPTOPS[2])
        await deskSettled(page)
      }
      const before = (await deskSettled(page)).cards.Pinned
      await dragFrom(page, await handlePoint(page, 'Pinned'), -30, 40)
      const read = await deskSettled(page)
      assert.deepEqual({ w: Math.round(read.cards.Pinned.w), h: Math.round(read.cards.Pinned.h) }, { w: Math.round(before.w) - 30, h: Math.round(before.h) + 40 })
    })
  }

  it('restacks the right column when a card grows after the solver moved a card of another column', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Board'), 20, 20)
    await page.evaluate(() => {
      const taller = document.createElement('div')
      taller.style.height = '120px'
      document.querySelector('section[aria-label="Pinned"] .ui-body').append(taller)
    })
    const read = await deskSettled(page)
    const { Pinned, Mode } = read.cards
    assert.equal(Mode.y >= Pinned.y + Pinned.h + CARD_GAP_PX - SLACK_PX, true, `Mode at ${Mode.y}, Pinned ends at ${Pinned.y + Pinned.h}`)
    assert.deepEqual(cardOverlaps(read).filter((pair) => !pair.includes('Board')), [])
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

  it('fits the header and keeps the tool label on one line, cut short with its whole text as its tooltip, in a Board card dragged to its narrowest', async () => {
    const page = await open(LAPTOPS[0])
    const label = page.getByTestId('board-tool-name')
    const text = label.locator('.ui-tool-text')
    await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'surface')))
    const oneLine = (await label.boundingBox()).height
    await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'combi' && tool.submode === 'linex')))
    await dragFrom(page, await handlePoint(page, 'Board', 'right'), -1000, 0)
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

  async function openBeside (puzzle) {
    const page = await opened.context.newPage()
    await page.goto(opened.page.url().replace(/#.*/, '') + await linkFor(puzzle))
    await waitForDesk(page)
    return page
  }

  const keptLayout = (page) => page.evaluate((key) => localStorage.getItem(key), LAYOUT_KEY)
  const cardsOf = async (page) => (await page.evaluate(readDeskInPage, CARDS)).cards

  const topAt = (page, a, b) => page.evaluate(([na, nb]) => {
    const r = (n) => document.querySelector(`section[aria-label="${n}"]`).getBoundingClientRect()
    const [ra, rb] = [r(na), r(nb)]
    const x = (Math.max(ra.left, rb.left) + Math.min(ra.right, rb.right)) / 2
    const y = (Math.max(ra.top, rb.top) + Math.min(ra.bottom, rb.bottom)) / 2
    return document.elementFromPoint(x, y)?.closest('section')?.getAttribute('aria-label')
  }, [a, b])

  it('brings a card dragged by its header above the cards it now overlaps', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Board'), -200, 0)
    assert.equal(await topAt(page, 'Board', 'Rules'), 'Board')
  })

  it('brings a card resized by a handle above the cards it now overlaps', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await dragFrom(page, await handlePoint(page, 'Board', 'left'), -200, 0)
    assert.equal(await topAt(page, 'Board', 'Mouse'), 'Board')
  })

  it('treats a header press that moves a pixel or three as a click: nothing is kept', async () => {
    const page = await open(LAPTOPS[1])
    await useUnpinnedTool(page)
    const before = (await deskSettled(page)).cards
    await dragFrom(page, await headPoint(page, 'Recent'), 1, 0)
    await dragFrom(page, await headPoint(page, 'Rules'), 2, 2)
    assert.equal(await keptLayout(page), null)
    assert.deepEqual((await deskSettled(page)).cards, before)
  })

  it('stops a right-edge and a bottom-edge resize at the window', async () => {
    const page = await open(LAPTOPS[1])
    await useUnpinnedTool(page)
    await deskSettled(page)
    await dragFrom(page, await handlePoint(page, 'Pinned', 'right'), 600, 0)
    await dragFrom(page, await handlePoint(page, 'Recent', 'bottom'), 0, 600)
    const read = await deskSettled(page)
    assert.equal(read.cards.Pinned.x + read.cards.Pinned.w <= LAPTOPS[1].width + SLACK_PX, true, `Pinned ends at ${read.cards.Pinned.x + read.cards.Pinned.w}`)
    assert.equal(read.cards.Recent.y + read.cards.Recent.h <= LAPTOPS[1].height + SLACK_PX, true, `Recent ends at ${read.cards.Recent.y + read.cards.Recent.h}`)
  })

  it('keeps a dragged card the edge margin away from the desk\'s edges', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Rules'), -2000, -2000)
    const read = await deskSettled(page)
    assert.deepEqual({ x: read.cards.Rules.x - read.desk.x, y: read.cards.Rules.y - read.desk.y }, { x: EDGE_MARGIN_PX, y: EDGE_MARGIN_PX })
  })

  it('shows a card as picked up while it is dragged', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    const look = () => page.evaluate(() => {
      const card = document.querySelector('section[aria-label="Rules"]')
      return { cursor: getComputedStyle(card.querySelector('.ui-head')).cursor, shadow: getComputedStyle(card).boxShadow }
    })
    const still = await look()
    const from = await headPoint(page, 'Rules')
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 30, from.y + 30, { steps: 3 })
    const moving = await look()
    await page.mouse.up()
    assert.equal(moving.cursor, 'grabbing')
    assert.notEqual(moving.shadow, still.shadow, 'a deeper shadow')
    assert.deepEqual(await look(), still, 'and back once dropped')
  })

  it('refits an untouched layout after the window is resized and back: the same as a fresh load at each size', async () => {
    const small = await openSolvePage(browser(), await linkFor(LONG_RULES_PUZZLE), { contextOptions: { viewport: LAPTOPS[0] } })
    const freshSmall = (await deskSettled(small.page)).cards
    await small.context.close()
    const page = await open(LAPTOPS[1])
    const fresh = (await deskSettled(page)).cards
    await page.setViewportSize(LAPTOPS[0])
    await settleTo(() => cardsOf(page), freshSmall)
    await page.setViewportSize(LAPTOPS[1])
    await settleTo(() => cardsOf(page), fresh)
  })

  it('keeps a zoom the solver set through the refit a window resize brings', async () => {
    const page = await open(LAPTOPS[1])
    const fresh = (await deskSettled(page)).cards
    await page.getByRole('region', { name: 'Board' }).getByRole('button', { name: 'Zoom in' }).click()
    const zoomed = await cellSize(page)
    await page.setViewportSize(LAPTOPS[0])
    await settleTo(async () => (await cardsOf(page)).Board.w < fresh.Board.w, true)
    assert.equal(await cellSize(page), zoomed)
  })

  for (const [card, dx, dy] of [['Recent', 0, 20], ['Board', 0, 20], ['Rules', -10, 0]]) {
    it(`puts no card over another after ${card} is moved at 1920x1080 and the window shrinks to 1366x768`, async () => {
      // The killer link carries no rules, so Rules is moved on a link that has them.
      opened = await openSolvePage(browser(), card === 'Rules' ? await linkFor(LONG_RULES_PUZZLE) : KILLER, { contextOptions: { viewport: WIDE } })
      const { page } = opened
      if (card === 'Recent') await useUnpinnedTool(page)
      await deskSettled(page)
      await dragFrom(page, await headPoint(page, card), dx, dy)
      assert.deepEqual(cardOverlaps(await deskSettled(page)), [], 'the move puts the card over none')
      await page.setViewportSize(LAPTOPS[1])
      // The resize event comes before the next frame.
      await afterChange(page)
      await settleTo(async () => cardOverlaps(await page.evaluate(readDeskInPage, CARDS)), [])
    })
  }

  it('nudges a laptop-sized custom layout into a smaller window: no card over another or outside it, and a card that fit stays put (#344)', async () => {
    const page = await open(LAPTOPS[2])
    await useUnpinnedTool(page)
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Recent'), 0, -60)
    const before = await deskSettled(page)
    await page.setViewportSize(LAPTOPS[1])
    const read = await deskSettled(page)
    assert.deepEqual(cardOverlaps(read), [])
    for (const name of CARDS) {
      const { x, y, w, h } = read.cards[name]
      assert.equal(x >= -SLACK_PX && y >= -SLACK_PX && x + w <= LAPTOPS[1].width + SLACK_PX && y + h <= LAPTOPS[1].height + SLACK_PX, true, `${name} inside the window: ${JSON.stringify(read.cards[name])}`)
    }
    const gaps = ({ desk, cards: { Recent } }) => ({ bottom: desk.y + desk.h - (Recent.y + Recent.h), right: desk.x + desk.w - (Recent.x + Recent.w), size: [Recent.w, Recent.h] })
    assert.deepEqual(gaps(read), gaps(before), 'Recent needed no move, and keeps its gaps and size')
  })

  const APART_WHEN_WIDE = [
    // In the smaller window Mouse comes up over the Board, too far across for the Board to narrow clear, and Pinned comes in over the
    // Board with Mode in its way beside it.
    ['narrows the Board clear of one card once another that kept it from narrowing has moved (#617)', {
      board: { x: 50, y: 40, w: 700, h: 790 },
      mouse: { x: 300, y: 856, w: 460, h: 146 },
      pins: { x: 830, y: 415, w: 560, h: 356 },
      mode: { x: 1400, y: 300, w: 374, h: 190 }
    }, ({ Board, Pinned }) => assert.equal(Board.x + Board.w + DESK_MARGIN_PX, Pinned.x, 'the Board ends beside Pinned')],
    // In the smaller window Mouse lies over both Mode and the Board, and has room beside the Board only once it is under Mode.
    ['moves a card beside the Board once it has moved down from under another (#617)', {
      board: { x: 970, y: 8, w: 320, h: 950 },
      mouse: { x: 390, y: 300, w: 530, h: 580 },
      pins: { x: 1500, y: 230, w: 370, h: 310 },
      mode: { x: 190, y: 10, w: 430, h: 275 }
    }, ({ Board, Mouse, Mode }) => {
      assert.equal(Mouse.y, Mode.y + Mode.h + CARD_GAP_PX, 'Mouse is under Mode')
      assert.equal(Mouse.x + Mouse.w + CARD_GAP_PX, Board.x, 'and beside the Board')
    }]
  ]
  const shrinksClear = async (apart, checkPlaces) => {
    opened = await openSolvePage(browser(), KILLER, { contextOptions: { viewport: WIDE } })
    const { page } = opened
    const { desk } = await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Mode'), -20, 0)
    await keepEntries(page, Object.fromEntries(Object.entries(apart).map(([id, box]) => [id, placedEntry(box, { width: desk.w, height: desk.h })])))
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(cardOverlaps(await deskSettled(page)), [], 'the cards start apart')
    await page.setViewportSize({ width: 1600, height: 900 })
    const read = await deskSettled(page)
    assert.deepEqual(cardOverlaps(read), [], JSON.stringify(read.cards))
    checkPlaces(read.cards)
  }
  for (const [title, apart, checkPlaces] of APART_WHEN_WIDE) {
    it(title, () => shrinksClear(apart, checkPlaces))
  }

  it('keeps the solver\'s layout when a smaller window puts a card over another: nudged apart, never refitted (#344)', async () => {
    const page = await open(LAPTOPS[2])
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Mouse'), 0, 300)
    const kept = await keptLayout(page)
    const { Mouse: placed } = (await deskSettled(page)).cards
    await page.setViewportSize({ width: 1280, height: 720 })
    const read = await deskSettled(page)
    assert.deepEqual(cardOverlaps(read), [])
    assert.notEqual(await keptLayout(page), null, 'the layout the solver made is still kept')
    assert.notEqual(kept, null)
    assert.equal(JSON.parse(await keptLayout(page)).mouse.placed, 1, 'Mouse is still the solver\'s card')
    assert.deepEqual({ x: read.cards.Mouse.x, w: read.cards.Mouse.w }, { x: placed.x, w: placed.w }, 'and it keeps its column and width')
  })

  it('opens on the mended layout after a reload, once a smaller window had it fitted again', async () => {
    opened = await openSolvePage(browser(), KILLER, { contextOptions: { viewport: WIDE } })
    const { page } = opened
    await useUnpinnedTool(page)
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Recent'), 0, 20)
    await page.setViewportSize(LAPTOPS[1])
    await afterChange(page)
    const mended = (await deskSettled(page)).cards
    await page.reload()
    await waitForDesk(page)
    // To the pixel: a card's own height is whole pixels while mended and may be a fraction after a reload.
    const whole = (cards) => JSON.stringify(cards, (key, value) => (typeof value === 'number' ? Math.round(value) : value))
    const kept = ({ Board, Mouse, Pinned }) => ({ Board, Mouse, Pinned })
    await settleTo(async () => whole(kept(await cardsOf(page))), whole(kept(mended)))
    // Recent's history lasts the visit, so the reloaded column is fitted without it, and it comes back where the solver put it.
    await useUnpinnedTool(page)
    const back = await deskSettled(page)
    assert.deepEqual(cardOverlaps(back), [])
    const anchor = ({ x, y, h }) => ({ x: Math.round(x), bottom: Math.round(y + h) })
    assert.deepEqual(anchor(back.cards.Recent), anchor(mended.Recent))
  })

  it('lays the right column out again when nine pins make Pinned taller', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 9)))
    const pinnedMode = async () => cardOverlaps(await page.evaluate(readDeskInPage, CARDS)).filter((pair) => pair === 'Mode/Pinned')
    await settleTo(pinnedMode, [])
    const read = await deskSettled(page)
    assert.equal(read.cards.Mode.y >= read.cards.Pinned.y + read.cards.Pinned.h + CARD_GAP_PX - SLACK_PX, true, `Mode at ${read.cards.Mode.y}, Pinned ends at ${read.cards.Pinned.y + read.cards.Pinned.h}`)
  })

  it('moves an untouched card down from under Pinned when Pinned grows in a column the solver changed', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Pinned'), -10, 0)
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 9)))
    const pinnedMode = async () => cardOverlaps(await page.evaluate(readDeskInPage, CARDS)).filter((pair) => pair === 'Mode/Pinned' || pair === 'Mode/Recent')
    await settleTo(pinnedMode, [])
  })

  it('shows the Mode card\'s Style row at its smallest size', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    await page.evaluate(() => engine.setTool(engine.listTools().find((tool) => tool.mode === 'surface')))
    await dragFrom(page, await handlePoint(page, 'Mode', 'bottom-right'), -2000, -2000)
    const hidden = await page.evaluate(() => {
      const body = document.querySelector('section[aria-label="Mode"] .ui-body')
      return body.querySelector('.ui-styles').getBoundingClientRect().bottom - body.getBoundingClientRect().bottom
    })
    assert.equal(hidden <= 0, true, `the Style row ends ${hidden}px below the body`)
  })

  it('shows one line of rules without a scrollbar at the Rules card\'s smallest size', async () => {
    const page = await open(LAPTOPS[1], ONE_LINE_RULES)
    await deskSettled(page)
    await dragFrom(page, await handlePoint(page, 'Rules', 'bottom-right'), -2000, -2000)
    assert.equal((await deskSettled(page)).overflowY.Rules, 0)
  })

  it('shows one line of rules without a scrollbar at the Rules card\'s smallest size on a wide desk with its largest text', async () => {
    const page = await open(HUGE, ONE_LINE_RULES)
    await deskSettled(page)
    const bigger = page.getByRole('button', { name: 'Bigger rules text' })
    while (await bigger.isEnabled()) await bigger.click()
    // Only the height: at the narrowest width this text is more than one line.
    await dragFrom(page, await handlePoint(page, 'Rules', 'bottom'), 0, -3000)
    assert.equal((await deskSettled(page)).overflowY.Rules, 0)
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
    const page = await open(LAPTOPS[1], LONG_LINE_RULES)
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

  it('sizes Mouse for a pin added before a reload, the same as after a refit', async () => {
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
    await settleTo(async () => (await cardsOf(page)).Board.w < fresh.Board.w, true)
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

  it('keeps a card the solver moved where it was on another puzzle, and fits the sizes to that puzzle', async () => {
    const page = await open(LAPTOPS[1])
    await useUnpinnedTool(page)
    await deskSettled(page)
    await dragFrom(page, await headPoint(page, 'Recent'), 0, 40)
    const moved = (await deskSettled(page)).cards.Recent
    const other = await openBeside(OTHER_PUZZLE)
    await useUnpinnedTool(other)
    const there = (await deskSettled(other)).cards
    await other.close()
    const fresh = await openSolvePage(browser(), await linkFor(OTHER_PUZZLE), { contextOptions: { viewport: LAPTOPS[1] } })
    await useUnpinnedTool(fresh.page)
    const fitted = (await deskSettled(fresh.page)).cards
    await fresh.context.close()
    assert.deepEqual({ x: there.Recent.x, y: there.Recent.y }, { x: moved.x, y: moved.y }, 'Recent keeps its place')
    assert.deepEqual(there.Rules, fitted.Rules, 'Rules is sized for the long rules, as on a fresh desk')
  })

  it('mends a card kept from another puzzle that would sit over that puzzle\'s fitted cards', async () => {
    const page = await open(LAPTOPS[1])
    await deskSettled(page)
    // Mouse just under the long-rules puzzle's short Rules, where the long rules' taller Rules card reaches.
    await dragFrom(page, await headPoint(page, 'Mouse'), 0, 10)
    const other = await openBeside(OTHER_PUZZLE)
    assert.deepEqual(cardOverlaps(await deskSettled(other)), [])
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
