import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { assertNear as near, BAR_KEY_STEP_PX, cardBar, dockedFaults, dragCardBar, FAR_PX, moveCard, SET_MIN_HEIGHT_PX, tabTo, readDesk } from './desk-layout.mjs'
import { currentTool, listedTools, loadLink, openPenpa, setTool, shadedCellIndices, useTool, openSolvePage, resetLayoutInSettings, showRecent, savedSetting, useBrowser, waitForDesk } from './page.mjs'
import { nameField, pinChips, pinnedCard } from './pin-card.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { LONG_RULES_PUZZLE, linkFromNewBoard, newBoardSolveLink, puzzleSolveLinkInPage } from './boards.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const DESKTOP = { width: 1920, height: 1000 }
const DESK_1600 = { width: 1600, height: 900 }
const SHORT = { width: 1920, height: 500 }
// Its header with a one-line title, and the least of its text.
const TITLED_RULES_MIN_PX = 94
const ONE_COLUMN = { left: ['Rules', 'Pinned', 'Mode', 'Mouse'], right: ['Recent'] }

let link

const heights = async (page) => Object.fromEntries(Object.entries((await readDesk(page)).cards).map(([name, box]) => [name, box?.h]))
const body = (page, name) => page.getByRole('region', { name, exact: true }).locator('.ui-body')
const overflow = (page, name) => body(page, name).evaluate((node) => node.scrollHeight - node.clientHeight)

// The text of each control its card's body does not show whole.
const cutIn = (controls) => controls.evaluateAll((nodes) => nodes.filter((node) => {
  const view = node.closest('.ui-body').getBoundingClientRect()
  const box = node.getBoundingClientRect()
  return box.top < view.top - 1 || box.bottom > view.bottom + 1
}).map((node) => node.textContent))
const cutChips = (page) => cutIn(pinChips(page))

async function intoOneColumn (page) {
  await moveCard(page, 'Pinned', 'below', 'Rules')
  await moveCard(page, 'Mode', 'below', 'Pinned')
}

async function openLongRules (viewport) {
  link ??= await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE)
  return openSolvePage(browser(), link, { contextOptions: { viewport } })
}

async function reload (page) {
  await page.reload()
  await waitForDesk(page)
}

describe('the bars between the cards of a column', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (viewport = DESKTOP) {
    opened = await openLongRules(viewport)
    return opened.page
  }

  it('makes Rules 80px taller and Mouse 80px shorter by a drag of the bar under Rules, kept through a reload', async () => {
    const page = await open()
    const before = await heights(page)
    await dragCardBar(page, 'Rules', 80)
    const after = await readDesk(page)
    near(after.cards.Rules.h, before.Rules + 80, 'Rules')
    near(after.cards.Mouse.h, before.Mouse - 80, 'Mouse')
    assert.deepEqual(dockedFaults(after), [])
    await reload(page)
    assert.deepEqual(await readDesk(page), after)
  })

  it('moves the cards below the bar and takes the height from the bottom card alone', async () => {
    const page = await open()
    await showRecent(page)
    await dragCardBar(page, 'Pinned', -FAR_PX)
    const before = await readDesk(page)
    await dragCardBar(page, 'Mode', 60)
    const after = await readDesk(page)
    near(after.cards.Mode.h, before.cards.Mode.h + 60, 'Mode')
    near(after.cards.Recent.y, before.cards.Recent.y + 60, 'Recent\'s top')
    near(after.cards.Recent.h, before.cards.Recent.h - 60, 'Recent')
    assert.deepEqual(after.cards.Pinned, before.cards.Pinned)
    assert.deepEqual(dockedFaults(after), [])
    await dragCardBar(page, 'Pinned', 40)
    const moved = await readDesk(page)
    near(moved.cards.Pinned.h, after.cards.Pinned.h + 40, 'Pinned')
    near(moved.cards.Mode.h, after.cards.Mode.h, 'Mode, moved down')
    near(moved.cards.Mode.y, after.cards.Mode.y + 40, 'Mode\'s top')
  })

  it('stops a drag at the card\'s smallest height one way and the bottom card\'s the other, and saves nothing past either', async () => {
    const page = await open(LAPTOP)
    assert.equal(await cardBar(page, 'Rules').getAttribute('aria-valuemin'), String(TITLED_RULES_MIN_PX))
    await dragCardBar(page, 'Rules', -FAR_PX)
    near((await heights(page)).Rules, TITLED_RULES_MIN_PX, 'Rules')
    await reload(page)
    near((await heights(page)).Rules, TITLED_RULES_MIN_PX, 'Rules after a reload')
    await dragCardBar(page, 'Rules', FAR_PX)
    const tall = await readDesk(page)
    near(tall.cards.Mouse.h, SET_MIN_HEIGHT_PX, 'Mouse')
    await reload(page)
    assert.deepEqual(await readDesk(page), tall, 'after a reload')
    assert.deepEqual(dockedFaults(tall), [])
    // A height saved past the drag's end would show in a taller window.
    // As wide as the window it was saved in, or the layout would be measured again.
    await page.setViewportSize({ width: LAPTOP.width, height: DESKTOP.height })
    near((await heights(page)).Rules, tall.cards.Rules.h, 'Rules in a taller window')
  })

  it('moves a card bar 10px per arrow key once Tab reaches it, the tool left alone', async () => {
    const page = await open()
    const before = await heights(page)
    const tool = await currentTool(page)
    await page.getByRole('button', { name: 'Fold the Rules card', exact: true }).focus()
    await tabTo(page, cardBar(page, 'Rules'))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    near((await heights(page)).Rules, before.Rules + 2 * BAR_KEY_STEP_PX, 'Rules')
    await page.keyboard.press('ArrowUp')
    near((await heights(page)).Rules, before.Rules + BAR_KEY_STEP_PX, 'Rules')
    assert.deepEqual(await currentTool(page), tool)
  })

  it('draws a row-resize bar between each two shown cards, and none under a column\'s last', async () => {
    const page = await open()
    assert.equal(await cardBar(page, 'Rules').evaluate((node) => getComputedStyle(node).cursor), 'row-resize')
    assert.equal(await cardBar(page, 'Mouse').count(), 0)
    assert.equal(await cardBar(page, 'Pinned').count(), 1)
    // Recent is empty, so Mode is the last card shown.
    assert.equal(await cardBar(page, 'Mode').count(), 0)
    await page.getByRole('button', { name: 'Fold the Rules card', exact: true }).click()
    assert.equal(await cardBar(page, 'Rules').count(), 0, 'a folded card has no height to set')
    assert.deepEqual(dockedFaults(await readDesk(page)), [])
  })

  it('returns every card to its content height on Reset layout', async () => {
    const page = await open()
    await showRecent(page)
    const before = await readDesk(page)
    await dragCardBar(page, 'Rules', 80)
    await dragCardBar(page, 'Pinned', 50)
    await resetLayoutInSettings(page)
    assert.deepEqual(await readDesk(page), before)
  })

  it('shows every pinned chip whole with four cards in one column, a reading card scrolling inside', async () => {
    const page = await open(LAPTOP)
    await intoOneColumn(page)
    const desk = await readDesk(page)
    assert.deepEqual(dockedFaults(desk, ONE_COLUMN), [])
    assert.ok(await pinChips(page).count() >= 3, 'the page opens with pins')
    assert.deepEqual(await cutChips(page), [])
    assert.equal(await overflow(page, 'Mode'), 0)
    assert.ok(await overflow(page, 'Rules') > 0 || await overflow(page, 'Mouse') > 0, 'Rules or Mouse scrolls')
    await dragCardBar(page, 'Rules', FAR_PX)
    assert.deepEqual(await cutChips(page), [])
    assert.equal(await overflow(page, 'Mode'), 0)
    assert.deepEqual(dockedFaults(await readDesk(page), ONE_COLUMN), [])
  })

  it('shrinks a card given a height in a shorter window, and gives the height back', async () => {
    const page = await open()
    await dragCardBar(page, 'Rules', 120)
    const tall = await readDesk(page)
    await page.setViewportSize(SHORT)
    const short = await readDesk(page)
    assert.deepEqual(dockedFaults(short), [])
    assert.ok(short.cards.Rules.h < tall.cards.Rules.h, JSON.stringify(short.cards))
    await page.setViewportSize(DESKTOP)
    assert.deepEqual(await readDesk(page), tall)
  })

  it('keeps a pinned Battleship chip\'s words whole in the one-column desk, and its unpin button usable', async () => {
    const page = await open(LAPTOP)
    await intoOneColumn(page)
    await page.evaluate(() => {
      const { chipLabel } = window.toolGuide
      const ship = engine.listTools().find((tool) => chipLabel(tool).includes('Battleship'))
      window.pinList.list.replace([ship, ...engine.listTools().slice(0, 2)])
    })
    await settleTo(() => pinChips(page).count(), 3)
    const ship = pinChips(page).first()
    const split = await ship.evaluate((chip) => {
      const label = chip.querySelector('.ui-chip-label')
      const room = chip.querySelector('.ui-chip-main').getBoundingClientRect()
      const words = []
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const match of node.textContent.matchAll(/\S+/g)) {
          const range = document.createRange()
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          const boxes = range.getClientRects()
          if (boxes.length !== 1 || boxes[0].right > room.right + 1) words.push(match[0])
        }
      }
      return words
    })
    assert.deepEqual(split, [])
    const unpin = ship.getByRole('button', { name: /^Unpin /, includeHidden: true })
    await unpin.focus()
    assert.equal(await unpin.evaluate((node) => node === document.activeElement), true, 'the unpin button takes focus')
    await ship.hover()
    await unpin.click()
    await settleTo(() => pinChips(page).count(), 2)
  })

  it('scrolls the column only once the tool cards alone overflow it', async () => {
    const page = await open(LAPTOP)
    await intoOneColumn(page)
    const column = page.locator('.ui-column-left')
    const scrolls = () => column.evaluate((node) => node.scrollHeight - node.clientHeight)
    assert.equal(await scrolls(), 0)
    await page.setViewportSize({ width: 1366, height: 420 })
    await settleTo(async () => (await scrolls()) > 0, true)
    assert.deepEqual(await cutChips(page), [])
    assert.equal(await overflow(page, 'Mode'), 0)
  })

  it('hides a folded card\'s body buttons, and brings them back on unfold', async () => {
    const page = await open()
    const bigger = page.getByRole('button', { name: 'Bigger rules text' })
    const unpinAll = page.getByRole('button', { name: 'Unpin all', exact: true })
    for (const [name, button] of [['Rules', bigger], ['Pinned', unpinAll]]) {
      await page.getByRole('button', { name: `Fold the ${name} card`, exact: true }).click()
      await settleTo(() => button.isVisible(), false)
      if (name === 'Pinned') {
        const close = await page.getByRole('button', { name: `Close the ${name} card` }).boundingBox()
        const card = await page.getByRole('region', { name, exact: true }).boundingBox()
        assert.ok(card.x + card.width - (close.x + close.width) < 20, `${name}'s × stays at the right end`)
      }
      await page.getByRole('button', { name: `Unfold the ${name} card`, exact: true }).click()
      await settleTo(() => button.isVisible(), true)
    }
  })
})

const SURFACE = { mode: 'surface', submode: null }

describe('a height set by hand', () => {
  let opened
  let page
  afterEach(async () => { await opened?.context.close() })

  async function openSolve (viewport = DESK_1600) {
    opened = await openLongRules(viewport)
    page = opened.page
  }

  async function openSetter () {
    opened = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 6 }), { edit: true, contextOptions: { viewport: DESK_1600 } })
    page = opened.page
    await waitForDesk(page)
  }

  // One wheel event scrolls Firefox a few hundred pixels only, however far it asks, so each read sends another.
  const wheelUntil = (read, want, message) => settleTo(async () => {
    await page.mouse.wheel(0, FAR_PX)
    return read()
  }, want, message, { patient: true })

  // Wheels over the card's body to its end and returns where its last control is, once the body shows all of it.
  async function wheelToLast (name, control) {
    const view = await body(page, name).boundingBox()
    await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2)
    await wheelUntil(() => cutIn(control), [], `${name}'s last control is on show`)
    const box = await control.boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  // From the card's title bar, its body scrolled to the top.
  async function tabToInCard (name, control) {
    await body(page, name).evaluate((node) => { node.scrollTop = 0 })
    await page.getByRole('button', { name: `Fold the ${name} card`, exact: true }).focus()
    await tabTo(page, control)
    assert.deepEqual(await cutIn(control), [], `Tab scrolled ${name}'s control into view`)
  }

  it('makes Mode 100px shorter and Recent 100px taller by a drag of 100px up', async () => {
    await openSolve()
    await setTool(page, SURFACE)
    await showRecent(page)
    const before = await readDesk(page)
    await dragCardBar(page, 'Mode', -100)
    const after = await readDesk(page)
    near(after.cards.Mode.h, before.cards.Mode.h - 100, 'Mode')
    near(after.cards.Recent.h, before.cards.Recent.h + 100, 'Recent')
    assert.deepEqual(dockedFaults(after), [])
  })

  it('shrinks Pinned, Mode and Recent past their content, the last control of each used by mouse and by keyboard', async () => {
    await openSolve()
    for (const tool of (await listedTools(page)).slice(0, 14)) await useTool(page, tool)
    await useTool(page, SURFACE)
    await dragCardBar(page, 'Pinned', -FAR_PX)
    await dragCardBar(page, 'Mode', -FAR_PX)
    const small = await readDesk(page)
    near(small.cards.Pinned.h, SET_MIN_HEIGHT_PX, 'Pinned')
    near(small.cards.Mode.h, SET_MIN_HEIGHT_PX, 'Mode')
    assert.equal(await cardBar(page, 'Mode').getAttribute('aria-valuemin'), String(SET_MIN_HEIGHT_PX))

    const save = pinnedCard(page).locator('.ui-preset-save')
    await page.mouse.click(...Object.values(await wheelToLast('Pinned', save)))
    await nameField(page).waitFor()
    await pinnedCard(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await tabToInCard('Pinned', save)
    await page.keyboard.press('Enter')
    await nameField(page).waitFor()

    const erase = body(page, 'Mode').getByRole('button', { name: 'Erase all my marks', exact: true })
    const shade = async () => {
      await clickCell(page, 0)
      await settleTo(async () => (await shadedCellIndices(page)).length, 1)
    }
    await shade()
    await page.mouse.click(...Object.values(await wheelToLast('Mode', erase)))
    await settleTo(async () => (await shadedCellIndices(page)).length, 0)
    await shade()
    await tabToInCard('Mode', erase)
    await page.keyboard.press('Enter')
    await settleTo(async () => (await shadedCellIndices(page)).length, 0)

    await dragCardBar(page, 'Mode', FAR_PX)
    near((await heights(page)).Recent, SET_MIN_HEIGHT_PX, 'Recent')
    assert.ok(await overflow(page, 'Recent') > 0, 'Recent scrolls')
    const recent = body(page, 'Recent').locator('.ui-chip')
    const nowInUse = () => body(page, 'Recent').locator('.ui-chip.is-current .ui-chip-label').textContent()
    let wanted = await recent.last().locator('.ui-chip-label').textContent()
    await page.mouse.click(...Object.values(await wheelToLast('Recent', recent.last().locator('.ui-chip-label'))))
    await settleTo(nowInUse, wanted)
    wanted = await recent.last().locator('.ui-chip-label').textContent()
    await tabToInCard('Recent', recent.last().locator('.ui-chip-main'))
    await page.keyboard.press('Enter')
    await settleTo(nowInUse, wanted)
    assert.deepEqual(dockedFaults(await readDesk(page)), [])
  })

  it('keeps the set heights through a tool change, and with Recent back through a reload and another puzzle, and Reset layout clears them', async () => {
    await openSolve()
    const own = await readDesk(page)
    await showRecent(page)
    await dragCardBar(page, 'Pinned', -30)
    await dragCardBar(page, 'Mode', -FAR_PX)
    const set = await heights(page)
    const kept = async (what) => {
      const { Pinned, Mode } = await heights(page)
      assert.deepEqual({ Pinned, Mode }, { Pinned: set.Pinned, Mode: set.Mode }, what)
    }
    for (const tool of [{ mode: 'number', submode: '1' }, SURFACE]) {
      await useTool(page, tool)
      await kept(`after ${tool.mode}`)
    }
    await reload(page)
    await showRecent(page)
    await kept('after a reload')
    await loadLink(page, await newBoardSolveLink(browser()))
    await showRecent(page)
    await kept('after another puzzle')
    await resetLayoutInSettings(page)
    const { Pinned, Mode } = await heights(page)
    near(Pinned, own.cards.Pinned.h, 'Pinned after Reset layout')
    assert.ok(Mode > set.Mode + 100, `Mode is ${Mode}px`)
    assert.equal(await overflow(page, 'Mode'), 0)
  })

  it('shrinks and grows by the keys, and stops at both ends of the range the bar states', async () => {
    await openSolve()
    await showRecent(page)
    await dragCardBar(page, 'Mode', -FAR_PX)
    await dragCardBar(page, 'Mode', 15)
    await cardBar(page, 'Mode').focus()
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp')
    near((await heights(page)).Mode, SET_MIN_HEIGHT_PX, 'Mode')
    assert.equal(await cardBar(page, 'Mode').getAttribute('aria-valuenow'), await cardBar(page, 'Mode').getAttribute('aria-valuemin'))
    await page.keyboard.press('ArrowDown')
    near((await heights(page)).Mode, SET_MIN_HEIGHT_PX + BAR_KEY_STEP_PX, 'Mode')
    const most = Number(await cardBar(page, 'Mode').getAttribute('aria-valuemax'))
    await dragCardBar(page, 'Mode', FAR_PX)
    near((await heights(page)).Mode, most, 'Mode')
    near((await heights(page)).Recent, SET_MIN_HEIGHT_PX, 'Recent')
  })

  it('leaves a scrolling card above it as tall as it was, not the room the drag freed', async () => {
    await openSolve(LAPTOP)
    await intoOneColumn(page)
    const before = await heights(page)
    assert.ok(await overflow(page, 'Rules') > 0, 'Rules scrolls')
    await dragCardBar(page, 'Pinned', -40)
    const after = await heights(page)
    near(after.Rules, before.Rules, 'Rules')
    near(after.Pinned, before.Pinned - 40, 'Pinned')
    near(after.Mode, before.Mode, 'Mode')
    near(after.Mouse, before.Mouse + 40, 'Mouse')
  })

  it('shows every title bar in a window too short for the set heights, and gives the heights back', async () => {
    await openSolve()
    await showRecent(page)
    await dragCardBar(page, 'Pinned', 100)
    await dragCardBar(page, 'Mode', 60)
    const tall = await readDesk(page)
    await page.setViewportSize({ width: DESK_1600.width, height: 340 })
    const short = await readDesk(page)
    assert.deepEqual(dockedFaults(short), [])
    for (const name of ['Pinned', 'Mode', 'Recent']) assert.ok(short.cards[name].h >= SET_MIN_HEIGHT_PX - 1, `${name} is ${short.cards[name].h}px`)
    await page.setViewportSize(DESK_1600)
    assert.deepEqual(await readDesk(page), tall)
  })

  it('moves only the card dragged where a short window draws the set heights short', async () => {
    await openSolve()
    await showRecent(page)
    await dragCardBar(page, 'Pinned', 150)
    await dragCardBar(page, 'Mode', 100)
    await page.setViewportSize({ width: DESK_1600.width, height: 400 })
    const before = await heights(page)
    await dragCardBar(page, 'Mode', -30)
    const after = await heights(page)
    near(after.Pinned, before.Pinned, 'Pinned')
    near(after.Mode, before.Mode - 30, 'Mode')
    near(after.Recent, before.Recent + 30, 'Recent')
  })

  it('shrinks a set Pinned before it cuts Mode, which no drag has cut, in a shorter window', async () => {
    await openSolve()
    await dragCardBar(page, 'Pinned', 200)
    const { Pinned } = await heights(page)
    await page.setViewportSize({ width: DESK_1600.width, height: 500 })
    assert.equal(await overflow(page, 'Mode'), 0)
    assert.ok((await heights(page)).Pinned < Pinned, 'Pinned gave the room')
  })

  it('grows a card in a column that scrolls no further than its bar states, and saves the height drawn', async () => {
    await openSolve()
    for (const tool of (await listedTools(page)).slice(0, 14)) await useTool(page, tool)
    const past = () => page.locator('.ui-column-right').evaluate((node) => node.scrollHeight - node.clientHeight)
    await page.setViewportSize({ width: DESK_1600.width, height: 480 })
    await heights(page)
    // 20px too short for the cards' content.
    await page.setViewportSize({ width: DESK_1600.width, height: 480 + await past() - 20 })
    const before = await heights(page)
    near(await past(), 20, 'what the column holds past its end')
    const most = Number(await cardBar(page, 'Pinned').getAttribute('aria-valuemax'))
    await dragCardBar(page, 'Pinned', FAR_PX)
    const { Pinned } = await heights(page)
    assert.ok(most > before.Pinned, `the bar states ${most}px, Pinned was ${before.Pinned}px`)
    near(Pinned, most, 'Pinned')
    near((await savedSetting(page, 'layout')).heights.pins, Pinned, 'the saved height')
  })

  it('leaves a taller least height where the text is larger', async () => {
    await openSolve({ width: 2560, height: 1440 })
    await dragCardBar(page, 'Pinned', -FAR_PX)
    // At text scale 1.5: a 33px title bar and 78px of the body.
    near((await heights(page)).Pinned, 111, 'Pinned')
  })

  for (const [name, open] of [['solve', openSolve], ['Setter', openSetter]]) {
    it(`opens and scrolls the tool tree and the Character picker from a shrunk Mode card on the ${name} page`, async () => {
      await open()
      await useTool(page, { mode: 'number', submode: '1' })
      await showRecent(page)
      await dragCardBar(page, 'Mode', -FAR_PX)
      near((await heights(page)).Mode, SET_MIN_HEIGHT_PX, 'Mode')
      const mode = page.getByRole('region', { name: 'Mode', exact: true })
      const toggle = mode.getByRole('button', { name: 'Characters…' })
      await toggle.focus()
      assert.deepEqual(await cutIn(toggle), [], 'focus scrolled the Characters button into view')
      await toggle.click()
      const picker = page.getByRole('group', { name: 'Characters', exact: true })
      await picker.getByRole('button', { name: 'Greek', exact: true }).click()
      await settleTo(async () => (await picker.boundingBox()).height > 150, true, 'the picker is not cut to the card')
      const characters = picker.locator('.ui-characters-scroll')
      const room = await characters.boundingBox()
      await page.mouse.move(room.x + room.width / 2, room.y + room.height / 2)
      await wheelUntil(() => characters.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop < 1), true, 'the characters are scrolled to their end')
      await picker.getByRole('button', { name: 'α', exact: true }).click()
      await page.keyboard.press('Escape')

      await mode.getByRole('combobox', { name: 'Tool' }).click()
      const tree = mode.getByRole('tree', { name: 'Tools' })
      await mode.getByRole('button', { name: 'Everything', exact: true }).click()
      const box = await mode.locator('.ui-list').boundingBox()
      assert.ok(box.height > 150, `the tree's list is ${box.height}px`)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      const last = tree.getByRole('treeitem').last()
      await wheelUntil(() => last.evaluate((node) => node.contains(document.elementFromPoint(...(({ x, y, width, height }) => [x + width / 2, y + height / 2])(node.getBoundingClientRect())))), true, 'the tree\'s last tool is on show')
    })
  }

  it('shrinks the Setter page\'s Answer check and Mouse cards to their title bar and a row, and a set Answer check in a short window', async () => {
    await openSetter()
    const ids = await page.locator('.ui-column-left > section').evaluateAll((nodes) => nodes.filter((node) => node.offsetParent).map((node) => node.getAttribute('aria-label')))
    assert.deepEqual(ids, ['Rules', 'Mouse', 'Answer check'])
    const readHeight = (name) => page.getByRole('region', { name, exact: true }).evaluate((node) => node.offsetHeight)
    await dragCardBar(page, 'Mouse', -FAR_PX)
    near(await readHeight('Mouse'), SET_MIN_HEIGHT_PX, 'Mouse')
    await dragCardBar(page, 'Mouse', FAR_PX)
    near(await readHeight('Answer check'), SET_MIN_HEIGHT_PX, 'Answer check')
    await dragCardBar(page, 'Mouse', -FAR_PX)
    await moveCard(page, 'Answer check', 'above', 'Mouse')
    await dragCardBar(page, 'Answer check', 150)
    const set = await readHeight('Answer check')
    await page.setViewportSize({ width: DESK_1600.width, height: 400 })
    const column = page.locator('.ui-column-left')
    await settleTo(() => column.evaluate((node) => node.scrollHeight - node.clientHeight), 0, 'the column does not scroll')
    assert.ok(await readHeight('Answer check') < set, 'the set Answer check card gave the room')
  })
})

describe('folds with the page open in two tabs', () => {
  const fold = (page, name) => page.getByRole('button', { name: `Fold the ${name} card`, exact: true }).click()

  it('keeps the card the other tab folded, through a fold and a resize', async (t) => {
    const { context, page: first } = await openSolvePage(browser(), await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_RULES_PUZZLE), { contextOptions: { viewport: DESKTOP } })
    t.after(() => context.close())
    const second = await context.newPage()
    await second.goto(first.url())
    await waitForDesk(second)
    await fold(first, 'Mode')
    await fold(second, 'Pinned')
    const folded = async () => (await savedSetting(first, 'layout')).folded.sort()
    assert.deepEqual(await folded(), ['mode', 'pins'])
    // A smaller window saves the layout again.
    await first.setViewportSize(LAPTOP)
    // The desk saves a while after the resize, so on a busy machine the new width arrives late.
    await settleTo(async () => (await savedSetting(first, 'layout')).deskWidth < DESKTOP.width - 100, true, undefined, { patient: true })
    assert.deepEqual(await folded(), ['mode', 'pins'])
  })
})
