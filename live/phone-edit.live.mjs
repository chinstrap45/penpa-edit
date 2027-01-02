// The phone's Setter page (docs/phone-edit.html) on a touch screen. Live, since Node lays out no page and keeps no puzzle.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { gridSizeInPage } from './edit-new-grid.mjs'
import { afterChange, openPenpa, openPhonePage, PENPA_ORIGIN, PHONE_SCREEN, useBrowser } from './page.mjs'
import { assertReads, centreOfCell, checkLayout, FINGER_PX, hold, key, layoutInPage, inEachLook, mode, modeNames, pick, place, sheet, sheetCount, tapCell, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine, localforage */

const browser = useBrowser()

const FIRST_PINS = ['Number', 'Cage', 'Circle arrow', 'Thermo', 'Circle S', 'Inequality', 'Edges + inside', 'Shade']

const newGrid = (page) => sheet(page, 'New grid')
const chip = (page, group, name) => newGrid(page).getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true })
const shape = (page, name) => chip(page, 'Shape', name).tap()

async function openSetter () {
  const { page } = await openPhonePage(browser(), '', { url: `${PENPA_ORIGIN}/phone-edit.html` })
  return page
}

// `Make grid` reloads the page on the new puzzle.
async function make (page) {
  await Promise.all([page.waitForEvent('load'), newGrid(page).getByRole('button', { name: 'Make grid' }).tap()])
  await page.waitForFunction(() => window.phoneReady !== undefined)
  await page.evaluate(() => window.phoneReady)
  await afterChange(page)
}

const sizeOfGrid = (page) => page.evaluate(gridSizeInPage)

// The page on a grid made by New grid, `choose` having picked it.
async function onGrid (choose) {
  const page = await openSetter()
  await newGrid(page).waitFor()
  await choose(page)
  await make(page)
  return page
}

const sudoku = (page) => chip(page, 'Size', '9×9').tap()

describe('the phone Setter page while it loads', () => {
  it('draws the phone layout from the first frame, and never a desktop card', async () => {
    const requested = []
    const { page } = await openPenpa(browser(), '', {
      served: true,
      url: `${PENPA_ORIGIN}/phone-edit.html`,
      ready: () => window.phoneReady !== undefined,
      contextOptions: PHONE_SCREEN,
      setup: async (context) => {
        await context.addInitScript(() => {
          window.foreign = []
          const look = () => {
            const bar = document.querySelector('.ph-bar')
            if (bar) {
              window.firstBar ??= [...bar.querySelectorAll('button')].map((node) => node.textContent.trim())
              window.foreign.push(...[...document.querySelectorAll('.ui-root, .ui-card, .boot, .boot-card, .ui-welcome, #puzzle-container > *')]
                .filter((node) => node.checkVisibility({ visibilityProperty: true })).map((node) => node.className || node.id))
            }
            requestAnimationFrame(look)
          }
          requestAnimationFrame(look)
        })
        context.on('request', (request) => requested.push(new URL(request.url()).pathname))
      }
    })
    await page.evaluate(() => window.phoneReady)
    assert.deepEqual(await page.evaluate(() => window.firstBar), ['Undo', 'Redo', 'Edit', 'Zoom', 'Tools', 'Puzzle'])
    assert.deepEqual(await page.evaluate(() => [...new Set(window.foreign)]), [])
    assert.deepEqual(requested.filter((path) => /desk|card|webawesome/.test(path)), ['/ui/rules-card.js'])
  })
})

describe('New grid on the phone Setter page', () => {
  it('opens by itself with no puzzle, and not over a puzzle that was made', async () => {
    const page = await openSetter()
    await newGrid(page).waitFor()
    await sudoku(page)
    await make(page)
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    assert.equal(await sheetCount(page), 0)
    // It is a row of the Puzzle sheet from then on.
    await place(page, 'Puzzle').tap()
    await sheet(page, 'Puzzle').getByRole('button', { name: 'New grid' }).tap()
    await newGrid(page).waitFor()
  })

  const CASES = {
    'a 9x9 Sudoku': [sudoku, { gridtype: 'sudoku', nx: 9, ny: 9, space: [0, 0, 0, 0] }],
    'a 10x10 Square grid': [async (page) => {
      await shape(page, 'Square')
      await chip(page, 'Size', '10').tap()
    }, { gridtype: 'square', nx: 10, ny: 10, space: [0, 0, 0, 0] }],
    'a 7 by 11 Square grid, by the steppers': [async (page) => {
      await shape(page, 'Square')
      await chip(page, 'Size', '8').tap()
      await newGrid(page).getByRole('button', { name: 'Columns less' }).tap()
      for (let i = 0; i < 3; i++) await newGrid(page).getByRole('button', { name: 'Rows more' }).tap()
    }, { gridtype: 'square', nx: 7, ny: 11, space: [0, 0, 0, 0] }],
    'a hexagon grid': [async (page) => {
      await shape(page, 'Hexagon')
      await chip(page, 'Size', '4').tap()
    }, { gridtype: 'hex', nx: 4, ny: 4, space: [0] }],
    'a Pyramid, from the list of other shapes': [async (page) => {
      await newGrid(page).getByRole('combobox', { name: 'Other shapes' }).selectOption('pyramid')
      await newGrid(page).getByRole('button', { name: 'Side more' }).tap()
    }, { gridtype: 'pyramid', nx: 7, ny: 7, space: [0] }],
    'a 9x9 Sudoku with room above and left': [async (page) => {
      await sudoku(page)
      await chip(page, 'Room for clues outside', 'Top, left').tap()
    }, { gridtype: 'sudoku', nx: 10, ny: 10, space: [1, 0, 1, 0] }],
    'a 6x6 Sudoku with room all round': [async (page) => {
      await chip(page, 'Size', '6×6').tap()
      await chip(page, 'Room for clues outside', 'All round').tap()
    }, { gridtype: 'sudoku', nx: 8, ny: 8, space: [1, 1, 1, 1] }],
    'a 10x10 Square grid with room above and left': [async (page) => {
      await shape(page, 'Square')
      await chip(page, 'Room for clues outside', 'Top, left').tap()
    }, { gridtype: 'square', nx: 11, ny: 11, space: [1, 0, 1, 0] }],
    'a 5x5 Square grid with room all round': [async (page) => {
      await shape(page, 'Square')
      await chip(page, 'Size', '5').tap()
      await chip(page, 'Room for clues outside', 'All round').tap()
    }, { gridtype: 'square', nx: 7, ny: 7, space: [1, 1, 1, 1] }]
  }
  for (const [name, [choose, expected]] of Object.entries(CASES)) {
    it(`makes ${name} by touch`, async () => {
      const page = await onGrid(choose)
      assert.deepEqual(await sizeOfGrid(page), expected)
    })
  }

  it('asks before it leaves a puzzle it could not save', async () => {
    const page = await onGrid(sudoku)
    // Only the open puzzle's writes are refused, so the grid made after it can be kept.
    await page.evaluate(() => {
      const { setItem } = localforage
      const id = engine.savedPuzzles.currentId()
      localforage.setItem = (key, value) => key.includes(id) ? Promise.reject(new DOMException('the storage is full', 'QuotaExceededError')) : setItem.call(localforage, key, value)
    })
    await tapCell(page, 0, 0)
    await key(page, '5').tap()
    await afterChange(page)
    await place(page, 'Puzzle').tap()
    await sheet(page, 'Puzzle').getByRole('button', { name: 'New grid' }).tap()
    await newGrid(page).getByRole('button', { name: 'Make grid' }).tap()
    const question = sheet(page, 'This puzzle has an unsaved change')
    await question.getByRole('button', { name: 'Stay here' }).tap()
    await settleTo(() => question.count(), 0)
    assert.equal(await newGrid(page).count(), 1)
    await newGrid(page).getByRole('button', { name: 'Make grid' }).tap()
    await question.waitFor()
    await Promise.all([page.waitForEvent('load'), question.getByRole('button', { name: 'Make it anyway' }).tap()])
    await page.evaluate(() => window.phoneReady)
    assert.deepEqual(await sizeOfGrid(page), { gridtype: 'sudoku', nx: 9, ny: 9, space: [0, 0, 0, 0] })
  })

  it('says why a grid cannot be made', async () => {
    const page = await openSetter()
    await newGrid(page).getByRole('combobox', { name: 'Other shapes' }).selectOption('penrose_P3')
    for (let i = 0; i < 5; i++) await newGrid(page).getByRole('button', { name: 'Rotational asymmetry more' }).tap()
    await newGrid(page).getByRole('button', { name: 'Make grid' }).tap()
    await newGrid(page).getByRole('alert').getByText('Rotational asymmetry has to be less than the order.').waitFor()
  })

  it('has targets a finger hits, in both themes', async () => {
    const page = await openSetter()
    await shape(page, 'Square')
    const small = () => newGrid(page).locator('button, select').evaluateAll((nodes, least) => nodes
      .map((node) => [node.getAttribute('aria-label') ?? node.textContent.trim(), node.getBoundingClientRect()])
      .filter(([, box]) => box.width < least || box.height < least).map(([label]) => label), FINGER_PX)
    assert.deepEqual(await small(), [])
    await assertReads(page, newGrid(page).locator('.ph-chip, .ph-make'))
  })
})

const board = async (page) => (await page.evaluate(readEngineState)).pu_q
const drawn = async (page, name) => Object.keys((await board(page))[name] ?? {}).length

// A finger that goes from one cell to the next through `cells`, as `[row, column]`.
async function drag (page, touch, cells) {
  const places = []
  for (const [row, column] of cells) places.push(await centreOfCell(page, row, column))
  await touch('touchStart', places[0])
  for (const to of places.slice(1)) {
    const from = places[places.indexOf(to) - 1]
    for (let i = 1; i <= 4; i++) {
      await touch('touchMove', { x: from.x + (to.x - from.x) * i / 4, y: from.y + (to.y - from.y) * i / 4 })
    }
  }
  await touch('touchEnd')
  await afterChange(page)
}

const undo = async (page) => {
  await place(page, 'Undo').tap()
  await afterChange(page)
}

describe('drawing on the phone Setter page', () => {
  it('starts with the pins a setter draws with', async () => {
    const page = await onGrid(sudoku)
    assert.deepEqual(await modeNames(page), FIRST_PINS)
  })

  const MARKS = {
    'a number': ['number', async (page) => {
      await pick(page, 'Number')
      await tapCell(page, 1, 1)
      await key(page, '7').tap()
    }],
    'a cage': ['cage', async (page, touch) => {
      await pick(page, 'Cage')
      await drag(page, touch, [[2, 2], [2, 3], [3, 3]])
    }],
    'an arrow': ['arrows', async (page, touch) => {
      await pick(page, 'Circle arrow')
      await drag(page, touch, [[4, 1], [4, 2], [4, 3]])
    }],
    'a thermometer': ['thermo', async (page, touch) => {
      await pick(page, 'Thermo')
      await drag(page, touch, [[6, 1], [6, 2], [6, 3]])
    }],
    'a symbol': ['symbol', async (page) => {
      await pick(page, 'Circle S')
      await tapCell(page, 5, 5)
      await key(page, 'Version 1').tap()
    }],
    shading: ['surface', async (page) => {
      await pick(page, 'Shade')
      await tapCell(page, 7, 7)
    }]
  }
  for (const [name, [layer, draw]] of Object.entries(MARKS)) {
    it(`draws ${name} by touch, and undoes it`, async () => {
      const page = await onGrid(sudoku)
      const touch = await touchOf(page)
      const before = await drawn(page, layer)
      await draw(page, touch)
      await settleTo(async () => await drawn(page, layer) > before, true)
      // One step of Undo takes the mark away.
      await settleTo(() => place(page, 'Undo').isEnabled(), true)
      await undo(page)
      await settleTo(() => drawn(page, layer), before)
    })
  }

  it('picks many cells with a finger held on one, for a number', async () => {
    const page = await onGrid(sudoku)
    const touch = await touchOf(page)
    await pick(page, 'Number')
    await hold(page, touch, 2, 2)
    await tapCell(page, 2, 3)
    await key(page, '4').tap()
    await settleTo(() => drawn(page, 'number'), 2)
  })

  it('brings the puzzle back after a reload', async () => {
    const page = await onGrid(sudoku)
    await pick(page, 'Number')
    await tapCell(page, 1, 1)
    await key(page, '7').tap()
    await settleTo(() => drawn(page, 'number'), 1)
    const kept = (await board(page)).number
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    assert.deepEqual((await board(page)).number, kept)
    assert.deepEqual(await sizeOfGrid(page), { gridtype: 'sudoku', nx: 9, ny: 9, space: [0, 0, 0, 0] })
  })

  it('has keys a finger hits, a Bar to match and nothing over another, at both heights in both themes', async () => {
    const page = await onGrid(sudoku)
    await mode(page, 'Number').waitFor()
    await inEachLook(page, async (where) => {
      checkLayout(await page.evaluate(layoutInPage), where)
      const places = await page.locator('.ph-bar button').evaluateAll((nodes) => nodes.map((node) => {
        const { width, height } = node.getBoundingClientRect()
        return Math.min(width, height)
      }))
      assert.ok(Math.min(...places) >= FINGER_PX, `${where}: a place of the Bar is ${places} px`)
    })
  })

  it('offers the last puzzle under a link that does not open', async () => {
    const { page } = await openPenpa(browser(), '#m=edit&p=nonsense', {
      served: true,
      url: `${PENPA_ORIGIN}/phone-edit.html`,
      ready: () => window.phoneReady !== undefined,
      contextOptions: PHONE_SCREEN
    })
    await page.getByRole('button', { name: 'Open your last puzzle' }).waitFor()
  })
})
