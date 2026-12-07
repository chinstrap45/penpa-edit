// The Setter page's Answer check card (#726, spec #723): the layers drawn on the Solution layer ticked the first time the card opens, the
// One answer / Several answers switch, each ticked layer's options, the two warnings and "Check what is drawn". Driven by clicks; the solve
// link the page writes is opened on `solve.html` and solved right and wrong.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { linkFromNewBoard, makeNumberSolveLink, openPenpa, openSolvePage, readCardsMenu, setTheme, setTool, toggleInCardsMenu, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { newBoardInPage } from './edit-share.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'

const browser = useBrowser()

const NUMBER_CELL = 1
const SHADED_CELL = 3
const hashOf = (link) => link.slice(link.indexOf('#'))
const card = (page) => page.getByRole('region', { name: 'Answer check' })
const layerBox = (page, name) => card(page).getByRole('checkbox', { name, exact: true })
const optionBox = (page, name) => card(page).getByRole('checkbox', { name })
const ticked = (page) => page.evaluate(() => engine.getAnswerCheck().ticked.slice().sort())
const links = (page) => page.evaluate(() => engine.getLinks())

async function drawAnswer (page, { number = true, shade = true } = {}) {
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
  await settleTo(() => page.evaluate(() => engine.getDrawnLayers()), [...(shade ? ['surface'] : []), ...(number ? ['number'] : [])])
}

describe('the Setter page\'s Answer check card', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await linkFromNewBoard(browser(), newBoardInPage)
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
  })
  afterEach(async () => { await opened?.context.close() })

  const openCard = async () => {
    await toggleInCardsMenu(page, 'Answer check')
    await card(page).waitFor()
  }

  // The solve link as the page writes it, opened on solve.html; the solver enters `digit` in the number cell, or shades the cell.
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

  it('is off the desk until the Cards menu shows it', async () => {
    assert.equal(await card(page).count(), 0)
    await openCard()
    assert.equal(await card(page).isVisible(), true)
  })

  it('ticks the drawn layers, marked drawn, the first time it opens, and the solve link then checks them', async () => {
    await drawAnswer(page)
    assert.deepEqual(await ticked(page), [], 'nothing is ticked before the card opens')
    await openCard()
    assert.equal(await layerBox(page, 'Shading').isChecked(), true)
    assert.equal(await layerBox(page, 'Numbers').isChecked(), true)
    assert.equal(await layerBox(page, 'Lines').isChecked(), false)
    assert.deepEqual(await card(page).locator('.ui-answer-drawn').evaluateAll((nodes) => nodes.map((node) => node.closest('li').textContent.replace('drawn', '').trim())), ['Shading', 'Numbers'])
    assert.deepEqual(await ticked(page), ['sol_number', 'sol_surface'])
    assert.equal(await page.evaluate(() => engine.getAnswerCheck().several), false)
    assert.equal(await solveWith((await links(page)).solve, []), false, 'a solve link with the check set is not solved by entering nothing')
  })

  it('passes a solve that matches the answer and fails one that differs, with One answer', async () => {
    await drawAnswer(page)
    await openCard()
    const { solve } = await links(page)
    assert.equal(await solveWith(solve, [{ digit: '2' }, { shade: true }]), true)
    assert.equal(await solveWith(solve, [{ digit: '3' }, { shade: true }]), false)
    assert.equal(await solveWith(solve, [{ digit: '2' }]), false)
  })

  it('passes a solve that matches any one answer and fails one that differs, with Several answers', async () => {
    await drawAnswer(page)
    await openCard()
    await card(page).getByRole('button', { name: 'Several answers' }).click()
    assert.deepEqual(await ticked(page), ['sol_or_number', 'sol_or_surface'])
    assert.equal(await page.evaluate(() => engine.getAnswerCheck().several), true)
    const { solve } = await links(page)
    assert.equal(await solveWith(solve, [{ digit: '2' }]), true, 'the numbers alone are one answer')
    assert.equal(await solveWith(solve, [{ shade: true }]), true, 'the shading alone is another')
    assert.equal(await solveWith(solve, [{ digit: '3' }]), false)
  })

  it('carries each tick across the switch where Penpa+ has the box and drops it where it has none', async () => {
    await drawAnswer(page)
    await openCard()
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
    await drawAnswer(page, { shade: false })
    await openCard()
    assert.equal(await optionBox(page, 'Match exact colours').count(), 0)
    await layerBox(page, 'Shading').check()
    assert.equal(await optionBox(page, 'Match exact colours').isVisible(), true)
    await layerBox(page, 'Shading').uncheck()
    assert.equal(await optionBox(page, 'Match exact colours').count(), 0)
  })

  it('warns on a layer drawn but not ticked and on one ticked with nothing drawn, each going when fixed', async () => {
    await drawAnswer(page, { shade: false })
    await openCard()
    await layerBox(page, 'Numbers').uncheck()
    await layerBox(page, 'Circles').check()
    const warnings = () => card(page).locator('.ui-answer-warn').allTextContents()
    assert.deepEqual(await warnings(), ['Drawn but not checked: solvers can leave it out.', 'Checked but nothing drawn: every solve must leave it empty.'])
    await layerBox(page, 'Numbers').check()
    await layerBox(page, 'Circles').uncheck()
    assert.deepEqual(await warnings(), [])
  })

  it('warns when something is drawn after the card opened', async () => {
    await openCard()
    await drawAnswer(page, { shade: false })
    await settleTo(() => card(page).locator('.ui-answer-warn').allTextContents(), ['Drawn but not checked: solvers can leave it out.'])
  })

  it('shows a layer whose only ticked box is its exact option as ticked, with the option under it', async () => {
    await drawAnswer(page, { shade: false })
    await page.evaluate(() => engine.setAnswerCheck({ ticked: ['sol_surface_exact'] }))
    await openCard()
    assert.equal(await layerBox(page, 'Shading').isChecked(), true)
    assert.equal(await optionBox(page, 'Match exact colours').isChecked(), true)
    assert.deepEqual(await ticked(page), ['sol_surface_exact'], 'opening the card left the check as it was')
  })

  it('resets the ticks to the drawn layers with Check what is drawn', async () => {
    await drawAnswer(page)
    await openCard()
    await layerBox(page, 'Numbers').uncheck()
    await layerBox(page, 'Walls').check()
    await card(page).getByRole('button', { name: 'Check what is drawn' }).click()
    assert.deepEqual(await ticked(page), ['sol_number', 'sol_surface'])
  })

  it('leaves the ticks of an edit link that already has an answer check alone when the card first opens', async () => {
    await drawAnswer(page)
    await openCard()
    await layerBox(page, 'Shading').uncheck()
    const { edit } = await links(page)
    const again = await openPenpa(browser(), hashOf(edit), { edit: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(again.page)
      await toggleInCardsMenu(again.page, 'Answer check')
      await card(again.page).waitFor()
      assert.deepEqual(await ticked(again.page), ['sol_number'])
      assert.equal(await layerBox(again.page, 'Shading').isChecked(), false)
    } finally {
      await again.context.close()
    }
  })

  it('draws in both themes without a page error', async () => {
    await drawAnswer(page)
    await openCard()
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
    } finally {
      await solve.context.close()
    }
  })
})
