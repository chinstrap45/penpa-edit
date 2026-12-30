// `npm run soak [-- --actions <n>]`: works `solve.html`, then the Setter page, for a long scripted session on a made-up
// blank 15x15 board and fails when the page got slower or its save kept growing (#979; the slowdown it guards against is
// research/solve-session-slowdown-2026-12.md). The session is seeded, so every run types the same one. Every EVERY actions
// it samples, after a forced GC, and prints one line. The end of each page's session, the median of its last END_SAMPLES
// samples so that one slow moment of the machine does not fail it, is judged against its first sample, as a ratio
// (MARGINS): no absolute millisecond is judged, since it moves with the machine's load.
/* global HISTORY_LAYERS -- progress_autosave.js defines it in the page */
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { random } from './fuzz.mjs'
import { DESK_SIZE, listedTools, openPenpa, takePageErrors, useTool, waitForDesk } from './page.mjs'
import { cellPixel, clickCell } from './replay.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { median } from './time-solve.mjs'
import { linkFromNewBoard, newBoardSolveLinkInPage } from './boards.mjs'

// How many times its start a measurement may end at. Set from runs of this driver over 3100 actions on 2026-12-25, on the
// shared box at a load of 23-28, one with the autosave of before #978 and one with the fixed one:
// - saveMs: before, 3.7 times on solve.html and 2.7 on the Setter page; after, 1.5 and 1.7 (the Setter page's link fills
//   with the board, then stops). The start is a few milliseconds, so this ratio moves between runs.
// - saveKB: before, 21 times on both pages; after, 2.7 and 3.6 (the history's head holds up to one unfilled block a
//   stack). The steadiest sign of a save that grows with the history.
// - keyMs: before, 1.3 times; after, 1.5 at most: a key press's drawing hides the save's growth at this length. Single
//   samples of the fixed page have read up to 3.6 times its start on the loaded box.
// - heapMB, nodes, listeners: 1.2, 1 and 1 times in both; the history in memory grows with the session.
export const MARGINS = { keyMs: 2, saveMs: 2.5, saveKB: 6, heapMB: 1.5, nodes: 1.2, listeners: 1.2 }

const ACTIONS = 3100
const FIRST = 100
const EVERY = 500
const SIZE = 15
const SEED = 979
// How long after its last write a press's save counts as finished.
const QUIET_MS = 200
// The cell the sampled presses type in, which the session leaves alone.
const PROBE = 112
const PRESSES = 5
const END_SAMPLES = 3

// The mix of research/solve-session-slowdown-2026-12.md, in percent.
const MIX = [['digit', 40], ['backspace', 10], ['drag', 15], ['shade', 7], ['undo', 10], ['redo', 5], ['tool', 13]]

const NUMBER = { mode: 'number', submode: '1' }
// Sudoku's Normal digit replaces what the cell holds, where Number's would append to it.
const PROBE_TOOL = { mode: 'sudoku', submode: '1' }
const DIGIT_TOOLS = [NUMBER, PROBE_TOOL, { mode: 'sudoku', submode: '2' }, { mode: 'sudoku', submode: '3' }]
const LINE = { mode: 'line', submode: '1' }

export function crossedMargins (samples) {
  if (samples.length < 2) throw new Error(`a margin check needs two samples or more, got ${samples.length}`)
  const [first, ...rest] = samples
  const end = rest.slice(-END_SAMPLES)
  return Object.entries(MARGINS).flatMap(([name, margin]) => {
    for (const { actions, [name]: value } of [first, ...end]) {
      if (!(Number.isFinite(value) && value > 0)) throw new Error(`the sample at ${actions} actions has no ${name}: ${value}`)
    }
    const last = median(end.map((s) => s[name]))
    const ratio = last / first[name]
    return ratio > margin
      ? [`${name}: ${round(first[name])} at ${first.actions} actions, ${round(last)} at the end, ${round(ratio)} times (margin ${margin})`]
      : []
  })
}

const round = (value) => Number(value.toFixed(1))

export function sampleLine (page, { actions, ...measured }) {
  return `${page} ${actions} actions: ${Object.entries(measured).map(([name, value]) => `${name} ${round(value)}`).join(', ')}`
}

// Runs in the page once its puzzle has loaded. A save runs in a timer's task of its own, after the press is drawn, so
// each timer's start is noted: a save's time is from the start of its task to the end of its first write, the puzzle's
// history. The key listener is on the window, so it runs after the page's own on the document.
function watchInPage () {
  const soak = window.soak = { pending: 0, ended: 0, recording: false, writes: [], start: 0, painted: 0, task: 0, saveStart: 0, saved: 0 }
  const timer = window.setTimeout.bind(window)
  window.setTimeout = (run, ms, ...args) => timer((...given) => {
    soak.task = performance.now()
    return run(...given)
  }, ms, ...args)
  const set = localforage.setItem.bind(localforage)
  localforage.setItem = (key, value, ...rest) => {
    // A thumbnail is made on a pause of its own, and is the same size at any history length, so it is no part of a save.
    if (typeof value === 'string' && value.startsWith('data:')) return set(key, value, ...rest)
    soak.pending++
    const first = soak.recording && soak.writes.length === 0
    if (first) soak.saveStart = soak.task
    if (soak.recording) soak.writes.push(value)
    return set(key, value, ...rest).finally(() => {
      soak.pending--
      soak.ended = performance.now()
      if (first) soak.saved = soak.ended
    })
  }
  window.addEventListener('keydown', (event) => {
    if (!soak.recording) return
    soak.start = event.timeStamp
    timer(() => window.requestAnimationFrame(() => timer(() => { soak.painted = performance.now() })))
  })
}

const atRest = (page) => page.waitForFunction((quiet) => window.soak.pending === 0 && performance.now() - window.soak.ended > quiet, QUIET_MS)

async function press (page, digit) {
  await atRest(page)
  await page.evaluate(() => { Object.assign(window.soak, { recording: true, writes: [], painted: 0, ended: 0, saveStart: 0, saved: 0 }) })
  await page.keyboard.press(digit)
  await page.waitForFunction((quiet) => {
    const { painted, writes, pending, ended } = window.soak
    return painted > 0 && writes.length > 0 && pending === 0 && performance.now() - ended > quiet
  }, QUIET_MS)
  return page.evaluate(({ cell, digit }) => {
    const soak = window.soak
    soak.recording = false
    if (pu[pu.mode.qa].number[pu.centerlist[cell]]?.[0] !== digit) throw new Error(`the probe cell does not show ${digit}`)
    const bytes = (value) => JSON.stringify(value).length
    if (!(soak.saveStart > soak.start && soak.saved > soak.saveStart)) throw new Error('the save was not timed: it no longer runs in a timer after the press')
    return { keyMs: soak.painted - soak.start, saveMs: soak.saved - soak.saveStart, saveKB: soak.writes.reduce((sum, value) => sum + bytes(value), 0) / 1024 }
  }, { cell: PROBE, digit })
}

async function sample (page, cdp, actions) {
  await useTool(page, PROBE_TOOL)
  await clickCell(page, PROBE)
  const presses = []
  for (let i = 0; i < PRESSES; i++) presses.push(await press(page, String(i + 1)))
  const stored = await page.evaluate(async () => {
    let size = 0
    for (const key of await localforage.keys()) size += JSON.stringify(await localforage.getItem(key)).length
    const entries = HISTORY_LAYERS.flatMap((layer) => ['command_undo', 'command_redo', 'command_replay'].map((stack) => pu[layer][stack].__a.length))
    return { entries: entries.reduce((sum, n) => sum + n, 0), storedKB: size / 1024 }
  })
  await cdp.send('HeapProfiler.collectGarbage')
  await cdp.send('HeapProfiler.collectGarbage')
  const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]))
  return {
    actions,
    entries: stored.entries,
    keyMs: median(presses.map((p) => p.keyMs)),
    saveMs: median(presses.map((p) => p.saveMs)),
    saveKB: median(presses.map((p) => p.saveKB)),
    storedKB: stored.storedKB,
    heapMB: metrics.JSHeapUsedSize / 2 ** 20,
    nodes: metrics.Nodes,
    listeners: metrics.JSEventListeners
  }
}

// A digit or a shade picks its own tool first, as a solver does.
function session (page, random, surface) {
  const below = (n) => Math.floor(random() * n)
  const pick = (list) => list[below(list.length)]
  const cell = () => {
    const index = below(SIZE * SIZE)
    return index === PROBE ? index + 1 : index
  }
  const typed = []
  // None yet: the page opens on a tool of its own, so the first action picks one.
  let tool
  const use = async (next) => {
    if (next === tool) return
    await useTool(page, next)
    tool = next
  }
  const actions = {
    async digit () {
      if (!DIGIT_TOOLS.includes(tool)) await use(pick(DIGIT_TOOLS))
      const at = cell()
      typed.push(at)
      await clickCell(page, at)
      await page.keyboard.press(String(1 + below(9)))
    },
    async backspace () {
      if (!DIGIT_TOOLS.includes(tool)) await use(NUMBER)
      await clickCell(page, typed.length ? pick(typed) : cell())
      await page.keyboard.press('Backspace')
    },
    async drag () {
      await use(LINE)
      const from = below(SIZE) * SIZE + below(SIZE - 3)
      const a = await cellPixel(page, from)
      const b = await cellPixel(page, from + 1 + below(3))
      await page.mouse.move(a.x, a.y)
      await page.mouse.down()
      await page.mouse.move(b.x, b.y, { steps: 5 })
      await page.mouse.up()
    },
    async shade () {
      await use(surface)
      await clickCell(page, cell())
    },
    undo: () => page.keyboard.press('Control+z'),
    redo: () => page.keyboard.press('Control+y'),
    tool: () => use(pick([...DIGIT_TOOLS, LINE, surface].filter((next) => next !== tool)))
  }
  // Each sample leaves the probe's tool picked.
  const sampled = () => { tool = PROBE_TOOL }
  const act = () => {
    let at = below(100)
    const [kind] = MIX.find(([, share]) => { at -= share; return at < 0 })
    return actions[kind]()
  }
  return { act, sampled }
}

async function soak (name, { context, page }, total) {
  await waitForDesk(page)
  await page.evaluate(watchInPage)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const surface = (await listedTools(page)).find((tool) => tool.mode === 'surface')
  const { act, sampled } = session(page, random(SEED), surface)
  const samples = []
  for (let done = 1; done <= total; done++) {
    await act()
    if (done === total || (done - FIRST) % EVERY === 0) {
      samples.push(await sample(page, cdp, done))
      sampled()
      console.log(sampleLine(name, samples.at(-1)))
    }
  }
  return samples
}

// Each page's puzzle is the same made-up blank board.
const PAGES = {
  solve: async (browser) => {
    const link = await linkFromNewBoard(browser, newBoardSolveLinkInPage, { size: SIZE })
    return openPenpa(browser, link, { solve: true, served: true, contextOptions: DESK_SIZE })
  },
  edit: async (browser) => openPenpa(browser, await editLinkOfNewBoard(browser, { columns: SIZE }), { edit: true, served: true, contextOptions: DESK_SIZE })
}

// Judges each page's samples as its session ends, so a later page that fails to run loses no crossing. `pages` is
// `{ name: () => samples }`. Returns the exit status.
export async function judge (pages, print = console.log) {
  let failed = false
  for (const [name, sessionSamples] of Object.entries(pages)) {
    for (const line of crossedMargins(await sessionSamples())) {
      print(`crossed ${name} ${line}`)
      failed = true
    }
  }
  print(failed ? 'soak: failed' : 'soak: passed')
  return failed ? 1 : 0
}

async function run (total) {
  // Frames as fast as the page can draw them, so a key's time is the work and not the wait for the next 60 Hz frame.
  const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
  try {
    return await judge(Object.fromEntries(Object.entries(PAGES).map(([name, open]) => [name, async () => {
      const opened = await open(browser)
      const samples = await soak(name, opened, total)
      const errors = takePageErrors()
      if (errors.length) throw new Error(`the ${name} page raised errors:\n${errors.join('\n')}`)
      await opened.context.close()
      return samples
    }])))
  } finally {
    await browser.close()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { actions: { type: 'string', default: String(ACTIONS) } } })
  const total = Number(values.actions)
  if (!(Number.isInteger(total) && total > FIRST)) throw new Error(`--actions takes a count over ${FIRST}, not ${values.actions}`)
  process.exitCode = await run(total)
}
