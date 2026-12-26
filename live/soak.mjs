// `npm run soak [-- --actions <n>]`: works `solve.html`, then the Setter page, for a long scripted session on a made-up
// blank 15x15 board and fails when the page got slower or its save kept growing (#979; the slowdown it guards against is
// research/solve-session-slowdown-2026-12.md). The session is seeded, so every run types the same one. Every EVERY actions
// it samples, after a forced GC, and prints one line. The last sample of each page is judged against its first, as a
// ratio (MARGINS): no absolute millisecond is judged, since it moves with the machine's load. Run nightly
// (`.github/workflows/soak-nightly.yml`), and in no PR's set.
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { DESK_SIZE, linkFromNewBoard, listedTools, newBoardSolveLinkInPage, openPenpa, takePageErrors, useTool, waitForDesk } from './page.mjs'
import { clickCell, linkHash, pointPixel } from './replay.mjs'

// How many times its start a measurement may end at. Set from two runs of this driver over 3100 actions on 2026-12-25, on
// the shared box at a load of 23-28, one with the autosave of before #978 and one with the fixed one:
// - saveMs: before, 3.9 times on solve.html (2.2 to 8.6 ms) and 2.7 on the Setter page; after, 1.3 and 2.2 (the Setter
//   page's link fills with the board, then stops).
// - saveKB: before, 25 times on both pages; after, 3.0 and 4.1 (the history's head holds up to one unfilled block a stack).
// - keyMs: before, 1.6 times; after, 1.5 at most. One sample of the fixed page read 3.6 times its start on the loaded box,
//   so this margin is the one a busy machine would trip.
// - heapMB, nodes, listeners: 1.2, 1 and 1 times in both; the history in memory grows with the session.
export const MARGINS = { keyMs: 2, saveMs: 3, saveKB: 6, heapMB: 1.5, nodes: 1.2, listeners: 1.2 }

const ACTIONS = 3100
const FIRST = 100
const EVERY = 500
const SIZE = 15
const SEED = 979
// How long after its last write a press's save counts as finished: the Setter page draws a thumbnail between two of them.
const QUIET_MS = 200
// The cell the sampled presses type in, which the session leaves alone.
const PROBE = 112
const PRESSES = 5

// The mix of research/solve-session-slowdown-2026-12.md, in percent.
const MIX = [['digit', 40], ['backspace', 10], ['drag', 15], ['shade', 7], ['undo', 10], ['redo', 5], ['tool', 13]]

const NUMBER = { mode: 'number', submode: '1' }
// Sudoku's Normal digit replaces what the cell holds, where Number's would append to it.
const PROBE_TOOL = { mode: 'sudoku', submode: '1' }
const DIGIT_TOOLS = [NUMBER, PROBE_TOOL, { mode: 'sudoku', submode: '2' }, { mode: 'sudoku', submode: '3' }]
const LINE = { mode: 'line', submode: '1' }

export function crossedMargins (samples, margins = MARGINS) {
  if (samples.length < 2) throw new Error(`a margin check needs two samples or more, got ${samples.length}`)
  const [first] = samples
  const last = samples.at(-1)
  return Object.entries(margins).flatMap(([name, margin]) => {
    for (const { actions, [name]: value } of [first, last]) {
      if (!(Number.isFinite(value) && value > 0)) throw new Error(`the sample at ${actions} actions has no ${name}: ${value}`)
    }
    const ratio = last[name] / first[name]
    return ratio > margin
      ? [`${name}: ${round(first[name])} at ${first.actions} actions, ${round(last[name])} at ${last.actions}, ${round(ratio)} times (margin ${margin})`]
      : []
  })
}

const round = (value) => Number(value.toFixed(1))

export function sampleLine (page, { actions, ...measured }) {
  return `${page} ${actions} actions: ${Object.entries(measured).map(([name, value]) => `${name} ${round(value)}`).join(', ')}`
}

const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1]

// mulberry32
function seeded (seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Runs in the page once its puzzle has loaded: counts the writes in flight, keeps what a sampled press writes, and times
// that press. A save runs in a timer's task of its own, after the press is drawn, so each timer's start is noted: a save's
// time is from the start of its task to the end of its first write, the puzzle's history. The key listener is on the
// window, so it runs after the page's own on the document.
function watchInPage () {
  const soak = window.soak = { pending: 0, ended: 0, recording: false, writes: [], start: 0, painted: 0, task: 0, saveStart: 0, saved: 0 }
  const timer = window.setTimeout.bind(window)
  window.setTimeout = (run, ms, ...args) => timer(typeof run !== 'function'
    ? run
    : (...given) => {
        soak.task = performance.now()
        return run(...given)
      }, ms, ...args)
  const set = localforage.setItem.bind(localforage)
  localforage.setItem = (key, value, ...rest) => {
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

// One digit typed in the probe cell: the time to the frame showing it, its save's time and what the save wrote.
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
    // A thumbnail is the same size at any history length, and would hide the growth of what it is written beside.
    const bytes = (value) => typeof value === 'string' && value.startsWith('data:') ? 0 : JSON.stringify(value).length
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
    const entries = ['pu_q', 'pu_a'].flatMap((layer) => ['command_undo', 'command_redo', 'command_replay'].map((stack) => pu[layer][stack].__a.length))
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

// The session's actions, one call each. A digit or a shade picks its own tool first, as a solver does.
function session (page, random, surface) {
  const below = (n) => Math.floor(random() * n)
  const pick = (list) => list[below(list.length)]
  const cell = () => {
    const index = below(SIZE * SIZE)
    return index === PROBE ? index + 1 : index
  }
  const typed = []
  let tool = NUMBER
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
      const [a, b] = await Promise.all([from, from + 1 + below(3)].map((at) => page.evaluate((i) => pu.centerlist[i], at).then((num) => pointPixel(page, num))))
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

// The samples of one page's session: at FIRST actions, then every EVERY, and at the end.
async function soak (name, { context, page }, total) {
  await waitForDesk(page)
  await page.evaluate(watchInPage)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const surface = (await listedTools(page)).find((tool) => tool.mode === 'surface')
  const { act, sampled } = session(page, seeded(SEED), surface)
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

const PAGES = {
  solve: async (browser) => {
    const link = await linkFromNewBoard(browser, newBoardSolveLinkInPage, { size: SIZE })
    return openPenpa(browser, link, { solve: true, served: true, contextOptions: DESK_SIZE })
  },
  edit: async (browser) => {
    const link = await linkFromNewBoard(browser, editLinkInPage, SIZE)
    return openPenpa(browser, linkHash(link), { edit: true, served: true, contextOptions: DESK_SIZE })
  }
}

// In a page: the edit link of a new blank board.
function editLinkInPage (size) {
  document.getElementById('nb_size1').value = size
  document.getElementById('nb_size2').value = size
  create_newboard()
  return pu.maketext()
}

async function run (total) {
  // Frames as fast as the page can draw them, so a key's time is the work and not the wait for the next 60 Hz frame.
  const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
  const crossed = []
  try {
    for (const [name, open] of Object.entries(PAGES)) {
      const opened = await open(browser)
      const samples = await soak(name, opened, total)
      crossed.push(...crossedMargins(samples).map((line) => `${name} ${line}`))
      const errors = takePageErrors()
      if (errors.length) throw new Error(`the ${name} page raised errors:\n${errors.join('\n')}`)
      await opened.context.close()
    }
  } finally {
    await browser.close()
  }
  return crossed
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { actions: { type: 'string', default: String(ACTIONS) } } })
  const total = Number(values.actions)
  if (!(Number.isInteger(total) && total > FIRST)) throw new Error(`--actions takes a count over ${FIRST}, not ${values.actions}`)
  const crossed = await run(total)
  for (const line of crossed) console.log(`crossed ${line}`)
  console.log(crossed.length ? 'soak: failed' : 'soak: passed')
  process.exitCode = crossed.length ? 1 : 0
}
