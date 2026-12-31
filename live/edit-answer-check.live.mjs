import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { makeNumberSolveLink, openPenpa, openSolvePage, setTheme, setTool, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { setSize } from './board-coordinates.mjs'
import { cellPixel, clickCell, placePixels } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'
import { editLinkOfNewBoard, hashOf, setVersionInPage } from './setter-page.mjs'
import { readCardsMenu, toggleInCardsMenu } from './cards-menu.mjs'

const browser = useBrowser()

const NUMBER_CELL = 1
const SHADED_CELL = 3
// An outline this close to its mark's centre counts as on it.
const OUTLINE_SLACK_PX = 2
const card = (page) => page.getByRole('region', { name: 'Answer check' })
const foldOf = (page) => card(page).locator('details.ui-answer-layers')
const status = (page) => card(page).locator('.ui-answer-status > span')
const tickDrawn = (page) => card(page).getByRole('button', { name: 'Tick drawn layers' })
const isUnfolded = (page) => foldOf(page).evaluate((node) => node.open)
// Unfolds the layer list unless it is open already, as a new warning leaves it.
async function openLayers (page) {
  if (!await isUnfolded(page)) {
    await card(page).locator('summary').click()
  }
}
const layerBox = (page, name) => card(page).getByRole('checkbox', { name, exact: true })
const optionBox = (page, name) => card(page).getByRole('checkbox', { name })
const ticked = (page) => page.evaluate(() => engine.getAnswerCheck().ticked.slice().sort())
const links = (page) => page.evaluate(() => engine.getLinks())
const drawnLayers = (page) => page.evaluate(() => engine.getDrawnLayers().slice().sort())

async function drawAnswer (page, { number = true, shade = true } = {}) {
  const added = [...(number ? ['number'] : []), ...(shade ? ['surface'] : [])]
  const want = [...new Set([...await drawnLayers(page), ...added])].sort()
  await page.getByRole('radio', { name: 'Solution', exact: true }).click()
  if (number) {
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, NUMBER_CELL)
    await page.keyboard.press('2')
  }
  if (shade) {
    await setTool(page, { mode: 'surface' })
    await clickCell(page, SHADED_CELL)
  }
  await settleTo(() => drawnLayers(page), want)
}

describe('the Setter page\'s Answer check card', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4 })
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
  })
  afterEach(async () => { await opened?.context.close() })

  // Drawn with the card closed, so its first look at the puzzle finds every layer drawn.
  const closeCard = () => toggleInCardsMenu(page, 'Answer check')
  const openCard = async () => {
    await toggleInCardsMenu(page, 'Answer check')
    await card(page).waitFor()
  }
  async function drawAnswerUnseen (options) {
    await closeCard()
    await drawAnswer(page, options)
    await openCard()
    await openLayers(page)
  }

  async function solveWith (link, entries) {
    const solve = await openSolvePage(browser(), hashOf(link))
    try {
      for (const entry of entries) {
        if (entry.digit) {
          await setTool(solve.page, { mode: 'number', submode: '1' })
          await clickCell(solve.page, NUMBER_CELL)
          await solve.page.keyboard.press(entry.digit)
        } else {
          await setTool(solve.page, { mode: 'surface' })
          await clickCell(solve.page, SHADED_CELL)
        }
      }
      return await settle(() => solve.page.evaluate(() => engine.getState().solved), true)
    } finally {
      await solve.context.close()
    }
  }

  it('keeps a check the other tab unticked, though this tab has not listed its puzzle', async () => {
    const other = await opened.context.newPage()
    await other.goto(page.url().split('#')[0])
    await waitForDesk(other)
    await drawAnswer(other, { shade: false })
    await settleTo(() => ticked(other), ['sol_number'])
    await openLayers(other)
    await layerBox(other, 'Numbers').uncheck()
    await other.evaluate(() => engine.savedPuzzles.whenWritten())
    const copy = await other.evaluate(() => engine.savedPuzzles.currentId())
    await drawAnswer(page, { shade: false })
    await settleTo(() => ticked(page), ['sol_number'])
    await Promise.all([other.waitForEvent('load'), other.evaluate((id) => { engine.savedPuzzles.open(id) }, copy)])
    await waitForDesk(other)
    await card(other).waitFor()
    assert.equal(await other.evaluate(() => engine.savedPuzzles.currentId()), copy)
    assert.deepEqual(await ticked(other), [])
  })

  it('names the maths signs as the Mode tree does', async () => {
    await page.getByRole('radio', { name: 'Solution', exact: true }).click()
    await setTool(page, { mode: 'symbol', submode: 'math' })
    await clickCell(page, NUMBER_CELL)
    await page.keyboard.press('1')
    await openLayers(page)
    await layerBox(page, 'Maths signs').waitFor()
  })

  it('is on the desk from the start, and ticks the first layer drawn while it shows', async () => {
    assert.equal(await card(page).isVisible(), true)
    await drawAnswer(page, { shade: false })
    await settleTo(() => ticked(page), ['sol_number'])
  })

  it('ticks the drawn layers only once for a puzzle, so a setter\'s unticking stays through a reload', async () => {
    await drawAnswer(page, { shade: false })
    await settleTo(() => ticked(page), ['sol_number'])
    await openLayers(page)
    await layerBox(page, 'Numbers').uncheck()
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.reload()
    await waitForDesk(page)
    assert.equal(await card(page).isVisible(), true)
    assert.deepEqual(await ticked(page), [], 'the setter\'s own choice stays')
  })

  it('ticks the drawn layers, marked drawn, the first time it shows them, and the solve link then checks them', async () => {
    await closeCard()
    await drawAnswer(page)
    assert.deepEqual(await ticked(page), [], 'nothing is ticked while the card is closed')
    await openCard()
    await openLayers(page)
    assert.equal(await layerBox(page, 'Shading').isChecked(), true)
    assert.equal(await layerBox(page, 'Numbers').isChecked(), true)
    assert.equal(await layerBox(page, 'Lines').isChecked(), false)
    assert.deepEqual(await card(page).locator('.ui-answer-drawn').evaluateAll((nodes) => nodes.map((node) => node.closest('li').textContent.replace('drawn', '').trim())), ['Shading', 'Numbers'])
    assert.deepEqual(await ticked(page), ['sol_number', 'sol_surface'])
    assert.equal(await page.evaluate(() => engine.getAnswerCheck().several), false)
    const { solve } = await links(page)
    assert.equal(await solveWith(solve, []), false, 'not solved by entering nothing')
    assert.equal(await solveWith(solve, [{ digit: '2' }, { shade: true }]), true, 'solved by entering the answer, so the link carries the check')
  })

  it('passes a solve that matches the answer and fails one that differs, with One answer', async () => {
    await drawAnswerUnseen()
    const { solve } = await links(page)
    assert.equal(await solveWith(solve, [{ digit: '2' }, { shade: true }]), true)
    assert.equal(await solveWith(solve, [{ digit: '3' }, { shade: true }]), false)
    assert.equal(await solveWith(solve, [{ digit: '2' }]), false)
  })

  it('passes a solve that matches any one answer and fails one that differs, with Several answers', async () => {
    await drawAnswerUnseen()
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.deepEqual(await ticked(page), ['sol_or_number', 'sol_or_surface'])
    assert.equal(await page.evaluate(() => engine.getAnswerCheck().several), true)
    const { solve } = await links(page)
    assert.equal(await solveWith(solve, [{ digit: '2' }]), true, 'the numbers alone are one answer')
    assert.equal(await solveWith(solve, [{ shade: true }]), true, 'the shading alone is another')
    assert.equal(await solveWith(solve, [{ digit: '3' }]), false)
  })

  it('carries each tick across the switch where Penpa+ has the box and drops it where it has none', async () => {
    await drawAnswerUnseen()
    await optionBox(page, 'Match exact colours').check()
    await layerBox(page, 'Lines').check()
    await optionBox(page, 'Ignore line segments given in the puzzle').check()
    assert.deepEqual(await ticked(page), ['sol_ignoreloopline', 'sol_loopline', 'sol_number', 'sol_surface', 'sol_surface_exact'])
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.deepEqual(await ticked(page), ['sol_or_loopline', 'sol_or_number', 'sol_or_surface', 'sol_or_surface_exact'])
    assert.equal(await optionBox(page, 'Ignore line segments given in the puzzle').count(), 0, 'Several answers has no such box')
    await card(page).getByRole('button', { name: 'One answer' }).click()
    assert.deepEqual(await ticked(page), ['sol_loopline', 'sol_number', 'sol_surface', 'sol_surface_exact'])
  })

  it('shows a ticked layer\'s options under it and hides them while it is unticked', async () => {
    await drawAnswerUnseen({ shade: false })
    assert.equal(await optionBox(page, 'Match exact colours').count(), 0)
    await layerBox(page, 'Shading').check()
    assert.equal(await optionBox(page, 'Match exact colours').isVisible(), true)
    await layerBox(page, 'Shading').uncheck()
    assert.equal(await optionBox(page, 'Match exact colours').count(), 0)
  })

  it('warns on a layer drawn but not ticked and on one ticked with nothing drawn, each going when fixed', async () => {
    await drawAnswerUnseen({ shade: false })
    await layerBox(page, 'Numbers').uncheck()
    await layerBox(page, 'Circles').check()
    const warnings = () => card(page).locator('.ui-answer-warn').allTextContents()
    assert.deepEqual(await warnings(), ['Drawn but not checked: solvers can leave it out.', 'Checked but nothing drawn: every solve must leave it empty.'])
    await layerBox(page, 'Numbers').check()
    await layerBox(page, 'Circles').uncheck()
    assert.deepEqual(await warnings(), [])
  })

  it('warns on a layer drawn after the card ticked the first one', async () => {
    await drawAnswer(page, { shade: false })
    await settleTo(() => ticked(page), ['sol_number'], 'the layer drawn first was ticked', { patient: true })
    await drawAnswer(page, { number: false })
    await settleTo(() => card(page).locator('.ui-answer-warn').allTextContents(), ['Drawn but not checked: solvers can leave it out.'])
    assert.deepEqual(await ticked(page), ['sol_number'], 'only the layer drawn first was ticked')
  })

  it('shows a layer whose only ticked box is its exact option as ticked, with the option under it', async () => {
    await closeCard()
    await drawAnswer(page, { shade: false })
    await page.evaluate(() => engine.setAnswerCheck({ ticked: ['sol_surface_exact'] }))
    await openCard()
    await openLayers(page)
    assert.equal(await layerBox(page, 'Shading').isChecked(), true)
    assert.equal(await optionBox(page, 'Match exact colours').isChecked(), true)
    assert.deepEqual(await ticked(page), ['sol_surface_exact'], 'opening the card left the check as it was')
  })

  it('shows the status and the folded list on a blank puzzle, with no Tick button', async () => {
    assert.equal(await status(page).textContent(), 'No answer check. Nothing drawn on the Solution layer yet.')
    assert.equal(await card(page).locator('summary').textContent(), 'All layers (15)')
    assert.equal(await isUnfolded(page), false)
    assert.equal(await layerBox(page, 'Shading').isVisible(), false)
    assert.equal(await tickDrawn(page).count(), 0)
  })

  it('shows Tick drawn layers once one layer is drawn, and it ticks that layer', async () => {
    await drawAnswer(page, { shade: false })
    await settleTo(() => ticked(page), ['sol_number'])
    assert.equal(await tickDrawn(page).count(), 0, 'no drawn layer is unticked')
    await openLayers(page)
    await layerBox(page, 'Numbers').uncheck()
    assert.equal(await status(page).textContent(), 'No answer check.')
    await tickDrawn(page).click()
    assert.deepEqual(await ticked(page), ['sol_number'])
    assert.equal(await status(page).textContent(), 'Checks 1 layer.')
  })

  it('keeps the list open once the setter unfolds it, through a redraw of the card', async () => {
    await openLayers(page)
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.equal(await isUnfolded(page), true)
  })

  it('opens the list for a new warning after the setter folded it', async () => {
    await openLayers(page)
    await card(page).locator('summary').click()
    await drawAnswer(page, { shade: false })
    await settleTo(() => ticked(page), ['sol_number'], 'the layer drawn first was ticked', { patient: true })
    await drawAnswer(page, { number: false })
    await settleTo(() => isUnfolded(page), true)
  })

  it('keeps the list folded over a warning the setter folded away', async () => {
    await drawAnswerUnseen({ shade: false })
    await layerBox(page, 'Numbers').uncheck()
    assert.equal(await isUnfolded(page), true)
    await card(page).locator('summary').click()
    await layerBox(page, 'Numbers').waitFor({ state: 'hidden' })
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.equal(await isUnfolded(page), false, 'the warning stands and the list stays folded')
    await tickDrawn(page).click()
    assert.equal(await isUnfolded(page), false)
  })

  it('opens the list by itself when a drawn layer is left unticked', async () => {
    await drawAnswer(page, { shade: false })
    await settleTo(() => ticked(page), ['sol_number'], 'the layer drawn first was ticked', { patient: true })
    assert.equal(await isUnfolded(page), false)
    await drawAnswer(page, { number: false })
    await settleTo(() => isUnfolded(page), true)
  })

  it('shows the whole folded card at 1366x768 on a blank puzzle', async () => {
    await page.setViewportSize({ width: 1366, height: 768 })
    const fits = () => card(page).evaluate((node) => {
      const body = node.querySelector('.ui-body')
      return body.scrollHeight <= body.clientHeight && node.getBoundingClientRect().bottom <= window.innerHeight
    })
    await settleTo(fits, true)
  })

  it('resets the ticks to the drawn layers with Tick drawn layers', async () => {
    await drawAnswerUnseen()
    await layerBox(page, 'Numbers').uncheck()
    await layerBox(page, 'Walls').check()
    await tickDrawn(page).click()
    await settleTo(() => tickDrawn(page).count(), 0)
    assert.deepEqual(await ticked(page), ['sol_number', 'sol_surface'])
  })

  it('leaves the ticks of an edit link that already has an answer check alone when the card first shows it', async () => {
    await drawAnswerUnseen()
    await layerBox(page, 'Shading').uncheck()
    const again = await reopen(page)
    try {
      assert.deepEqual(await ticked(again.page), ['sol_number'])
      assert.equal(await layerBox(again.page, 'Shading').isChecked(), false)
    } finally {
      await again.context.close()
    }
  })

  // The edit link `from` writes now, open with the card showing.
  async function reopen (from) {
    const { edit } = await links(from)
    const again = await openPenpa(browser(), hashOf(edit), { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(again.page)
    await card(again.page).waitFor()
    await openLayers(again.page)
    return again
  }

  // The card on the board of the edit link that holds `ids`, ticked by engine calls where the card has no box for it.
  async function openWithCheck (ids, { version } = {}) {
    if (version) await page.evaluate(setVersionInPage, version)
    await page.evaluate((ids) => engine.setAnswerCheck({ ticked: ids }), ids)
    return reopen(page)
  }
  const borderOption = 'Ignore edges on the grid border and givens'

  it('says that Several answers passes on any one ticked layer, by cell and past the givens', async () => {
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.equal(await card(page).locator('.ui-answer-hint').innerText(),
      'A solve passes when any one ticked layer matches, not all of them. Symbols count by cell, whatever the variant (maths signs keep theirs). ' +
      'Given lines and edges are ignored. A “Match exact” option adds another way to pass; it does not make the check stricter.')
  })

  it('says a tick on a layer with nothing drawn does nothing with Several answers', async () => {
    await drawAnswerUnseen({ shade: false })
    await layerBox(page, 'Walls').check()
    const warnings = () => card(page).locator('.ui-answer-warn').allInnerTexts()
    assert.deepEqual(await warnings(), ['Checked but nothing drawn: every solve must leave it empty.'])
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.deepEqual(await warnings(), ['Checked but nothing drawn: with Several answers this tick does nothing.'])
  })

  for (const [id, layerName, optionName, version] of [
    ['sol_ignoreloopline', 'Lines', 'Ignore line segments given in the puzzle'],
    ['sol_ignoreborder', 'Edges', borderOption, [2, 26, 20]]
  ]) {
    it(`counts ${layerName} where a link ticks only "${optionName}", and shows the option`, async () => {
      const again = await openWithCheck([id], { version })
      try {
        assert.equal(await status(again.page).innerText(), 'Checks 1 layer.')
        assert.equal(await layerBox(again.page, layerName).isChecked(), true)
        assert.equal(await optionBox(again.page, optionName).isChecked(), true)
        await optionBox(again.page, optionName).uncheck()
        assert.equal(await layerBox(again.page, layerName).isChecked(), true, 'unticking the option keeps the layer')
      } finally {
        await again.context.close()
      }
    })

    it(`keeps ${layerName} checked with Several answers where a link ticks only "${optionName}"`, async () => {
      const again = await openWithCheck([id], { version })
      try {
        await card(again.page).getByRole('button', { name: 'Several answers' }).click()
        assert.deepEqual(await ticked(again.page), [layerName === 'Lines' ? 'sol_or_loopline' : 'sol_or_loopedge'])
      } finally {
        await again.context.close()
      }
    })
  }

  it('offers to ignore border and given edges only where that changes the check, and keeps a tick it hides', async () => {
    const old = await openWithCheck(['sol_loopedge'], { version: [2, 26, 20] })
    try {
      assert.equal(await optionBox(old.page, borderOption).count(), 1, 'a puzzle of version 2.26.20')
      await optionBox(old.page, 'Match exact edge styles').check()
      assert.equal(await optionBox(old.page, borderOption).count(), 0, 'exact styles never ignore them')
    } finally {
      await old.context.close()
    }
    const now = await openWithCheck(['sol_loopedge', 'sol_ignoreborder'], { version: [2, 26, 21] })
    try {
      assert.equal(await optionBox(now.page, borderOption).count(), 0, 'a newer puzzle ignores them by itself')
      await layerBox(now.page, 'Numbers').check()
      const after = await reopen(now.page)
      try {
        assert.deepEqual(await ticked(after.page), ['sol_ignoreborder', 'sol_loopedge', 'sol_number'])
      } finally {
        await after.context.close()
      }
    } finally {
      await now.context.close()
    }
  })

  const skippedLine = () => card(page).locator('.ui-answer-unchecked > span')
  const showButton = () => card(page).getByRole('button', { name: 'Show' })
  const ONE_SKIPPED = '1 mark on the Solution layer isn\'t checked'
  const skipped = (count) => `${count} marks on the Solution layer aren't checked`
  const skippedText = async () => (await skippedLine().allTextContents()).join()
  const onSolution = () => page.getByRole('radio', { name: 'Solution', exact: true }).click()
  async function tickLayers (...names) {
    await openLayers(page)
    for (const name of names) {
      await layerBox(page, name).check()
    }
  }
  async function drag (from, to) {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await page.mouse.up()
  }
  // The two ends of a cell's top edge.
  const topEdge = (cell) => placePixels(page, [{ cell, dx: -0.5, dy: -0.5 }, { cell, dx: 0.5, dy: -0.5 }])
  const between = async (a, b) => {
    const [from, to] = [await cellPixel(page, a), await cellPixel(page, b)]
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  }
  async function digit (cell, style, key = '2') {
    await setTool(page, { mode: 'number', submode: '1', style })
    await clickCell(page, cell)
    await page.keyboard.press(key)
  }
  async function shade (cell, style) {
    await setTool(page, { mode: 'surface', style })
    await clickCell(page, cell)
  }
  async function line (a, b, style) {
    await setTool(page, { mode: 'line', submode: '1', style })
    await drag(await cellPixel(page, a), await cellPixel(page, b))
  }
  async function edge (cell, style) {
    await setTool(page, { mode: 'lineE', submode: '1', style })
    await drag(...await topEdge(cell))
  }
  async function cross (mode) {
    await setTool(page, { mode, submode: '4' })
    const at = mode === 'line' ? await between(8, 9) : await between(12, 13)
    await page.mouse.click(at.x, at.y)
  }

  const SKIPPED_EXAMPLES = [
    ['a black digit', 'Numbers', () => digit(NUMBER_CELL, 1)],
    ['a corner note', 'Numbers', async () => {
      await setTool(page, { mode: 'sudoku', submode: '2' })
      await clickCell(page, NUMBER_CELL)
      await page.keyboard.press('2')
    }],
    ['shading in another colour', 'Shading', () => shade(SHADED_CELL, 2)],
    ['a black line', 'Lines', () => line(4, 5, 2)],
    ['a black edge', 'Edges', () => edge(10, 2)],
    ['an × mark', 'Lines', () => cross('line')]
  ]
  for (const [name, layerName, draw] of SKIPPED_EXAMPLES) {
    it(`says ${name} in a ticked layer is not checked, until it is taken off`, async () => {
      await tickLayers(layerName)
      assert.equal(await skippedText(), '')
      await onSolution()
      await draw()
      await settleTo(skippedText, ONE_SKIPPED, undefined, { patient: true })
      await page.evaluate(() => engine.undo())
      await settleTo(skippedText, '')
    })
  }

  it('takes a mark out of the count when a ticked exact option covers it, and follows the switch', async () => {
    await tickLayers('Shading')
    await onSolution()
    await shade(SHADED_CELL, 2)
    await digit(NUMBER_CELL, 1)
    await settleTo(skippedText, ONE_SKIPPED, 'the unticked Numbers are not counted')
    await optionBox(page, 'Match exact colours').check()
    assert.equal(await skippedText(), '')
    await layerBox(page, 'Numbers').check()
    assert.equal(await skippedText(), ONE_SKIPPED)
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.equal(await skippedText(), ONE_SKIPPED)
    await layerBox(page, 'Numbers').uncheck()
    assert.equal(await skippedText(), '')
  })

  it('does not count a digit over a given one', async () => {
    await digit(NUMBER_CELL, 1)
    await onSolution()
    await tickLayers('Numbers')
    await digit(NUMBER_CELL, 1, '3')
    await digit(2, 1)
    await settleTo(skippedText, ONE_SKIPPED, 'only the digit off the given is counted')
  })

  // Found and measured in one evaluate: the page replaces the outlines, and a node off the page measures 0,0.
  const outlineBoxes = () => page.evaluate(() => [...document.querySelectorAll('.ui-mark-outline')].map((node) => node.getBoundingClientRect().toJSON()))

  // Each outline's centre against the centre of the mark it should be on.
  async function outlinesAgainst (marks) {
    const want = []
    for (const mark of marks) {
      want.push(await mark())
    }
    const got = (await outlineBoxes()).map(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))
    const rounded = (places) => places.map(({ x, y }) => `${Math.round(x / 3)},${Math.round(y / 3)}`).sort()
    const near = got.length === want.length && want.every((at) => got.some((o) => Math.hypot(o.x - at.x, o.y - at.y) < OUTLINE_SLACK_PX))
    return near || { got: rounded(got), want: rounded(want) }
  }

  it('outlines exactly the counted marks while Show is on, also while zoomed and scrolled', async () => {
    await tickLayers('Shading', 'Lines', 'Edges')
    await onSolution()
    await shade(SHADED_CELL, 2)
    await shade(0, 1)
    await line(4, 5, 2)
    await edge(10, 2)
    await settleTo(skippedText, skipped(3), undefined, { patient: true })
    const marks = [
      () => cellPixel(page, SHADED_CELL),
      () => between(4, 5),
      async () => {
        const [from, to] = await topEdge(10)
        return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
      }
    ]
    assert.equal(await page.locator('.ui-mark-outline').count(), 0)
    await showButton().click()
    await settleTo(() => outlinesAgainst(marks), true)
    const [{ cellSize: cell }] = await placePixels(page, [{ cell: 0 }])
    const sizes = await outlineBoxes()
    assert.equal(sizes.filter(({ width, height }) => Math.min(width, height) < cell / 2).length, 2, 'the line and the edge are outlined thin')
    const boardBody = page.locator('.ui-card-board .ui-body')
    const zoomIn = page.getByRole('button', { name: 'Zoom in' })
    const overflows = () => boardBody.evaluate((node) => node.scrollWidth > node.clientWidth + 40 && node.scrollHeight > node.clientHeight + 40)
    while (!await overflows() && await zoomIn.isEnabled()) {
      await zoomIn.click()
    }
    await settleTo(() => outlinesAgainst(marks), true, 'zoomed')
    const scrolled = await boardBody.evaluate((node) => {
      const from = [node.scrollLeft, node.scrollTop]
      node.scrollLeft = from[0] > 40 ? from[0] - 40 : from[0] + 40
      node.scrollTop = from[1] > 40 ? from[1] - 40 : from[1] + 40
      return node.scrollLeft !== from[0] && node.scrollTop !== from[1]
    })
    assert.equal(scrolled, true, 'the board scrolled')
    await settleTo(() => outlinesAgainst(marks), true, 'scrolled')
    await shade(1, 2)
    await settleTo(() => outlinesAgainst([...marks, () => cellPixel(page, 1)]), true, 'a new mark is outlined')
    await showButton().click()
    assert.equal(await page.locator('.ui-mark-outline').count(), 0)
  })

  it('moves the outlines with a flipped board, and with the coordinates\' gutter while zoomed', async () => {
    await tickLayers('Shading')
    await onSolution()
    await shade(SHADED_CELL, 2)
    await showButton().click()
    // A flip keeps each cell's place in the list of cells.
    const mark = [() => cellPixel(page, SHADED_CELL)]
    await settleTo(() => outlinesAgainst(mark), true)
    const unflipped = await mark[0]()
    await page.evaluate(() => engine.transform('flipHorizontal'))
    assert.notDeepEqual(await mark[0](), unflipped, 'the flip moved the mark')
    await settleTo(() => outlinesAgainst(mark), true, 'flipped')
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await settleTo(() => outlinesAgainst(mark), true, 'zoomed')
    // At the default label size the gutter lies within Penpa+'s own margin and shifts the marks by a pixel, which the outlines'
    // tolerance takes for none.
    await setSize(page, await page.evaluate(() => window.settingsStore.LABEL_SIZE_RANGE.max))
    for (let i = 0; i < 4; i++) {
      const before = await mark[0]()
      await page.evaluate(() => window.boardView.setWanted('coordinates', !window.boardView.isWanted('coordinates')))
      const after = await mark[0]()
      assert.ok(Math.hypot(after.x - before.x, after.y - before.y) > 2 * OUTLINE_SLACK_PX, `the gutter moved the board: ${JSON.stringify([before, after])}`)
      // Two frames on, not settled: a later board change would redraw the outlines and hide one left behind.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.equal(await outlinesAgainst(mark), true, `with the gutter changed ${i + 1} times`)
    }
  })

  it('switches Show by keyboard, says whether it is on, and leaves the puzzle as it was', async () => {
    await tickLayers('Numbers')
    await onSolution()
    await digit(NUMBER_CELL, 1)
    await settleTo(skippedText, ONE_SKIPPED)
    const puzzle = () => page.evaluate(() => ({
      // Not the replay link, which holds the time.
      links: [engine.getLinks().edit, engine.getLinks().solve], undo: engine.getState().historyLength, image: document.getElementById('canvas').toDataURL()
    }))
    const before = await puzzle()
    await showButton().focus()
    await page.keyboard.press('Enter')
    await card(page).getByRole('button', { name: 'Show', pressed: true }).waitFor()
    assert.equal(await page.locator('.ui-mark-outline').count(), 1)
    assert.deepEqual(await puzzle(), before)
    await page.keyboard.press('Space')
    await card(page).getByRole('button', { name: 'Show', pressed: false }).waitFor()
    assert.equal(await page.locator('.ui-mark-outline').count(), 0)
  })

  it('takes the outline off with the card', async () => {
    await tickLayers('Numbers')
    await onSolution()
    await digit(NUMBER_CELL, 1)
    await showButton().click()
    assert.equal(await page.locator('.ui-mark-outline').count(), 1)
    await closeCard()
    await settleTo(() => page.locator('.ui-mark-outline').count(), 0)
    await openCard()
    await settleTo(() => page.locator('.ui-mark-outline').count(), 1)
  })

  it('draws in both themes without a page error', async () => {
    await drawAnswerUnseen()
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme)
      assert.equal(await card(page).isVisible(), true, theme)
    }
    assert.deepEqual(opened.errors, [])
  })
})

describe('the Cards menu on the solve page', () => {
  it('has no Answer check card', async () => {
    const solve = await openSolvePage(browser(), await makeNumberSolveLink(browser()))
    try {
      assert.equal((await readCardsMenu(solve.page)).some((item) => item.name === 'Answer check'), false)
      assert.equal(await solve.page.getByRole('region', { name: 'Answer check' }).count(), 0)
      await assert.rejects(solve.page.evaluate(() => engine.getUncheckedMarks()), /getUncheckedMarks/)
    } finally {
      await solve.context.close()
    }
  })
})
