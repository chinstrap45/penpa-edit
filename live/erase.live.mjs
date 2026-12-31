// Erasing from the Mode card and the Grid menu (#1083). Node sees the engine's erase (test/engine-erase.test.mjs), not which
// erased grid lines are the link's own, the buttons' labels and disabled state, or the saved progress.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chooseSetterItem, controlButton, markCountsInPage, openSolvePage, openPenpa, setterMenuItem, setTool, storedSolveProgress, useBrowser, waitForDesk } from './page.mjs'
import { cellPixel } from './replay.mjs'
import { editLinkOfNewBoard, reopen } from './setter-page.mjs'
import { settleTo } from './settle.mjs'
import { givenMarksLinkInPage, linkFromNewBoard, newBoardSolveLink } from './boards.mjs'

/* global engine */

const browser = useBrowser()

const modeCard = (page) => page.getByRole('region', { name: 'Mode' })
const eraseButton = (page, name) => modeCard(page).getByRole('button', { name, exact: true })
const shownEraseButtons = (page) => modeCard(page).locator('.ui-erase-btn').filter({ visible: true }).allTextContents()

const marks = (page, layer) => page.evaluate(markCountsInPage, layer)

async function click (page, cell) {
  const { x, y } = await cellPixel(page, cell)
  await page.mouse.click(x, y)
}

// Drags from the top left corner of `cell` to that of the next, which erases the grid line between them.
async function eraseLine (page, cell) {
  const from = await cellPixel(page, cell)
  const to = await cellPixel(page, cell + 1)
  const half = (to.x - from.x) / 2
  await page.mouse.move(from.x - half, from.y - half)
  await page.mouse.down()
  await page.mouse.move(to.x - half, to.y - half, { steps: 4 })
  await page.mouse.up()
}

// Drags down from the top right corner of `cell`, which erases the grid line on its right, or brings it back.
async function eraseDown (page, cell) {
  const here = await cellPixel(page, cell - 1)
  const next = await cellPixel(page, cell)
  const half = (next.x - here.x) / 2
  await page.mouse.move(here.x + half, here.y - half)
  await page.mouse.down()
  await page.mouse.move(here.x + half, here.y + half, { steps: 4 })
  await page.mouse.up()
}

async function drawOwnMarks (page) {
  await setTool(page, { mode: 'surface' })
  await click(page, 14)
  await setTool(page, { mode: 'number', submode: '1' })
  await click(page, 15)
  await page.keyboard.press('5')
  await setTool(page, { mode: 'lineE', submode: '5' })
  await eraseLine(page, 20)
}

const GIVENS = { number: 1, surface: 1, erased: 1 }

// Opens the solve page on a board with givens, and closes it after `act`.
async function onGivenBoard (act) {
  const { page, context } = await openSolvePage(browser(), await linkFromNewBoard(browser(), givenMarksLinkInPage))
  try {
    await act(page)
  } finally {
    await context.close()
  }
}

async function eraseAllMine (page) {
  await eraseButton(page, 'Erase all my marks').click()
  assert.deepEqual([await marks(page, 'pu_a'), await marks(page, 'pu_q')], [{ number: 0, surface: 0, erased: 0 }, GIVENS])
}

describe('erasing on the solve page', () => {
  it('clears the tool\'s marks or all the solver\'s, never a given, and saves what is left', async () => {
    const query = await linkFromNewBoard(browser(), givenMarksLinkInPage)
    const { page, context } = await openSolvePage(browser(), query)
    try {
      await setTool(page, { mode: 'surface' })
      await settleTo(() => eraseButton(page, 'Erase all shading').isDisabled(), true, 'a given is nothing to erase')
      await settleTo(() => eraseButton(page, 'Erase all my marks').isDisabled(), true)
      await drawOwnMarks(page)
      // The givens' erased line is in the Problem layer beside the solver's.
      assert.deepEqual([await marks(page, 'pu_a'), await marks(page, 'pu_q')], [{ number: 1, surface: 1, erased: 0 }, { ...GIVENS, erased: 2 }])

      await setTool(page, { mode: 'surface' })
      await eraseButton(page, 'Erase all shading').click()
      assert.deepEqual(await marks(page, 'pu_a'), { number: 1, surface: 0, erased: 0 })
      await page.evaluate(() => engine.undo())

      await setTool(page, { mode: 'lineE', submode: '5' })
      await eraseButton(page, 'Restore all grid lines').click()
      assert.deepEqual(await marks(page, 'pu_q'), GIVENS)
      await page.evaluate(() => engine.undo())

      const savedLink = async () => (await storedSolveProgress(page))?.link
      const beforeErase = await savedLink()
      await eraseButton(page, 'Erase all my marks').click()
      const erased = [{ number: 0, surface: 0, erased: 0 }, GIVENS]
      assert.deepEqual([await marks(page, 'pu_a'), await marks(page, 'pu_q')], erased)
      await settleTo(() => eraseButton(page, 'Erase all my marks').isDisabled(), true)

      await settleTo(async () => await savedLink() !== beforeErase, true, 'the erase is saved')
      await reopen(page, page.url())
      assert.deepEqual([await marks(page, 'pu_a'), await marks(page, 'pu_q')], erased)
      await page.evaluate(() => engine.undo())
      assert.deepEqual([await marks(page, 'pu_a'), await marks(page, 'pu_q')], [{ number: 1, surface: 1, erased: 0 }, { ...GIVENS, erased: 2 }])
    } finally {
      await context.close()
    }
  })

  // A line erased and then brought back with the same drag, then erased again, is still what it was before: a given.
  it('after a resize moves the cells, still tells the solver\'s erased lines from the givens', () => onGivenBoard(async (page) => {
    await drawOwnMarks(page)
    // The given erased line runs down the right of the first cell: two drags along it bring it back and erase it again.
    await eraseDown(page, 1)
    await eraseDown(page, 1)
    await page.evaluate(() => engine.changeSize('left', 1))
    await eraseButton(page, 'Restore all grid lines').click()
    assert.deepEqual(await marks(page, 'pu_q'), GIVENS)
  }))

  it('after a restart empties the history, takes the link\'s word for which erased lines are givens', () => onGivenBoard(async (page) => {
    await drawOwnMarks(page)
    await page.evaluate(() => engine.restart())
    await eraseAllMine(page)
  }))

  it('erases the solver\'s own lines on a page opened from a copy of the solve', () => onGivenBoard(async (page) => {
    await drawOwnMarks(page)
    const copy = await page.evaluate(() => engine.getCloneLink())
    await reopen(page, new URL(copy, page.url()).href)
    await eraseAllMine(page)
  }))

  it('changes nothing while the board is paused, and refuses a scope it does not know', () => onGivenBoard(async (page) => {
    await drawOwnMarks(page)
    await page.evaluate(() => engine.pauseTimer())
    assert.equal(await page.evaluate(() => engine.erase('layer')), false)
    assert.equal((await marks(page, 'pu_a')).surface, 1)
    await assert.rejects(page.evaluate(() => engine.erase('board')), /no erase scope/)
  }))

  it('has no tool erase for Composite', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    try {
      await setTool(page, { mode: 'combi', submode: 'blwh' })
      await settleTo(() => shownEraseButtons(page), ['Erase all my marks'])
    } finally {
      await context.close()
    }
  })
})

describe('erasing on the Setter page', () => {
  it('erases the layer the Grid menu names and leaves the other', async () => {
    const { page, context } = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 6 }), { edit: true })
    try {
      await waitForDesk(page)
      await setTool(page, { mode: 'lineE', submode: '5' })
      await eraseLine(page, 20)
      await page.evaluate(() => engine.setLayer('solution'))
      // A line erased while the Solution layer is up is the Problem layer's all the same, so the Solution layer takes none.
      await setTool(page, { mode: 'lineE', submode: '5' })
      await eraseLine(page, 26)
      assert.equal((await marks(page, 'pu_q')).erased, 2)
      assert.equal(await page.evaluate(() => engine.canErase('layer')), false)
      await page.evaluate(() => engine.setLayer('problem'))
      await setTool(page, { mode: 'surface' })
      await click(page, 14)
      await page.evaluate(() => engine.setLayer('solution'))
      await setTool(page, { mode: 'surface' })
      await click(page, 15)

      await controlButton(page, 'Grid').click()
      await setterMenuItem(page, 'Erase Solution layer').waitFor()
      await page.keyboard.press('Escape')
      await chooseSetterItem(page, 'Erase Solution layer')
      assert.deepEqual([(await marks(page, 'pu_q')).surface, (await marks(page, 'pu_a')).surface], [1, 0])
      await settleTo(() => setterMenuItem(page, 'Erase Solution layer').evaluate((item) => item.disabled), true)

      await page.evaluate(() => engine.setLayer('problem'))
      await chooseSetterItem(page, 'Erase Problem layer')
      assert.deepEqual([await marks(page, 'pu_q'), (await marks(page, 'pu_a')).surface], [{ number: 0, surface: 0, erased: 0 }, 0])
      await settleTo(() => shownEraseButtons(page), ['Erase all shading'])
    } finally {
      await context.close()
    }
  })
})
