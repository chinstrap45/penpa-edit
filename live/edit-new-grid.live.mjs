import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { flipSettingsSwitch, openPenpa, useBrowser, waitForDesk, withPage, DESK_SIZE, waInput, chooseSetterItem } from './page.mjs'
import { puzzleInPage } from './edit-load.mjs'
import { editLinkOfNewBoard, savedIndexOf as indexOf } from './setter-page.mjs'
import { GRID_TYPES, gridInPage, newGridInPage } from './edit-new-grid.mjs'
import { settleTo } from './settle.mjs'
import { SWITCH } from './board-coordinates.mjs'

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
// `load` is listened for first: the reload can come before the click returns.
const create = async (page) => { await Promise.all([page.waitForEvent('load'), dialog(page).getByRole('button', { name: 'Create' }).click()]) }
const createRefused = (page) => dialog(page).getByRole('button', { name: 'Create' }).click()

const sideCase = (type, side) => ({ type, fill: (page) => fillNumber(page, 'Side', side), form: { size1: side } })

const CASES = {
  'a Square grid with white space': {
    type: 'square',
    fill: async (page) => {
      await fillNumber(page, 'Columns', 7)
      await fillNumber(page, 'Rows', 5)
      await fillNumber(page, 'White space above', 1)
      await fillNumber(page, 'White space on the right', 2)
    },
    form: { size1: 7, size2: 5, space: [1, 0, 0, 2] }
  },
  'a 9x9 Sudoku with no option': {
    type: 'sudoku',
    fill: async () => {},
    form: {}
  },
  'a 6x6 Sudoku with outside clues and a diagonal': {
    type: 'sudoku',
    fill: async (page) => {
      await choose(page, 'Size', 6)
      await choose(page, 'Outside clues', 'all')
      await dialog(page).getByText('Diagonal from top left to bottom right').click()
    },
    form: { sudoku: [1, 1, 0, 0], sudoku_size: 6 }
  },
  'a 4x4 Sudoku with top and left clues and the other diagonal': {
    type: 'sudoku',
    fill: async (page) => {
      await choose(page, 'Size', 4)
      await choose(page, 'Outside clues', 'topLeft')
      await dialog(page).getByText('Diagonal from top right to bottom left').click()
    },
    form: { sudoku: [0, 0, 1, 1], sudoku_size: 4 }
  },
  'a Kakuro grid': {
    type: 'kakuro',
    fill: async (page) => {
      await fillNumber(page, 'Columns', 6)
      await fillNumber(page, 'Rows', 8)
    },
    form: { size1: 6, size2: 8 }
  },
  'a Hexagon grid with white space': {
    type: 'hex',
    fill: async (page) => {
      await fillNumber(page, 'Side', 4)
      await fillNumber(page, 'White space on each side', 1)
    },
    form: { size1: 4, space: [1, 0, 0, 0] }
  },
  'a Triangle grid with a border and cut corners': {
    type: 'tri',
    fill: async (page) => {
      await fillNumber(page, 'Side', 8)
      await fillNumber(page, 'White space border', 1)
      await fillNumber(page, 'Cut corners', 2)
    },
    form: { size1: 8, space: [1, 2, 0, 0] }
  },
  'a Pyramid grid with a border': {
    type: 'pyramid',
    fill: async (page) => {
      await fillNumber(page, 'Side', 7)
      await fillNumber(page, 'White space border', 1)
    },
    form: { size1: 7, space: [1, 0, 0, 0] }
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
    form: { size1: 5, size2: 7, rotational: 2, variation: 0.35 }
  }
}

// Each type's own fields, with the value each starts at.
const UNIFORM = { Side: 4 }
const FIELDS = {
  hex: { Side: 5, 'White space on each side': 0 },
  tri: { Side: 6, 'White space border': 0, 'Cut corners': 0 },
  pyramid: { Side: 6, 'White space border': 0 },
  iso: { Side: 5 },
  tetrakis_square: UNIFORM,
  truncated_square: UNIFORM,
  snub_square: UNIFORM,
  cairo_pentagonal: UNIFORM,
  rhombitrihexagonal: UNIFORM,
  deltoidal_trihexagonal: UNIFORM,
  penrose_P3: { Side: 4, Order: 5, 'Rotational asymmetry': 0, 'Tiling seed': 0.1 }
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

  it('ends a Board coordinates pick on Create, though a grid that was not kept reloads nothing', async () => {
    await flipSettingsSwitch(page, SWITCH)
    const { pressEnter } = await stubbedCreate({ created: false, message: 'not kept' })
    const picking = () => page.evaluate(() => document.documentElement.classList.contains('ui-picking'))
    await page.evaluate(() => window.boardView.startPick())
    assert.equal(await picking(), true)
    await pressEnter()
    assert.equal(await picking(), false)
  })

  it('stays on the page and says so when the new grid cannot be saved', async () => {
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.evaluate(() => {
      localforage.setItem = async () => { throw new DOMException('the storage is full', 'QuotaExceededError') }
      window.notReloaded = true
    })
    await press(page)
    await createRefused(page)
    await settleTo(() => dialog(page).getByRole('alert').textContent(), 'The grid was made, but could not be kept in Saved puzzles.')
    assert.equal(await page.evaluate(() => window.notReloaded), true)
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

  for (const [name, { type, fill, form }] of Object.entries(CASES)) {
    it(`makes ${name} with the grid's own New grid form, beside the puzzle open before`, async () => {
      const expected = await withPage(browser(), '', async (penpa) => {
        await penpa.evaluate(newGridInPage, { type, form })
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

  it('offers every grid type, in Penpa+\'s order', async () => {
    await press(page)
    assert.deepEqual(await dialog(page).locator('wa-select[label="Grid type"] wa-option').evaluateAll((all) => all.map((option) => option.value)), GRID_TYPES)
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

  it('starts each type\'s fields at the values Penpa+ starts them at', async () => {
    for (const [type, fields] of Object.entries(FIELDS)) {
      const given = await page.evaluate((wanted) => engine.listGridTypes().find((entry) => entry.type === wanted).fields.map((field) => field.value), type)
      assert.deepEqual(given, Object.values(fields), type)
    }
    await press(page)
    await choose(page, 'Grid type', 'penrose_P3')
    const shown = {}
    for (const label of Object.keys(FIELDS.penrose_P3)) shown[label] = await waInput(dialog(page), label).inputValue()
    assert.deepEqual(shown, Object.fromEntries(Object.entries(FIELDS.penrose_P3).map(([label, value]) => [label, String(value)])), 'the dialog starts them there too')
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
