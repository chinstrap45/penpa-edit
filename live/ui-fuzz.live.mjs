import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import fc from 'fast-check'
import { takePageErrors, useBrowser } from './page.mjs'
import { UI_PLANTS, uiPlantSetup } from './plants.mjs'
import { actionList, AREAS, KINDS, scriptedList, WINDOW_SIZES } from './ui-fuzz/actions.mjs'
import { parseFuzzArgs } from './ui-fuzz/command.mjs'
import { replayCommand } from './ui-fuzz/verdict.mjs'
import { runFuzz, runActionList } from './ui-fuzz/engine.mjs'
import { uiFuzzPuzzles } from './ui-fuzz/puzzles.mjs'
import { ruleViolations } from './ui-fuzz/rules.mjs'
import { fuzzUi } from './ui-fuzz/run.mjs'
import { openTarget } from './ui-fuzz/target.mjs'

const browser = useBrowser()
const puzzles = await uiFuzzPuzzles()

// Leave the mouse up between actions.
const SCRIPT = [
  ['mode pick', 3],
  ['click', 5],
  ['digit', [7, '3']],
  ['drag', [1, 2, 3]],
  ['right drag', [6, 7]],
  ['undo', 'button'],
  ['redo', 'key'],
  ['resize', WINDOW_SIZES.length - 1],
  ['mode search', [2, 1]],
  ['pin toggle', null],
  ['mode pick', 40],
  ['pin toggle', null],
  ['pin pick', 1],
  ['pin key', 'x'],
  ['pin drag', [2, 0]],
  ['mode pick', 7],
  ['mode pick', 9],
  ['recent pick', 0],
  ['recent pin', 0],
  ['unpin', 0],
  ['preset save', 1],
  ['preset load', 3],
  ['preset star', 0],
  ['preset delete', [0, true]],
  ['preset delete', [0, false]],
  ['close card', 1],
  ['close card', 3],
  ['reopen card', 1],
  ['reopen card', 3],
  ['click', 11],
  ['undo', 'key'],
  ['redo', 'button'],
  ['column bar drag', [0, 6]],
  ['column bar drag', [1, 1]],
  // Mouse under Rules, Rules into the right column, then both left cards gone and one back to the empty column.
  ['card bar drag', [1, 6]],
  ['card move', [1, 3, 'above']],
  ['card move', [0, 4, 'below']],
  ['card move', [0, 5, 'above']],
  ['card bar drag', [2, 0]],
  ['fold card', [2, 'arrow']],
  ['fold card', [3, 'double-click']],
  ['fold card', [2, 'double-click']],
  ['reload', null],
  ['interrupted drag', [1, 'Escape']],
  ['interrupted drag', [3, 'resize']],
  ['interrupted drag', [5, 'blur']],
  ['reset layout', null],
  ['theme', 'dark'],
  ['restart', true],
  ['restart', false],
  ['pause and resume', ['button', 'cover']],
  ['pause and resume', ['F4', 'F4']],
  ['reload', null],
  ['theme', 'light'],
  ['resize', 0]
]

const HUNT = ['--puzzle', 'akari']
// Several seeds, since a change of the pages moves the step a seed meets a plant on.
const HUNT_SEEDS = [1, 2, 3, 6]
const PIN_KEY_HUNT_SEEDS = [3, 5, 6]
// Over the two actions a plant can need, so that the shrink has something to cut.
const MIN_HUNT_ACTIONS = 3
// A UI_PLANTS plant's hunt: short lists, and seeds that reach the plant within about ten of them, before any other failure,
// so the hunt, its shrink and the clean rerun of its lists take about a minute.
const UI_PLANT_HUNT = [...HUNT, '--max-steps', '6']
const UI_PLANT_HUNT_SEEDS = [15, 5, 36, 28]
// Over test:live's 60 s per test, which several runs in one test need on a loaded box.
const PLANT_TIMEOUT_MS = 240000
const PLANT_FOCUS = ['mode']

function throwOnToolPickInPage () {
  addEventListener('click', (e) => {
    if (e.target.closest?.('[role=treeitem]')) throw new Error('planted tool pick')
  })
}

function overlapOnToolPickInPage () {
  addEventListener('click', (e) => {
    if (!e.target.closest?.('[role=treeitem]')) return
    const board = document.querySelector('section.ui-card-board').getBoundingClientRect()
    Object.assign(document.querySelector('section.ui-card-pins').style, { position: 'fixed', left: `${board.left + 20}px`, top: `${board.top + 20}px` })
  })
}

function swallowPinKeysInPage () {
  addEventListener('keydown', (e) => {
    if (/^Key[ZXCVBN]$/.test(e.code)) e.stopImmediatePropagation()
  }, true)
}

// Moves every side card by hand, off the top of its column, once the step's own gesture reaches the page.
function gapOnGestureInPage ([type, selector]) {
  addEventListener(type, (e) => {
    if (e.target.closest?.(selector)) {
      document.head.append(Object.assign(document.createElement('style'), { textContent: '.ui-column > .ui-card { margin-top: 30px }' }))
    }
  }, true)
}

// Each docked desk action, with the gesture of its own that plants the gap.
const DESK_ACTIONS = [
  { kind: 'column bar drag', gesture: ['pointerdown', '.ui-resize-bar[aria-orientation=vertical]'], last: /^drag the (left|right) column bar/ },
  { kind: 'card bar drag', gesture: ['pointerdown', '.ui-card-bar'], last: /^drag drawn card bar \d+/ },
  { kind: 'card move', gesture: ['pointerup', '.ui-root.is-moving-card'], last: /^move the \w+ card/ },
  { kind: 'fold card', gesture: ['click', '.ui-fold'], last: /^fold or unfold the \w+ card by its arrow/ }
]

const HANDFUL = 5
const initScript = (inPage) => ({ setup: (context) => context.addInitScript(inPage) })

async function fuzzCommand (args, target) {
  const lines = []
  const result = await fuzzUi(args, { browser: browser(), target, print: (line) => lines.push(line) })
  return { output: lines.join('\n'), result }
}

// Chooses by the hunt alone, never by what the shrink made of it, so a shrink that cuts nothing is not passed over.
async function longHunt (args, seeds, target, error) {
  const short = []
  for (const seed of seeds) {
    const run = await fuzzCommand(['--seed', String(seed), ...args], target)
    assert.equal(run.result.failed, true, `the run finds the plant, got ${run.output}`)
    assert.match(run.result.error, error)
    if (run.result.huntActions >= MIN_HUNT_ACTIONS) return run
    short.push(`seed ${seed}: ${run.result.huntActions}`)
  }
  assert.fail(`no seed's hunt took ${MIN_HUNT_ACTIONS} actions or more, so none proves the shrink: put other seeds in its list (${short.join(', ')})`)
}

// Hunts, shrinks and checks the plant is found and shrunk to its action. `replays` also proves the tool's replay chain: the
// printed command fails again on the same step, so does a reordered puzzle list. That is a property of the tool, so one test
// pays for it and the others do not.
async function findsAndShrinks (target, error, { hunt = HUNT, seeds = HUNT_SEEDS, focus = PLANT_FOCUS, last = /^pick tool \d+ in the Mode card/, only = true, replays = false } = {}) {
  const { output, result: found } = await longHunt([...hunt, ...focus.flatMap((area) => ['--focus', area])], seeds, target, error)
  assert.match(found.actions.at(-1), last, 'the shrunk list ends on the planted action')
  if (only) assert.equal(found.actions.length, 1, `shrunk to the one action, got ${found.actions.join('; ')}`)
  assert.ok(found.actions.length <= HANDFUL, `shrunk to at most ${HANDFUL} actions, got ${found.actions.join('; ')}`)
  assert.ok(found.huntActions > found.actions.length, `the shrink cut the ${found.huntActions} actions the hunt found to fewer, got ${found.actions.length}`)
  assert.equal(found.step, found.actions.length, 'the failure is read after the last step of the shrunk list')
  if (!replays) return found

  const command = /^replay: (.*)$/m.exec(output)?.[1]
  assert.ok(command, `the run prints a replay command, got ${output}`)
  assert.match(command, new RegExp(` --puzzle akari .*${focus.map((area) => ` --focus ${area}`).join('')}$`), 'the replay command names the puzzle and carries the focus')
  const [, args] = command.split(' -- ')
  const replayed = await fuzzCommand(args.split(' '), target)
  const failedOn = (r) => ({ failed: r.failed, puzzle: r.puzzle, step: r.step, actions: r.actions, error: r.error })
  assert.deepEqual(failedOn(replayed.result), failedOn(found), `${command} fails again on the same step`)
  assert.equal(replayed.output.split('\n').slice(1).join('\n'), output.split('\n').slice(1).join('\n'), `${command} prints the same failure`)

  const reordered = await runFuzz({ openTarget: openTarget(browser(), target), puzzles: [...puzzles].reverse(), ...parseFuzzArgs(args.split(' ')) })
  assert.deepEqual(failedOn(reordered), failedOn(found), `${command} on a reordered puzzle list fails again on the same puzzle and step`)
  return found
}

function areaShare (area, focus, seed) {
  // fast-check hands each action out in a wrapper that holds it as `cmd`.
  const actions = fc.sample(actionList(puzzles, { focus }), { seed, numRuns: 50 }).flatMap(({ actions }) => [...actions].map((wrapped) => wrapped.cmd))
  return actions.filter((action) => action.area === area).length / actions.length
}

describe('the solve page\'s UI fuzz', () => {
  it('scripts every action kind, and every kind names one of the areas', () => {
    assert.deepEqual([...new Set(SCRIPT.map(([kind]) => kind))].sort(), KINDS.map((k) => k.kind).sort())
    for (const k of KINDS) assert.ok(AREAS.includes(k.area), `${k.kind}'s area ${k.area} is one of ${AREAS.join(' ')}`)
    assert.deepEqual([...new Set(KINDS.map((k) => k.area))].sort(), [...AREAS].sort(), 'every area has an action')
  })

  it('--focus raises its area\'s share of the actions, and a replay command carries it', () => {
    for (const area of AREAS) {
      const plain = areaShare(area, [], 7)
      const focused = areaShare(area, [area], 7)
      assert.ok(focused > plain * 2, `--focus ${area} raises its share from ${plain.toFixed(2)}, got ${focused.toFixed(2)}`)
    }
    assert.deepEqual(parseFuzzArgs(['--focus', 'layout', '--focus', 'theme']).focus, ['layout', 'theme'])
    assert.deepEqual(parseFuzzArgs([]).focus, [])
    assert.throws(() => parseFuzzArgs(['--focus', 'nowhere']), /--focus needs one of/)
    assert.equal(replayCommand({ seed: 3, puzzle: 'killer', path: '0:1@a', focus: ['layout', 'theme'] }), 'npm run fuzz:ui -- --seed 3 --puzzle killer --path 0:1@a --focus layout --focus theme')
    assert.equal(replayCommand({ seed: 3, puzzle: 'killer', path: '0:1@a', focus: [] }), 'npm run fuzz:ui -- --seed 3 --puzzle killer --path 0:1@a')
  })

  for (const puzzle of puzzles) {
    it(`runs a scripted list clean on ${puzzle.name}`, async () => {
      await runActionList({ openTarget: openTarget(browser()), puzzle, actions: scriptedList(SCRIPT) })
    })
  }

  it('reads the layout after a window resize only once the desk has refitted (#493)', async () => {
    const sudoku = puzzles.find((p) => p.name === 'sudoku-9x9')
    await runActionList({ openTarget: openTarget(browser()), puzzle: sudoku, actions: scriptedList([['resize', 0], ['resize', 1], ['reload', null]]) })
  })

  it('finds a crash on a seeded run and shrinks it', { timeout: PLANT_TIMEOUT_MS }, async () => {
    await findsAndShrinks(initScript(throwOnToolPickInPage), /planted tool pick/)
    takePageErrors()
  })

  it('finds a broken rule on a seeded run and shrinks it', { timeout: PLANT_TIMEOUT_MS }, async () => {
    await findsAndShrinks(initScript(overlapOnToolPickInPage), /^rules? broken after step \d+ \(.*\): cards-do-not-overlap: Board and Pinned overlap/)
  })

  it('finds a broken rule that reads the step\'s action on a seeded run and shrinks it', { timeout: PLANT_TIMEOUT_MS }, async () => {
    await findsAndShrinks(initScript(swallowPinKeysInPage), /pin-keys-select-their-pin: pressing [ZXCVBN] left /, { seeds: PIN_KEY_HUNT_SEEDS, focus: ['pinned'], last: /^press pin key [ZXCVBN]/, only: false })
  })

  it('names the column of a card moved by hand', async () => {
    const target = await openTarget(browser())(puzzles[0])
    await target.page.locator('section.ui-card-mouse').evaluate((card) => { card.style.marginTop = '40px' })
    const now = await target.snapshot()
    assert.match(ruleViolations({ now, before: now, action: null, opened: now, history: [] }).join('; '), /^columns-filled: the left column has a 40 px gap above Mouse/)
  })

  for (const { kind, gesture, last } of DESK_ACTIONS) {
    it(`finds a gap planted on a ${kind} and shrinks it`, { timeout: PLANT_TIMEOUT_MS }, async () => {
      const target = { setup: (context) => context.addInitScript(gapOnGestureInPage, gesture) }
      await findsAndShrinks(target, /columns-filled: the (left|right) column has a \d+ px gap above/, { focus: ['layout'], last, only: false })
    })
  }

  it('gives no verdict when the time limit passes before the first list has run', async () => {
    // A page that never opens: the time limit fires while the first list waits for it.
    await assert.rejects(runFuzz({ openTarget: () => new Promise(() => {}), puzzles, seed: 1, minutes: 0.001 }), /no action list ran/)
  })

  for (const plant of UI_PLANTS) {
    it(`finds the planted ${plant.id}, shrinks it, replays it on the same step and on a reordered puzzle list, and passes on the same seed without it`, { timeout: PLANT_TIMEOUT_MS }, async () => {
      const found = await findsAndShrinks({ served: true, setup: await uiPlantSetup(plant) }, plant.caughtBy, { hunt: UI_PLANT_HUNT, seeds: UI_PLANT_HUNT_SEEDS, focus: plant.focus, last: plant.last, only: false, replays: true })
      const clean = await runFuzz({ openTarget: openTarget(browser(), { served: true }), puzzles, ...parseFuzzArgs(UI_PLANT_HUNT), seed: found.seed, focus: plant.focus, runs: found.runs })
      assert.equal(clean.seed, found.seed, 'the clean run hunts on the seed the plant was found on')
      assert.equal(clean.failed, false, `with no plant the same seed passes, got ${clean.error}`)
      assert.equal(clean.runs, found.runs, 'with no plant the same seed runs every list up to the planted one')
    })
  }
})
