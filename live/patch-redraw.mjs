// What the patch redraw's live files share: a made-up board over PatchRedraw's size, and the comparison with a whole redraw.
// CI has no Firefox: run either file in it by hand, after a change to the patch drawing, with `PENPA_BROWSER=firefox node --test`.
import assert from 'node:assert/strict'
import { after, before } from 'node:test'
import { firefox } from 'playwright'
import { random } from './fuzz.mjs'
import { openPenpa, useBrowser } from './page.mjs'

export const SIDE = 24
export const STEPS = 60
// The smoothing of a curve or line that crosses a patch's edge may differ (Chris, 2026-12-23): at most this many pixels, by
// this many steps of 255 in any channel. A missing or left-behind digit, line or shade is thousands of pixels or a black one.
const NOTICEABLE_STEPS = 8
const SMOOTH_PIXELS = 2000
const SMOOTH_STEPS = 110

// Runs in the page: a new SIDE x SIDE board, its digits, shades, symbols and lines made up, and every paint recorded.
export function setUpInPage (side) {
  document.getElementById('nb_size1').value = side
  document.getElementById('nb_size2').value = side
  create_newboard()
  window.cell = (x, y) => pu.centerlist[y * side + x]
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const id = window.cell(x, y)
      if ((x + y) % 3 === 0) pu.pu_q.number[id] = [String(((x + y) % side) + 1), 1, '1'] // no digit twice in a row or column
      if ((x * y) % 7 === 0) pu.pu_q.surface[id] = 8
      if ((x + 2 * y) % 11 === 0) pu.pu_q.symbol[id] = [1, 'circle_L', 2]
    }
  }
  for (let x = 1; x < side - 2; x += 3) pu.pu_q.line[`${window.cell(x, x)},${window.cell(x + 1, x)}`] = 3
  window.paints = []
  const paint = PatchRedraw.paint
  PatchRedraw.paint = (...args) => {
    const how = paint(...args)
    window.paints.push(how)
    return how
  }
  pu.redraw()
}

// Runs in the page: how the canvas differs from a whole redraw of the same puzzle, which it is left holding.
function compareInPage (noticeable) {
  const read = () => pu.ctx.getImageData(0, 0, pu.canvas.width, pu.canvas.height).data
  const patched = read()
  PatchRedraw.forget(pu.canvas)
  pu.redraw()
  window.paints.pop()
  const whole = read()
  let pixels = 0
  let steps = 0
  for (let i = 0; i < whole.length; i += 4) {
    const d = Math.max(Math.abs(whole[i] - patched[i]), Math.abs(whole[i + 1] - patched[i + 1]), Math.abs(whole[i + 2] - patched[i + 2]))
    if (d > noticeable) pixels++
    if (d > steps) steps = d
  }
  return { pixels, steps }
}

// The paints `change` caused, and how what it left differs from a whole redraw.
export async function changed (page, change, arg) {
  const before = await page.evaluate(() => { window.paints = []; return pu.canvas.toDataURL() })
  await page.evaluate(change, arg)
  const paints = await page.evaluate(() => window.paints)
  assert.notEqual(await page.evaluate(() => pu.canvas.toDataURL()), before, 'the change shows')
  return { paints, difference: await page.evaluate(compareInPage, NOTICEABLE_STEPS) }
}

export function assertLooksWhole ({ pixels, steps }, what) {
  assert.ok(pixels <= SMOOTH_PIXELS && steps <= SMOOTH_STEPS, `${what}: ${pixels} pixels differ, by up to ${steps} steps`)
}

export async function openBoard (browser) {
  const opened = await openPenpa(browser)
  await opened.page.evaluate(setUpInPage, SIDE)
  return opened
}

// Chromium, or Firefox when the run asks for it.
export function useBoardBrowser () {
  const chromiumBrowser = useBrowser()
  let firefoxBrowser
  if (process.env.PENPA_BROWSER === 'firefox') {
    before(async () => { firefoxBrowser = await firefox.launch() })
    after(async () => { await firefoxBrowser?.close() })
  }
  return () => firefoxBrowser ?? chromiumBrowser()
}

// Runs in the page: a seeded run of random changes and undoes, one `step()` each, on the layer in use.
function randomStepsInPage ({ seed, side }) {
  const next = window.seeded(seed)
  const random = (n) => Math.floor(next() * n)
  const pick = (list) => list[random(list.length)]
  const cell = () => window.cell(random(side), random(side))
  // A line's two ends: a neighbour as a rule, and now and then far off, as a free line's are.
  const ends = () => {
    const [x, y] = [random(side - 6), random(side - 6)]
    const [dx, dy] = random(8) === 0 ? [5, 3] : pick([[1, 0], [0, 1], [1, 1]])
    return `${window.cell(x, y)},${window.cell(x + dx, y + dy)}`
  }
  // A cell's four corner marks' points, which a cage's ends and a small number sit on.
  const marks = () => Object.values(pu.corner_table[cell()])
  const set = (layer, key, value) => () => { pu.set_value(layer, key, value) }
  const remove = (layer) => () => {
    const keys = Object.keys(pu[pu.mode.qa][layer])
    if (keys.length) pu.remove_value(layer, pick(keys))
  }
  const list = (layer, length) => () => {
    const [x, y] = [random(side - 4), random(side - 4)]
    pu.record(layer, -1)
    pu[pu.mode.qa][layer].push(Array.from({ length }, (_, i) => window.cell(x + i, y + (i >> 1))))
  }
  const changes = [
    () => set('number', cell(), [pick(['1', '8', '23']), pick([1, 2, 5]), pick(['1', '5', '6', '10'])])(),
    () => set('number', cell(), [`${1 + random(8)}_${random(8)}`, 1, '2'])(),
    () => set('number', cell(), [Array.from({ length: 9 }, () => random(2)), 2, '7'])(),
    () => set('surface', cell(), pick([1, 3, 4, 8, 10]))(),
    () => set('symbol', cell(), pick([[2, 'circle_L', 2], [1, 'square_LL', 1], [3, 'star', 2], [1, 'sudokumore', 2], [3, 'sudokumore', 1], [5, 'arrow_S', 2]]))(),
    () => set('numberS', pick(marks()), [String(random(9)), 1])(),
    () => set('line', ends(), pick([2, 3, 30, 40]))(),
    () => set('wall', `${pu.point[cell()].surround[0]},${pu.point[cell()].surround[1]}`, 3)(),
    () => set('cage', marks().slice(0, 2).join(), 10)(),
    remove('number'), remove('surface'), remove('symbol'), remove('line'),
    list('thermo', 3), list('arrows', 4),
    () => pu.undo(), () => pu.undo(), () => pu.redo(),
    () => { pu.selection = [cell()] },
    () => { pu.cursol = cell() }
  ]
  window.step = () => {
    pu.undoredo_counter++
    pick(changes)()
    pu.redraw()
  }
}

// `steps` random changes, each compared with a whole redraw; how many were repainted in patches.
export async function randomRun (page, { seed, steps }) {
  await page.addScriptTag({ content: `window.seeded = ${random.toString()}` })
  await page.evaluate(randomStepsInPage, { seed, side: SIDE })
  let patched = 0
  for (let i = 0; i < steps; i++) {
    await page.evaluate(() => { window.paints = []; window.step() })
    if (await page.evaluate(() => window.paints.every((how) => how === 'patch'))) patched++
    assertLooksWhole(await page.evaluate(compareInPage, NOTICEABLE_STEPS), `seed ${seed}, step ${i}`)
  }
  return patched
}
