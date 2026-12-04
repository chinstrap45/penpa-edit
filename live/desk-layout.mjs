// The layout constants and reads the live tests of solve.html's desk share. Not a check itself, so `live/**/*.live.mjs` skips it.
import { afterChange, LAYOUT_KEY } from './page.mjs'
import { settleTo } from './settle.mjs'

// Box edges may differ by rounding.
export const SLACK_PX = 1
// desk.js's gap between two cards of a column.
export const CARD_GAP_PX = 10
// desk.js's Mouse body slack for its borders, and rounding.
export const MOUSE_SLACK_PX = 3
export const MOUSE_MIN_HEIGHT_PX = 140
export const MODE_MIN_HEIGHT_PX = 170
export const RECENT_MIN_HEIGHT_PX = 56

// The desk's cards, by name, in the order the fuzz's card actions index them.
export const CARDS = ['Board', 'Mouse', 'Rules', 'Pinned', 'Mode', 'Recent']
// desk.js's margin above and below the columns.
export const TOP_MARGIN_PX = 12

export const sameBox = (a, b, slack = SLACK_PX) => ['x', 'y', 'w', 'h'].every((edge) => Math.abs(a[edge] - b[edge]) <= slack)

export const overlaps = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5

// desk.js's least width of the left column (Mouse's, in its MIN_SIZE), and its RIGHT_COLUMN_WIDTH_PX.
export const LEFT_COLUMN_MIN_PX = 260
export const RIGHT_COLUMN_UNFITTED_PX = 410
// desk.js's least fitted right column at text scale 1, its greatest text scale (reached at 2560x1440), and the Pinned
// card's least width, in its MIN_SIZE.
export const RIGHT_COLUMN_FITTED_MIN_PX = 370
export const TEXT_SCALE_MAX = 1.5
export const PINNED_MIN_WIDTH_PX = 240

// Each pair of the cards (name to box, null for one not shown) that meet.
export function overlappingCards (cards) {
  const shown = Object.keys(cards).filter((name) => cards[name])
  return shown.flatMap((a, i) => shown.slice(i + 1).filter((b) => overlaps(cards[a], cards[b])).map((b) => `${a} over ${b}`))
}

// Reads until two reads in a row agree. Each read follows two rendered frames, since a ResizeObserver runs only in a
// frame and two reads can both land before the frame that moves the page. The wait is `patient`: `settle` sees only
// whether the last two reads agree, so a page still moving looks to it like a value that has stopped at `false`.
export async function steady (page, inPage, arg) {
  let last = null
  await settleTo(async () => {
    await afterChange(page)
    const now = JSON.stringify(await page.evaluate(inPage, arg))
    const same = now === last
    last = now
    return same
  }, true, 'two reads in a row agree', { patient: true })
  return JSON.parse(last)
}

// Runs in the page. The desk's box and each named card's, null for a card that is not shown.
export function readDeskInPage (names) {
  const rect = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  return {
    desk: rect(document.querySelector('.ui-desk')),
    cards: Object.fromEntries(names.map((name) => {
      const node = document.querySelector(`section[aria-label="${name}"]`)
      return [name, node.offsetParent === null ? null : rect(node)]
    }))
  }
}

// A card's saved entry as a solver who placed and sized it by hand in a desk of `width` x `height` leaves it.
export const placedEntry = (box, { width, height }) => ({ ...box, vw: width, vh: height, hw: 1, hh: 1, placed: 1 })

// Puts entries over the page's kept layout, which the first card the solver drags writes, with the puzzle it is kept for.
export const keepEntries = (page, entries) => page.evaluate(([key, kept]) => {
  localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), ...kept }))
}, [LAYOUT_KEY, entries])

export async function dragFrom (page, point, dx, dy) {
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  await page.mouse.move(point.x + dx, point.y + dy, { steps: 5 })
  await page.mouse.up()
}

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

// The middle of a card's heading, where a drag picks the card up.
export const headPoint = async (page, name) => centre(await page.getByRole('region', { name }).getByRole('heading', { name }).boundingBox())

// The middle of one of a card's resize handles.
export const handlePoint = async (page, name, handle = 'bottom-right') => centre(await page.getByRole('region', { name }).getByTestId(`resize-${handle}`).boundingBox())
