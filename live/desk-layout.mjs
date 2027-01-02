// Not a check itself, so `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { afterChange } from './page.mjs'
import { settleTo } from './settle.mjs'

// Box edges may differ by rounding.
export const SLACK_PX = 1
// desk.js's gaps: between two cards of a column (a card bar's height), round and between the columns, and above and below them.
export const CARD_GAP_PX = 10
export const DESK_MARGIN_PX = 14
export const TOP_MARGIN_PX = 6
// desk.js's gap between the left column and the footer under it.
export const FOOTER_GAP_PX = 4
// Where the left column ends: above the footer, or at the desk's bottom margin where the footer is hidden.
export const leftColumnBottom = ({ desk, footer }) => (footer ? footer.y - FOOTER_GAP_PX : desk.y + desk.h - TOP_MARGIN_PX)
// desk.css's controls over a side column, and the gap under them, at text scale 1.
export const CORNER_GAP_PX = 5
// tool-cards.js's MOUSE_BODY_SLACK_PX, and 1 px of rounding.
export const MOUSE_SLACK_PX = 3
export const MODE_MIN_HEIGHT_PX = 170
// desk.js's least height of the Mouse card. RULES_SHARE is desk.css's: where Rules stops giving way to Mouse
// (Chris, 2026-11-17).
export const MOUSE_MIN_HEIGHT_PX = 140
// desk.js's least height of a card another script adds.
export const ADDED_MIN_HEIGHT_PX = 80
// The least a resize bar leaves of a card with a one-line title at text scale 1: cards.css's title bar and desk.js's CARD_BODY_MIN_PX.
export const SET_MIN_HEIGHT_PX = 74
export const RULES_SHARE = 0.55
// desk.js's step of a bar per arrow key.
export const BAR_KEY_STEP_PX = 10
// Further than any desk is wide or tall: a drag this far stops at a limit.
export const FAR_PX = 3000
// "Arrow, graphic, in a circle": the longest name a pin has.
export const LONG_NAMED_PIN = { mode: 'symbol', submode: 'arrow_GP_C', style: null }

// The desk's cards, by name, in the order the fuzz's card actions index them.
export const CARDS = ['Board', 'Mouse', 'Rules', 'Pinned', 'Mode', 'Recent']
export const LEFT_CARDS = ['Rules', 'Mouse']
export const RIGHT_CARDS = ['Pinned', 'Mode', 'Recent']

// Turns the wheel where the mouse is until `read` gives `want`. Firefox scrolls no more than about a page of the scrolled box
// for one wheel event, however far it asks, so each read sends another.
export const wheelUntil = (page, read, want, message) => settleTo(async () => {
  await page.mouse.wheel(0, FAR_PX)
  return read()
}, want, message, { patient: true })

export const assertNear = (got, want, what) => assert.ok(Math.abs(got - want) <= SLACK_PX, `${what} is ${got}, not ${want}`)

export const sameBox = (a, b, slack = SLACK_PX) => ['x', 'y', 'w', 'h'].every((edge) => Math.abs(a[edge] - b[edge]) <= slack)

export const overlaps = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5

// board.css's padding of the Board card's body round the grid.
export const CARD_PADDING_PX = 8
// desk.js's widest a measure or a scaled hand-set width makes a side column, the right one's wanted width aside.
export const SIDE_COLUMN_MAX_PX = 640
// desk.js's least width of each side column and of the Board. A window narrower than
// NARROW_WINDOW_PX has the `_NARROW_` ones.
export const NARROW_WINDOW_PX = 1200
export const LEFT_COLUMN_MIN_PX = 260
export const RIGHT_COLUMN_MIN_PX = 280
// How far its Resize bar takes the right column, at text scale 1.
export const RIGHT_COLUMN_SQUEEZED_PX = 170
export const LEFT_COLUMN_NARROW_MIN_PX = 200
export const RIGHT_COLUMN_NARROW_MIN_PX = 260
// desk.js's width of a column whose shown cards are all folded, at text scale 1.
export const FOLDED_COLUMN_PX = 150
// At text scale 1.
export const BOARD_MIN_PX = 240
// desk.js's mark of a layout whose widths it need not measure again.
export const MEASURE_VERSION = 2
// desk.js's measured right column at text scale 1 where a square Board leaves room and no pinned name needs more (the `_NARROW_` one in a narrow window), and its greatest text scale
// (reached at 3840x2160).
export const RIGHT_COLUMN_WANTED_PX = 370
export const RIGHT_COLUMN_NARROW_WANTED_PX = 290
export const TEXT_SCALE_MAX = 2.25
// desk.js's window whose text scale is 1: a larger one's is the lesser of the two ratios to it.
export const TEXT_SCALE_FROM = { width: 1600, height: 960 }

export function dockedFaults ({ desk, corner, footer, cards }, { left = LEFT_CARDS, right = RIGHT_CARDS } = {}) {
  const columns = [left, ['Board'], right].map((names) => names.filter((name) => cards[name])).filter((names) => names.length)
  // On the solve page only the right column has controls over it.
  const isUnderCorner = (names) => right.includes(names[0])
  const faults = []
  const check = (what, got, want) => { if (Math.abs(got - want) > SLACK_PX) faults.push(`${what} is ${got}, not ${want}`) }
  let x = desk.x + DESK_MARGIN_PX
  for (const names of columns) {
    let y = desk.y + TOP_MARGIN_PX + (isUnderCorner(names) ? corner.h + CORNER_GAP_PX : 0)
    for (const name of names) {
      check(`${name}'s left`, cards[name].x, x)
      check(`${name}'s width`, cards[name].w, cards[names[0]].w)
      check(`${name}'s top`, cards[name].y, y)
      y += cards[name].h + CARD_GAP_PX
    }
    const isLeftColumn = !names.includes('Board') && left.includes(names[0])
    check(`the bottom of ${names.at(-1)}`, y - CARD_GAP_PX, leftColumnBottom({ desk, footer: isLeftColumn ? footer : null }))
    x += cards[names[0]].w + DESK_MARGIN_PX
  }
  // A right side with every card closed keeps the width of its controls.
  if (!right.some((name) => cards[name])) x += corner.w + DESK_MARGIN_PX
  check('the right end of the last column', x, desk.x + desk.w)
  return faults
}

export function overlappingCards (cards) {
  const shown = Object.keys(cards).filter((name) => cards[name])
  return shown.flatMap((a, i) => shown.slice(i + 1).filter((b) => overlaps(cards[a], cards[b])).map((b) => `${a} over ${b}`))
}

// Each read follows two rendered frames, since a ResizeObserver runs only in a frame and two reads can both land before the frame that
// moves the page. The wait is `patient`: `settle` sees only whether the last two reads agree, so a page still moving looks to it like a
// value that has stopped at `false`.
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

export function readDeskInPage (names) {
  const rect = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const footer = document.querySelector('.ui-footer')
  return {
    desk: rect(document.querySelector('.ui-desk')),
    footer: footer?.checkVisibility() ? rect(footer) : null,
    corner: rect(document.querySelector('.ui-corner-right')),
    cards: Object.fromEntries(names.map((name) => {
      const node = document.querySelector(`section[aria-label="${name}"]`)
      return [name, node.offsetParent === null ? null : rect(node)]
    }))
  }
}

// The desk and every card of `CARDS`, once two reads in a row agree.
export const readDesk = (page) => steady(page, readDeskInPage, CARDS)

async function dragFrom (page, point, dx, dy) {
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  // Kept inside the window: Firefox under Playwright gets no pointer event from outside it.
  const { width, height } = page.viewportSize()
  const inside = (at, size) => Math.min(Math.max(at, 1), size - 1)
  await page.mouse.move(inside(point.x + dx, width), inside(point.y + dy, height), { steps: 5 })
  await page.mouse.up()
}

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

// The middle of a card's heading; the Board has none, so its tool name's place. Rules is headed by the puzzle's title.
export const headPoint = async (page, name) => {
  const region = page.getByRole('region', { name })
  const headings = { Board: '.ui-board-tool', Rules: '.ui-title, h2' }
  const heading = headings[name] ? region.locator('.ui-head').locator(headings[name]).last() : region.getByRole('heading', { name })
  return centre(await heading.boundingBox())
}

const MAX_TABS = 40

export async function tabTo (page, target) {
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((node) => node === document.activeElement)) return
  }
  assert.fail(`Tab did not reach the target in ${MAX_TABS} presses`)
}

export const columnBar = (page, side) => page.getByRole('separator', { name: `Resize the ${side} column` })

export async function dragColumnBar (page, side, dx) {
  await dragFrom(page, centre(await columnBar(page, side).boundingBox()), dx, 0)
}

export const cardBar = (page, name) => page.getByRole('separator', { name: `Resize the ${name} card` })

export async function dragCardBar (page, name, dy) {
  await dragFrom(page, centre(await cardBar(page, name).boundingBox()), 0, dy)
}

const region = (page, name) => page.getByRole('region', { name, exact: true })

// Picks a card up by its heading and holds it over a point, the mouse still down.
export async function liftCard (page, name, to) {
  const from = await headPoint(page, name)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 5 })
}

export async function slotPoint (page, name, where) {
  const box = await region(page, name).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height * (where === 'above' ? 0.25 : 0.75) }
}

export async function moveCard (page, name, where, target) {
  await liftCard(page, name, await slotPoint(page, target, where))
  await page.mouse.up()
}

// The controls of the Board card's header and of the corners, each with the part it is in and the box that must hold it.
export function readHeaderInPage () {
  const rect = (node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  // The coordinates button's icon has digits of its own.
  const nameOf = (node) => node.matches('.ui-timer') ? 'clock' : node.querySelector('.ui-sr-only')?.textContent ?? node.textContent.trim().replace(/^[\d\s]+(?=Board)/, '')
  const CONTROLS = ':is(wa-button, .ui-timer, .ui-layer-switch, .ui-board-tool)'
  const holders = [document.querySelector('.ui-card-board > .ui-head'), ...document.querySelectorAll('.ui-corner')]
  return holders.flatMap((holder) => [...holder.querySelectorAll(CONTROLS)]
    .filter((node) => !node.closest('.ui-view-panel') && node.getBoundingClientRect().width > 0)
    .map((node) => ({ name: nameOf(node), part: node.closest('[class^="ui-board-"]:not(.ui-board-tool), .ui-corner').className.match(/(board|corner)-\w+/)[0], ...rect(node), holder: rect(holder) })))
}

export const overlapping = (items) => items.flatMap((a, i) => items.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => `${a.name} / ${b.name}`))
export const outside = (items) => items.filter(({ x, y, w, h, holder }) => x < holder.x - SLACK_PX || x + w > holder.x + holder.w + SLACK_PX ||
  y < holder.y - SLACK_PX || y + h > holder.y + holder.h + SLACK_PX).map((item) => item.name)
export const cardsOutside = ({ desk, cards }) => outside(Object.keys(cards).filter((name) => cards[name]).map((name) => ({ name, ...cards[name], holder: desk })))

export async function tryTwice (page) {
  const tryButton = page.getByRole('button', { name: 'Try', exact: true })
  await tryButton.click()
  await tryButton.click()
  await page.getByText('Trial 2', { exact: true }).waitFor()
}

// With all three closed, the solve page's right column is as narrow as its controls, and every action is in "⋯".
export const setRightCardsClosed = (page, closed) => page.evaluate(async (isClosed) => {
  const { setCardClosed } = await window.deskReady
  for (const id of ['pins', 'mode', 'recent']) setCardClosed(id, isClosed)
}, closed)
