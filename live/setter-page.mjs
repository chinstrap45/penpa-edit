// What the Setter page's live files share: a new board's edit link, the `#` part of a link, a page opened again on an address, and Saved
// puzzles as the page stores it.
/* global HistoryStore, SAVED_INDEX_KEY, SAVED_PUZZLE_KEY, SAVED_THUMB_KEY -- the page defines them */
import { linkFromNewBoard, waitForDesk } from './page.mjs'

// In a page: a new Square board of `columns` by `rows`, as Penpa+'s New grid makes it, with the digit `given` in its first cell when there is
// one. Returns its edit link's `#` part.
export function editLinkInPage ({ columns, rows = columns, given }) {
  document.getElementById('nb_size1').value = columns
  document.getElementById('nb_size2').value = rows
  create_newboard()
  if (given !== undefined) {
    pu.mode_set('number')
    pu.cursol = pu.centerlist[0]
    pu.selection = [pu.cursol]
    pu.key_number(given)
  }
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

// The edit link of a new board, made on index.html: `board` as `editLinkInPage` takes it.
export const editLinkOfNewBoard = (browser, board) => linkFromNewBoard(browser, editLinkInPage, board)

export const hashOf = (link) => link.slice(link.indexOf('#'))

// A link in Penpa+'s first format, which has no `m` and opens in Edit mode (loadver1 in general.js): a 5 by 5 Square board with its first
// cell shaded on the Problem layer. Made with general.js's `encrypt_data` from that format's text.
export const NO_M_LINK = '#p=tcwxCoBQDAPQ/R+jc4ZWKYhXKUUUQQRRkDqJd/8UvMIngWR6CkU/gP+cy7Td+yp5jjm63OsJKfYS0ygfzFvUi7WB064='

// In a page: the board's size and the cells shaded on the Problem layer, to tell NO_M_LINK's board from another.
export const shadingInPage = () => ({ nx: pu.nx, ny: pu.ny, shaded: Object.keys(pu.pu_q.surface).length })

// Opens `address` in `page` and waits for the desk. `page.goto` to a link that differs only in its `#` would not reload, so the page leaves first.
export async function reopen (page, address) {
  await page.goto('about:blank')
  await page.goto(address)
  await waitForDesk(page)
}

// In a page: the board gains a column on its left, which renumbers every cell.
export const widenBoardInPage = () => pu.resize_left(1, 'white')

// Saved puzzles' list as stored, and one puzzle's data or thumbnail, read under saved_puzzles.js's own key names.
export const savedIndexOf = (page) => page.evaluate(() => localforage.getItem(SAVED_INDEX_KEY))
export const savedDataOf = (page, id) => page.evaluate((puzzleId) => HistoryStore.read(SAVED_PUZZLE_KEY(puzzleId)), id)
export const savedThumbOf = (page, id) => page.evaluate((puzzleId) => localforage.getItem(SAVED_THUMB_KEY(puzzleId)), id)

// In a page: the numbers on the Problem and the Solution layer, as `[cell index, digit]` pairs.
export function numbersByLayerInPage () {
  const numbers = (layer) => Object.entries(pu[layer].number).map(([cell, [digit]]) => [pu.centerlist.indexOf(Number(cell)), String(digit)])
  return { problem: numbers('pu_q'), solution: numbers('pu_a') }
}
