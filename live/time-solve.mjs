// `npm run time:solve`: how fast `solve.html` is, four steps a solver feels. Prints one JSON object of seconds, the median
// of RUNS runs per step, to stdout and nothing else; progress goes to stderr. `perf-baseline.json` holds the numbers of an
// earlier run, and the `performance` audit runs this file by the command written there. Run by hand, not by the seam;
// `npm run measure` is the safety net's coverage, not speed. Timings read a loaded box high: say the load beside a baseline.
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { AKARI_SOLVE, afterChange, currentTool, openSolvePage } from './page.mjs'
import { clickCell } from './replay.mjs'

export const METRICS = ['solve_page_usable', 'type_digit', 'tab_step', 'mode_card_pick']

const RUNS = 5
const CELL = 12

export function median (values) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const log = (line) => process.stderr.write(line + '\n')
const now = () => performance.now() / 1000

// Seconds from `start` until the page function says yes, polled on each animation frame, so the clock reads the frame that drew it.
async function secondsUntil (page, start, until, arg) {
  await page.waitForFunction(until, arg, { polling: 'raf' })
  await afterChange(page)
  return now() - start
}

async function oneRun (browser) {
  const opened = now()
  const { context, page } = await openSolvePage(browser, AKARI_SOLVE)
  try {
    const usable = now() - opened

    await page.evaluate(() => pu.mode_set('number'))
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
    const tool = await page.evaluate((current) => engine.listTools().find((t) => t.mode !== current), mode)
    const card = page.getByRole('region', { name: 'Mode' })
    await card.getByRole('combobox', { name: 'Tool' }).click()
    await card.getByRole('button', { name: 'Everything', exact: true }).click()
    const row = card.locator(`[role=treeitem][data-mode="${tool.mode}"][data-submode="${tool.submode ?? ''}"]`)
    await row.waitFor()
    start = now()
    await row.click()
    const pick = await secondsUntil(page, start, (want) => engine.getTool().mode === want, tool.mode)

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
      log(`run ${i + 1}/${RUNS}: ${JSON.stringify(runs[i])}`)
    }
    return Object.fromEntries(METRICS.map((name) => [name, Number(median(runs.map((r) => r[name])).toFixed(4))]))
  } finally {
    await browser.close()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(await timeSolve()) + '\n')
}
