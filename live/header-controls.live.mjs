// The controls of the Board card's header and of the corners, and the Rules card's header (#1094): where each is, what fits, and the menus.
// Live, since places, widths, wrapping and focus are the browser's.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  controlButton, cardsMenuItem, cellSize, chooseSetterItem, CLOSEABLE_CARDS, flipSettingsSwitch, LAPTOP, linkFromNewBoard, loadLink, LONG_RULES_PUZZLE, moreItem,
  openCardsMenu, openMore, openPenpa, openSolvePage, openView, puzzleSolveLinkInPage, saveSetting, setterMenuItem, shadeManyInPage, useBrowser, viewIsOpen, waitForDesk
} from './page.mjs'
import { assertNear, dragColumnBar, FAR_PX, outside, overlapping, readHeaderInPage, SLACK_PX, steady, tabTo } from './desk-layout.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const NARROW = { width: 1024, height: 768 }
const WIDE = { width: 1920, height: 950 }
const LARGEST = { width: 3840, height: 2160 }
const RULES = LONG_RULES_PUZZLE.rules
const TITLED = { title: 'A Made-up Sudoku', author: 'ChinStrap', rules: RULES, tabs: ['Surface', 'Line Normal'], size: 9 }
const LONG_TITLE = 'A made-up title of so many words that it takes more than one line of any side column'

describe('the page\'s controls', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function openSolve ({ viewport = LAPTOP, puzzle = TITLED } = {}) {
    opened = await openSolvePage(browser(), await linkFromNewBoard(browser(), puzzleSolveLinkInPage, puzzle), { served: true, contextOptions: { viewport } })
    return opened.page
  }

  async function openSetter ({ viewport = LAPTOP } = {}) {
    opened = await openPenpa(browser(), '', { edit: true, contextOptions: { viewport } })
    await waitForDesk(opened.page)
    return opened.page
  }

  const PAGES = { 'solve page': openSolve, 'Setter page': openSetter }

  // Each part's shown controls, left to right.
  async function placesOf (page) {
    const controls = (await page.evaluate(readHeaderInPage)).sort((a, b) => a.x - b.x)
    const inside = (part) => controls.filter((control) => control.part === part).map(({ name }) => name)
    return { topLeft: inside('corner-left'), boardLeft: inside('board-left'), boardRight: inside('board-right'), topRight: inside('corner-right') }
  }

  const divider = (page) => page.locator('.ui-board-left > .ui-head-divider')

  const viewControls = (page) => page.locator('.ui-view-panel').evaluate((panel) => [...panel.querySelectorAll('.ui-zoom wa-button, .ui-show-solution, .ui-coordinates-toggle')]
    .map((node) => node.querySelector('.ui-sr-only')?.textContent ?? node.textContent.trim().replace(/^[\d\s]+/, '')))

  it('are where they belong on the solve page, the rest in View and "⋯"', async () => {
    const page = await openSolve()
    assert.deepEqual(await placesOf(page), {
      topLeft: [],
      boardLeft: ['Undo', 'Redo', 'Try', 'clock', 'Pause'],
      boardRight: ['ZSurface', 'View'],
      topRight: ['Cards', 'Help', 'Settings', 'More']
    })
    assert.equal(await divider(page).count(), 2)
    assert.deepEqual(await viewControls(page), ['Zoom out', 'Zoom in', 'Fit', 'Board coordinates'])
    await openMore(page)
    const menu = page.locator('.ui-more')
    assert.deepEqual((await menu.getByRole('menuitem').allTextContents()).map((text) => text.trim()),
      ['Restart', 'Copy replay link', 'Set a puzzle', 'Add or remove rows and columns', 'Penpa+'])
    assert.deepEqual(await menu.evaluate((node) => [...node.children].slice(-2).map((child) => child.matches('wa-divider, .ui-answer-check'))), [true, true], 'the answer check is last, under a line')
  })

  it('are where they belong on the Setter page', async () => {
    const page = await openSetter()
    assert.deepEqual(await placesOf(page), {
      topLeft: ['Puzzle', 'Grid'],
      boardLeft: ['Undo', 'Redo', 'ProblemSolution'],
      boardRight: ['Surface', 'View'],
      topRight: ['Test solve', 'Share', 'Cards', 'Help', 'Settings']
    })
    assert.equal(await divider(page).isVisible(), true)
    assert.deepEqual(await viewControls(page), ['Zoom out', 'Zoom in', 'Fit', 'Show Solution', 'Board coordinates'])
    await chooseSetterItem(page, 'Add or remove rows and columns')
    await page.getByRole('dialog', { name: 'Add or remove rows and columns' }).waitFor()
  })

  // The longest tool name, and a clock past an hour.
  const fillHeaderInPage = () => {
    const nameLength = (tool) => window.toolGuide.nameParts(tool).name.length
    engine.setTool(engine.listTools().reduce((a, b) => nameLength(b) > nameLength(a) ? b : a))
    if (document.querySelector('.ui-timer')) {
      sw_timer.stop()
      sw_timer.start({ startValues: { seconds: 3 * 3600 + 55 }, precision: 'secondTenths' })
      sw_timer.pause()
    }
  }

  async function assertHeaderFits (page, when) {
    const read = await steady(page, readHeaderInPage)
    assert.deepEqual([overlapping(read), outside(read)], [[], []], when)
  }

  async function assertPickPromptFits (page) {
    await openView(page)
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    const prompt = page.locator('.ui-pick-line')
    await prompt.waitFor()
    await assertHeaderFits(page, 'the pick prompt')
    // The open View menu hangs from this button, and the focus goes back to it.
    assert.equal(await controlButton(page, 'View').isVisible(), true, 'View stays on show')
    assert.equal(await prompt.evaluate((node) => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight), true, 'the prompt is whole')
    const line = await prompt.boundingBox()
    const others = (await page.evaluate(readHeaderInPage)).filter(({ name }) => !name.includes('Escape'))
    assert.deepEqual(overlapping([...others, { name: 'the prompt', x: line.x, y: line.y, w: line.width, h: line.height }]), [], 'the prompt covers no control')
  }

  // The switch's halves, and the header's height, in the text scale's units.
  const switchInPage = () => {
    const scale = Number(getComputedStyle(document.querySelector('.ui-root')).getPropertyValue('--ui-text-scale'))
    const halves = [...document.querySelectorAll('.ui-layer')].map((node) => node.getBoundingClientRect())
    return { heights: halves.map((r) => r.height / scale), widths: halves.map((r) => r.width), head: document.querySelector('.ui-card-board > .ui-head').getBoundingClientRect().height - Math.round(28 * scale) }
  }

  async function assertSwitchTargets (page) {
    const { heights, widths, head } = await steady(page, switchInPage)
    assert.equal(heights.length, 2)
    assert.ok(Math.min(...heights) >= 24 - SLACK_PX / 2 && Math.min(...widths) >= 24, JSON.stringify({ heights, widths }))
    assert.equal(head, 0, 'the header is no taller')
  }

  for (const [name, open] of Object.entries(PAGES)) {
    for (const viewport of [NARROW, LAPTOP, WIDE, LARGEST]) {
      it(`clear one another on the ${name} at ${viewport.width}x${viewport.height}, with the longest tool name, an hour on the clock and the pick prompt`, async () => {
        const page = await open({ viewport })
        await flipSettingsSwitch(page, 'Show board coordinates')
        await page.evaluate(fillHeaderInPage)
        await assertHeaderFits(page, 'the longest tool name')
        if (name === 'Setter page') await assertSwitchTargets(page)
        await assertPickPromptFits(page)
      })
    }
  }

  for (const [viewport, cellPx] of [[LAPTOP, 70], [WIDE, 89]]) {
    it(`leave 35px above the board, and a 9x9's cells ${cellPx}px, at ${viewport.width}x${viewport.height}`, async () => {
      const page = await openSolve({ viewport })
      const top = await page.locator('.ui-card-board > .ui-body').evaluate((node) => node.getBoundingClientRect().top)
      assert.equal(top, 35)
      assert.equal(await cellSize(page), cellPx)
    })
  }

  for (const [name, open, left] of [['solve page', openSolve, ['Undo', 'Redo', 'Try', 'clock', 'Pause']], ['Setter page', openSetter, ['Undo', 'Redo', 'ProblemSolution']]]) {
    it(`keep the header's controls and the pick prompt clear of one another in a Board dragged to its least width on the ${name}, each a 24px target`, async () => {
      const page = await open()
      await flipSettingsSwitch(page, 'Show board coordinates')
      await dragColumnBar(page, 'right', -FAR_PX)
      if (name === 'Setter page') await dragColumnBar(page, 'left', FAR_PX)
      await page.evaluate(fillHeaderInPage)
      assert.deepEqual((await placesOf(page)).boardLeft, left)
      assert.deepEqual((await placesOf(page)).boardRight, ['View'])
      await assertHeaderFits(page, 'the least width')
      const small = (await page.evaluate(readHeaderInPage)).filter(({ name: control, part, w, h }) => part.startsWith('board') && control !== 'clock' && (w < 24 - SLACK_PX || h < 24 - SLACK_PX))
      assert.deepEqual(small, [])
      if (name === 'Setter page') await assertSwitchTargets(page)
      await assertPickPromptFits(page)
    })
  }

  // The space between each pair of neighbours in the Board header, left to right, measured between what is drawn: an icon, a word, a
  // digit, a divider or the layer switch's border.
  const drawnGapsInPage = () => {
    const textBox = (node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect() }
    const drawn = (node) => {
      if (node.matches('.ui-head-divider, .ui-layer-switch, .ui-tool-name')) return node.getBoundingClientRect()
      const icon = node.querySelector('svg')
      return icon ? icon.getBoundingClientRect() : textBox(node)
    }
    const head = document.querySelector('.ui-card-board > .ui-head')
    const nodes = [...head.querySelectorAll('.ui-board-left > *, .ui-tool-name, .ui-view > wa-button')].filter((node) => node.getBoundingClientRect().width > 0 && !node.matches('wa-tooltip'))
    const boxes = nodes.map((node) => ({ isLeft: node.closest('.ui-board-left') !== null, ...drawn(node).toJSON() }))
    const gaps = boxes.slice(1).map((box, i) => ({ gap: box.x - (boxes[i].x + boxes[i].width), between: boxes[i].isLeft && !box.isLeft }))
    const dividers = nodes.flatMap((node, i) => node.matches('.ui-head-divider') ? [[gaps[i - 1].gap, gaps[i].gap]] : [])
    return { inside: gaps.filter((gap) => !gap.between).map((gap) => gap.gap), between: gaps.find((gap) => gap.between).gap, dividers }
  }

  for (const [name, open] of Object.entries(PAGES)) {
    for (const viewport of [NARROW, LAPTOP, WIDE]) {
      it(`space each group more tightly than the groups, evenly round each divider, on the ${name} at ${viewport.width}x${viewport.height}`, async () => {
        const page = await open({ viewport })
        await page.evaluate(fillHeaderInPage)
        await steady(page, readHeaderInPage)
        const { inside, between, dividers } = await page.evaluate(drawnGapsInPage)
        const read = JSON.stringify({ inside, between, dividers })
        assert.ok(Math.max(...inside) < between - SLACK_PX, read)
        assert.equal(dividers.length, name === 'solve page' ? 2 : 1)
        for (const [before, after] of dividers) {
          assert.ok(Math.abs(before - after) <= 2 && Math.min(before, after) >= 12 && Math.max(before, after) <= 18, read)
        }
      })
    }
  }

  for (const [name, open] of Object.entries(PAGES)) {
    it(`keep each group tighter than the groups in a Board dragged to its least width on the ${name}`, async () => {
      const page = await open()
      await dragColumnBar(page, 'right', -FAR_PX)
      if (name === 'Setter page') await dragColumnBar(page, 'left', FAR_PX)
      await page.evaluate(fillHeaderInPage)
      await steady(page, readHeaderInPage)
      const { inside, between } = await page.evaluate(drawnGapsInPage)
      // A button's icon has up to 1.5px of its box clear on each side, which the drawn gap between two icons adds.
      assert.ok(between - Math.max(...inside) > 3, JSON.stringify({ inside, between }))
    })
  }

  it('move nothing on the left as the tool, the clock\'s digits or the solved tick change', async () => {
    const page = await openSolve({ viewport: WIDE })
    // Everything of the left group up to the clock, and the clock's own left edge.
    const left = async () => (await steady(page, readHeaderInPage)).filter(({ part }) => part === 'board-left')
      .filter(({ name }) => name !== 'Pause').map(({ name, x, w }) => ({ name, x, w: name === 'clock' ? 0 : w }))
    const before = await left()
    await page.evaluate(fillHeaderInPage)
    assert.deepEqual(await left(), before, 'a long tool name and an hour on the clock')
    await page.locator('.ui-timer').evaluate((node) => { node.textContent = '\u2713 3:00:55' })
    assert.deepEqual(await left(), before, 'the solved tick')
  })

  const focusedName = (page) => page.evaluate(() => {
    const node = document.activeElement
    return node.querySelector('.ui-sr-only')?.textContent ?? node.textContent.trim()
  })

  for (const [name, open, rest] of [['solve page', openSolve, ['Redo', 'Try', 'Pause', 'View']], ['Setter page', openSetter, ['Redo', 'Problem', 'View']]]) {
    it(`take the focus by Tab in the order drawn on the ${name}`, async () => {
      const page = await open()
      // Undo and Redo both enabled, so both take the focus.
      await page.evaluate(shadeManyInPage, 2)
      await page.evaluate(() => engine.undo())
      await controlButton(page, 'Undo').focus()
      for (const next of rest) {
        await page.keyboard.press('Tab')
        assert.equal(await focusedName(page), next)
      }
    })
  }

  it('open View by keyboard, keep it open while − and + are pressed, move in it by the arrows, and close it with one Escape', async () => {
    const page = await openSolve()
    const before = await cellSize(page)
    await controlButton(page, 'View').focus()
    await page.keyboard.press('Enter')
    await settleTo(() => focusedName(page), 'Zoom out')
    await page.keyboard.press('ArrowRight')
    assert.equal(await focusedName(page), 'Zoom in')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await settleTo(async () => (await cellSize(page)) > before, true, 'the board is zoomed')
    assert.equal(await viewIsOpen(page), true, 'View is still open')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    assert.match(await focusedName(page), /Board coordinates$/)
    await page.keyboard.press('Escape')
    await settleTo(() => viewIsOpen(page), false)
    await settleTo(() => focusedName(page), 'View')
  })

  it('keep View open under the coordinates menu, one Escape for each', async () => {
    const page = await openSolve()
    await openView(page)
    const coordinates = page.locator('.ui-coordinates-menu')
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('dialog', { name: 'Board coordinates', exact: true }).waitFor()
    assert.equal(await viewIsOpen(page), true)
    await page.keyboard.press('Escape')
    await settleTo(() => coordinates.evaluate((node) => node.open), false)
    assert.equal(await viewIsOpen(page), true, 'the first Escape closes the inner menu alone')
    await page.keyboard.press('Escape')
    await settleTo(() => viewIsOpen(page), false)
  })

  it('close View when the focus leaves it by Tab', async () => {
    const page = await openSolve()
    await openView(page)
    await tabTo(page, controlButton(page, 'Cards'))
    await settleTo(() => viewIsOpen(page), false)
  })

  it('close View on a right press outside it, before the button is let go', async () => {
    const page = await openSolve()
    await openView(page)
    const mouseCard = await page.getByRole('region', { name: 'Mouse' }).boundingBox()
    await page.mouse.move(mouseCard.x + mouseCard.width / 2, mouseCard.y + mouseCard.height / 2)
    await page.mouse.down({ button: 'right' })
    assert.equal(await viewIsOpen(page), false)
    await page.mouse.up({ button: 'right' })
  })

  it('show View opened again while it is still hiding', async () => {
    const page = await openSolve()
    await openView(page)
    await page.locator('.ui-view-menu').evaluate((node) => {
      node.addEventListener('wa-hide', () => setTimeout(() => { node.open = true }), { once: true })
      window.hideEnded = new Promise((resolve) => node.addEventListener('wa-after-hide', () => setTimeout(resolve), { once: true }))
      node.open = false
    })
    await page.evaluate(() => window.hideEnded)
    assert.equal(await page.getByRole('button', { name: 'Zoom in' }).isVisible(), true)
  })

  it('open "⋯" by keyboard, move in it by the arrows, and close it with one Escape', async () => {
    const page = await openSolve()
    await controlButton(page, 'More').focus()
    await page.keyboard.press('Enter')
    await settleTo(() => focusedName(page), 'Restart')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focusedName(page), 'Copy replay link')
    await page.keyboard.press('Escape')
    await moreItem(page, 'Restart').waitFor({ state: 'hidden' })
    await settleTo(() => focusedName(page), 'More')
  })

  it('stay on show and usable over a side whose cards are all closed', async () => {
    const page = await openSetter()
    for (const name of [...CLOSEABLE_CARDS, 'Answer check']) {
      const close = page.getByRole('button', { name: `Close the ${name} card` })
      if (await close.count()) await close.click()
    }
    const read = await steady(page, readHeaderInPage)
    assert.deepEqual([overlapping(read), outside(read)], [[], []])
    await openCardsMenu(page)
    await cardsMenuItem(page, 'Mode').click()
    await page.keyboard.press('Escape')
    await page.getByRole('region', { name: 'Mode' }).waitFor()
    await controlButton(page, 'Puzzle').click()
    await setterMenuItem(page, 'New grid').waitFor()
  })

  it('leave the pause cover under the Board card\'s header, whose Resume still works', async () => {
    const page = await openSolve()
    await controlButton(page, 'Pause').click()
    const gap = await page.getByRole('region', { name: 'Paused' }).evaluate((cover) =>
      cover.getBoundingClientRect().top - cover.closest('.ui-card').querySelector('.ui-head').getBoundingClientRect().bottom)
    assertNear(gap, 0, 'the gap between the header and the cover')
    await controlButton(page, 'Resume').click()
    await page.getByRole('region', { name: 'Paused' }).waitFor({ state: 'hidden' })
  })
})

describe('the Rules card\'s header', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (puzzle, options) {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...TITLED, ...puzzle })
    opened = await openSolvePage(browser(), link, { served: true, contextOptions: { viewport: LAPTOP }, ...options })
    return opened.page
  }

  const card = (page) => page.getByRole('region', { name: 'Rules' })
  const fold = (page) => card(page).getByRole('button', { name: 'Fold the Rules card', exact: true })

  // Each part's box, and how many lines the title takes.
  const headInPage = () => {
    const head = document.querySelector('.ui-card-rules > .ui-head')
    const box = (selector) => { const r = head.querySelector(selector).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
    const title = head.querySelector('.ui-title')
    const style = getComputedStyle(title)
    const { right, bottom } = head.getBoundingClientRect()
    return {
      font: [style.fontSize, style.fontWeight],
      lines: Math.round(title.getBoundingClientRect().height / parseFloat(style.lineHeight)),
      cut: title.scrollWidth > title.clientWidth || head.scrollHeight > head.clientHeight,
      title: box('.ui-title'),
      author: box('.ui-author'),
      buttons: box('.ui-rules-text'),
      head: { right, bottom }
    }
  }
  const bodyHides = (page) => card(page).locator('.ui-body').evaluate((node) => node.scrollHeight - node.clientHeight)

  it('shows the title and author on one line where there is room, the text size buttons at the bottom right', async () => {
    const page = await open({}, { contextOptions: { viewport: WIDE } })
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), TITLED.title)
    const read = await page.evaluate(headInPage)
    assert.deepEqual([read.font, read.lines], [['24px', '700'], 1])
    assert.ok(read.author.top < read.title.bottom && read.author.left > read.title.right, `beside the title: ${JSON.stringify(read)}`)
    assert.ok(read.head.right - read.buttons.right < 16 && read.head.bottom - read.buttons.bottom < 12, `at the bottom right: ${JSON.stringify(read)}`)
    assert.equal(await card(page).getByRole('heading', { name: 'Rules' }).count(), 0, 'in place of "Rules"')
  })

  it('wraps a long title and puts the author under it, cutting neither it nor the rules', async () => {
    // Rules that just fit under that header, so a height measured without it cuts them.
    const page = await open({ title: LONG_TITLE, rules: RULES.slice(0, 200) })
    const read = await page.evaluate(headInPage)
    assert.ok(read.lines > 1, `${read.lines} lines`)
    assert.equal(read.cut, false)
    assert.ok(read.author.top >= read.title.bottom - SLACK_PX, `the author is under the title: ${JSON.stringify(read)}`)
    await settleTo(() => bodyHides(page), 0, 'the rules show whole')
  })

  it('folds to its title and author, and has no × and no entry in the Cards menu', async () => {
    const page = await open()
    await fold(page).click()
    await card(page).locator('.ui-body').waitFor({ state: 'hidden' })
    assert.equal(await page.getByRole('heading', { level: 1 }).isVisible(), true)
    assert.equal(await card(page).getByText(`by ${TITLED.author}`).isVisible(), true)
    assert.equal(await page.getByRole('button', { name: 'Close the Rules card' }).count(), 0)
    await openCardsMenu(page)
    assert.equal(await cardsMenuItem(page, 'Rules').count(), 0)
  })

  it('stands alone with no rules, with nothing to fold', async () => {
    const page = await open({ rules: '' })
    assert.equal(await page.getByRole('heading', { level: 1 }).isVisible(), true)
    assert.equal(await card(page).locator('.ui-body').isVisible(), false)
    assert.equal(await fold(page).count(), 0)
    assert.equal(await card(page).getByRole('button', { name: 'Bigger rules text' }).count(), 0)
    // The fold is every puzzle's, so one saved here would hide the next one's rules.
    await page.getByRole('heading', { level: 1 }).dblclick()
    await loadLink(page, await linkFromNewBoard(browser(), puzzleSolveLinkInPage, TITLED))
    await fold(page).waitFor()
  })

  it('does not fold on a double-click of a text size button', async () => {
    const page = await open()
    await card(page).getByRole('button', { name: 'Bigger rules text' }).dblclick()
    assert.equal(await fold(page).count(), 1)
    assert.equal(await card(page).locator('.ui-body').isVisible(), true)
  })

  it('says "Rules" with neither a title nor rules', async () => {
    const page = await open({ title: '', author: '', rules: '' })
    assert.equal(await card(page).getByRole('heading', { name: 'Rules', exact: true }).isVisible(), true)
  })

  it('is back on a page whose saved layout has Rules closed', async () => {
    const page = await open()
    await saveSetting(page, 'closedCards', ['rules', 'mouse'])
    await page.reload()
    await waitForDesk(page)
    await card(page).waitFor()
    assert.equal(await page.getByRole('region', { name: 'Mouse' }).count(), 0, 'the other closed card stays closed (the premise)')
  })
})
