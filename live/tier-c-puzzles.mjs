// Tier C's puzzles (`live/tier-c.mjs`): each built on a fresh page, its answer found in Node, checked valid, written as
// the author's answer, and its solve link made with the answer check on. Not a check itself, so `live/**/*.live.mjs` skips it.
import { canonicalState, readEngineState } from './canonical-state.mjs'
import { random } from './fuzz.mjs'
import { withPage } from './page.mjs'
import { dragSteps, engineDriver, pressSteps, typedSteps } from './replay.mjs'
import { settle } from './settle.mjs'

export const TIER_C_PUZZLES = ['sudoku-9x9', 'sudoku-6x6', 'killer', 'starbattle', 'slitherlink', 'or-shading']

export const IMPORTS = {
  'sudoku-9x9': 'https://puzz.link/p?sudoku/9/9/15i96l17i7g65i42k1g5368h2i7g2p3h5g48g2g9k3h7i6',
  'sudoku-6x6': 'https://puzz.link/p?sudoku/6/6/g3h2g5j6h1l4h6j3g5g6h',
  starbattle: 'https://puzz.link/p?starbattle/10/10/2/5g252c2qkgbakk98igse7g88cp3730so000u',
  slitherlink: 'https://puzz.link/p?slither/5/5/gch1222ch331bg222'
}
const STARS = 2

// Tier C's boards, made up for these tests by a random generator, each kept only with one answer.
export const BOARDS = {
  'sudoku-9x9': 'https://puzz.link/p?sudoku/9/9/h5l3g72468h2i5h7h64k18m77h5g12h913i46g4g86j9k47h',
  'sudoku-6x6': 'https://puzz.link/p?sudoku/6/6/4m361h4g5h6h2i2i5g6g4h',
  starbattle: 'https://puzz.link/p?starbattle/10/10/2/0o24aacv3q6mlfem2c0mug70as40h608gha0',
  slitherlink: 'https://puzz.link/p?slither/5/5/gb517ch7ai17'
}

// The one of `solutions` (a solver stops at two) of a board that has exactly one.
function only (solutions, isSolution, what) {
  if (!solutions.length || !isSolution(solutions[0])) throw new Error(`${what} has no solution`)
  if (solutions.length > 1) throw new Error(`${what} has more than one solution`)
  return solutions[0]
}

function boxShape (n) {
  if (n === 6) return [2, 3]
  const side = Math.sqrt(n)
  if (!Number.isInteger(side)) throw new Error(`no box shape for a ${n}x${n} sudoku`)
  return [side, side]
}

function sudokuUnits (n) {
  const [bh, bw] = boxShape(n)
  const units = []
  for (let i = 0; i < n; i++) {
    units.push([...Array(n).keys()].map((c) => i * n + c))
    units.push([...Array(n).keys()].map((r) => r * n + i))
    const r0 = Math.floor(i / (n / bw)) * bh
    const c0 = (i % (n / bw)) * bw
    units.push([...Array(n).keys()].map((k) => (r0 + Math.floor(k / bw)) * n + c0 + (k % bw)))
  }
  return units
}

function isSudokuSolution (grid, givens, n) {
  if (grid.length !== n * n || givens.some((g, i) => g && g !== grid[i])) return false
  const all = [...Array(n).keys()].map((d) => d + 1).join()
  return sudokuUnits(n).every((unit) => unit.map((i) => grid[i]).sort((a, b) => a - b).join() === all)
}

// `cages` (killer: cell indices and their sum) hold different digits adding up to the sum.
export function solveSudoku (givens, n, cages = []) {
  const units = sudokuUnits(n)
  const unitsOf = givens.map((_, i) => units.filter((u) => u.includes(i)))
  const cageOf = []
  for (const cage of cages) for (const i of cage.cells) cageOf[i] = cage
  const grid = [...givens]
  const fitsCage = (i, d) => {
    const cage = cageOf[i]
    if (!cage) return true
    const others = cage.cells.filter((j) => j !== i).map((j) => grid[j])
    if (others.includes(d)) return false
    const open = others.filter((x) => !x).length
    // The least and the most the cells still open could add, each digit used once.
    const free = [...Array(n).keys()].map((k) => k + 1).filter((k) => k !== d && !others.includes(k))
    const left = cage.sum - d - others.reduce((a, b) => a + b, 0)
    const total = (list) => list.reduce((a, b) => a + b, 0)
    return left >= total(free.slice(0, open)) && left <= total(free.slice(free.length - open))
  }
  const fits = (i, d) => unitsOf[i].every((u) => u.every((j) => grid[j] !== d)) && fitsCage(i, d)
  const found = []
  // The open cell with the fewest digits that fit is filled first.
  const fill = () => {
    let best = -1
    let digits
    for (let i = 0; i < grid.length; i++) {
      if (grid[i]) continue
      const fitting = [...Array(n).keys()].map((k) => k + 1).filter((d) => fits(i, d))
      if (best === -1 || fitting.length < digits.length) [best, digits] = [i, fitting]
      if (!digits.length) break
    }
    if (best === -1) return found.push([...grid]) > 1
    for (const d of digits) {
      grid[best] = d
      if (fill()) return true
    }
    grid[best] = 0
    return false
  }
  fill()
  return only(found, (full) => isSudokuSolution(full, givens, n), `the ${n}x${n} ${cages.length ? 'killer ' : ''}sudoku`)
}

export function killerCages (grid, n, rand) {
  const cage = Array(grid.length).fill(-1)
  const cages = []
  const order = [...grid.keys()].map((i) => [rand(), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i)
  for (const start of order) {
    if (cage[start] !== -1) continue
    const cells = [start]
    cage[start] = cages.length
    const length = 2 + Math.floor(rand() * 3)
    while (cells.length < length) {
      const last = cells.at(-1)
      const r = Math.floor(last / n)
      const c = last % n
      const next = [[r, c + 1], [r + 1, c], [r, c - 1], [r - 1, c]]
        .filter(([y, x]) => y >= 0 && y < n && x >= 0 && x < n)
        .map(([y, x]) => y * n + x)
        .filter((i) => cage[i] === -1 && !cells.some((j) => grid[j] === grid[i]))
      if (!next.length) break
      const i = next[Math.floor(rand() * next.length)]
      cage[i] = cages.length
      cells.push(i)
    }
    cages.push(cells)
  }
  // The cages and their sums alone, with no digit given, must leave one answer.
  solveSudoku(Array(n * n).fill(0), n, cages.map((cells) => ({ cells, sum: cells.reduce((sum, i) => sum + grid[i], 0) })))
  return cages
}

// Whether `stars` (cell indices of an n×n board, row by row) puts `k` stars in each row, column and region of
// `regions` (a region id per cell), none two touching, even at a corner.
function isStarbattleSolution (stars, regions, n, k) {
  const count = (key) => {
    const counts = new Map()
    for (const s of stars) counts.set(key(s), (counts.get(key(s)) ?? 0) + 1)
    return counts
  }
  const exactly = (counts, size) => counts.size === size && [...counts.values()].every((c) => c === k)
  const touching = stars.some((a) => stars.some((b) => a !== b &&
    Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1))
  return !touching && exactly(count((s) => Math.floor(s / n)), n) && exactly(count((s) => s % n), n) &&
    exactly(count((s) => regions[s]), new Set(regions).size)
}

export function solveStarbattle (regions, n, k) {
  const lastRow = new Map()
  regions.forEach((r, i) => lastRow.set(r, Math.floor(i / n)))
  const colCount = Array(n).fill(0)
  const regionCount = new Map()
  const stars = []
  const choices = []
  const choose = (from, picked) => {
    if (picked.length === k) return choices.push([...picked])
    for (let c = from; c < n; c++) choose(c + 2, [...picked, c])
  }
  choose(0, [])
  const found = []
  const place = (row) => {
    if (row === n) return found.push([...stars]) > 1
    const above = new Set(stars.filter((s) => Math.floor(s / n) === row - 1).map((s) => s % n))
    for (const cols of choices) {
      if (cols.some((c) => above.has(c - 1) || above.has(c) || above.has(c + 1) || colCount[c] === k)) continue
      const cells = cols.map((c) => row * n + c)
      cells.forEach((i) => { colCount[i % n]++; regionCount.set(regions[i], (regionCount.get(regions[i]) ?? 0) + 1) })
      stars.push(...cells)
      // A region may not pass k stars, and one with no cell below this row must have k.
      const fits = [...regionCount].every(([r, c]) => c <= k) &&
        [...lastRow].every(([r, last]) => last > row || regionCount.get(r) === k)
      if (fits && place(row + 1)) return true
      stars.splice(-cells.length)
      cells.forEach((i) => { colCount[i % n]--; regionCount.set(regions[i], regionCount.get(regions[i]) - 1) })
    }
    return false
  }
  place(0)
  return only(found, (placed) => isStarbattleSolution(placed, regions, n, k), `the ${n}x${n} star battle`)
}

// Runs in the page: each cell's region, numbered by a flood fill that crosses no border the puzzle draws between two
// cells (a `pu_q.lineE` on the edge between their shared corners), with the cells row by row as `cellsInPage` orders
// them.
function regionsInPage (nums) {
  const shared = (a, b) => pu.point[a].surround.filter((c) => pu.point[b].surround.includes(c)).sort((x, y) => x - y).join(',')
  const n = Math.sqrt(nums.length)
  const regions = Array(nums.length).fill(-1)
  let next = 0
  for (let start = 0; start < nums.length; start++) {
    if (regions[start] !== -1) continue
    const queue = [start]
    regions[start] = next
    while (queue.length) {
      const i = queue.pop()
      const r = Math.floor(i / n)
      const c = i % n
      for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        if (r + dr < 0 || r + dr >= n || c + dc < 0 || c + dc >= n) continue
        const j = (r + dr) * n + c + dc
        if (regions[j] === -1 && !pu.pu_q.lineE[shared(nums[i], nums[j])]) {
          regions[j] = next
          queue.push(j)
        }
      }
    }
    next++
  }
  return regions
}

// ---- Slitherlink ----

// The edges of a board of `rows` by `cols` cells, each between two corners (numbered row by row over the corners'
// `rows + 1` by `cols + 1` grid), with the cells (row by row) it borders: the horizontal edges of each corner row, then
// the vertical edges below it.
function slitherlinkEdges (rows, cols) {
  const corner = (r, c) => r * (cols + 1) + c
  const cell = (r, c) => (r >= 0 && r < rows && c >= 0 && c < cols ? [r * cols + c] : [])
  const edges = []
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) edges.push({ ends: [corner(r, c), corner(r, c + 1)], cells: [...cell(r - 1, c), ...cell(r, c)] })
    if (r === rows) break
    for (let c = 0; c <= cols; c++) edges.push({ ends: [corner(r, c), corner(r + 1, c)], cells: [...cell(r, c - 1), ...cell(r, c)] })
  }
  return edges
}

function isSlitherlinkSolution (on, clues, rows, cols) {
  const edges = slitherlinkEdges(rows, cols)
  const degree = new Map()
  const around = Array(rows * cols).fill(0)
  for (const e of on) {
    for (const v of edges[e].ends) degree.set(v, (degree.get(v) ?? 0) + 1)
    for (const c of edges[e].cells) around[c]++
  }
  if (!on.length || [...degree.values()].some((d) => d !== 2)) return false
  if (clues.some((clue, c) => clue !== null && clue !== around[c])) return false
  const seen = new Set([edges[on[0]].ends[0]])
  for (let grew = true; grew;) {
    grew = false
    for (const e of on) {
      const [a, b] = edges[e].ends
      if (seen.has(a) !== seen.has(b)) {
        seen.add(a).add(b)
        grew = true
      }
    }
  }
  return seen.size === degree.size
}

export function solveSlitherlink (clues, rows, cols) {
  const edges = slitherlinkEdges(rows, cols)
  const state = Array(edges.length).fill(null)
  const edgesAt = new Map()
  const edgesOf = clues.map(() => [])
  edges.forEach((e, i) => {
    for (const v of e.ends) edgesAt.set(v, [...edgesAt.get(v) ?? [], i])
    for (const c of e.cells) edgesOf[c].push(i)
  })
  const fits = (i) => edges[i].ends.every((v) => {
    const states = edgesAt.get(v).map((j) => state[j])
    const on = states.filter((x) => x === true).length
    return on <= 2 && (states.includes(null) || on === 0 || on === 2)
  }) && edges[i].cells.every((c) => {
    if (clues[c] === null) return true
    const states = edgesOf[c].map((j) => state[j])
    const on = states.filter((x) => x === true).length
    return on <= clues[c] && on + states.filter((x) => x === null).length >= clues[c]
  })
  const on = () => state.flatMap((x, i) => (x ? [i] : []))
  const found = []
  const assign = (i) => {
    if (i === edges.length) return isSlitherlinkSolution(on(), clues, rows, cols) && found.push(on()) > 1
    for (const value of [true, false]) {
      state[i] = value
      if (fits(i) && assign(i + 1)) return true
    }
    state[i] = null
    return false
  }
  assign(0)
  return only(found, (loop) => isSlitherlinkSolution(loop, clues, rows, cols), `the ${rows}x${cols} slitherlink`)
}

// Runs in the page: the board's rows and columns, each cell's clue (a number, or null) row by row, and each corner's
// index in `pu.point`, row by row, read from where the points are rather than from the order `surround` lists them in.
function slitherlinkInPage () {
  const cells = pu.centerlist.map((num) => pu.point[num])
  const sorted = (values) => [...new Set(values)].sort((a, b) => a - b)
  const xs = sorted(cells.map((p) => p.x))
  const ys = sorted(cells.map((p) => p.y))
  const corners = new Map()
  for (const p of cells) for (const v of p.surround) corners.set(v, pu.point[v])
  const cx = sorted([...corners.values()].map((p) => p.x))
  const cy = sorted([...corners.values()].map((p) => p.y))
  const cornerNums = Array(cx.length * cy.length)
  for (const [v, p] of corners) cornerNums[cy.indexOf(p.y) * cx.length + cx.indexOf(p.x)] = v
  // A clue that is not a whole number, as a `?`, constrains no count, so it is no clue.
  const clues = Array(xs.length * ys.length).fill(null)
  for (const num of pu.centerlist) {
    const clue = Number(pu.pu_q.number[num]?.[0])
    if (pu.pu_q.number[num] && Number.isInteger(clue)) clues[ys.indexOf(pu.point[num].y) * xs.length + xs.indexOf(pu.point[num].x)] = clue
  }
  // The midpoint of each edge, which a right-click marks with an X: the edge point halfway between its two corners.
  const mids = {}
  for (const [num, p] of pu.point.entries()) if (p && (p.type === 2 || p.type === 3)) mids[`${p.x},${p.y}`] = num
  return { rows: ys.length, cols: xs.length, clues, cornerNums, mids }
}

// ---- Reading a board ----

function cellsInPage () {
  const cells = pu.centerlist.map((num) => ({ num, x: pu.point[num].x, y: pu.point[num].y }))
  cells.sort((a, b) => a.y - b.y || a.x - b.x)
  return cells.map(({ num }) => {
    const text = pu.pu_q.number[num]?.[0]
    if (text !== undefined && !/^\d+$/.test(String(text))) throw new Error(`the given ${JSON.stringify(text)} in cell ${num} is not a digit`)
    return { num, given: Number(text ?? 0) }
  })
}

function openingModeInPage () {
  const edit = pu.mode[pu.mode.qa].edit_mode
  const [submode, style] = pu.mode[pu.mode.qa][edit]
  return { mode: edit, submode, style }
}

function pointsInPage (nums) {
  return Object.fromEntries(nums.map((n) => [n, { x: pu.point[n].x, y: pu.point[n].y }]))
}

export function boardLoaded (page) {
  return settle(() => page.evaluate(readEngineState).then(canonicalState))
}

async function starbattleBoard (page) {
  const cells = (await page.evaluate(cellsInPage)).map((c) => c.num)
  return { cells, n: Math.sqrt(cells.length), regions: await page.evaluate(regionsInPage, cells) }
}

// A slitherlink's rows, columns and clues (a number, or null, per cell row by row), and each edge of
// `slitherlinkEdges(rows, cols)`, in its order, as its two corners' indices in `pu.point` (smaller first, as `lineE`
// keys them) and its midpoint's.
async function slitherlinkBoard (page) {
  const { rows, cols, clues, cornerNums, mids } = await page.evaluate(slitherlinkInPage)
  const corners = await page.evaluate(pointsInPage, cornerNums)
  const edges = slitherlinkEdges(rows, cols).map(({ ends: [a, b] }) => {
    const [pa, pb] = [corners[cornerNums[a]], corners[cornerNums[b]]]
    const mid = mids[`${(pa.x + pb.x) / 2},${(pa.y + pb.y) / 2}`]
    if (mid === undefined) throw new Error(`no edge point between corners ${cornerNums[a]} and ${cornerNums[b]}`)
    const [lo, hi] = [cornerNums[a], cornerNums[b]].sort((x, y) => x - y)
    return { a: lo, b: hi, mid }
  })
  return { rows, cols, clues, edges, corners: cornerNums }
}

function answerLinkInPage ({ writes, boxes }) {
  pu.answer_check.clear()
  for (const id of boxes) pu.answer_check.add(id)
  for (const [prop, key, value] of writes) pu.pu_a[prop][key] = value
  const url = pu.maketext_solve_solution()
  return url.slice(url.indexOf('#'))
}

// The puzzles whose kept recording solves only some cells, the rest given: full mode round-trips at every checkpoint, so
// cost grows faster than length, and a full 9x9 or killer solve passed the seam's 60-second test limit on CI. The
// answer-aimed fuzz still solves them whole.
export const KEPT_OPEN_CELLS = { 'sudoku-9x9': 20, killer: 20 }
const OPEN_SEED = 1

async function givenAllBut (page, answer, open) {
  if (!open) return answer
  const rand = random(OPEN_SEED)
  const kept = new Set(answer.map((c) => [rand(), c]).sort((a, b) => a[0] - b[0]).slice(0, open).map(([, c]) => c))
  await page.evaluate((given) => {
    for (const [num, digit] of given) pu.pu_q.number[num] = [String(digit), 1, '1']
  }, answer.filter((c) => !kept.has(c)).map((c) => [c.num, c.digit]))
  return answer.filter((c) => kept.has(c))
}

// The author's answer digit in a cell, as Penpa+'s edit mode writes it: the digit, colour 2, size 1.
const authorDigit = (digit) => [String(digit), 2, '1']

const STAR = [2, 'star', 2]
const LINE = 3

const BUILDERS = {
  'sudoku-9x9': (page, open) => buildSudoku(page, BOARDS['sudoku-9x9'], open),
  'sudoku-6x6': (page, open) => buildSudoku(page, BOARDS['sudoku-6x6'], open),
  killer: buildKiller,
  starbattle: buildStarbattle,
  slitherlink: buildSlitherlink,
  'or-shading': buildOrShading
}

const OR_SIZE = 5
const OR_CELLS = [1, 2, 7, 10, 13, 14, 17, 21, 23]

function newBoardInPage (size) {
  document.getElementById('nb_size1').value = size
  document.getElementById('nb_size2').value = size
  create_newboard()
}

// An answer in two OR categories, both filled: the author shades OR_CELLS and puts a black square in
// each, so a solver who does either solves.
async function buildOrShading (page) {
  await page.evaluate(newBoardInPage, OR_SIZE)
  const nums = (await page.evaluate(cellsInPage)).map((c) => c.num)
  const answer = OR_CELLS.map((i) => ({ num: nums[i] }))
  const writes = answer.flatMap(({ num }) => [['surface', num, 1], ['symbol', num, [2, 'square_LL', 1]]])
  const source = await page.evaluate(answerLinkInPage, { writes, boxes: ['sol_or_surface', 'sol_or_square'] })
  return { source, kind: 'shading', answer, cells: nums, nums }
}

async function buildSlitherlink (page) {
  await page.evaluate((u) => import_url(u), BOARDS.slitherlink)
  const { rows, cols, clues, edges, corners } = await slitherlinkBoard(page)
  const answer = solveSlitherlink(clues, rows, cols).map((i) => edges[i])
  const writes = answer.map(({ a, b }) => ['lineE', `${a},${b}`, LINE])
  const source = await page.evaluate(answerLinkInPage, { writes, boxes: ['sol_loopedge'] })
  return { source, kind: 'edges', answer, edges, nums: [...corners, ...edges.map((e) => e.mid)] }
}

// A seed whose cages `killerCages` accepts on the 9x9 board.
const KILLER_SEED = 11

async function buildKiller (page, open) {
  await page.evaluate((u) => import_url(u), BOARDS['sudoku-9x9'])
  const cells = await page.evaluate(cellsInPage)
  const n = Math.sqrt(cells.length)
  const grid = solveSudoku(cells.map((c) => c.given), n)
  const nums = cells.map((c) => c.num)
  const board = { points: await page.evaluate(pointsInPage, nums) }
  const steps = [{ kind: 'mode', mode: 'cage', submode: '1', style: 10 }]
  const cages = killerCages(grid, n, random(KILLER_SEED))
  for (const cage of cages) steps.push(...(cage.length > 1 ? dragSteps(board, cage.map((i) => nums[i])) : pressSteps(board, nums[cage[0]])))
  steps.push({ kind: 'mode', mode: 'number', submode: '3', style: 1 })
  for (const cage of cages) {
    const first = Math.min(...cage)
    steps.push(...pressSteps(board, nums[first]), ...typedSteps(String(cage.reduce((sum, i) => sum + grid[i], 0))))
  }
  await page.evaluate(() => {
    pu.pu_q.number = {}
    pu.mode_qa('pu_q')
  })
  const apply = engineDriver.start(page)
  for (const step of steps) await apply(step)
  await page.evaluate(() => pu.mode_qa('pu_a'))
  const answer = await givenAllBut(page, cells.map((c, i) => ({ num: c.num, digit: grid[i], row: Math.floor(i / n), col: i % n })), open)
  const writes = answer.map(({ num, digit }) => ['number', num, authorDigit(digit)])
  const source = await page.evaluate(answerLinkInPage, { writes, boxes: ['sol_number'] })
  return { source, kind: 'digits', digits: n, answer, nums }
}

async function buildStarbattle (page) {
  await page.evaluate((u) => import_url(u), BOARDS.starbattle)
  const { cells, n, regions } = await starbattleBoard(page)
  const answer = solveStarbattle(regions, n, STARS).map((i) => ({ num: cells[i] }))
  const writes = answer.map(({ num }) => ['symbol', num, STAR])
  const source = await page.evaluate(answerLinkInPage, { writes, boxes: ['sol_star'] })
  return { source, kind: 'stars', answer, cells, nums: cells }
}

async function buildSudoku (page, url, open) {
  await page.evaluate((u) => import_url(u), url)
  const cells = await page.evaluate(cellsInPage)
  const n = Math.sqrt(cells.length)
  const givens = cells.map((c) => c.given)
  const grid = solveSudoku(givens, n)
  const answer = await givenAllBut(page, cells.flatMap((c, i) => c.given ? [] : [{ num: c.num, digit: grid[i], row: Math.floor(i / n), col: i % n }]), open)
  const writes = answer.map(({ num, digit }) => ['number', num, authorDigit(digit)])
  const source = await page.evaluate(answerLinkInPage, { writes, boxes: ['sol_number'] })
  return { source, kind: 'digits', digits: n, answer, nums: answer.map((c) => c.num) }
}

async function solvePage (browser, source, nums) {
  return withPage(browser, source, async (page) => {
    await boardLoaded(page)
    return { mode: await page.evaluate(openingModeInPage), points: await page.evaluate(pointsInPage, nums) }
  })
}

export async function buildPuzzle (browser, name, { open } = {}) {
  const { nums, ...puzzle } = await withPage(browser, '', (page) => BUILDERS[name](page, open))
  return { name, ...puzzle, ...await solvePage(browser, puzzle.source, nums) }
}
