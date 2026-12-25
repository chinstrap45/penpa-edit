import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { afterChange, openPenpa, openSolvePage, setTool, useBrowser, waitForDesk } from './page.mjs'
import { readRecording } from './recordings.mjs'
import { clickCell } from './replay.mjs'

const browser = useBrowser()

// `boxes` is a box's [rows, columns], `regions` the region of each cell, row by row: either draws the lines between them.
// `space` is the blank margin outside the grid: rows above, rows below, columns on the left, columns on the right.
function checkInPage ({ size, tag, givens, symbols = [], boxes, regions, space = [0, 0, 0, 0], boardCells = [], solverLine, solve }) {
  document.getElementById('nb_size1').value = size + space[2] + space[3]
  document.getElementById('nb_size2').value = size + space[0] + space[1]
  space.forEach((count, side) => { document.getElementById(`nb_space${side + 1}`).value = count })
  create_newboard()
  pu.user_tags = [tag]
  const cell = (x, y) => pu.conflicts.xy_to_index(x, y)
  for (const [x, y, value] of givens) pu.pu_q.number[cell(x, y)] = [String(value), 1, '1']
  for (const [x1, y1, x2, y2, symbol] of symbols) {
    const pair = [cell(x1, y1), cell(x2, y2)].sort((a, b) => a - b).join(',')
    const edge = Object.keys(pu.point).find((k) => pu.point[k].neighbor.length === 2 && [...pu.point[k].neighbor].sort((a, b) => a - b).join(',') === pair)
    if (edge === undefined) throw new Error(`no edge between cells (${x1}, ${y1}) and (${x2}, ${y2})`)
    pu.pu_q.symbol[edge] = symbol
  }
  // A line is keyed by its two vertices; a vertex (vx, vy) counts from the grid's top left corner.
  const vertex = (vx, vy) => pu.nx0 * pu.ny0 + (vy + space[0] + 1) * pu.nx0 + vx + space[2] + 1
  const draw = (a, b) => { pu.pu_q.lineE[`${a},${b}`] = 2 }
  const regionOf = boxes ? (x, y) => `${Math.floor(y / boxes[0])},${Math.floor(x / boxes[1])}` : (x, y) => regions?.[y][x]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (y > 0 && regionOf(x, y) !== regionOf(x, y - 1)) draw(vertex(x, y), vertex(x + 1, y))
      if (x > 0 && regionOf(x, y) !== regionOf(x - 1, y)) draw(vertex(x, y), vertex(x, y + 1))
    }
  }
  if (solverLine) pu.pu_a.lineE[solverLine.map(([vx, vy]) => vertex(vx, vy)).join(',')] = 3
  if (boardCells.length) {
    // As Penpa+'s Box mode adds a margin cell to the board.
    pu.centerlist.push(...boardCells.map(([x, y]) => cell(x, y)))
    pu.make_frameline()
  }
  if (solve) {
    // The givens become the answer, which is also the author's solution: `check_solution` then solves unless a conflict stops it.
    for (const [x, y, value] of givens) pu.pu_a.number[cell(x, y)] = [String(value), 2, '1']
    pu.pu_q.number = {}
    pu.solution = JSON.stringify(pu.make_solution())
    pu.sol_flag = 0
    pu.check_solution()
    return pu.sol_flag
  }
  pu.conflicts.reset()
  pu.check_conflict('')
  return pu.conflict_cells.map((i) => pu.conflicts.index_to_xy(i)).sort((a, b) => a[1] - b[1] || a[0] - b[0])
}

describe('conflict checks', () => {
  let opened
  before(async () => { opened = await openPenpa(browser()) })
  after(async () => { await opened?.context.close() })
  const check = (args) => opened.page.evaluate(checkInPage, args)

  describe('a classic sudoku smaller than 9x9', () => {
    it('flags two 1s in a row of a 6x6', async () => {
      const cells = await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [4, 0, 1]] })
      assert.deepEqual(cells, [[0, 0], [4, 0]])
    })

    it('flags two 1s in one box of a 4x4 (2x2 boxes)', async () => {
      const cells = await check({ size: 4, tag: 'classic', givens: [[0, 0, 1], [1, 1, 1]] })
      assert.deepEqual(cells, [[0, 0], [1, 1]])
    })

    it('flags two 1s in one box of a 6x6 (2 rows by 3 columns)', async () => {
      const cells = await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]] })
      assert.deepEqual(cells, [[0, 0], [2, 1]])
    })

    it('does not flag two 1s in different boxes of a 6x6', async () => {
      // (2, 0) and (3, 1) touch diagonally across the 3-column box border, and share no row or column.
      const cells = await check({ size: 6, tag: 'classic', givens: [[2, 0, 1], [3, 1, 1]] })
      assert.deepEqual(cells, [])
    })

    it('flags two 1s in one box of an 8x8 (2 rows by 4 columns)', async () => {
      const cells = await check({ size: 8, tag: 'classic', givens: [[0, 0, 1], [3, 1, 1]] })
      assert.deepEqual(cells, [[0, 0], [3, 1]])
    })
  })

  describe('a classic sudoku with its boxes drawn', () => {
    const solved = [[1, 2, 3, 4, 5, 6], [3, 4, 5, 6, 1, 2], [5, 6, 1, 2, 3, 4], [2, 1, 4, 3, 6, 5], [4, 3, 6, 5, 2, 1], [6, 5, 2, 1, 4, 3]]
    const fill = solved.flatMap((row, y) => row.map((value, x) => [x, y, value]))

    it('reads the drawn 3x2 boxes of a correct 6x6, not the 2x3 default', async () => {
      assert.deepEqual(await check({ size: 6, tag: 'classic', givens: fill, boxes: [3, 2] }), [])
    })

    it('reaches solved on a correct 6x6 with drawn 3x2 boxes', async () => {
      assert.equal(await check({ size: 6, tag: 'classic', givens: fill, boxes: [3, 2], solve: true }), 1)
    })

    it('flags two equal digits in one drawn 3x2 box', async () => {
      const cells = await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2] })
      assert.deepEqual(cells, [[0, 0], [1, 2]])
    })

    it('does not flag two digits that share only a default 2x3 box', async () => {
      const cells = await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [3, 2] })
      assert.deepEqual(cells, [])
    })

    it('keeps the size default while the lines are partly drawn', async () => {
      // Horizontal lines every 2 rows cut the 9x9 into bands of 18 cells: no box yet, so the 3x3 default applies across them.
      const cells = await check({ size: 9, tag: 'classic', givens: [[0, 0, 1], [2, 2, 1]], boxes: [2, 9] })
      assert.deepEqual(cells, [[0, 0], [2, 2]])
    })

    it('flags two equal digits in one drawn 2x3 box of a 6x6', async () => {
      const cells = await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [2, 3] })
      assert.deepEqual(cells, [[0, 0], [2, 1]])
    })

    it('flags two equal digits in one drawn 3x3 box of a 9x9', async () => {
      const cells = await check({ size: 9, tag: 'classic', givens: [[0, 0, 1], [2, 2, 1]], boxes: [3, 3] })
      assert.deepEqual(cells, [[0, 0], [2, 2]])
    })
  })

  describe('consecutive pairs', () => {
    // A valid 4x4 sudoku. Its cells (0, 0) and (0, 1) hold 1 and 3, which are not consecutive.
    const solved = [[1, 2, 3, 4], [3, 4, 1, 2], [2, 1, 4, 3], [4, 3, 2, 1]]
      .flatMap((row, y) => row.map((value, x) => [x, y, value]))

    it('does not read an inequality sign as a bar', async () => {
      const cells = await check({ size: 4, tag: 'consecutivepairs', givens: solved, symbols: [[0, 0, 0, 1, [5, 'inequality', 2]]] })
      assert.deepEqual(cells, [])
    })

    it('still flags a circle between two cells that are not consecutive', async () => {
      const cells = await check({ size: 4, tag: 'consecutivepairs', givens: solved, symbols: [[0, 0, 0, 1, [12, 'circle_SS', 2]]] })
      assert.deepEqual(cells, [[0, 0], [0, 1]])
    })
  })

  describe('a margin the setter built', () => {
    const IRREGULAR = ['AAAB', 'ACBB', 'CCBD', 'CDDD']
    const MARGINS = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [2, 1, 1, 2]]
    for (const space of MARGINS) {
      const at = `with ${space.join(', ')} blank lines above, below, left and right`
      it(`reads the drawn 3x2 boxes of a 6x6 ${at}`, async () => {
        assert.deepEqual(await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2], space }), [[0, 0], [1, 2]])
        assert.deepEqual(await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [3, 2], space }), [])
      })

      it(`reads the irregular regions of a 4x4 ${at}`, async () => {
        // (3, 0) and (2, 2) are both in region B; (1, 2) and (2, 3) are in C and D.
        assert.deepEqual(await check({ size: 4, tag: 'irregular', givens: [[3, 0, 1], [2, 2, 1]], regions: IRREGULAR, space }), [[3, 0], [2, 2]])
        assert.deepEqual(await check({ size: 4, tag: 'irregular', givens: [[1, 2, 1], [2, 3, 1]], regions: IRREGULAR, space }), [])
      })
    }

    it('keeps the drawn boxes apart when margin cells are part of the board', async () => {
      const row = [0, 1, 2, 3, 4, 5].map((x) => [x, -1])
      assert.deepEqual(await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2], space: [1, 0, 0, 0], boardCells: row }), [[0, 0], [1, 2]])
      assert.deepEqual(await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [2, 1, 1]], boxes: [3, 2], space: [1, 0, 0, 0], boardCells: row }), [])
    })

    for (const [name, solverLine] of Object.entries({ above: [[0, -2], [1, -2]], below: [[0, 8], [1, 8]], left: [[-2, 0], [-2, 1]], right: [[8, 0], [8, 1]] })) {
      it(`leaves out a line the solver draws in the margin ${name}`, async () => {
        assert.deepEqual(await check({ size: 6, tag: 'classic', givens: [[0, 0, 1], [1, 2, 1]], boxes: [3, 2], space: [2, 2, 2, 2], solverLine }), [[0, 0], [1, 2]])
      })
    }
  })
})

// What the page marks, each cell as [column, row] from the sudoku's own corner: the pink cells, and the red digits in `pencilled`
// cells, read off the text calls of one redraw.
function marksInPage (pencilled) {
  const nearest = (x, y) => pu.centerlist.reduce((best, id) => {
    const far = (i) => Math.hypot(pu.point[i].x - x, pu.point[i].y - y)
    return far(id) < far(best) ? id : best
  })
  const { ctx } = pu
  ctx.save()
  ctx.fillStyle = Color.RED
  const red = ctx.fillStyle
  ctx.restore()
  const digits = new Map()
  const { text } = ctx
  ctx.text = function (drawn, x, y, ...rest) {
    if (ctx.fillStyle === red) {
      const id = nearest(x, y)
      digits.set(id, [...(digits.get(id) ?? []), drawn].sort())
    }
    return text.call(this, drawn, x, y, ...rest)
  }
  try {
    pu.redraw()
  } finally {
    ctx.text = text
  }
  return {
    pink: pu.conflict_cells.map((id) => pu.conflicts.index_to_xy(id)).sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    red: pencilled.map((cell) => [cell, (digits.get(pu.conflicts.xy_to_index(...cell)) ?? []).join('')])
  }
}

// `digit` goes in `cells`, and pencil marks in two more empty cells. Every cell is [column, row].
const SUDOKUS = {
  'solve/sudoku-9x9': {
    size: 9,
    digit: '5',
    cells: [[0, 3], [6, 3]],
    corner: { cell: [1, 0], digits: '158' },
    centre: { cell: [2, 2], digits: '156' },
    want: { pink: [[0, 3], [6, 3], [6, 4]], red: [[[1, 0], '15'], [[2, 2], '15']] }
  },
  'solve/sudoku-6x6': {
    size: 6,
    digit: '5',
    // Only its box clashes with this 5: the row and the column hold no other.
    cells: [[4, 3]],
    corner: { cell: [1, 0], digits: '123' },
    // Only its box holds the 6.
    centre: { cell: [2, 2], digits: '1236' },
    want: { pink: [[3, 2], [4, 3]], red: [[[1, 0], '23'], [[2, 2], '36']] }
  },
  'solve/killer': {
    size: 9,
    digit: '5',
    cells: [[3, 1], [6, 1]],
    corner: { cell: [1, 0], digits: '158' },
    centre: { cell: [3, 2], digits: '125' },
    want: { pink: [[3, 1], [6, 1], [3, 5]], red: [[[1, 0], '15'], [[3, 2], '25']] }
  }
}

const SIDES = ['top', 'bottom', 'left', 'right']
const BLANKS = [
  ...SIDES.flatMap((side) => [[side], [side, side]]),
  ['top', 'left'], ['top', 'bottom'], ['left', 'right'], ['bottom', 'right'], ['top', 'top', 'right'], ['bottom', 'left', 'left'],
  SIDES
]

describe('pencil-mark checking on a killer sudoku', () => {
  it("leaves the setter's cage totals and pencil marks in their own colour, and reddens the same marks of the solver's", async (t) => {
    const { size, corner, centre, want } = SUDOKUS['solve/killer']
    // None of these reds rests on the 5s `want` is read with, so they hold with no digit entered.
    const [[, cornerRed], [, centreRed]] = want.red
    const { context, page } = await openSolvePage(browser(), (await readRecording('solve/killer')).header.source)
    t.after(() => context.close())
    await page.evaluate(() => engine.setSetting('check_pencil_marks', true))
    const everyCell = Array.from({ length: size * size }, (_, i) => [i % size, Math.floor(i / size)])
    const redWith = async (layer, entries) => {
      await page.evaluate(([layer, entries]) => {
        pu.pu_q.number = Object.fromEntries(Object.entries(pu.pu_q.number).filter(([, [, , style]]) => style === '1'))
        pu.pu_a.number = {}
        for (const [[x, y], value, style] of entries) pu[layer].number[pu.conflicts.xy_to_index(x, y)] = [value, 1, style]
      }, [layer, entries])
      return (await page.evaluate(marksInPage, everyCell)).red.filter(([, digits]) => digits)
    }
    // Number styles 5 (corner), 6 (centre) and 7 (a grid of candidates, one flag per digit 1 to 9).
    const typed = [[corner.cell, corner.digits, '5'], [centre.cell, centre.digits, '6']]
    const flags = Array.from({ length: size }, (_, i) => corner.digits.includes(String(i + 1)) ? 1 : 0)
    const grid = [[corner.cell, flags, '7']]
    for (const [entries, red] of [[typed, [[corner.cell, cornerRed], [centre.cell, centreRed]]], [grid, [[corner.cell, cornerRed]]]]) {
      assert.deepEqual(await redWith('pu_q', entries), [], "the setter's")
      assert.deepEqual(await redWith('pu_a', entries), red, "the solver's")
    }
  })
})

describe('a sudoku with blank rows and columns added on the solve page', () => {
  for (const [id, { size, digit, cells, corner, centre, want }] of Object.entries(SUDOKUS)) {
    const pick = (page, submode) => setTool(page, { mode: 'sudoku', submode })
    const type = async (page, [x, y], digits) => {
      await clickCell(page, y * size + x)
      for (const key of digits) await page.keyboard.press(key)
    }
    // The board moves a frame or two after a size change, and a cell clicked in that gap is missed.
    const resize = async (page, sides, change) => {
      await page.evaluate(([list, by]) => list.forEach((side) => engine.changeSize(side, by)), [sides, change])
      await afterChange(page)
    }
    const marks = (page) => page.evaluate(marksInPage, [corner.cell, centre.cell])
    async function openMarked (t, options) {
      const opened = await openSolvePage(browser(), (await readRecording(id)).header.source, options)
      t.after(() => opened.context.close())
      const { page } = opened
      await page.evaluate(() => engine.setSetting('check_pencil_marks', true))
      await pick(page, '2')
      await type(page, corner.cell, corner.digits)
      await pick(page, '3')
      await type(page, centre.cell, centre.digits)
      await pick(page, '1')
      for (const cell of cells) await type(page, cell, digit)
      assert.deepEqual(await marks(page), want, 'with none added')
      return opened
    }

    it(`${id}: marks the same cells and pencil marks wherever they are added, and after they are removed`, async (t) => {
      const { page } = await openMarked(t)
      for (const sides of BLANKS) {
        await resize(page, sides, 1)
        assert.deepEqual(await marks(page), want, `added: ${sides}`)
        await type(page, cells[0], ['Delete'])
        assert.notDeepEqual((await marks(page)).pink, want.pink, `an entry taken out: ${sides}`)
        await type(page, cells[0], digit)
        assert.deepEqual(await marks(page), want, `an entry typed again: ${sides}`)
        await resize(page, sides, -1)
        assert.deepEqual(await marks(page), want, `removed: ${sides}`)
      }
    })

    it(`${id}: marks the same after a reload of the saved progress`, async (t) => {
      const { page } = await openMarked(t, { served: true })
      await resize(page, ['top', 'top', 'left'], 1)
      assert.equal(await page.evaluate(() => engine.saveProgress()), true)
      await page.reload()
      await waitForDesk(page)
      await afterChange(page)
      assert.deepEqual(await page.evaluate(() => pu.space), [2, 0, 1, 0], 'the reload keeps the blank lines')
      assert.deepEqual(await marks(page), want)
    })
  }
})
