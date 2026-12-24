// A new grid's size and options live on Puzzle, not in Penpa+'s New grid boxes (#917): every link kind carries them, and
// what reads them afterwards reads the puzzle. Each of `NEW_GRID_PLANTS` (`live/plants.mjs`) turns its scenario here red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LINK_KINDS, ROUND_TRIP_KINDS, linkTextInPage, useBrowser } from './page.mjs'
import { NEW_GRID_PLANTS, withPlanted } from './plants.mjs'

const browser = useBrowser()

// A grid of each shape the New grid options reach, the grid lines Penpa+'s dialog offers with it, and what it then holds.
const GRIDS = {
  'a Square grid with white space and dashed lines': ['square', { size1: 7, size2: 5, space: [1, 0, 2, 0] }, [['grid', '2'], ['out', '2']], { nx: 7, ny: 5, space: [1, 0, 2, 0], grid: ['2', '2', '2'] }],
  'a 6x6 Sudoku with outside clues and both diagonals': ['sudoku', { sudoku: [1, 1, 0, 1], sudoku_size: 6 }, [['lat', '1']], { nx: 8, ny: 8, space: [1, 1, 1, 1], sudoku: [1, 1, 0, 1] }],
  'an 8x8 Sudoku': ['sudoku', { sudoku: [0, 0, 0, 0], sudoku_size: 8 }, [], { nx: 8, ny: 8 }],
  'a 4x4 Sudoku with top and left clues': ['sudoku', { sudoku: [0, 0, 1, 0], sudoku_size: 4 }, [], { nx: 5, ny: 5, space: [1, 0, 1, 0], sudoku: [0, 0, 1, 0] }],
  'a Kakuro grid': ['kakuro', { size1: 6, size2: 8, space: [0, 0, 0, 0] }, [], { nx: 6, ny: 8, space: [0, 0, 0, 0] }],
  'a Hexagon grid with white space': ['hex', { size1: 5, space: [1] }, [], { nx: 5, space: [1] }],
  'a Triangle grid with a border and cut corners': ['tri', { size1: 7, space: [1, 2] }, [], { nx: 7, space: [1] }],
  'a Pyramid grid with a border': ['pyramid', { size1: 7, space: [1] }, [], { nx: 7, space: [1] }],
  'a Penrose grid': ['penrose_P3', { size1: 5, size2: 7, rotational: 2, variation: 0.35 }, [], { nx: 5, ny: 7, sudoku: [2, 0.35, 0, 0] }]
}

// Runs in the page: the grid `type` of `form`, with the grid line choices, the same way the Bridge makes it.
function makeGridInPage ([type, form, lines]) {
  UserSettings.gridtype = type
  if (form.sudoku_size === 8) {
    // Through Penpa+'s dialog, whose boxes name the size.
    document.getElementById('gridtype').value = 'sudoku'
    changetype()
    document.getElementById('nb_sudoku6').checked = true
    create_newboard()
  } else {
    create_newboard(type, { space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0], ...form })
  }
  for (const [part, value] of lines) pu.mode_grid(part, value)
}

// The New grid state of the puzzle on the page. A Triangle reads its cut corners into its cells and keeps only the border.
const stateInPage = () => ({
  gridtype: pu.gridtype,
  nx: pu.nx,
  ny: pu.ny,
  space: pu.gridtype === 'tri' ? pu.space.slice(0, 1) : pu.space,
  sudoku: pu.sudoku,
  grid: pu.mode.grid,
  cells: pu.centerlist.length
})

const onPage = (plant, query, act) => withPlanted(browser(), plant, query, act)

async function roundTrip (plant, grid, kind) {
  const solving = kind === 'solve clone'
  const [state, link] = await onPage(plant, '', async (page) => {
    await page.evaluate(makeGridInPage, GRIDS[grid])
    const state = await page.evaluate(stateInPage)
    const expected = GRIDS[grid][3]
    assert.deepEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, state[key]])), expected, `${grid}, made`)
    const link = await page.evaluate(([method, solving]) => {
      if (solving) pu.mmode = 'solve'
      const url = pu[method]()
      pu.mmode = 'edit'
      return url.slice(url.indexOf('#'))
    }, [LINK_KINDS[solving ? 'clone' : kind], solving])
    return [state, link]
  })
  assert.deepEqual(await onPage(plant, solving ? link + '&l=solvedup' : link, (page) => page.evaluate(stateInPage)), state, `${grid}, ${kind}`)
}

// The board a puzz.link skyscraper link makes, its white space on the outside clues.
const SKYSCRAPER = 'https://puzz.link/p?skyscrapers/4/4/h1h2h'

const roundTrips = Object.fromEntries(Object.keys(GRIDS).map((grid) => [`${grid} round trip`, async (plant) => {
  for (const kind of ROUND_TRIP_KINDS) await roundTrip(plant, grid, kind)
}]))

const SCENARIOS = {
  ...roundTrips,
  'a redrawn board keeps its white space': (plant) => onPage(plant, '', async (page) => {
    await page.evaluate(makeGridInPage, GRIDS['a Square grid with white space and dashed lines'])
    const spaces = await page.evaluate(() => {
      document.getElementById('nb_space1').value = 3
      pu.reset_frame()
      return pu.space
    })
    assert.deepEqual(spaces, [1, 0, 2, 0])
  }),
  'Sudoku text loads inside the white space': (plant) => onPage(plant, '', async (page) => {
    const first = await page.evaluate(() => {
      create_newboard('sudoku', { sudoku: [0, 1, 0, 0], sudoku_size: 4, space: [0, 0, 0, 0] })
      document.getElementById('nb_space1').value = 0
      document.getElementById('nb_space3').value = 0
      document.getElementById('iostring').value = '1234341221434321'
      pu.load_clues()
      return Object.keys(pu.pu_q.number).map(Number).sort((a, b) => a - b)[0]
    })
    // The first digit goes to the second cell down and right, past the clue ring.
    assert.equal(first, await page.evaluate(() => pu.nx0 * (2 + 1) + 2 + 1))
  }),
  'the Puzzle Sorter export takes the board\'s size': (plant) => onPage(plant, '', async (page) => {
    const size = await page.evaluate(() => {
      create_newboard('square', { size1: 7, size2: 5, space: [0, 0, 0, 0] })
      document.getElementById('nb_size1').value = 10
      document.getElementById('nb_size2').value = 10
      document.getElementById('savetextarea_pp').value = 'nurikabe'
      return pu.maketext_gmpfile().split('\n').find((line) => /^\d+ \d+$/.test(line))
    })
    assert.equal(size, '7 5')
  }),
  'a grid line label picks the line': (plant) => onPage(plant, '', async (page) => {
    const picked = await page.evaluate(() => {
      for (const id of ['nb_grid2_lb', 'nb_out2_lb']) document.getElementById(id).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      return [pu.mode.grid, ['nb_grid2', 'nb_out2'].map((id) => document.getElementById(id).checked)]
    })
    assert.deepEqual(picked, [['2', '2', '2'], [true, true]])
  }),
  'a puzz.link import sets its white space': (plant) => onPage(plant, '', async (page) => {
    const space = await page.evaluate((url) => {
      import_puzzlink(url)
      return [pu.nx, pu.ny, pu.space]
    }, SKYSCRAPER)
    assert.deepEqual(space, [6, 6, [1, 1, 1, 1]])
  }),
  // The link fails after its Hexagon has set the dialog's boxes to the Hexagon's own.
  'a link that fails part way leaves a Square grid': async (plant) => {
    const broken = await onPage(plant, '', async (page) => {
      await page.evaluate(makeGridInPage, GRIDS['a Hexagon grid with white space'])
      const text = await page.evaluate(linkTextInPage, await page.evaluate(() => pu.maketext()))
      return page.evaluate((text) => '#m=edit&p=' + encrypt_data(text.split('\n').slice(0, 3).concat('{').join('\n')), text)
    })
    await onPage(plant, broken, async (page) => {
      assert.deepEqual(await page.evaluate(() => [pu.gridtype, pu.nx, pu.ny, pu.space]), ['square', 10, 10, [0, 0, 0, 0]])
    })
  },
  // Penpa+'s first link format: size, cell size, the white space, then the grid line, point and frame choices.
  'a first-format link loads its white space and grid lines': async (plant) => {
    const link = await onPage(plant, '', (page) => page.evaluate(() =>
      '#p=' + encrypt_data(['7,5,38,1,0,2,0,nb_grid2,nb_lat1,nb_out2', JSON.stringify(Array(30).fill([])), JSON.stringify(Array(30).fill([]))].join('\n'))))
    await onPage(plant, link, async (page) => {
      assert.deepEqual(await page.evaluate(() => [pu.nx, pu.ny, pu.space, pu.mode.grid]), [7, 5, [1, 0, 2, 0], ['2', '1', '2']])
    })
  },
  'Sudoku text is read from inside the white space': (plant) => onPage(plant, '', async (page) => {
    const text = await page.evaluate(() => {
      create_newboard('sudoku', { sudoku: [0, 1, 0, 0], sudoku_size: 4, space: [0, 0, 0, 0] })
      pu.pu_q.number[pu.nx0 * 3 + 3] = ['7', 1, '1']
      // With no clipboard, Penpa+ puts the text in the box.
      Object.defineProperty(navigator, 'clipboard', { value: undefined })
      pu.export_clues(4)
      return document.getElementById('iostring').value
    })
    assert.equal(text.replace(/\s/g, ''), '7000000000000000')
  }),
  'the Cross the Streams export takes the white space': (plant) => onPage(plant, '', async (page) => {
    const size = await page.evaluate(() => {
      create_newboard('square', { size1: 7, size2: 5, space: [1, 0, 2, 0] })
      document.getElementById('savetextarea_pp').value = 'crossthestreams'
      return pu.maketext_gmpfile().split('\n').find((line) => /^\d+ \d+$/.test(line))
    })
    assert.equal(size, '5 4')
  })
}

describe('the New grid state on Puzzle', () => {
  for (const [name, run] of Object.entries(SCENARIOS)) {
    it(name, () => run(null))
  }
})

describe('a bug planted in a reader of that state', () => {
  for (const plant of NEW_GRID_PLANTS) {
    it(`${plant.id} turns "${plant.scenario}" red`, async () => {
      await assert.rejects(SCENARIOS[plant.scenario](plant), assert.AssertionError)
    })
  }
})
