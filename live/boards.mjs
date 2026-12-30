// The made-up boards and links the tests open, and the helpers that build them. Not a check itself, so `live/**/*.live.mjs` skips it.
// No file of the safety net or the fuzz may import this one: a change here would then run every live file (`chooseLiveFiles`), so what
// they share with the other tests stays in page.mjs.
import { ANSWER_CELL, GIVEN_CELL, makeNumberSolveLink, openSolvePage, setTool, withPage } from './page.mjs'

// Penpa+'s surface style 4 is black (`engine.SURFACE_COLOURS`, which the engine page does not have).
export const BLACK_SURFACE = 4

export const SAME_ROW_CELL = 2
export const DIGIT_CELL = 12
export const MARK_CELL = 13
export const SHADED_CELL = 14

export const linkFromNewBoard = (browser, inPage, arg) => withPage(browser, '', (page) => page.evaluate(inPage, arg))

// Every tab Penpa+ lists, for a link that shows the whole Mode tree.
export const allTabs = (browser) => withPage(browser, '', (page) => page.evaluate(() => PenpaText.modes.EN.slice()))

export const NURIKABE_IMPORT = 'https://puzz.link/p?nurikabe/v:/6/6/4j4p6h4p6j6'

export const solveLinkOfImport = (browser, url) => linkFromNewBoard(browser, async (u) => {
  await import_url(u)
  const solve = pu.maketext_solve()
  return solve.slice(solve.indexOf('#'))
}, url)

export const LONG_RULES_PUZZLE = {
  title: 'Long rules',
  author: '',
  rules: 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna ' +
    'aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex.\n\nCommodo consequat duis aute ' +
    'irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur lorem ipsum dolor sit amet consectetur ' +
    'adipiscing elit sed do eiusmod tempor.\n\nUt labore et dolore magna aliqua enim ad minim.',
  tabs: ['Surface', 'Line Normal', 'Composite']
}

export function linkTextInPage (url) {
  let text = decrypt_data(url.slice(url.indexOf('p=') + 2).split('&')[0])
  for (let i = COMPRESS_SUB.length - 1; i >= 0; i--) text = text.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0])
  return text
}

export function taggedSolveLinkInPage ({ tags }) {
  create_newboard()
  pu.user_tags = tags
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export function competitiveLinkInPage () {
  create_newboard()
  const url = pu.maketext_compsolve()
  return url.slice(url.indexOf('#'))
}

// `&ui=penpa` is the mark that sends a replay link to upstream's site.
export function unmarkedReplayLinkInPage () {
  create_newboard()
  pu.mode_qa('pu_a')
  pu.set_surface(pu.centerlist[0], 1)
  const url = pu.maketext_replay()
  return url.slice(url.indexOf('#')).replace(/&ui=penpa/, '')
}

// `undoredo_counter++` makes it one Undo step of the solver's own.
export function shadeFirstCellInPage () {
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[0], 1)
  pu.redraw()
}

export function puzzleSolveLinkInPage ({ title, author, rules, tabs, size = 10, rows = size, outsideClues = [], checks = [], points = false }) {
  create_newboard(undefined, { ...newgrid_form(), size1: size, size2: rows, space: Array(4).fill(outsideClues.length ? 1 : 0) })
  outsideClues.forEach((clue, i) => { pu.pu_q.number[pu.centerlist[i]] = [String(clue), 1, '1'] })
  pu.share_info.title = title
  pu.share_info.author = author
  pu.share_info.rules = rules
  UserSettings.tab_settings = tabs
  if (points) pu.mode.grid[1] = '1'
  pu.answer_check = new Set(checks)
  const url = checks.length ? pu.maketext_solve_solution() : pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

// A columns x rows grid whose cell list holds only the cells `ring` in from each side (one number, or `{ top, bottom, left, right }`), so
// Penpa+ draws the thick frame round them. `clue` puts a given in the ring's top row, in column 1 (or at `[row, column]`), `hideLines`
// hides that row's grid lines, and `clues` are `[row, column, digit]` givens.
export function insetFrameBoardInPage ({ columns, rows, ring, clue = false, hideLines = false, clues = [] }) {
  UserSettings.gridtype = 'square'
  create_newboard('square', { size1: columns, size2: rows, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0], sudoku_size: 9 })
  // Penpa+ keeps two cells of canvas margin round the grid (PENPA_MARGIN_CELLS in engine_bridge_board.js).
  const margin = 2
  const cellId = (r, c) => (r + margin) * pu.nx0 + c + margin
  const { top, bottom, left, right } = typeof ring === 'number' ? { top: ring, bottom: ring, left: ring, right: ring } : ring
  const isFramed = (r, c) => r >= top && r < rows - bottom && c >= left && c < columns - right
  pu.centerlist = pu.centerlist.filter((id) => isFramed(Math.floor(id / pu.nx0) - margin, (id % pu.nx0) - margin))
  pu.make_frameline()
  if (hideLines) {
    for (let c = 0; c < columns; c++) {
      const corners = pu.point[cellId(0, c)].surround
      pu.pu_q.deletelineE[corners[0] < corners[1] ? `${corners[0]},${corners[1]}` : `${corners[1]},${corners[0]}`] = 1
    }
  }
  for (const [r, c, digit] of clues) pu.pu_q.number[cellId(r, c)] = [digit, 1, '1']
  if (clue) pu.pu_q.number[Array.isArray(clue) ? cellId(...clue) : cellId(0, 1)] = ['7', 1, '1']
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export const titledNumberLink = (browser, title, author) => withPage(browser, '', (page) => page.evaluate(({ given, answer, title, author }) => {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  pu.pu_q.number[pu.centerlist[given]] = [1, 1, '1']
  pu.pu_a.number[pu.centerlist[answer]] = [2, 2, '1']
  pu.share_info.title = title
  pu.share_info.author = author
  const url = pu.maketext_solve_solution()
  return url.slice(url.indexOf('#'))
}, { given: GIVEN_CELL, answer: ANSWER_CELL, title, author }))

// A solve link whose givens are a digit, a shaded cell and an erased grid line. Returns the link's `#` part.
export function givenMarksLinkInPage () {
  create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 })
  pu.pu_q.number[pu.centerlist[0]] = ['1', 1, '1']
  pu.pu_q.surface[pu.centerlist[1]] = 1
  const corners = pu.point[pu.centerlist[0]].surround
  pu.pu_q.deletelineE[[corners[1], corners[2]].sort((a, b) => a - b).join(',')] = 1
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

// A solve link with a circle on the middle of the first cell's outer side, half of it outside the grid. Returns the link's `#` part.
export function borderClueLinkInPage () {
  create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 })
  const cell = pu.point[pu.centerlist[0]]
  const border = pu.point.findIndex((point) => point?.type === 3 && Math.abs(point.y - cell.y) < 1 && point.x < cell.x)
  pu.pu_q.symbol[border] = [1, 'circle_L', 1]
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export async function openNumberBoard (browser, options) {
  const opened = await openSolvePage(browser, await makeNumberSolveLink(browser), options)
  await setTool(opened.page, { mode: 'number', submode: '1' })
  return opened
}

export function newBoardSolveLinkInPage ({ names, rules, drawEdges, size = 6 } = {}) {
  create_newboard(undefined, { ...newgrid_form(), size1: size, size2: size })
  if (names) UserSettings.tab_settings = names
  if (rules) pu.share_info.rules = rules
  if (drawEdges) UserSettings.draw_edges = true
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

const newBoardLinks = new Map()

export function newBoardSolveLink (browser, names, rules, drawEdges) {
  const key = JSON.stringify([names ?? null, rules ?? null, drawEdges ?? null])
  if (!newBoardLinks.has(key)) newBoardLinks.set(key, linkFromNewBoard(browser, newBoardSolveLinkInPage, { names, rules, drawEdges }))
  return newBoardLinks.get(key)
}

// In a page: `count` shadings on the answer (the question on the Setter page), one undo step each.
export function shadeManyInPage (count) {
  pu.mode_set('surface')
  for (let i = 0; i < count; i++) {
    pu.undoredo_counter++
    pu.set_surface(pu.centerlist[i % pu.centerlist.length], i % 2 ? 1 : 8)
  }
  pu.redraw()
}
