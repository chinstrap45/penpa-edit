// The layout constants and reads the live tests of solve.html's desk share. Not a check itself, so `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { afterChange } from './page.mjs'
import { settleTo } from './settle.mjs'

// Box edges may differ by rounding.
export const SLACK_PX = 1
// desk.js's gaps: between two cards of a column (a card bar's height), round and between the columns, and above and below them.
export const CARD_GAP_PX = 10
export const DESK_MARGIN_PX = 14
export const TOP_MARGIN_PX = 12
// desk.js's Mouse body slack for its borders, and rounding.
export const MOUSE_SLACK_PX = 3
export const MODE_MIN_HEIGHT_PX = 170
// desk.js's least height of each reading card, and the share of the left column Rules stops at when Mouse needs the rest
// (Chris, 2026-11-17).
export const RULES_MIN_HEIGHT_PX = 80
export const MOUSE_MIN_HEIGHT_PX = 140
// desk.js's least height of a card another script adds.
export const ADDED_MIN_HEIGHT_PX = 80
export const RULES_SHARE = 0.55
// desk.js's step of a bar per arrow key.
export const BAR_KEY_STEP_PX = 10
// Further than any desk is wide or tall: a drag this far stops at a limit.
export const FAR_PX = 3000
// "Arrow, graphic, in a circle": the longest name a pin has.
export const LONG_NAMED_PIN = { mode: 'symbol', submode: 'arrow_GP_C', style: null }

// The desk's cards, by name, in the order the fuzz's card actions index them.
export const CARDS = ['Board', 'Mouse', 'Rules', 'Pinned', 'Mode', 'Recent']
// Each side column's cards, top to bottom.
export const LEFT_CARDS = ['Rules', 'Mouse']
export const RIGHT_CARDS = ['Pinned', 'Mode', 'Recent']

export const assertNear = (got, want, what) => assert.ok(Math.abs(got - want) <= SLACK_PX, `${what} is ${got}, not ${want}`)

export const sameBox = (a, b, slack = SLACK_PX) => ['x', 'y', 'w', 'h'].every((edge) => Math.abs(a[edge] - b[edge]) <= slack)

export const overlaps = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5

// desk.css's --ui-bar-padding, the gap at the top bar's left end.
export const BAR_PADDING_PX = 14
// desk.css's padding of the Board card's body round the grid.
export const CARD_PADDING_PX = 8
// desk.js's widest a measure or a scaled hand-set width makes a side column.
export const SIDE_COLUMN_MAX_PX = 640
// desk.js's least width of each side column and of the Board, and its unmeasured right column. A window narrower than
// NARROW_WINDOW_PX has the `_NARROW_` ones.
export const NARROW_WINDOW_PX = 1200
export const LEFT_COLUMN_MIN_PX = 260
export const RIGHT_COLUMN_MIN_PX = 280
export const LEFT_COLUMN_NARROW_MIN_PX = 200
export const RIGHT_COLUMN_NARROW_MIN_PX = 260
// desk.js's width of a column whose shown cards are all folded, at text scale 1.
export const FOLDED_COLUMN_PX = 150
export const BOARD_MIN_PX = 240
export const RIGHT_COLUMN_UNMEASURED_PX = 410
// desk.js's least measured right column at text scale 1 (the `_NARROW_` one in a narrow window), and its greatest text scale
// (reached at 3840x2160).
export const RIGHT_COLUMN_MEASURED_MIN_PX = 370
export const RIGHT_COLUMN_NARROW_MEASURED_MIN_PX = 290
export const TEXT_SCALE_MAX = 2.25

// Each way a desk read by `readDeskInPage` is not docked: its shown columns and the Board side by side across it, each
// column's shown cards in order down it, one gap apart.
export function dockedFaults ({ desk, cards }, { left = LEFT_CARDS, right = RIGHT_CARDS } = {}) {
  const columns = [left, ['Board'], right].map((names) => names.filter((name) => cards[name])).filter((names) => names.length)
  const faults = []
  const check = (what, got, want) => { if (Math.abs(got - want) > SLACK_PX) faults.push(`${what} is ${got}, not ${want}`) }
  let x = desk.x + DESK_MARGIN_PX
  for (const names of columns) {
    let y = desk.y + TOP_MARGIN_PX
    for (const name of names) {
      check(`${name}'s left`, cards[name].x, x)
      check(`${name}'s width`, cards[name].w, cards[names[0]].w)
      check(`${name}'s top`, cards[name].y, y)
      y += cards[name].h + CARD_GAP_PX
    }
    check(`the bottom of ${names.at(-1)}`, y - CARD_GAP_PX, desk.y + desk.h - TOP_MARGIN_PX)
    x += cards[names[0]].w + DESK_MARGIN_PX
  }
  check('the right end of the last column', x, desk.x + desk.w)
  return faults
}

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

async function dragFrom (page, point, dx, dy) {
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  await page.mouse.move(point.x + dx, point.y + dy, { steps: 5 })
  await page.mouse.up()
}

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

// The middle of a card's heading; the Board has none, so its header's middle.
export const headPoint = async (page, name) => {
  const region = page.getByRole('region', { name })
  return centre(await (name === 'Board' ? region.locator('.ui-head') : region.getByRole('heading', { name })).boundingBox())
}

const MAX_TABS = 40

// Presses Tab until `target` has the focus.
export async function tabTo (page, target) {
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((node) => node === document.activeElement)) return
  }
  assert.fail(`Tab did not reach the target in ${MAX_TABS} presses`)
}

// The bar between a side column and the Board, by the side's name.
export const columnBar = (page, side) => page.getByRole('separator', { name: `Resize the ${side} column` })

export async function dragColumnBar (page, side, dx) {
  await dragFrom(page, centre(await columnBar(page, side).boundingBox()), dx, 0)
}

// The bar under a side card, by the card's name.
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

// A point in the upper or lower half of a shown card: the slot above it or below it.
export async function slotPoint (page, name, where) {
  const box = await region(page, name).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height * (where === 'above' ? 0.25 : 0.75) }
}

export async function moveCard (page, name, where, target) {
  await liftCard(page, name, await slotPoint(page, target, where))
  await page.mouse.up()
}

// The top bar of `solve.html`, one box for each control and the heading shown in it.
export function readBarInPage () {
  const bar = document.querySelector('.ui-bar')
  const outer = bar.getBoundingClientRect()
  const items = [...bar.children].filter((node) => !node.matches('.ui-spacer') && node.getBoundingClientRect().width > 0)
    .map((node) => { const r = node.getBoundingClientRect(); return { name: node.matches('.ui-timer') ? 'clock' : node.textContent.trim(), x: r.x, y: r.y, w: r.width, h: r.height } })
  const title = bar.querySelector('.ui-title')
  const author = bar.querySelector('.ui-author')
  return {
    labelShown: bar.querySelector('.ui-answer-check').getBoundingClientRect().width > 0,
    compact: bar.classList.contains('is-compact'),
    cut: [title, author].some((node) => node.scrollWidth > node.clientWidth),
    bar: { left: outer.left, right: outer.right },
    items
  }
}

export const overlapping = ({ items }) => items.flatMap((a, i) => items.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => `${a.name} / ${b.name}`))
export const outside = ({ bar, items }) => items.filter((item) => item.x < bar.left - SLACK_PX || item.x + item.w > bar.right + SLACK_PX).map((item) => item.name)

export async function tryTwice (page) {
  const tryButton = page.getByRole('button', { name: 'Try', exact: true })
  await tryButton.click()
  await tryButton.click()
  await page.getByText('Trial 2', { exact: true }).waitFor()
}
