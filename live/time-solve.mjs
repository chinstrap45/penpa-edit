// `npm run time:solve`: how fast `solve.html` is, in four steps a solver feels. Prints one JSON object of seconds, the
// median of RUNS runs per step, to stdout and nothing else; progress goes to stderr. Run by hand, and read a number
// against `perf-baseline.json` only at a similar machine load.
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { AKARI_SOLVE, currentTool, listedTools, openSolvePage, useTool, WELCOME_KEY, WELCOME_SEEN } from './page.mjs'
import { clickCell } from './replay.mjs'

export const METRICS = ['solve_page_usable', 'type_digit', 'tab_step', 'mode_card_pick']

const RUNS = 9
const CELL = 12

export function median (values) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// One JSON object of `METRICS`: each step's median over `runs`. A run that lacks a step, or holds a number that is not a
// time, throws, so a renamed step cannot print as a complete answer.
export function summarize (runs) {
  return Object.fromEntries(METRICS.map((name) => {
    const times = runs.map((run) => run[name])
    if (!times.every((t) => Number.isFinite(t) && t > 0)) throw new Error(`step ${name} has no time in every run: ${JSON.stringify(times)}`)
    return [name, Number(median(times).toFixed(4))]
  }))
}

const now = () => performance.now() / 1000

// Runs in the page before its scripts: marks the welcome seen, so no dialog is timed, and records the page's own clock (which
// starts at navigation) once the engine is ready and has drawn two frames.
function markUsableInPage ({ welcomeKey, seen }) {
  localStorage.setItem(welcomeKey, seen)
  const wait = () => {
    if (typeof engine === 'undefined') return requestAnimationFrame(wait)
    engine.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => { window.usableAt = performance.now() / 1000 })))
  }
  wait()
}

// Seconds from `start` until the page function says yes, polled on each animation frame.
async function secondsUntil (page, start, until, arg) {
  await page.waitForFunction(until, arg, { polling: 'raf' })
  return now() - start
}

async function oneRun (browser) {
  const setup = (context) => context.addInitScript(markUsableInPage, { welcomeKey: WELCOME_KEY, seen: WELCOME_SEEN })
  const { context, page, errors } = await openSolvePage(browser, AKARI_SOLVE, { setup })
  try {
    await page.waitForFunction(() => window.usableAt !== undefined)
    const usable = await page.evaluate(() => window.usableAt)

    await useTool(page, (await listedTools(page)).find((tool) => tool.mode === 'number'))
    await clickCell(page, CELL)
    let start = now()
    await page.keyboard.press('5')
    const digit = await secondsUntil(page, start, () => Object.keys(readEngineState().pu_a.number ?? {}).length > 0)

    await clickCell(page, CELL)
    const before = JSON.stringify(await currentTool(page))
    start = now()
    await page.keyboard.press('Tab')
    const tab = await secondsUntil(page, start, (was) => JSON.stringify(engine.getTool()) !== was, before)

    // Opening the picker is not the step: the clock starts at the click on the row.
    const { mode } = await currentTool(page)
    const tool = (await listedTools(page)).find((t) => t.mode !== mode)
    const card = page.getByRole('region', { name: 'Mode' })
    await card.getByRole('combobox', { name: 'Tool' }).click()
    await card.getByRole('button', { name: 'Everything', exact: true }).click()
    const row = card.locator(`[role=treeitem][data-mode="${tool.mode}"][data-submode="${tool.submode ?? ''}"]`)
    await row.waitFor()
    start = now()
    await row.click()
    const pick = await secondsUntil(page, start, (want) => engine.getTool().mode === want, tool.mode)

    if (errors.length) throw new Error(`the page raised errors during a timed run:\n${errors.join('\n')}`)
    return { solve_page_usable: usable, type_digit: digit, tab_step: tab, mode_card_pick: pick }
  } finally {
    await context.close()
  }
}

async function timeSolve () {
  const browser = await chromium.launch()
  try {
    const runs = []
    for (let i = 0; i < RUNS; i++) {
      runs.push(await oneRun(browser))
      process.stderr.write(`run ${i + 1}/${RUNS}: ${JSON.stringify(runs[i])}\n`)
    }
    return summarize(runs)
  } finally {
    await browser.close()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(await timeSolve()) + '\n')
}
