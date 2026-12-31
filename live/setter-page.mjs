// Penpa+'s own objects stay in this file, since a live file that opens the solve page may not read them (test/ui-boundary.test.mjs).
/* global HistoryStore, SAVED_INDEX_KEY, SAVED_PUZZLE_KEY, SAVED_THUMB_KEY -- the page defines them */
import { waitForDesk } from './page.mjs'
import { linkFromNewBoard } from './boards.mjs'

// In a page: `given` is a digit put in the first cell. Returns the edit link's `#` part.
export function editLinkInPage ({ columns, rows = columns, given }) {
  create_newboard(undefined, { ...newgrid_form(), size1: columns, size2: rows })
  if (given !== undefined) {
    pu.mode_set('number')
    pu.cursol = pu.centerlist[0]
    pu.selection = [pu.cursol]
    pu.key_number(given)
  }
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

export const editLinkOfNewBoard = (browser, board) => linkFromNewBoard(browser, editLinkInPage, board)

// In a page: the edit link's `#` part of a new board of the grid type `gridtype`, with New grid's `form` fields.
function editLinkOfGridInPage ({ gridtype, form }) {
  UserSettings.gridtype = gridtype
  create_newboard(undefined, { ...newgrid_form(), ...form })
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

export const editLinkOfGrid = (browser, gridtype, form) => linkFromNewBoard(browser, editLinkOfGridInPage, { gridtype, form })

export const hashOf = (link) => link.slice(link.indexOf('#'))

// A link in Penpa+'s first format, which has no `m` and opens in Edit mode (loadver1 in load_first_format.js): a 5 by 5 Square board with its first
// cell shaded on the Problem layer. Made with general.js's `encrypt_data` from that format's text.
export const NO_M_LINK = '#p=tcwxCoBQDAPQ/R+jc4ZWKYhXKUUUQQRRkDqJd/8UvMIngWR6CkU/gP+cy7Td+yp5jjm63OsJKfYS0ygfzFvUi7WB064='

// In a page: makes the puzzle one of Penpa+'s version `version`, which the links written after it hold.
export function setVersionInPage (version) {
  pu.version = version
}

// In a page: enough to tell NO_M_LINK's board from another.
export const shadingInPage = () => ({ nx: pu.nx, ny: pu.ny, shaded: Object.keys(pu.pu_q.surface).length })

// Opens `address` in `page` and waits for the desk. `page.goto` to a link that differs only in its `#` would not reload, so the page leaves first.
export async function reopen (page, address) {
  await page.goto('about:blank')
  await page.goto(address)
  await waitForDesk(page)
}

// In a page: the board gains a column on its left, which renumbers every cell.
export const widenBoardInPage = () => pu.resize_left(1, 'white')

export const savedIndexOf = (page) => page.evaluate(() => localforage.getItem(SAVED_INDEX_KEY))
export const savedDataOf = (page, id) => page.evaluate((puzzleId) => HistoryStore.read(SAVED_PUZZLE_KEY(puzzleId)), id)
export const savedThumbOf = (page, id) => page.evaluate((puzzleId) => localforage.getItem(SAVED_THUMB_KEY(puzzleId)), id)

// In a page: `[cell index, digit]` pairs.
export function numbersByLayerInPage () {
  const numbers = (layer) => Object.entries(pu[layer].number).map(([cell, [digit]]) => [pu.centerlist.indexOf(Number(cell)), String(digit)])
  return { problem: numbers('pu_q'), solution: numbers('pu_a') }
}

// In a page: localforage, which holds the Setter page's lists and puzzles, refuses every write until `window.letWrites()`.
export function refuseWritesInPage () {
  const { setItem } = localforage
  window.letWrites = () => { localforage.setItem = setItem }
  localforage.setItem = async () => { throw new DOMException('the storage is full', 'QuotaExceededError') }
}
