// The Setter page's New grid dialog (#728, spec #723): each of Square, Sudoku and Kakuro makes the grid Penpa+'s own New grid dialog makes for the
// same values, as a new Saved puzzles entry beside the puzzle open before; refused values show a message and leave the open puzzle. Driven by clicks.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { linkFromNewBoard, openPenpa, useBrowser, waitForDesk, withPage, DESK_SIZE } from './page.mjs'
import { editLinkWithGivenInPage, puzzleInPage } from './edit-load.mjs'
import { gridInPage, penpaNewGridInPage } from './edit-new-grid.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const INDEX_KEY = 'chinstrap-edit-saved-v1'
const indexOf = (page) => page.evaluate((key) => localforage.getItem(key), INDEX_KEY)
const dialog = (page) => page.locator('wa-dialog.ui-new-grid')

async function choose (page, label, value) {
  await dialog(page).locator(`wa-select[label="${label}"]`).click()
  await dialog(page).locator(`wa-option[value="${value}"]`).click()
}
const fillNumber = (page, label, value) => dialog(page).locator(`wa-input[label="${label}"] input`).fill(String(value))
const press = async (page) => {
  await page.getByRole('button', { name: 'New grid' }).first().click()
  return dialog(page)
}
// The click that makes the grid, with the reload it ends in: listened for first, since the reload can come before the click returns.
const create = async (page) => { await Promise.all([page.waitForEvent('load'), dialog(page).getByRole('button', { name: 'Create' }).click()]) }
const createRefused = (page) => dialog(page).getByRole('button', { name: 'Create' }).click()

// Each case: the type, what a person does in the dialog, and the boxes Penpa+'s own dialog is given for the same values.
const CASES = {
  'a Square grid with white space': {
    type: 'square',
    fill: async (page) => {
      await fillNumber(page, 'Columns', 7)
      await fillNumber(page, 'Rows', 5)
      await fillNumber(page, 'White space above', 1)
      await fillNumber(page, 'White space on the right', 2)
    },
    boxes: { nb_size1: 7, nb_size2: 5, nb_space1: 1, nb_space2: 0, nb_space3: 0, nb_space4: 2 }
  },
  'a 9x9 Sudoku with no option': {
    type: 'sudoku',
    fill: async () => {},
    boxes: {}
  },
  'a 6x6 Sudoku with outside clues and a diagonal': {
    type: 'sudoku',
    fill: async (page) => {
      await choose(page, 'Size', 6)
      await choose(page, 'Outside clues', 'all')
      await dialog(page).getByText('Diagonal from top left to bottom right').click()
    },
    boxes: { nb_sudoku5: true, nb_sudoku2: true, nb_sudoku1: true }
  },
  'a 4x4 Sudoku with top and left clues and the other diagonal': {
    type: 'sudoku',
    fill: async (page) => {
      await choose(page, 'Size', 4)
      await choose(page, 'Outside clues', 'topLeft')
      await dialog(page).getByText('Diagonal from top right to bottom left').click()
    },
    boxes: { nb_sudoku8: true, nb_sudoku3: true, nb_sudoku4: true }
  },
  'a Kakuro grid': {
    type: 'kakuro',
    fill: async (page) => {
      await fillNumber(page, 'Columns', 6)
      await fillNumber(page, 'Rows', 8)
    },
    boxes: { nb_size1: 6, nb_size2: 8 }
  }
}

describe('the Setter page\'s New grid dialog', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await linkFromNewBoard(browser(), editLinkWithGivenInPage, 4)
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    await settleTo(async () => (await indexOf(page))?.length, 1)
  })
  afterEach(async () => { await opened?.context.close() })

  for (const [name, { type, fill, boxes }] of Object.entries(CASES)) {
    it(`makes ${name} as Penpa+'s own dialog does, beside the puzzle open before`, async () => {
      const expected = await withPage(browser(), '', async (penpa) => {
        await penpa.evaluate(penpaNewGridInPage, { type, boxes })
        return penpa.evaluate(gridInPage)
      })
      const before = (await indexOf(page))[0].id
      await press(page)
      await choose(page, 'Grid type', type)
      await fill(page)
      await create(page)
      await waitForDesk(page)
      assert.deepEqual(await page.evaluate(gridInPage), expected)
      await settleTo(async () => (await indexOf(page))?.length, 2)
      const stored = await indexOf(page)
      assert.ok(stored.some((entry) => entry.id === before), 'the puzzle open before stays as its own entry')
      assert.equal(new Set(stored.map((entry) => entry.id)).size, 2)
    })
  }

  it('starts the new puzzle without the last one\'s title', async () => {
    await page.evaluate(() => engine.setShareInfo({ title: 'The last one' }))
    await press(page)
    await create(page)
    await waitForDesk(page)
    assert.equal(await page.evaluate(() => engine.getShareInfo().title), '')
  })

  const REFUSED = {
    'white space that leaves no row': async (p) => {
      await fillNumber(p, 'Rows', 3)
      await fillNumber(p, 'White space above', 2)
      await fillNumber(p, 'White space below', 1)
    },
    'a size past the largest': (p) => fillNumber(p, 'Columns', 101),
    'no size': (p) => fillNumber(p, 'Rows', '')
  }
  for (const [name, fill] of Object.entries(REFUSED)) {
    it(`shows a message and keeps the open puzzle: ${name}`, async () => {
      const before = await page.evaluate(puzzleInPage)
      await press(page)
      await fill(page)
      await createRefused(page)
      await settleTo(() => dialog(page).getByRole('alert').isVisible(), true, 'the message shows')
      assert.equal(await page.evaluate(puzzleInPage), before)
      assert.equal((await indexOf(page)).length, 1)
    })
  }
})
