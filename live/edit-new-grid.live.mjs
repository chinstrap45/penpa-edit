// The Setter page's New grid dialog (#728, #729, spec #723): each of Penpa+'s grid types makes the grid Penpa+'s own New grid dialog makes for the
// same values, as a new Saved puzzles entry beside the puzzle open before, and shows only that type's fields; refused values show a message and leave
// the open puzzle. Driven by clicks.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { openPenpa, useBrowser, waitForDesk, withPage, DESK_SIZE, waInput, chooseSetterItem } from './page.mjs'
import { puzzleInPage } from './edit-load.mjs'
import { editLinkOfNewBoard, savedIndexOf as indexOf } from './setter-page.mjs'
import { gridInPage, penpaBoxValuesInPage, penpaGridTypesInPage, penpaNewGridInPage } from './edit-new-grid.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const dialog = (page) => page.locator('wa-dialog.ui-new-grid')

async function choose (page, label, value) {
  const select = dialog(page).locator(`wa-select[label="${label}"]`)
  await select.click()
  // `open` turns false as the list starts closing, and the end of that animation hides a list opened again before it.
  await select.evaluate((node) => { node.listClosed = new Promise((resolve) => node.addEventListener('wa-after-hide', resolve, { once: true })) })
  await dialog(page).locator(`wa-option[value="${value}"]`).click()
  await select.evaluate((node) => node.listClosed)
}
const fillNumber = (page, label, value) => waInput(dialog(page), label).fill(String(value))
const press = async (page) => {
  await chooseSetterItem(page, 'New grid')
  return dialog(page)
}
// The click that makes the grid, with the reload it ends in: listened for first, since the reload can come before the click returns.
const create = async (page) => { await Promise.all([page.waitForEvent('load'), dialog(page).getByRole('button', { name: 'Create' }).click()]) }
const createRefused = (page) => dialog(page).getByRole('button', { name: 'Create' }).click()

const sideCase = (type, side) => ({ type, fill: (page) => fillNumber(page, 'Side', side), boxes: { nb_size1: side } })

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
  },
  'a Hexagon grid with white space': {
    type: 'hex',
    fill: async (page) => {
      await fillNumber(page, 'Side', 4)
      await fillNumber(page, 'White space on each side', 1)
    },
    boxes: { nb_size1: 4, nb_space1: 1 }
  },
  'a Triangle grid with a border and cut corners': {
    type: 'tri',
    fill: async (page) => {
      await fillNumber(page, 'Side', 8)
      await fillNumber(page, 'White space border', 1)
      await fillNumber(page, 'Cut corners', 2)
    },
    boxes: { nb_size1: 8, nb_space1: 1, nb_space2: 2 }
  },
  'a Pyramid grid with a border': {
    type: 'pyramid',
    fill: async (page) => {
      await fillNumber(page, 'Side', 7)
      await fillNumber(page, 'White space border', 1)
    },
    boxes: { nb_size1: 7, nb_space1: 1 }
  },
  'a Cube grid': sideCase('iso', 3),
  'a Tetrakis square grid': sideCase('tetrakis_square', 3),
  'a Truncated square grid': sideCase('truncated_square', 3),
  'a Snub square grid': sideCase('snub_square', 3),
  'a Cairo pentagonal grid': sideCase('cairo_pentagonal', 3),
  'a Rhombitrihexagonal grid': sideCase('rhombitrihexagonal', 3),
  'a Deltoidal trihexagonal grid': sideCase('deltoidal_trihexagonal', 3),
  'a Penrose P3 grid': {
    type: 'penrose_P3',
    fill: async (page) => {
      await fillNumber(page, 'Side', 5)
      await fillNumber(page, 'Order', 7)
      await fillNumber(page, 'Rotational asymmetry', 2)
      await fillNumber(page, 'Tiling seed', 0.35)
    },
    boxes: { nb_size1: 5, nb_size2: 7, nb_penrose1: 2, nb_penrose2: 0.35 }
  }
}

// The fields the dialog shows for each of the 11 types #729 adds, each with the box of Penpa+'s own dialog it is.
const SIDE = { Side: 'nb_size1' }
const FIELDS = {
  hex: { ...SIDE, 'White space on each side': 'nb_space1' },
  tri: { ...SIDE, 'White space border': 'nb_space1', 'Cut corners': 'nb_space2' },
  pyramid: { ...SIDE, 'White space border': 'nb_space1' },
  iso: SIDE,
  tetrakis_square: SIDE,
  truncated_square: SIDE,
  snub_square: SIDE,
  cairo_pentagonal: SIDE,
  rhombitrihexagonal: SIDE,
  deltoidal_trihexagonal: SIDE,
  penrose_P3: { ...SIDE, Order: 'nb_size2', 'Rotational asymmetry': 'nb_penrose1', 'Tiling seed': 'nb_penrose2' }
}

describe('the Setter page\'s New grid dialog', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4, given: '7' })
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    await settleTo(async () => (await indexOf(page))?.length, 1)
  })
  afterEach(async () => { await opened?.context.close() })

  // The create is stubbed, with no reload: it never settles for a null `result`, and resolves any other.
  async function stubbedCreate (result) {
    await press(page)
    // A form of one field submits on Enter; one of several does not.
    await choose(page, 'Grid type', 'iso')
    const side = waInput(dialog(page), 'Side')
    await page.evaluate((result) => {
      window.creates = 0
      engine.newGrid = () => {
        window.creates++
        return result === null ? new Promise(() => {}) : Promise.resolve(result)
      }
    }, result)
    // Enter submits from a timeout, so a press is waited out.
    const pressEnter = async () => {
      await side.press('Enter')
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
    }
    return { ran: () => page.evaluate(() => window.creates), pressEnter, click: () => dialog(page).getByRole('button', { name: 'Create' }).click() }
  }

  it('runs the create once when Create is clicked and Enter pressed while it is running', async () => {
    const { ran, pressEnter, click } = await stubbedCreate(null)
    await click()
    await pressEnter()
    assert.equal(await ran(), 1)
  })

  it('runs the create once when Enter is pressed again while it is running', async () => {
    const { ran, pressEnter } = await stubbedCreate(null)
    await pressEnter()
    await pressEnter()
    assert.equal(await ran(), 1)
  })

  it('does not run the create again once it has succeeded, while the page is about to reload', async () => {
    const { ran, pressEnter } = await stubbedCreate({ created: true })
    await pressEnter()
    await pressEnter()
    assert.equal(await ran(), 1)
  })

  it('runs the create again after a refusal', async () => {
    const { ran, pressEnter } = await stubbedCreate({ created: false, message: 'No.' })
    await pressEnter()
    await pressEnter()
    assert.equal(await ran(), 2)
  })

  it('makes a Kakuro with no white space after a puzzle that has some', async () => {
    await press(page)
    await choose(page, 'Grid type', 'square')
    for (const side of ['above', 'below', 'on the left', 'on the right']) {
      await fillNumber(page, `White space ${side}`, 2)
    }
    await create(page)
    await waitForDesk(page)
    await press(page)
    await choose(page, 'Grid type', 'kakuro')
    await create(page)
    await waitForDesk(page)
    assert.deepEqual(await page.evaluate(() => pu.space), [0, 0, 0, 0])
  })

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

  it('offers every grid type Penpa+\'s own dialog does, in its order', async () => {
    const expected = await withPage(browser(), '', (penpa) => penpa.evaluate(penpaGridTypesInPage))
    await press(page)
    assert.deepEqual(await dialog(page).locator('wa-select[label="Grid type"] wa-option').evaluateAll((all) => all.map((option) => option.value)), expected)
  })

  it('fits every type\'s dialog on a 768 high window without scrolling', async () => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await press(page)
    for (const type of ['square', 'sudoku', 'kakuro', ...Object.keys(FIELDS)]) {
      await choose(page, 'Grid type', type)
      await settleTo(() => dialog(page).evaluate((node) => {
        const body = node.shadowRoot.querySelector('[part~="body"]')
        return body.scrollHeight - body.clientHeight
      }), 0, type)
    }
  })

  it('sets two fields side by side', async () => {
    await press(page)
    await settleTo(() => dialog(page).evaluate((node) => {
      const [columns, rows] = ['Columns', 'Rows'].map((label) => node.querySelector(`wa-input[label="${label}"]`).getBoundingClientRect())
      return { rowsBelowColumns: rows.top - columns.top, columnsLeftOfRows: columns.left < rows.left }
    }), { rowsBelowColumns: 0, columnsLeftOfRows: true })
  })

  it('shows each type only its own fields', async () => {
    await press(page)
    for (const [type, fields] of Object.entries(FIELDS)) {
      await choose(page, 'Grid type', type)
      const shown = await dialog(page).locator('.ui-new-grid-fields > *').evaluateAll((all) => all.map((node) => node.getAttribute('label') ?? node.textContent))
      assert.deepEqual(shown, Object.keys(fields), type)
    }
  })

  it('starts each type\'s fields at the values Penpa+\'s own dialog starts them at', async () => {
    await withPage(browser(), '', async (penpa) => {
      for (const [type, fields] of Object.entries(FIELDS)) {
        const expected = await penpa.evaluate(penpaBoxValuesInPage, { type, boxes: Object.values(fields) })
        const given = await page.evaluate((wanted) => engine.listGridTypes().find((entry) => entry.type === wanted).fields.map((field) => field.value), type)
        assert.deepEqual(given, expected, type)
      }
    })
  })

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
    'no size': (p) => fillNumber(p, 'Rows', ''),
    'a Hexagon side that is all white space': async (p) => {
      await choose(p, 'Grid type', 'hex')
      await fillNumber(p, 'White space on each side', 5)
    },
    'a Triangle border of a third of the side': async (p) => {
      await choose(p, 'Grid type', 'tri')
      await fillNumber(p, 'White space border', 2)
    },
    'a Pyramid border of a third of the side': async (p) => {
      await choose(p, 'Grid type', 'pyramid')
      await fillNumber(p, 'White space border', 2)
    },
    'a side past the largest': async (p) => {
      await choose(p, 'Grid type', 'iso')
      await fillNumber(p, 'Side', 21)
    },
    'a Penrose asymmetry of its order': async (p) => {
      await choose(p, 'Grid type', 'penrose_P3')
      await fillNumber(p, 'Rotational asymmetry', 5)
    },
    'a Penrose tiling seed past its range': async (p) => {
      await choose(p, 'Grid type', 'penrose_P3')
      await fillNumber(p, 'Tiling seed', 1)
    }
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
