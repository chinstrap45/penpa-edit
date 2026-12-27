// Recordings (GLOSSARY.md) and the drivers that replay them: the engine driver, through `pu`'s own calls, and the UI
// driver, through Playwright's mouse and keyboard (tool choices on Penpa+'s page, `uiDriver`, are engine calls; `cardUiDriver` clicks
// them on `solve.html` or `edit.html`). Not a check itself, so `live/**/*.live.mjs` skips
// it.
//
// A recording is `live/recordings/<folder>/<name>.steps.json`, its id `<folder>/<name>`, `<folder>` a mode family,
// `genre` and `grid` for the recordings of one genre's or one grid class's board (`live/generate-recordings.mjs`),
// `setter` for the same script's setting sessions, one per grid type, from an edit link,
// `solve` for tier C's full solves on links with an answer check (`live/generate-tier-c.mjs`), or `fuzz` for a failing
// run the fuzz (`live/fuzz.mjs`) saved. As `docs/js/recorder.js` writes it, it holds a header
// (`source`: the link's query and `#` part; `gridtype`; `genre`: the page's genre tags; `recorder`: the recorder's
// version), `final` (the recording page's engine state once the steps were made, as `readEngineState` reads it) and its
// steps, one per line:
//   { kind: 'pointer', action: 'down' | 'move' | 'up' | 'out' | 'double', button: 'left' | 'right' | null, ctrl, x, y, num }
//     with `x, y` in board units and `num` an index of `pu.point`;
//   { kind: 'key', call, args }, `call` one of `pu`'s `key_*` methods;
//   { kind: 'mode', mode, submode, style }, the engine's own names and values for a mode change, `submode` being
//     the tool in Shape and Composite, Number's step adding its `orientation`, and a setter's step its `layer`
//     (`pu_q`, `pu_a`);
//   { kind: 'select', cells: 'none' | 'all' }, Escape and Ctrl+A, which `main.js` handles with no engine call;
//   { kind: 'undo' } and { kind: 'redo' };
//   { kind: 'unsupported', what }, an input the format cannot replay (an Alt-drag rectangle selection, a key that
//     changed the selection to neither none nor all), refused here.
// Whoever makes a recording adds the header's `commit` (`engineCommit`), which the page cannot know; the generator also
// adds `import`, the name of the puzz.link import a genre's recording was made on. The fuzz writes `commit` itself, and
// `fuzz` (its puzzle and seed) in place of `recorder`. Tier C's script writes `commit` too, and `generated` (the puzzle
// and the seed of a generated solve) in place of `recorder`.
// Beside it, `<name>.expected.json` holds the canonical state at each checkpoint, written from a replay by
// `npm run recordings:approve`, `live/generate-recordings.mjs` or `live/generate-tier-c.mjs`, never by hand. A fuzz recording has none until its bug is fixed, and its replay test fails until then.
/* global DRAG_CORNER_LIMIT */
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { inflateRawSync } from 'node:zlib'
import { canonicalState, readEngineState } from './canonical-state.mjs'
import { checkpointWords, changedKeys, diffLine, entries, isSetterRecording, readExpectedFile, removeExpected, stepWords, withoutDuplicateDrops, withoutEditLinkDrops, writeExpected } from './recordings.mjs'
import { jsRequest, linkFromNewBoard, openPenpa, openReloader, WELCOME_KEY, WELCOME_SEEN } from './page.mjs'
import { settle, settleTo } from './settle.mjs'

// The replay page's clock is installed and paused at this instant before the page opens, so the timer and every
// replay timestamp read 0 (`research/replay-determinism-2026-11.md` § Recommended setup).
const CLOCK_START = new Date('2026-01-01T00:00:00Z')

export async function pauseClock (context) {
  await context.clock.install({ time: CLOCK_START })
  await context.clock.pauseAt(CLOCK_START)
  // The welcome could never close: Web Awesome waits for an animation frame to hide a dialog, and a paused clock gives none.
  await context.addInitScript(seeWelcomeInPage, [WELCOME_KEY, WELCOME_SEEN])
}

function seeWelcomeInPage ([key, seen]) {
  // A blank page has no origin to keep storage for.
  if (location.protocol !== 'about:') localStorage.setItem(key, seen)
}

const CONTEXT_OPTIONS = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }
const ROUND_TRIP_LANES = 4
// The engine driver round-trips the duplicate link at the first and last checkpoint only, since a load boots a page and
// costs about three quarters of a replay (`research/engine-replay-profile-2026-11.md`); this variable set to `1`
// round-trips every checkpoint.
export const FULL_ROUND_TRIPS_ENV = 'REPLAY_FULL_ROUND_TRIPS'

export function fullRoundTrips (env = process.env) {
  return env[FULL_ROUND_TRIPS_ENV] === '1'
}

export function roundTripAt ({ index, last, full }) {
  return full || index === 0 || index === last
}

export const ANSWER_CELLS = [5, 9]

function surfaceSolveLinkInPage (answerCells) {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  pu.answer_check.clear()
  pu.answer_check.add('sol_surface')
  for (const index of answerCells) pu.pu_a.surface[pu.centerlist[index]] = 1
  return pu.maketext_solve_solution()
}

export function linkHash (url) {
  return url.slice(url.indexOf('#'))
}

// The viewport pixel of each place, all in one trip to the page. A place is a `cell` of `pu.centerlist` or a board `point`, and how far
// from it, `dx` and `dy` in cells. `cellSize` is the board's, in pixels.
export const placePixels = (page, places) => page.evaluate(placePixelsInPage, places)

export async function pointPixel (page, num) {
  const [{ x, y }] = await placePixels(page, [{ point: num }])
  return { x, y }
}

export async function cellPixel (page, index) {
  const [{ x, y }] = await placePixels(page, [{ cell: index }])
  return { x, y }
}

// `edge` stands for an edge or a corner.
export const numberPlaces = (page) => page.evaluate(() => Object.keys(readEngineState().pu_a.number ?? {}).map((key) => (pu.centerlist.includes(Number(key)) ? 'cell' : 'edge')))

export async function makeSurfaceSolveLink (browser) {
  return linkHash(await linkFromNewBoard(browser, surfaceSolveLinkInPage, ANSWER_CELLS))
}

export async function openRecordingPage (browser, query) {
  const opened = await openPenpa(browser, '?record=1' + query)
  await settleTo(() => opened.page.evaluate(() => Boolean(pu.solution)), true, 'the recording page has its solution')
  return opened
}

export async function clickCell (page, index, options) {
  const { x, y } = await cellPixel(page, index)
  await page.mouse.click(x, y, options)
}

export async function downloadRecording (page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#recorder_download')])
  const text = await readFile(await file.path(), 'utf8')
  return { name: file.suggestedFilename(), text, recording: JSON.parse(text) }
}

// The header's `commit`: the short sha of the checkout a recording was made on. It reads HEAD because CI's live job has no
// `origin/dev` ref to take a merge base with.
export function engineCommit () {
  return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', cwd: new URL('.', import.meta.url) }).trim()
}

function applyStepInPage (step) {
  switch (step.kind) {
    case 'pointer': {
      const { action, button, ctrl, x, y, num } = step
      // `window_click` in main.js copies the device's press event onto `pu` at the first mousedown on the page, and
      // some Composite tools act differently for a mouse than for touch once it has.
      if (action === 'down' && !pu.ondown_key) pu.ondown_key = 'mousedown'
      if (action === 'down' || action === 'double') pu.select_remove = ctrl && pu.selection.indexOf(num) !== -1
      if (action === 'double') {
        pu.mouse_mode = 'down_left'
        pu.mouse_click = 0
        pu.dblmouseevent(x, y, num, ctrl)
        return
      }
      pu.mouse_mode = action === 'down' ? 'down_' + button : action
      pu.mouse_click = button === 'right' ? 2 : 0
      if (action === 'down') pu.mouse_click_last = button === 'right' ? 2 : 1
      // A down passes its event, which the engine reads only for Alt; the recorder writes no step for an Alt-drag.
      pu.mouseevent(x, y, num, ctrl, action === 'down' ? { altKey: false } : null, null)
      return
    }
    case 'key':
      if (!/^(key_|choose_version$)/.test(step.call) || typeof pu[step.call] !== 'function') throw new Error(`no key call ${step.call}`)
      pu[step.call](...step.args)
      return
    case 'select':
      if (step.cells === 'none') pu.selection = []
      else if (step.cells === 'all') pu.selection = pu.centerlist.slice()
      else throw new Error(`no selection ${step.cells}`)
      pu.redraw()
      return
    case 'undo':
      pu.undo()
      return
    case 'redo':
      pu.redo()
      return
    default:
      throw new Error(`no engine call for a step of kind ${step.kind}${step.what ? ` (${step.what})` : ''}`)
  }
}

function modeInPage (mode) {
  const [submode, style, orientation] = pu.mode[pu.mode.qa][mode]
  return { layer: pu.mode.qa, edit: pu.mode[pu.mode.qa].edit_mode, submode, style, orientation }
}

// Shape and Composite keep their tool where other modes keep their sub-mode, chosen from a list rather than a radio
// button: `subsymbolmode` and `subcombimode`.
const TOOL_MODES = ['symbol', 'combi']

// Each choice is made only when it differs, so a step that repeats the current choice makes no input. `choose.submode` and `choose.style` take
// the two values `submode_check` and `stylemode_check` take.
async function switchMode (page, step, choose) {
  // Multicolor takes Surface's styles.
  const styleSet = step.mode === 'multicolor' ? 'surface' : step.mode
  const now = () => page.evaluate(modeInPage, step.mode)
  if (step.layer && (await now()).layer !== step.layer) await choose.layer(step.layer)
  if ((await now()).edit !== step.mode) await choose.mode(step.mode)
  if ((await now()).submode !== step.submode) {
    if (TOOL_MODES.includes(step.mode)) await choose.tool(step.mode, step.submode)
    else await choose.submode(step.mode, step.submode)
  }
  if ((await now()).style !== step.style) await choose.style(styleSet, step.style)
  if (step.orientation && (await now()).orientation !== step.orientation) await choose.orientation(step.orientation)
  const { submode, style, orientation } = await now()
  if (submode !== step.submode || style !== step.style || (step.orientation && orientation !== step.orientation)) {
    const choice = step.orientation ? `sub-mode ${step.submode}, style ${step.style} and orientation ${step.orientation}` : `sub-mode ${step.submode} and style ${step.style}`
    throw new Error(`mode ${step.mode} has no ${choice} to switch to`)
  }
}

export const engineDriver = { start: startEngineDriver, checkpointAfter: endsGroup }

const engineChoices = (page) => ({
  layer: (layer) => page.evaluate((layer) => pu.mode_qa(layer), layer),
  mode: (mode) => page.evaluate((mode) => pu.mode_set(mode), mode),
  submode: (mode, submode) => page.evaluate(([mode, submode]) => pu.submode_check(mode, submode), [mode, submode]),
  tool: (mode, tool) => page.evaluate(pickModeInPage, { mode, tool }),
  style: (styleSet, style) => page.evaluate(([styleSet, style]) => pu.stylemode_check(styleSet, style), [styleSet, style]),
  orientation: (direction) => page.evaluate((direction) => pu.set_orientation(direction), direction)
})

function startEngineDriver (page) {
  const choose = engineChoices(page)
  return (step) => step.kind === 'mode' ? switchMode(page, step, choose) : page.evaluate(applyStepInPage, step)
}

function lastCheckpointIndex (driver, steps) {
  return steps.filter((step, index) => isCheckpoint(driver, steps, index + 1)).length
}

function isCheckpoint (driver, steps, n) {
  return n === steps.length || driver.checkpointAfter(steps[n - 1], steps[n])
}

// Runs in the page, for a generator or a test aiming at a point; the UI driver aims through `pagePixelInPage`.
function placePixelsInPage (places) {
  const { left, top } = document.getElementById('canvas').getBoundingClientRect()
  return places.map(({ cell, point = pu.centerlist[cell], dx = 0, dy = 0 }) => {
    const { x, y } = pu.point[point]
    return { x: left + x + dx * pu.size, y: top + y + dy * pu.size, cellSize: pu.size }
  })
}

// Where board point `x, y` of a recording, made at RECORDED_CELL_PX px a cell, lies on a board drawn at `size` px a cell.
// Penpa+ draws every point half a pixel off its cell grid at any cell size, so that half pixel is not scaled.
export function pointAtSize ({ x, y }, size) {
  const scale = size / RECORDED_CELL_PX
  return { x: (x - 0.5) * scale + 0.5, y: (y - 0.5) * scale + 0.5 }
}

// Runs in the page: the whole viewport pixel a pointer step aims at, `point` being its board point at the page's cell
// size (`pointAtSize`).
// `coord_point` subtracts the canvas's `offsetLeft` and `offsetTop` from a pointer's page position and takes the nearest
// point of `pu.type`, and a mouse event carries whole pixels. So the step's board point is taken from that origin and rounded to the nearest whole pixel whose nearest point is still `num`, the one the
// recording page chose: a point recorded halfway between two others (a corner on the edge between two edge points)
// otherwise tips to either. Handlers read `x, y` as well, so the pixel stays the nearest such one. The pixels considered
// are the ones from one before the floor to one after the ceiling on each axis, since a point exactly midway between two
// goes to the lower index at the whole pixel on it, and only a neighbour reaches the other. A pixel outside the canvas
// element is passed over for one inside it: a point on the board's edge, scaled, can round to a pixel just beyond it,
// where the canvas's `mousemove` and `mouseup` never fire. When no such pixel keeps `num`, the nearest inside the canvas
// is taken anyway, and the comparison reports the board it reaches.
// On a square grid main.js ignores a selecting drag's move in a cell's corner (`DRAG_CORNER_LIMIT`), so with `leftDrag` such a step
// is aimed at the nearest pixel of cell `num` it takes. A whole cell is searched: a recorded corner is far outside the limit.
function pagePixelInPage ({ point, recorded, recordedSize, num, edgeDrag, leftDrag }) {
  const canvas = document.getElementById('canvas')
  const left = canvas.offsetLeft - window.scrollX
  const top = canvas.offsetTop - window.scrollY
  const at = { x: left + point.x, y: top + point.y }
  // As `coord_point` searches: the first point of the least distance wins.
  const nearest = (px) => {
    let best = -1
    let min = Infinity
    for (const [i, p] of pu.point.entries()) {
      if (!p || !pu.type.includes(p.type)) continue
      const d = (px.x - left - p.x) ** 2 + (px.y - top - p.y) ** 2
      if (d < min) { min = d; best = i }
    }
    return best
  }
  const around = (v) => [Math.floor(v) - 1, Math.floor(v), Math.ceil(v), Math.ceil(v) + 1]
  const candidates = []
  for (const cx of new Set(around(at.x))) {
    for (const cy of new Set(around(at.y))) candidates.push({ x: cx, y: cy })
  }
  const distanceToAt = (c) => Math.hypot(c.x - at.x, c.y - at.y)
  candidates.sort((a, b) => distanceToAt(a) - distanceToAt(b))
  const box = canvas.getBoundingClientRect()
  const inside = (c) => c.x >= box.left && c.x < box.right && c.y >= box.top && c.y < box.bottom
  const keepsNum = candidates.filter((c) => nearest(c) === num)
  const mode = pu.mode[pu.mode.qa]
  let keepsPick = []
  // These tools' drags pick their own point from `x, y` (`coord_p_edgex`), where an edge's midpoint is as near a cell's
  // centre as a corner, so a pixel that keeps the engine driver's pick comes before one that keeps only `num`. That pick
  // is made on the board put back to `recordedSize` px a cell (`pointAtSize` inverted, multiplying before dividing so
  // the points come out exact): scaling the point instead breaks the tie by float error. `coord_p_edgex` reads only
  // `point`, `type`, `types` and `size`. A right press picks with a wider box, which has no such tie.
  if (mode.edit_mode === 'combi' && edgeDrag.tools.includes(mode.combi[0])) {
    const back = (v) => (v - 0.5) * recordedSize / pu.size + 0.5
    const asRecorded = Object.assign(Object.create(pu), {
      size: recordedSize,
      point: pu.point.map((p) => p && { ...p, x: back(p.x), y: back(p.y) })
    })
    const want = asRecorded.coord_p_edgex(recorded.x, recorded.y, edgeDrag.hit)
    keepsPick = keepsNum.filter((c) => pu.coord_p_edgex(c.x - left, c.y - top, edgeDrag.hit) === want)
  }
  const aim = keepsPick.find(inside) ?? keepsPick[0] ?? keepsNum.find(inside) ?? keepsNum[0] ?? candidates.find(inside) ?? candidates[0]
  const selects = mode.edit_mode === 'sudoku' || (mode.edit_mode === 'number' && pu.number_multi_enabled())
  if (!leftDrag || !selects || !pu.grid_is_square()) return aim
  const cell = { x: left + pu.point[num].x, y: top + pu.point[num].y }
  const off = (c) => [Math.abs(c.x - cell.x), Math.abs(c.y - cell.y)]
  const isIgnored = (c) => off(c)[0] + off(c)[1] > DRAG_CORNER_LIMIT * pu.size
  if (!isIgnored(aim)) return aim
  const across = (v) => Array.from({ length: Math.ceil(pu.size) }, (_, i) => Math.ceil(v - pu.size / 2) + i)
  // A pixel on the cell's edge is as near the next cell.
  const taken = across(cell.x).flatMap((x) => across(cell.y).map((y) => ({ x, y })))
    .filter((c) => Math.max(...off(c)) < pu.size / 2 && !isIgnored(c) && inside(c))
  return taken.reduce((a, b) => (distanceToAt(b) < distanceToAt(a) ? b : a))
}

// Runs in the page: the whole viewport pixel of a point not in use nearest viewport pixel `near`, where a
// press makes no engine call (`onDown` in main.js) and the move there makes none either (`onMove`). A left press in the
// Composite tools `cellOnlyTools` picks among cells alone, so only an unused cell serves there.
function unusedPixelInPage ({ near, cellOnlyTools }) {
  const canvas = document.getElementById('canvas')
  const left = canvas.offsetLeft - window.scrollX
  const top = canvas.offsetTop - window.scrollY
  const mode = pu.mode[pu.mode.qa]
  const types = mode.edit_mode === 'combi' && cellOnlyTools.includes(mode.combi[0]) ? [0] : pu.type
  const at = { x: near.x - left, y: near.y - top }
  const onCanvas = (p) => p.x > 1 && p.y > 1 && p.x < canvas.clientWidth - 1 && p.y < canvas.clientHeight - 1
  const candidates = pu.point.filter((p) => p && types.includes(p.type) && onCanvas(p))
  // No point in use within 2 px, so rounding to a whole pixel cannot tip the press onto one.
  const clear = (p) => !candidates.some((q) => q.use === 1 && Math.hypot(q.x - p.x, q.y - p.y) < 2)
  const unused = candidates.filter((p) => p.use !== 1 && clear(p))
  if (!unused.length) throw new Error('no point out of use to press on')
  const best = unused.reduce((a, b) => (Math.hypot(a.x - at.x, a.y - at.y) <= Math.hypot(b.x - at.x, b.y - at.y) ? a : b))
  return { x: Math.round(left + best.x), y: Math.round(top + best.y) }
}

function outsideCanvasInPage () {
  const box = document.getElementById('canvas').getBoundingClientRect()
  return { x: box.left, y: box.top - 1 }
}

// The Composite tools whose left press `coord_point` resolves among cells alone (`improve_modes` in main.js, a local the
// page cannot read; `replay.live.mjs` checks the two lists agree).
export const CELL_ONLY_TOOLS = ['star', 'yajilin', 'mines', 'doublemines', 'akari']

// The Composite tools whose drag picks its point with `coord_p_edgex`, and the hit box a left drag passes it (the first
// cases of `mouse_combi` in class_p.js; `replay.live.mjs` checks both agree).
export const EDGE_DRAG = { tools: ['linex', 'edgex', 'linedir', 'edgexoi', 'tents'], hit: 0.01 }

export const RECORDED_CELL_PX = 38

// How far the UI driver moves the page's clock before each step. `main.js` reads `Date.now()` for its key windows (15
// ms after a Shift release in Sudoku, 300 ms after a 1 in Surface), which a clock paused at one instant always meets.
const STEP_GAP_MS = 1000
// Longer than one animation frame, which draws the Mode card.
const FRAME_MS = 20

// The key, as Playwright's `keyboard.press` names it, that makes `main.js` make a key step's call. A call `main.js`
// makes only from a remapped key has no entry and is refused: Sudoku's Backspace (`key_space` with code 8).
// Multicolor's colour digits (a number argument) are `startUiDriver`'s, which reads the page's remap, and so are
// Surface's two-digit colours (`1` then a digit). Sudoku's Shift and Ctrl marks are recorded as a sub-mode step around
// a plain key, so they replay as a sub-mode choice and the plain key.
function keyOf ({ call, args }) {
  switch (call) {
    case 'key_number':
      // Shift+Space is the one key `main.js` turns into a space.
      if (args.length === 1 && args[0] === ' ') return 'Shift+Space'
      if (args.length === 1 && typeof args[0] === 'string' && args[0].length === 1) return args[0]
      break
    case 'key_arrow':
      return (args[1] ? 'Control+' : '') + args[0]
    case 'key_space': {
      const [keycode, shift, ctrl] = args
      const key = { 32: 'Space', 46: 'Delete' }[keycode]
      if (key) return (ctrl ? 'Control+' : '') + (shift ? 'Shift+' : '') + key
      break
    }
    case 'key_shiftspace':
      return 'Control+Space'
    case 'key_backspace':
      return 'Backspace'
  }
  throw noKey({ call, args })
}

function noKey ({ call, args }) {
  return new Error(`no key makes ${call}(${args.map((a) => JSON.stringify(a)).join(', ')})`)
}

// Surface's two-digit colour, `1` and then a digit (`key_number("12")`), which `main.js` makes from the digit pressed
// within 300 ms of letting go of a `1`.
const isTwoDigitColour = (step) => step.kind === 'key' && step.call === 'key_number' && /^1\d$/.test(step.args[0])

// Multicolor's colour digit (`key_number(3)`), which `main.js` makes, with its style, from a remapped digit key.
const isMulticolorKey = (step) => step.kind === 'key' && step.call === 'key_number' && typeof step.args[0] === 'number'

// A Multicolor style step the next step's colour key made: the key sets the style first (`main.js`), so the pair is
// one key press.
const isKeyStyle = (step, next) => step.kind === 'mode' && step.mode === 'multicolor' && next !== undefined &&
  isMulticolorKey(next) && next.args[0] === step.style

// A step a key press makes, whose release ends `main.js`'s window after a `1`.
const isKeyPress = (step) => ['key', 'select', 'undo', 'redo'].includes(step.kind)

// The indices of `steps` made within a two-digit colour's window: those after its `1` up to the colour itself. Each
// two-digit colour's last key press before it must be that `1`, else no key makes it.
function twoDigitWindows (steps) {
  const quick = new Set()
  for (const [j, step] of steps.entries()) {
    if (!isTwoDigitColour(step)) continue
    const k = steps.findLastIndex((s, i) => i < j && isKeyPress(s))
    if (k === -1 || steps[k].call !== 'key_number' || steps[k].args[0] !== '1') continue
    for (let i = k + 1; i <= j; i++) quick.add(i)
  }
  return quick
}

// The UI driver: each step as the mouse or keyboard input a solver makes, a pointer step at the page pixel its board
// units map to through the current layout. A digit in Surface picks a colour as well as making its key call, and is
// recorded as a key step and then a Surface mode step, both made by the one key press, so that pair is checked once,
// after the mode step.
// A Multicolor colour key is recorded the other way round, its style step first, and is checked after the key.
const uiCheckpointAfter = (step, next) => endsGroup(step) && !isSurfaceKey(step, next) && !isKeyStyle(step, next)

const isSurfaceKey = (step, next) => step.kind === 'key' && step.call === 'key_number' && next?.kind === 'mode' &&
  next.mode === 'surface'

export const uiDriver = {
  start: (page, steps) => startUiDriver(page, steps, engineCallChoices),
  checkpointAfter: uiCheckpointAfter
}

const cardUiDriver = {
  start: (page, steps) => startUiDriver(page, steps, modeCardChoices),
  checkpointAfter: uiCheckpointAfter
}

// Penpa+'s page takes its tool choices by the engine's calls: it has no working mode panel.
function engineCallChoices (page, step, afterInput) {
  const made = engineChoices(page)
  const then = (choose) => async (...args) => {
    await choose(...args)
    afterInput()
  }
  return {
    ...Object.fromEntries(Object.entries(made).map(([name, choose]) => [name, then(choose)])),
    style: (...args) => {
      if (step.mode === 'multicolor') throw new Error('no input for a Multicolor style alone: a colour key makes it')
      return then(made.style)(...args)
    }
  }
}

// The modes the open puzzle offers, and each one's sub-modes, as `[value, label]`: `penpa_modes` for the grid type, less what `TOOL_TABLE` hides
// on the page.
export function offeredModesInPage () {
  const hidden = [pu.mmode === 'solve' && TOOL_TABLE.hidden.solve, pu.comp && TOOL_TABLE.hidden.contest].filter(Boolean)
  const grid = penpa_modes[pu.gridtype]
  return grid.mode.filter((mode) => !hidden.some((h) => h.modes.includes(mode))).map((mode) => ({
    mode,
    subs: (TOOL_TABLE.modes[mode].subs ?? [])
      .filter(([value]) => grid.sub.includes(`${mode}${value}`) && !hidden.some((h) => h.subs.includes(`${mode}${value}`)))
      .map(([value, label]) => [String(value), label])
  }))
}

// A tool picked in Penpa+'s page by the engine's calls.
export function pickModeInPage ({ mode, sub, tool }) {
  // The recorder takes a `pu`'s calls only once an input event has reached the page.
  window.dispatchEvent(new Event('click'))
  // A sub-mode or a tool of the mode already on needs no mode switch.
  if (!(sub || tool) || pu.mode[pu.mode.qa].edit_mode !== mode) pu.mode_set(mode)
  if (sub) pu.submode_check(mode, sub)
  if (tool) {
    if (mode === 'symbol') pu.subsymbolmode(tool)
    else pu.subcombimode(tool)
  }
}

export async function pickInModeCard (page, tool) {
  const card = page.getByRole('region', { name: 'Mode' })
  await card.getByRole('combobox', { name: 'Tool' }).click()
  await card.getByRole('button', { name: 'Everything', exact: true }).click()
  await card.locator(`[role=treeitem][data-mode="${tool.mode}"][data-submode="${tool.submode ?? ''}"]`).click()
}

// A mode is picked as the tool the step names, so the sub-mode that follows is already right.
function modeCardChoices (page, step, afterInput) {
  const card = page.getByRole('region', { name: 'Mode' })
  const toolOf = async () => {
    const tools = await page.evaluate(() => engine.listTools())
    const tool = tools.find((t) => t.mode === step.mode && (t.submode === null || t.submode === step.submode))
    if (!tool) throw new Error(`the Mode card lists no tool ${step.mode}/${step.submode}`)
    return tool
  }
  const pickTool = async () => {
    await pickInModeCard(page, await toolOf())
    afterInput()
  }
  return {
    layer: async (layer) => {
      await page.getByRole('radio', { name: layer === 'pu_q' ? 'Problem' : 'Solution', exact: true }).click()
      afterInput()
    },
    mode: pickTool,
    submode: pickTool,
    tool: pickTool,
    orientation: async (direction) => {
      const at = (await page.evaluate(() => engine.listOrientations())).indexOf(direction)
      if (at === -1) throw new Error(`the Mode card has no orientation ${direction} for ${step.mode}`)
      const buttons = card.getByRole('group', { name: 'Orientation' }).getByRole('button')
      // The replay's clock is paused, so the frame that draws the card's buttons for the tool just picked runs only when it is let run.
      await page.clock.runFor(FRAME_MS)
      await buttons.nth(at).click()
      afterInput()
    },
    style: async () => {
      const tool = await toolOf()
      const at = tool.styles.findIndex((s) => s.style === step.style)
      if (at === -1) throw new Error(`the Mode card has no style ${step.style} for ${step.mode}/${step.submode}`)
      await card.getByRole('group', { name: 'Style' }).getByRole('button').nth(at).click()
      afterInput()
    }
  }
}

// The button to press at `steps[i]` when it starts a gesture whose press made no engine call, else null. `main.js`
// makes no call for a press on a point outside the frame (`restrict_mouse`) or one not in use, nor for a move onto one
// not in use, so such a gesture is recorded as its later moves and an `up` with no `down`, or as the `up` alone. Its
// press was made where the `out` its first move made leaves the mouse, or on a point out of use before its first
// recorded move or its `up`. The button is held for the moves and the release that follow.
function silentPress (steps, i) {
  const step = steps[i]
  if (step.kind !== 'pointer' || !['out', 'move', 'up'].includes(step.action)) return null
  const before = steps.slice(0, i).findLast((s) => s.kind === 'pointer')
  if (step.action !== 'out' && before && !['up', 'out'].includes(before.action)) return null
  const rest = steps.slice(i)
  const end = rest.findIndex((s, k) => s.kind === 'pointer' && s.action !== 'move' && (k > 0 || s.action === 'up'))
  if (end === -1 || rest[end].action !== 'up') return null
  return rest.slice(0, end).some((s) => s.kind === 'pointer' && s.button === 'right') ? 'right' : 'left'
}

function startUiDriver (page, steps, choices) {
  const pixelOf = async ({ action, x, y, num }) => {
    const point = pointAtSize({ x, y }, await page.evaluate(() => pu.size))
    const leftDrag = action === 'move' && pressed?.button === 'left'
    return page.evaluate(pagePixelInPage, { point, recorded: { x, y }, recordedSize: RECORDED_CELL_PX, num, edgeDrag: EDGE_DRAG, leftDrag })
  }
  let mousePixel = null
  let pressed = null
  let stepsMade = 0
  let clock = CLOCK_START.getTime()
  const quick = twoDigitWindows(steps)

  async function moveTo ({ x, y }) {
    await page.mouse.move(x, y)
    mousePixel = { x, y }
  }

  async function moveIfAway (pixel) {
    if (!mousePixel || mousePixel.x !== pixel.x || mousePixel.y !== pixel.y) await moveTo(pixel)
  }

  async function pressSilently (step) {
    const button = silentPress(steps, stepsMade - 1)
    if (!button || pressed) return false
    if (step.action !== 'out') await moveTo(await page.evaluate(unusedPixelInPage, { near: await pixelOf(step), cellOnlyTools: CELL_ONLY_TOOLS }))
    await page.mouse.down({ button })
    pressed = { button, ctrl: false }
    return true
  }

  async function pointer (step) {
    switch (step.action) {
      case 'move':
        await pressSilently(step)
        return moveTo(await pixelOf(step))
      case 'down':
        await moveIfAway(await pixelOf(step))
        if (step.ctrl) await page.keyboard.down('Control')
        await page.mouse.down({ button: step.button })
        pressed = { button: step.button, ctrl: step.ctrl }
        return
      case 'up':
        if (!pressed && !await pressSilently(step)) throw new Error('no mouse button is down to release')
        await moveIfAway(await pixelOf(step))
        await page.mouse.up({ button: pressed.button })
        if (pressed.ctrl) await page.keyboard.up('Control')
        pressed = null
        return
      case 'out':
        await moveTo(await page.evaluate(outsideCanvasInPage))
        return pressSilently(step)
    }
    throw new Error(`no mouse input for a pointer step of action ${step.action}`)
  }

  async function mode (step) {
    // A digit's own style step in Surface: the key press made it, and choosing the style again would hide a wrong key.
    if (stepsMade > 1 && isSurfaceKey(steps[stepsMade - 2], step) && (await page.evaluate(modeInPage, step.mode)).edit === 'surface') return
    // The style a colour key sets is left to the key, so the mode step switches only the mode.
    const target = isKeyStyle(step, steps[stepsMade]) ? { ...step, style: (await page.evaluate(modeInPage, step.mode)).style } : step
    return switchMode(page, target, choices(page, target, () => { mousePixel = null }))
  }

  async function keyFor (step) {
    if (isTwoDigitColour(step)) {
      if (!quick.has(stepsMade - 1)) throw noKey(step)
      return step.args[0][1]
    }
    if (!isMulticolorKey(step)) return keyOf(step)
    const { edit, remap } = await page.evaluate(() => ({ edit: pu.mode[pu.mode.qa].edit_mode, remap: MULTICOLOR_REMAP }))
    const digit = remap.indexOf(step.args[0])
    if (edit !== 'multicolor' || digit === -1) throw noKey(step)
    return digit < 10 ? String(digit) : 'Alt+' + (digit - 10)
  }

  return async (step) => {
    // 1 ms keeps the digit inside `main.js`'s 300 ms window after a `1`.
    clock += quick.has(stepsMade) ? 1 : STEP_GAP_MS
    // A solver scrolls a board taller than the window into view before solving: Chromium sends no event to a pointer
    // below the viewport, and the gesture leaves the canvas.
    if (stepsMade === 0) await page.evaluate(() => document.getElementById('canvas').scrollIntoView({ block: 'nearest', inline: 'nearest' }))
    stepsMade++
    await page.clock.setSystemTime(clock)
    switch (step.kind) {
      case 'pointer':
        return pointer(step)
      case 'key':
        // The shape picker's choice is a click on its picture, not a key.
        if (step.call === 'choose_version') {
          // As for Orientation: the paused clock holds back the frame that draws the pictures.
          await page.clock.runFor(FRAME_MS)
          return page.getByRole('button', { name: `Version ${step.args[1]}`, exact: true }).click()
        }
        return page.keyboard.press(await keyFor(step))
      case 'mode':
        return mode(step)
      case 'select':
        if (step.cells === 'none') return page.keyboard.press('Escape')
        if (step.cells === 'all') return page.keyboard.press('Control+a')
        break
      case 'undo':
        return page.keyboard.press('Control+z')
      case 'redo':
        return page.keyboard.press('Control+y')
    }
    throw new Error(`no mouse or keyboard input for a step of kind ${step.kind}${step.what ? ` (${step.what})` : ''}`)
  }
}

function pointerStep (board, action, num, button) {
  const { x, y } = board.points[num]
  return { kind: 'pointer', action, button: action === 'down' ? button : null, ctrl: false, x, y, num }
}

export function pressSteps (board, num, button = 'left') {
  return [pointerStep(board, 'down', num, button), pointerStep(board, 'up', num)]
}

export function dragSteps (board, nums) {
  return [pointerStep(board, 'down', nums[0], 'left'), ...nums.slice(1).map((n) => pointerStep(board, 'move', n)), pointerStep(board, 'up', nums.at(-1))]
}

export function typedSteps (text) {
  return [...text].map((ch) => ({ kind: 'key', call: 'key_number', args: [ch] }))
}

// A checkpoint follows every step but the down and the moves of a gesture, so a gesture is compared once it has ended,
// and every key, mode change, undo and redo on its own.
export function endsGroup (step) {
  return !(step.kind === 'pointer' && (step.action === 'down' || step.action === 'move'))
}

const isReplayWrite = (key) => /\.command_replay\.\d+$/.test(key)

function stateDiff ({ want, got, wantName, gotName = 'replayed', errors }) {
  const w = entries(want)
  const g = entries(got)
  const changed = changedKeys(w, g)
  const firstWrite = changed.find(isReplayWrite)
  const value = (map, key) => map.get(key) ?? 'absent'
  return [
    `State, ${wantName} → ${gotName}:`,
    ...changed.filter((k) => !isReplayWrite(k)).map((k) => `  ${diffLine(k, w, g)}`),
    firstWrite
      ? `First differing command_replay write: ${firstWrite.replace(/\.command_replay\.(\d+)$/, ' #$1')}: expected ${value(w, firstWrite)} got ${value(g, firstWrite)}`
      : 'First differing command_replay write: none',
    `Page errors: ${errors.length ? '\n  ' + errors.join('\n  ') : 'none'}`
  ]
}

const AGAINST_EXPECTED = { source: 'the recording', list: 'the expected file', wantName: 'expected', gotName: 'replayed' }
const AGAINST_ENGINE = {
  source: 'the engine driver', list: "the engine driver's replay", wantName: 'engine driver', gotName: 'UI driver'
}

function failureReport ({ id, step, steps, since, want, got, errors, against }) {
  return [
    `${id}: step ${step} (${checkpointWords(steps, step)}) differs from ${against.source}`,
    ...since.length ? [`  since the last checkpoint: ${since.map((n) => `step ${n} ${stepWords(steps[n - 1])}`).join('; ')}`] : [],
    ...stateDiff({ want, got, wantName: against.wantName, gotName: against.gotName, errors })
  ].join('\n')
}

function finalReport ({ id, recording, state, errors }) {
  if (!recording.final) return `${id}: the recording has no final board to check the replay against`
  const want = canonicalState(recording.final)
  if (want === state) return null
  return [
    `${id}: the replay ends on a board the recording page did not reach: an input the recorder did not see, or a board`,
    '  that did not start from the recording\'s link',
    ...stateDiff({ want, got: state, wantName: 'recording page', errors })
  ].join('\n')
}

// Loads links in pages booted afresh for each (`openReloader`, given `options`), in ROUND_TRIP_LANES lanes, each lane one load after another.
// `load(link, want, read)` resolves to `{ got, errors }`, `got` the board `read(page)` gives once it equals `want` or stops changing; or to null
// when the same link, its timer reading aside, was loaded for the same `want` before. A page that does not load rejects with an error marked
// `notLoaded`.
export function roundTrips (browser, options) {
  const lanes = Array.from({ length: ROUND_TRIP_LANES }, () => ({ done: Promise.resolve(), reloader: null }))
  const loaded = new Set()
  return {
    async load (link, want, read) {
      const key = withoutTimer(link) + '\n' + want
      if (loaded.has(key)) return null
      loaded.add(key)
      const lane = lanes[(loaded.size - 1) % ROUND_TRIP_LANES]
      const result = lane.done.then(async () => {
        lane.reloader ??= await openReloader(browser, options)
        const { page, errors } = await lane.reloader.load(link).catch((e) => { throw Object.assign(e, { notLoaded: true }) })
        return { got: await settle(() => read(page), want), errors }
      })
      // The lane's next load waits for this one to end, whatever its result; the caller keeps the result.
      lane.done = result.catch(() => {})
      return result
    },
    async close () {
      await Promise.all(lanes.map((lane) => lane.done))
      await Promise.all(lanes.map((lane) => lane.reloader?.close()))
    }
  }
}

// A line of a link's data that holds only the solve timer's reading, as `maketext_duplicate` writes it (days, hours,
// minutes, seconds, tenths). Loading it only starts the timer there, and canonical state leaves the timer out.
const TIMER_LINE = /^\d+(:\d+){3,4}$/

// `link` (a `#` part) with its puzzle data's timer line left out. The data is raw-deflated base64 (`decrypt_data` in
// general.js), whose lines `load` splits on newlines, which no `COMPRESS_SUB` substitution touches.
function withoutTimer (link) {
  return link.replace(/([#&]p=)([^&]*)/, (_, key, data) =>
    key + inflateRawSync(Buffer.from(data, 'base64')).toString().split('\n').filter((line) => !TIMER_LINE.test(line)).join('\n'))
}

function editLinkInPage () {
  return pu.maketext()
}

// Runs in the page: the link Penpa+'s Duplicate button opens for this solve (`duplicate()` in general.js).
export function duplicateLinkInPage () {
  return pu.maketext_duplicate() + '&l=solvedup'
}

// The first line of each method of a `Puzzle` class whose name matches `name` (a regular expression's text), the name
// its first group: a method sits at a 2-space indent with a space before its `(` in a linted file (`class_p.js`), and at
// 4 spaces with none in upstream's.
export function methodStart (name) {
  return new RegExp(`^(?: {2}(?=(?:${name}) \\()| {4}(?=(?:${name})\\())(${name})`, 'gm')
}

const HANDLER = methodStart('(?:mouse|key)_\\w+')
const CLASS_P_URL = jsRequest('class_p.js')

// From the page's JS coverage (Playwright's `coverage` entries); a handler V8 reports no entry for was never called.
function handlerCallsOf (entries) {
  const classP = entries.find((e) => CLASS_P_URL.test(e.url))
  if (!classP) throw new Error('the JS coverage has no entry for class_p.js')
  const calls = Object.fromEntries([...classP.source.matchAll(HANDLER)].map(([, name]) => [name, 0]))
  // A function's first range spans the whole function and holds its call count.
  for (const f of classP.functions) if (Object.hasOwn(calls, f.functionName)) calls[f.functionName] += f.ranges[0].count
  return calls
}

// Sets `replayBootEnded` once Penpa+'s `boot` has ended, loaded or failed. An init script's `load` listener runs before
// main.js's `onload`, which calls it.
function flagBootEndInPage () {
  window.addEventListener('load', () => {
    const boot = window.boot
    window.boot = function (...args) {
      const booting = boot.apply(this, args)
      const ended = () => { window.replayBootEnded = true }
      booting.then(ended, ended)
      return booting
    }
  })
}

// Replays `recording` through `driver` (the engine driver unless given) in a fresh page and returns its checkpoints, the
// first being step 0. With `expected` (as `readExpected` returns it, or another replay's checkpoints, named by
// `against`) it stops at the first checkpoint that differs and returns the report of it. Under the engine driver, at
// the checkpoints `roundTripAt` names (every one with `fullRoundTrips`, default `fullRoundTrips()`), the duplicate link of the
// board, loaded in another page booted afresh for it (`roundTrips`), must give the same board, less what the link drops
// by design (a setter's recording is round-tripped through its edit link); `roundTripped` lists the steps of those checkpoints. A replay that does not end on the recording's final board
// is reported too; otherwise `report` is null. `served`, `solve`, `edit` and `setup` go to `openPenpa`, and `served` and
// `setup` to `roundTrips` for the duplicate's page, which also takes `loadTimeout` (ms to wait for it to load, default Playwright's). With `coverage`, it also returns `handlerCalls`: each `mouse_*` and `key_*` handler of `class_p.js`
// with the times the steps called it. `errors` holds every page error and `console.error` of the replay's page.
export async function replay (browser, recording, {
  id = 'recording', expected, served = false, setup, driver = engineDriver, against = AGAINST_EXPECTED, coverage = false,
  solve = false, edit = false, fullRoundTrips: full = fullRoundTrips(), loadTimeout
} = {}) {
  const setter = isSetterRecording(recording)
  const withoutLinkDrops = setter ? withoutEditLinkDrops : withoutDuplicateDrops
  // Paused clock: a solve in a replay sends `solved` at once, so its dialog opens over the board (nothing in the checkpoints reads it).
  const openOptions = {
    served,
    solve,
    edit,
    contextOptions: CONTEXT_OPTIONS,
    setup: async (c) => {
      await pauseClock(c)
      await c.addInitScript(flagBootEndInPage)
      await setup?.(c)
    }
  }
  const readPage = (p) => p.evaluate(readEngineState).then(canonicalState)
  const { context, page, errors } = await openPenpa(browser, recording.header.source, openOptions)
  // Started once the page has loaded, so it counts only what the steps call.
  if (coverage) await page.coverage.startJSCoverage({ resetOnNavigation: false })
  const read = () => readPage(page)
  const apply = driver.start(page, recording.steps)
  const trips = roundTrips(browser, { ...openOptions, loadTimeout })
  const reports = []
  const roundTripped = []
  const startRoundTrip = async (n, state) => {
    roundTripped.push(n)
    const link = await page.evaluate(setter ? editLinkInPage : duplicateLinkInPage)
    const want = withoutLinkDrops(state)
    const words = `${id}: step ${n} (${checkpointWords(steps, n)})`
    reports.push(trips.load(linkHash(link), want, (p) => readPage(p).then(withoutLinkDrops)).then((loaded) => {
      if (!loaded || loaded.got === want) return null
      return [
        `${words}: its ${setter ? 'edit' : 'duplicate'} link loads a different board`,
        ...stateDiff({ want, got: loaded.got, wantName: 'replay', gotName: 'duplicate', errors: [...errors, ...loaded.errors] })
      ].join('\n')
    }, (e) => {
      if (!e.notLoaded) throw e
      return `${words}: its duplicate link did not load: ${e.message.split('\n')[0]}`
    }))
  }
  const { steps } = recording
  const lastCheckpoint = lastCheckpointIndex(driver, steps)
  const checkpoints = []
  const checkpoint = async (n, since) => {
    const want = expected?.[checkpoints.length]
    if (expected && want?.step !== n) {
      return `${id}: step ${n} is a checkpoint, where ${against.list} has ${want ? `step ${want.step}` : 'none'}`
    }
    // Under the paused clock no page timer runs, so after the load and after each step the state is final, and
    // `settle` only waits out a mismatch before it is reported.
    const state = want ? await settle(read, want.state) : await read()
    checkpoints.push({ step: n, state })
    if (want && state !== want.state) return failureReport({ id, step: n, steps, since, want: want.state, got: state, errors, against })
    // The duplicate link is the engine's, whichever input made the board, so the engine driver alone checks it.
    if (driver === engineDriver && roundTripAt({ index: checkpoints.length - 1, last: lastCheckpoint, full })) {
      await startRoundTrip(n, state)
    }
    return null
  }
  const run = async () => {
    // `pu` exists before boot has finished: `load` in general.js then reads a solve's saved progress. A load that fails
    // ends boot too, so its blank board is still compared.
    await page.waitForFunction(() => window.replayBootEnded)
    const first = await checkpoint(0, [])
    if (first) return first
    let since = []
    for (const [index, step] of steps.entries()) {
      const n = index + 1
      since.push(n)
      try {
        await apply(step)
      } catch (e) {
        // A page error's message comes behind Playwright's prefix and before the page's stack.
        const message = e.message.split('\n')[0].replace(/^page\.evaluate: (Error: )?/, '')
        throw new Error(`${id}: step ${n} (${stepWords(step)}) could not be replayed: ${message}`)
      }
      if (!isCheckpoint(driver, steps, n)) continue
      const report = await checkpoint(n, since)
      if (report) return report
      since = []
    }
    if (expected && expected.length > checkpoints.length) {
      return `${id}: the replay ended after ${checkpoints.length} checkpoints, where ${against.list} has ${expected.length}`
    }
    return finalReport({ id, recording, state: checkpoints.at(-1).state, errors })
  }
  try {
    const report = await run()
    const handlerCalls = coverage ? handlerCallsOf(await page.coverage.stopJSCoverage()) : undefined
    // A round trip names an earlier checkpoint than any report the replay itself can make.
    return { checkpoints, report: (await Promise.all(reports)).find(Boolean) ?? report, handlerCalls, errors: [...errors], roundTripped }
  } finally {
    // A step that could not be replayed leaves round trips under way; none outlives the replay.
    await trips.close()
    await context.close()
  }
}

// Replays `recording` as `id` with every round trip and writes its expected file from the checkpoints; returns
// `{ checkpoints, report }`. A refused replay writes nothing, and with `dropStale` also removes the earlier expected
// file, which a recording just regenerated no longer matches.
// `announce({ before, checkpoints })` runs just before the write, `before` the expected file it replaces (null when none).
export async function settleExpected (browser, id, recording, { dropStale = false, announce } = {}) {
  const before = await readExpectedFile(id)
  const { checkpoints, report } = await replay(browser, recording, { id, fullRoundTrips: true })
  if (report) {
    if (dropStale) await removeExpected(id)
  } else {
    announce?.({ before, checkpoints })
    await writeExpected(id, checkpoints)
  }
  return { checkpoints, report }
}

// Replays `recording` through the engine driver on Penpa+'s page, then through the UI driver compared with it at each
// checkpoint, and returns null when they agree, else the report of the first difference: a UI bug, whatever the expected
// file says. With `solve` the UI driver is `cardUiDriver` on `solve.html`, and with `edit` on `edit.html`. `served` and
// `setup` go to `openPenpa` for both.
export async function compareDrivers (browser, recording, { id = 'recording', served = false, setup, solve = false, edit = false } = {}) {
  const engine = await replay(browser, recording, { id, served, setup })
  if (engine.report) return engine.report
  const { steps } = recording
  const driver = solve || edit ? cardUiDriver : uiDriver
  const expected = engine.checkpoints.filter(({ step }) => step === 0 || isCheckpoint(driver, steps, step))
  const ui = await replay(browser, recording, { id, served, setup, driver, solve, edit, expected, against: AGAINST_ENGINE })
  return ui.report
}
