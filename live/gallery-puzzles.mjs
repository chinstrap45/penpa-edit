import { readFileSync } from 'node:fs'
import { readRecording } from './recordings.mjs'
import { LONG_RULES_PUZZLE, insetFrameBoardInPage, newBoardSolveLinkInPage, puzzleSolveLinkInPage, withPage } from './page.mjs'

// A Hexagon grid of `side` with no white space: a given on every tenth cell of Penpa+'s cell list, and an answer check on a Solution layer that shades every third.
export function shadedHexBoardInPage ({ side, title, author, rules }) {
  document.getElementById('gridtype').value = 'hex'
  UserSettings.gridtype = 'hex'
  document.getElementById('nb_size1').value = side
  document.getElementById('nb_space1').value = 0
  create_newboard()
  pu.centerlist.forEach((cell, i) => {
    if (i % 10 === 4) pu.pu_q.number[cell] = [String(1 + Math.floor(i / 10) % 9), 1, '1']
    if (i % 3 === 0) pu.pu_a.surface[cell] = 1
  })
  document.getElementById('saveinfotitle').value = title
  document.getElementById('saveinfoauthor').value = author
  document.getElementById('saveinforules').value = rules
  document.getElementById('sol_surface').checked = true
  const url = pu.maketext_solve_solution()
  return url.slice(url.indexOf('#'))
}

// The edit link's `#` part of the board the page holds.
export function currentEditLinkInPage () {
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

const LONG_RULES_REVIEWED = { ...LONG_RULES_PUZZLE, rules: Array(4).fill(LONG_RULES_PUZZLE.rules).join('\n\n'), outsideClues: [1, 2, 3, 4, 5, 6, 7, 8] }

// An 8x8 board whose thick frame runs round the inner 6x6, with three digits in the one-cell margin on each side, as in a Skyscrapers puzzle.
const OUTSIDE_CLUES_BOARD = {
  columns: 8,
  rows: 8,
  ring: 1,
  clues: [1, 2, 3].flatMap((i) => [[0, i + 1, '1'], [7, i + 1, '2'], [i + 1, 0, '3'], [i + 1, 7, '4']])
}

const LARGE_HEX = {
  side: 15,
  title: 'Large hex',
  author: 'Review page',
  rules: 'A placeholder puzzle for the review page. Its answer is a fixed pattern that shades a third of the cells.'
}

// A built entry's solve link and edit link, both of the one board `inPage` makes.
const built = (inPage, arg) => (browser) => withPage(browser, '', async (page) =>
  ({ link: await page.evaluate(inPage, arg), editLink: await page.evaluate(currentEditLinkInPage) }))

const SPEC = [
  { id: 'sudoku-9x9', name: 'Sudoku 9x9', genre: 'Sudoku', shape: '9x9', recording: 'solve/sudoku-9x9' },
  { id: 'sudoku-6x6', name: 'Sudoku 6x6', genre: 'Sudoku', shape: '6x6', recording: 'solve/sudoku-6x6' },
  { id: 'killer', name: 'Killer Sudoku', genre: 'Killer Sudoku', shape: '9x9', recording: 'solve/killer' },
  { id: 'starbattle', name: 'Star Battle', genre: 'Star Battle', shape: '10x10', recording: 'solve/starbattle' },
  { id: 'slitherlink', name: 'Slitherlink', genre: 'Slitherlink', shape: '5x5', recording: 'solve/slitherlink' },
  { id: 'or-shading', name: 'Or-shading', genre: 'Shading', shape: '5x5', recording: 'solve/or-shading' },
  { id: 'long-rules', name: 'Long rules', genre: 'Lorem ipsum rules, outside clues', shape: '10x10', gridtype: 'square', build: built(puzzleSolveLinkInPage, LONG_RULES_REVIEWED) },
  { id: 'outside-clues', name: 'Outside clues', genre: 'Clues in a margin outside the frame', shape: '6x6 + margin', gridtype: 'square', build: built(insetFrameBoardInPage, OUTSIDE_CLUES_BOARD) },
  { id: 'rectangle', name: 'Arukone 14x9', genre: 'Arukone', shape: '14x9, not square', recording: 'genre/arukone' },
  { id: 'hex', name: 'Hex grid', genre: 'Sudoku', shape: 'hexagonal', recording: 'grid/hex-sudoku' },
  { id: 'triangle', name: 'Triangle grid', genre: 'Sudoku', shape: 'triangular', recording: 'grid/tri-sudoku' },
  { id: 'no-rules', name: 'Blank board', genre: 'None', shape: '6x6, no rules text', gridtype: 'square', build: built(newBoardSolveLinkInPage, {}) },
  { id: 'large', name: 'Large hex', genre: 'Shading', shape: 'hexagonal, side 15 (631 cells)', gridtype: 'hex', build: built(shadedHexBoardInPage, LARGE_HEX) }
]

// An entry with a recording, and the link and grid type that recording's header gives it.
async function withLink (entry) {
  const { source, gridtype } = (await readRecording(entry.recording)).header
  return { ...entry, gridtype, link: source }
}

export async function galleryEntries (browser) {
  return Promise.all(SPEC.map(async ({ build, ...entry }) => {
    if (!entry.recording) return { ...entry, ...await build(browser) }
    const { recording, ...linked } = await withLink(entry)
    return linked
  }))
}

// The entries with a recording, each keeping its recording's name. They need no browser, so a test file can read them
// while it defines its tests.
export function recordedEntries () {
  return Promise.all(SPEC.filter((entry) => entry.recording).map(withLink))
}

export const GALLERY_FILE = new URL('../docs/gallery-puzzles.js', import.meta.url)

export function listedPuzzles (file = GALLERY_FILE) {
  const source = readFileSync(file, 'utf8')
  // eslint-disable-next-line no-new-func -- reads the list from the page's own script text
  return new Function(`${source}; return GALLERY_PUZZLES`)()
}

// The text of `docs/gallery-puzzles.js`: a classic script, since a module does not load over `file://`.
export function renderGalleryFile (entries) {
  return '// Generated by `node live/generate-gallery.mjs` from `live/gallery-puzzles.mjs`; edit that, not this.\n' +
    `const GALLERY_PUZZLES = [\n${entries.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]\n`
}
