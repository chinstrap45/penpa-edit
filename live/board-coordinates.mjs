// The reads the board-coordinates live files share: the New Grid form filled in page, the cells Penpa+ draws, the card's visible area, and the
// contrast and sliding checks. Not a check itself, so `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { animationsDone, boardCanvasInPage, contrastHelpersInPage, WCAG_AA_TEXT, linkFromNewBoard, labelsInPage, setTheme, OLD_GUTTER_TINT } from './page.mjs'

export const SWITCH = 'Show board coordinates'

export const FAR_SWITCH = 'Labels on all four sides'

export const SELECTION_SWITCH = 'Highlight the selected row and column'
export const CORNER_SWITCH = 'Name selected cells in the top-left corner'
export const LETTERS_SWITCH = 'Letters (A, B…) for rows and columns before 1'

// Cell centres and labels may differ by rounding.
export const SLACK_PX = 1.5

// The drawn box includes the grid's outer line, which is a few px thick.
export const DRAWN_SLACK_PX = 4

// `space` is the blank lines on every side's start (top and left) as one number, or [top, bottom, left, right]. Each side of `added` ('t', 'b',
// 'l' or 'r') gets the line of cells just past the grid put back into that space, as Box mode does and a saved puzzle keeps (#702).
function newBoardInPage ({ columns, rows, space = 0, gridtype = 'square', added = [] }) {
  document.getElementById('gridtype').value = gridtype
  UserSettings.gridtype = gridtype
  document.getElementById('nb_size1').value = columns
  document.getElementById('nb_size2').value = rows
  const [top, bottom, left, right] = Array.isArray(space) ? space : [space, 0, space, 0]
  document.getElementById('nb_space1').value = top
  document.getElementById('nb_space2').value = bottom
  document.getElementById('nb_space3').value = left
  document.getElementById('nb_space4').value = right
  create_newboard()
  const rowOf = (id) => Math.floor(id / pu.nx0)
  const columnOf = (id) => id % pu.nx0
  const [firstId, lastId] = [Math.min(...pu.centerlist), Math.max(...pu.centerlist)]
  const line = { t: [rowOf(firstId) - 1, rowOf(firstId) - 1, columnOf(firstId), columnOf(lastId)], b: [rowOf(lastId) + 1, rowOf(lastId) + 1, columnOf(firstId), columnOf(lastId)], l: [rowOf(firstId), rowOf(lastId), columnOf(firstId) - 1, columnOf(firstId) - 1], r: [rowOf(firstId), rowOf(lastId), columnOf(lastId) + 1, columnOf(lastId) + 1] }
  for (const side of added) {
    const [fromRow, toRow, fromColumn, toColumn] = line[side]
    for (let j = fromRow; j <= toRow; j++) for (let i = fromColumn; i <= toColumn; i++) pu.centerlist.push(i + j * pu.nx0)
  }
  pu.centerlist.sort((a, b) => a - b)
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

function cellRectsInPage (canvas) {
  const origin = canvas.getBoundingClientRect()
  const cells = {}
  for (const id of pu.centerlist) {
    const corners = pu.point[id].surround.map((s) => pu.point[s])
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    cells[`${Math.floor(id / pu.nx0)},${id % pu.nx0}`] = { left: origin.left + Math.min(...xs), right: origin.left + Math.max(...xs), top: origin.top + Math.min(...ys), bottom: origin.top + Math.max(...ys) }
  }
  return { canvas: { left: origin.left, top: origin.top, right: origin.right, bottom: origin.bottom }, cells }
}

export const readCells = async (page) => {
  const canvas = await page.evaluateHandle(boardCanvasInPage)
  try { return await page.evaluate(cellRectsInPage, canvas) } finally { await canvas.dispose() }
}

// Runs in the page: the Board card's visible area (its padding box, viewport px), and how far its body scrolls. Measured here from the
// DOM, apart from the desk's own reading of the same box, so the check does not agree with the code by construction.
export function bodyViewInPage () {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  const r = body.getBoundingClientRect()
  const left = r.left + body.clientLeft
  const top = r.top + body.clientTop
  return { left, top, right: left + body.clientWidth, bottom: top + body.clientHeight, scrollsX: body.scrollWidth - body.clientWidth, scrollsY: body.scrollHeight - body.clientHeight }
}

// The width of the gutter the labels sit in, at text scale 1 (desk.css `--ui-coordinates-gutter`). A label whose centre is nearer the card's edge
// than this lies under the other axis's labels, or is clipped by the card, so only the labels beyond it are checked against the card.
export const GUTTER_PX = 30

// The light theme's coordinate gutter as the old look saved it (`OLD_COORDINATE_LOOK`), and as the pixels drawn behind a label.
export const GUTTER_TINT_CSS = OLD_GUTTER_TINT
export const GUTTER_TINT = [228, 225, 216]

// Runs in the page, given a screenshot as base64: its pixels, as [r, g, b].
async function pixelsOfPngInPage (base64) {
  const image = new Image()
  image.src = `data:image/png;base64,${base64}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const pixels = []
  for (let i = 0; i < data.length; i += 4) pixels.push([data[i], data[i + 1], data[i + 2]])
  return pixels
}

export const screenshotPixels = async (page, clip) => page.evaluate(pixelsOfPngInPage, (await page.screenshot({ clip })).toString('base64'))

// The contrast of a digit against what is drawn behind it, from the pixels of its box: the ground is the colour most
// pixels have and the digit the pixel that differs most from it.
function contrastOf (pixels) {
  const counts = new Map()
  for (const pixel of pixels) counts.set(pixel.join(), (counts.get(pixel.join()) ?? 0) + 1)
  const ground = [...counts].sort((x, y) => y[1] - x[1])[0][0].split(',').map(Number)
  const { ratio } = contrastHelpersInPage()
  return { ratio: Math.max(...pixels.map((pixel) => ratio(ground, pixel))), ground }
}

// Runs in the page: whether each label is visible, in document order.
export const isShownInPage = () => [...document.querySelectorAll('.ui-grid-coordinate')].map((node) => getComputedStyle(node).visibility === 'visible')

// Runs in the page: the gutter bands that show, by edge, and the coordinates layer's box. One evaluate, since a redraw replaces the
// bands: a locator's evaluateAll queries and measures in two round trips, so a band replaced between them measures 0,0.
export const bandsInPage = () => {
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
  const shown = [...document.querySelectorAll('.ui-gutter-band')].filter((n) => n.getClientRects().length)
  return { layer: box(document.querySelector('.ui-grid-coordinates')), bands: Object.fromEntries(shown.map((n) => [n.dataset.edge, box(n)])) }
}

// Whether `box` lies inside `view`, give or take `slack` px on each side.
export const isInside = (box, view, slack = 0) => box.left >= view.left - slack && box.top >= view.top - slack && box.right <= view.right + slack && box.bottom <= view.bottom + slack

// The visible labels that lie whole inside the Board card's visible area.
export async function shownLabels (page) {
  const view = await page.evaluate(bodyViewInPage)
  const labels = await page.evaluate(labelsInPage)
  const shown = await page.evaluate(isShownInPage)
  return labels.filter((l, i) => shown[i] && isInside(l, view))
}

// The contrast of each of `wanted`, every label unless given, as drawn: a screenshot of its box.
export async function drawnContrasts (page, wanted) {
  const labels = wanted ?? await page.evaluate(labelsInPage)
  const contrasts = []
  for (const { text, axis, side, left, top, right, bottom } of labels) {
    const pixels = await screenshotPixels(page, { x: left, y: top, width: right - left, height: bottom - top })
    contrasts.push({ label: `${axis} ${text} on the ${side} side`, ...contrastOf(pixels) })
  }
  return contrasts
}

// Turns the page to `theme` and waits until the desk shows it, and its colours have settled.
export async function showTheme (page, theme) {
  await setTheme(page, theme)
  await animationsDone(page)
}

// Every label drawn on the open page reads at WCAG AA against what is drawn behind it, in both themes.
export async function assertLabelsReadable (page) {
  for (const theme of ['light', 'dark']) {
    await showTheme(page, theme)
    const contrasts = await drawnContrasts(page)
    assert.ok(contrasts.length > 0, 'labels are drawn')
    if (theme === 'light') for (const { label, ground } of contrasts) assert.deepEqual(ground, GUTTER_TINT, `light: ${label} sits on the gutter tint`)
    for (const { label, ratio } of contrasts) assert.ok(ratio >= WCAG_AA_TEXT, `${theme}: ${label} has contrast ${ratio.toFixed(2)}, wanted ${WCAG_AA_TEXT}`)
  }
}

export async function zoomIn (page) {
  const button = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 8 && await button.isEnabled(); i++) await button.click()
  const view = await page.evaluate(bodyViewInPage)
  assert.ok(view.scrollsX > 100 && view.scrollsY > 100, `the zoomed board scrolls both ways (${view.scrollsX} x ${view.scrollsY})`)
}

// Runs in the page: how far the labels are slid to keep to the card's edges (desk.css reads these two variables).
export const stickOffsetsInPage = () => {
  const style = document.querySelector('.ui-grid-coordinates').style
  return { x: style.getPropertyValue('--ui-stick-x'), y: style.getPropertyValue('--ui-stick-y') }
}

// Scrolls the Board card's body a third of the way along each axis and returns the slide the labels had when the scroll event ended. The
// handler is added after the desk's own, so it runs second, before the next frame can redraw the labels (they are redrawn every frame
// while the coordinates are on), which would hide a missing scroll listener.
export const scrollThird = (page, read = stickOffsetsInPage) => page.evaluate((read) => new Promise((resolve) => {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  // eslint-disable-next-line no-new-func -- runs a function's source in the page
  body.addEventListener('scroll', () => resolve(new Function(`return (${read})()`)()), { once: true })
  body.scrollLeft = (body.scrollWidth - body.clientWidth) / 3
  body.scrollTop = (body.scrollHeight - body.clientHeight) / 3
}), read.toString())

export const boardLinkOf = (browser, options) => linkFromNewBoard(browser, newBoardInPage, options)

// The top bar's Board coordinates menu is shut and done animating: Web Awesome ignores an open that comes while its hide animation still runs.
export const isMenuShut = (page) => page.locator('wa-dropdown.ui-coordinates-menu').evaluate((node) => !node.open && !node.shadowRoot.querySelector('wa-popup').active)
