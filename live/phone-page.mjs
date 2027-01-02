// Opening the phone page (docs/phone.html) with a made-up puzzle and reaching its parts by touch.
import assert from 'node:assert/strict'
import { addContrastHelpers, afterChange, openPhonePage, PENPA_ORIGIN, PHONE_HEIGHTS, textRatio, WCAG_AA_TEXT } from './page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKitRun } from './webkit.mjs'
import { insetFrameBoardInPage, linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'

export const RULES = 'Shade some cells.\nNo two shaded cells touch.'

/* global engine */

const links = new Map()
export function phoneLink (browser, fields = {}) {
  const key = JSON.stringify(fields)
  if (!links.has(key)) {
    links.set(key, linkFromNewBoard(browser, puzzleSolveLinkInPage, { title: 'Made up', author: 'A Tester', rules: RULES, tabs: ['Surface'], size: 6, ...fields }))
  }
  return links.get(key)
}

// A 9x9 grid with a clue above every column and left of every row.
const CLUES = [12, 7, 15, 9, 21, 6, 11, 18, 8].flatMap((clue, i) => [[0, i + 1, String(clue)], [i + 1, 0, String(clue)]])
// The boards a phone's layout is measured on: `size` columns, and `rows` where there are not as many.
export const BOARDS = [
  ['6x6', { size: 6 }],
  ['9x9', { size: 9 }],
  ['10x14', { size: 10, rows: 14 }],
  ['15x15', { size: 15 }],
  ['10x20', { size: 10, rows: 20 }],
  ['9x9 with clues outside', { size: 10, clues: CLUES }]
]
// A link of one of them, with no rules, so no sheet opens.
export const boardLink = (browser, { clues, ...fields }) => clues
  ? linkFromNewBoard(browser, insetFrameBoardInPage, { columns: 10, rows: 10, ring: { top: 1, left: 1, bottom: 0, right: 0 }, clues })
  : phoneLink(browser, { ...fields, rules: '' })

// What is on the page of the desktop's layout or of Penpa+'s own page.
export function foreignInPage () {
  const FOREIGN = '.ui-root, .ui-desk, .ui-card, .ui-paste-page, .ui-welcome, .swal2-popup, #puzzle-container > *'
  return [...document.querySelectorAll(FOREIGN)].filter((node) => node.checkVisibility({ visibilityProperty: true })).map((node) => node.className || node.id)
}

export const place = (page, name) => page.getByRole('button', { name, exact: true })
export const sheet = (page, name) => page.getByRole('dialog', { name })
export const sheetCount = (page) => page.locator('dialog').count()
export async function openMenu (page) {
  await place(page, 'Menu').tap()
  await sheet(page, 'Menu').waitFor()
}

export async function openPhone (browser, query, options) {
  const opened = await openPhonePage(browser, query, options)
  return opened.page
}

// The page with the rules, which a first opening shows, closed.
export async function openPhoneOnBoard (browser, query, options) {
  const page = await openPhone(browser, query, options)
  await sheet(page, 'Made up').getByRole('button', { name: 'Close' }).tap()
  await settleTo(() => sheetCount(page), 0)
  return page
}

// Android's Back, which Escape sends too. A browser with no `CloseWatcher`, as Safari, goes back in history.
export async function pressBack (page) {
  if (await page.evaluate(() => Boolean(window.CloseWatcher))) {
    await page.keyboard.press('Escape')
  } else {
    await page.evaluate(() => history.back())
  }
}

export const shade = (page) => page.evaluate(() => engine.setTool({ mode: 'surface', style: 1 }))

export const centreOfCell = (page, row, column) => page.evaluate(([r, c]) => {
  const { rows, columns } = engine.getGridAxes()
  return { x: columns[c], y: rows[r] }
}, [row, column])

// The check beside the keys that ends picking.
export const pickingCheck = (page) => page.getByRole('button', { name: /^Done, \d+ cells? picked$/ })
export const allButton = (page) => page.getByRole('button', { name: 'Select all cells' })
export const isPicking = (page) => pickingCheck(page).isVisible()

// A finger held on a cell until picking starts, and lifted.
export async function hold (page, touch, row, column) {
  await touch('touchStart', await centreOfCell(page, row, column))
  await settleTo(() => isPicking(page), true)
  await touch('touchEnd')
}

export async function switchNumbers (page) {
  await place(page, 'Menu').tap()
  await sheet(page, 'Menu').getByRole('switch', { name: 'Row and column numbers' }).tap()
  await page.keyboard.press('Escape')
  await settleTo(() => sheetCount(page), 0)
  await afterChange(page)
}

export const waitForTheme = (page, isDark) => settleTo(() => page.evaluate(() => document.documentElement.classList.contains('boot-dark')), isDark)

// The least a finger hits, in px each way.
export const FINGER_PX = 44

// Every one of `texts` has the contrast to be read, in both themes.
export async function assertReads (page, texts) {
  await addContrastHelpers(page)
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme })
    await waitForTheme(page, colorScheme === 'dark')
    const ratios = await Promise.all((await texts.all()).map(textRatio))
    assert.notEqual(ratios.length, 0, 'there is text to read')
    assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${colorScheme}: ${ratios}`)
  }
}

export const waitForBar = (page, height, where) => settleTo(() => page.evaluate(() => document.querySelector('.ph-bar').getBoundingClientRect().bottom), height, where)

export async function tapCell (page, row, column) {
  const { x, y } = await centreOfCell(page, row, column)
  await page.touchscreen.tap(x, y)
  await afterChange(page)
}

export const MODES = {
  Digits: 'sudoku/1',
  Corner: 'sudoku/2',
  Shade: 'surface/',
  'Line ×': 'combi/linex',
  Number: 'number/1',
  Star: 'symbol/star',
  Thermo: 'special/thermo',
  Wall: 'wall/',
  Colours: 'multicolor/'
}
// Tools with more than one mark on the keypad.
const MARK_MODES = { Stars: 'combi/star', Ships: 'combi/battleship', 'Shade + line': 'combi/yajilin' }
export const toolOf = (name) => {
  const [mode, submode] = { ...MODES, ...MARK_MODES }[name].split('/')
  return { mode, submode: submode || null, style: null }
}
export const useTool = (page, name) => page.evaluate((tool) => engine.setTool(window.toolGuide.toolCall(tool)), toolOf(name))
export const LAST_PINS_KEY = 'chinstrap.pins-last'

// A browser context whose last puzzle left these pins.
export const withLastPinTools = (pins) => (context) => context.addInitScript(([key, value]) => { localStorage.getItem(key) ?? localStorage.setItem(key, value) },
  [LAST_PINS_KEY, JSON.stringify({ pins, colours: {} })])
export const withLastPins = (names) => withLastPinTools(names.map(toolOf))

// The page on a 9x9 board unless told, with the modes named as its pins and the first in use.
export async function openModes (browser, names, { board = { size: 9 }, ...options } = {}) {
  const page = await openPhone(browser, await boardLink(browser, board), {
    setup: withLastPins(names),
    ...options
  })
  await useTool(page, names[0])
  await settleTo(() => modeNames(page), names.slice(0, 8))
  // A tap on a mode not yet drawn as the one in use would open its choices instead.
  await settleTo(() => mode(page, names[0]).getAttribute('aria-pressed'), 'true')
  return page
}

export const keypad = (page) => page.getByRole('group', { name: 'Keypad' })
export const key = (page, name) => keypad(page).getByRole('button', { name, exact: true })
export const modes = (page) => page.getByRole('group', { name: 'Pinned tools' })
// A mode's button is named by the mode, and what a tap on it opens after a comma.
export const mode = (page, name) => modes(page).locator(`.ph-mode:is([aria-label="${name}"], [aria-label^="${name}, tap for "])`)
export const modeNames = (page) => modes(page).locator('.ph-mode').evaluateAll((nodes) => nodes.map((node) => node.ariaLabel.split(', tap for ')[0]))

export async function pick (page, name) {
  if (await mode(page, name).getAttribute('aria-pressed') === 'false') {
    await mode(page, name).tap()
  }
  await settleTo(() => mode(page, name).getAttribute('aria-pressed'), 'true')
}

// Every key and mode, for `checkLayout`, and of the modes those whose picture is cut or missing, those whose name is cut and those that
// show no name.
export function layoutInPage () {
  const boxes = (selector) => [...document.querySelectorAll(selector)].map((node) => {
    const { left, top, right, bottom } = node.getBoundingClientRect()
    return { left, top, right, bottom }
  })
  const modes = [...document.querySelectorAll('.ph-mode')].map((node) => {
    const name = node.querySelector('.ph-mode-name')
    const text = document.createRange()
    text.selectNodeContents(name)
    const strip = node.querySelector('.ph-strip')
    const [picture, words] = [node.querySelector('.ph-picture > *'), text].map((part) => part.getBoundingClientRect())
    const { left, right, top, bottom } = node.getBoundingClientRect()
    const isWhole = (box, over) => box.left >= left && box.right <= right && box.top >= over && box.bottom <= (strip?.getBoundingClientRect().top ?? bottom)
    return { label: node.ariaLabel, hasPicture: picture.width >= 14 && isWhole(picture, top), hasName: name.checkVisibility(), isNameCut: name.checkVisibility() && !isWhole(words, picture.bottom - 1) }
  })
  const labels = (isOne) => modes.filter(isOne).map(({ label }) => label)
  return {
    pictureless: labels(({ hasPicture }) => !hasPicture),
    cutNames: labels(({ isNameCut }) => isNameCut),
    nameless: labels(({ hasName }) => !hasName),
    keys: boxes('.ph-key'),
    modes: boxes('.ph-mode'),
    top: document.querySelector('.ph-board').getBoundingClientRect().bottom,
    bar: document.querySelector('.ph-bar').getBoundingClientRect().top,
    scrolls: [...document.querySelectorAll('.ph-keys, .ph-play, .ph-pad, .ph-modes')].filter((node) => node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth).map((node) => node.className)
  }
}

export const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
export const LEAST_KEY_PX = 45
const LEAST_GAP_PX = 6
const OVER_BAR_PX = 10
export const columnsOf = (boxes) => new Set(boxes.map(({ left }) => left)).size

export function checkLayout ({ keys, modes, top, bar, scrolls }, where) {
  const all = [...keys, ...modes]
  const side = keys[0].right - keys[0].left
  assert.ok(side >= LEAST_KEY_PX, `${where}: a key is ${side} px`)
  assert.deepEqual(all.filter((box) => Math.abs(box.right - box.left - side) > 0.1 || Math.abs(box.bottom - box.top - side) > 0.1), [], `${where}: every key and mode is a ${side} px square`)
  assert.ok(Math.min(...all.map((box) => box.top)) >= top, `${where}: none is over the board`)
  assert.ok(Math.max(...all.map((box) => box.bottom)) <= bar - OVER_BAR_PX, `${where}: the lowest is ${bar - Math.max(...all.map((box) => box.bottom))} px over the bar`)
  assert.ok(all.every((box) => box.left >= 0 && box.right <= 412), `${where}: all are on the screen`)
  const tooNear = all.flatMap((a, i) => all.slice(i + 1).filter((b) =>
    Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom) < LEAST_GAP_PX - 0.1))
  assert.deepEqual(tooNear, [], `${where}: no two are nearer than ${LEAST_GAP_PX} px`)
  assert.deepEqual(scrolls, [], `${where}: nothing scrolls`)
  // One px more would not fit: the squares are held by the height or by the width.
  const across = columnsOf(all)
  const tallest = 4 * (side + 1) + 3 * LEAST_GAP_PX + 8 + OVER_BAR_PX > bar - top
  const widest = across * (side + 1) + (across - 1) * LEAST_GAP_PX + 2 * 8 + LEAST_GAP_PX > 412
  assert.ok(tallest || widest, `${where}: ${side} px keys leave room for larger ones`)
}

// Every key with a name under its picture whose name is not wholly on the key, or touches its picture; and the names.
export function namedKeysInPage () {
  const keys = [...document.querySelectorAll('.ph-key.has-name')].map((key) => {
    const text = document.createRange()
    text.selectNodeContents(key.querySelector('.ph-key-name'))
    const [box, words, picture] = [key, text, key.querySelector('.ph-key-picture')].map((part) => part.getBoundingClientRect())
    const drawn = [...key.querySelectorAll('.ph-key-picture > *')].map((node) => node.getBoundingClientRect())
    const isWhole = words.left >= box.left + 1 && words.right <= box.right - 1 && words.top >= picture.bottom - 1 && words.bottom <= box.bottom && drawn.every(({ bottom }) => bottom <= picture.bottom + 1)
    return { name: text.toString().replaceAll('\u00ad', ''), label: key.ariaLabel, isWhole, hasPicture: picture.height >= 14 }
  })
  return { names: keys.map(({ name }) => name), labels: keys.map(({ label }) => label), wrong: keys.filter(({ isWhole, hasPicture }) => !isWhole || !hasPicture).map(({ name }) => name) }
}

// Runs `check(where, height)` at both heights in both themes. `waitForHeight(page, height)` waits until the page has taken a height.
export async function inEachLook (page, check, waitForHeight = waitForBar) {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme })
    await waitForTheme(page, colorScheme === 'dark')
    for (const height of PHONE_HEIGHTS) {
      await page.setViewportSize({ width: 412, height })
      await waitForHeight(page, height)
      await afterChange(page)
      await check(`${colorScheme}, 412x${height}`, height)
    }
  }
}

export const cellSize = (page) => page.evaluate(() => engine.getState().cellSize)

// The events a touch screen sends, made in the page: only Chromium can be told to touch it. The engine's own handling of the
// fingers (scrolling, zooming, its callouts) is not exercised.
async function sendTouchInPage ([type, places]) {
  const down = window.testFingers ??= new Map()
  const point = (kind, finger, buttons) => finger.target.dispatchEvent(new PointerEvent(kind, {
    bubbles: true, cancelable: true, composed: true, pointerType: 'touch', pointerId: finger.identifier + 2, isPrimary: finger.identifier === 0, button: 0, buttons, clientX: finger.clientX, clientY: finger.clientY
  }))
  const put = (place, id) => {
    const target = down.get(id)?.target ?? document.elementFromPoint(place.x, place.y)
    const finger = { identifier: id, target, clientX: place.x, clientY: place.y }
    down.set(id, finger)
    return finger
  }
  const send = (changed) => {
    if (changed.length === 0) return
    const event = new Event(type.toLowerCase(), { bubbles: true, cancelable: true, composed: true })
    const touches = [...down.values()].filter((finger) => !['touchEnd', 'touchCancel'].includes(type) || !changed.includes(finger))
    Object.defineProperties(event, { touches: { value: touches }, changedTouches: { value: changed } })
    changed[0].target.dispatchEvent(event)
  }
  if (type === 'touchStart') {
    const landed = places.flatMap((place, id) => down.has(id) ? [] : [put(place, id)])
    landed.forEach((finger) => point('pointerdown', finger, 1))
    send(landed)
  } else if (type === 'touchMove') {
    const moved = places.map(put)
    moved.forEach((finger) => point('pointermove', finger, 1))
    send(moved)
  } else {
    // `places` of a touchEnd are the fingers still down.
    const lifted = [...down.values()].filter((finger) => type === 'touchCancel' || finger.identifier >= places.length)
    lifted.forEach((finger) => point(type === 'touchCancel' ? 'pointercancel' : 'pointerup', finger, 0))
    send(lifted)
    lifted.forEach((finger) => down.delete(finger.identifier))
  }
  // As a touch screen's events do, the next comes no sooner than the page has drawn this one.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
}

// `touch(type, ...places)` sends where every finger down now is.
export async function touchOf (page) {
  if (inWebKitRun()) {
    return (type, ...places) => page.evaluate(sendTouchInPage, [type, places])
  }
  const cdp = await page.context().newCDPSession(page)
  return (type, ...places) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: places.map(({ x, y }, id) => ({ x, y, id })) })
}

// The page on a board, and its `touchOf`.
export async function openPhoneToTouch (browser, fields) {
  const page = await openPhoneOnBoard(browser, await phoneLink(browser, fields))
  return { page, touch: await touchOf(page) }
}

// Two fingers land `spread` px each side of `at`, part to `times` as far and move by `by`.
export async function pinch (touch, at, { spread = 40, times = 1, by = { x: 0, y: 0 } }) {
  const fingers = (half, { x, y }) => [{ x: x - half, y }, { x: x + half, y }]
  await touch('touchStart', ...fingers(spread, at))
  const steps = 4
  for (let i = 1; i <= steps; i++) {
    const part = i / steps
    await touch('touchMove', ...fingers(spread * (1 + (times - 1) * part), { x: at.x + by.x * part, y: at.y + by.y * part }))
  }
  await touch('touchEnd')
}

// The Setter page (docs/phone-edit.html) on a grid its New grid sheet made, `choose` having picked it; the sheet's own pick is a 9x9 Sudoku.
export async function openSetterOnGrid (browser, choose = async () => {}) {
  const { page } = await openPhonePage(browser, '', { url: `${PENPA_ORIGIN}/phone-edit.html` })
  const newGrid = sheet(page, 'New grid')
  await choose(newGrid)
  await Promise.all([page.waitForEvent('load'), newGrid.getByRole('button', { name: 'Make grid' }).tap()])
  await page.evaluate(() => window.phoneReady)
  await afterChange(page)
  return page
}
