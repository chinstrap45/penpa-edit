import { readEngineState } from './canonical-state.mjs'
import { random } from './fuzz.mjs'
import { openPenpa } from './page.mjs'
import { stepWords } from './recordings.mjs'
import { dragSteps, endsGroup, engineDriver, pauseClock, pressSteps, typedSteps } from './replay.mjs'
import { boardLoaded } from './tier-c-puzzles.mjs'

export const TIER_C_FOLDER = 'solve'
// The seeds the seam's answer-aimed fuzz solves every puzzle with: three, each run a few seconds, so the six puzzles'
// fuzz stays near a minute of the seam. `TIER_C_FUZZ_SEEDS=<k>` runs seeds 1 to k instead, for a wider run by hand.
export const TIER_C_SEEDS = [...Array(Number(process.env.TIER_C_FUZZ_SEEDS) || 3).keys()].map((i) => i + 1)
export const RECORDING_SEED = 1

const NOISE = 0.4

const sameMode = (a, b) => a.mode === b.mode && a.submode === b.submode && a.style === b.style

const KITS = {
  digits: {
    enter (run, { num, digit }) {
      return [...run.inMode(SUDOKU_MODE('1')), ...pressSteps(run.puzzle, num), ...typedSteps(String(digit))]
    },
    noise: [
      [3, (run) => {
        const { num, digit } = run.pick(run.pending)
        const wrong = 1 + run.below(run.puzzle.digits - 1)
        return [...run.inMode(SUDOKU_MODE('1')), ...pressSteps(run.puzzle, num), ...typedSteps(String(wrong >= digit ? wrong + 1 : wrong))]
      }],
      [4, (run) => {
        const cell = run.pick(run.pending)
        const next = run.pending.find((c) => c.row === cell.row && c.col === cell.col + 1)
        const cells = next && run.rand() < 0.5 ? [cell.num, next.num] : [cell.num]
        const marks = run.shuffle([...Array(run.puzzle.digits).keys()].map((d) => String(d + 1))).slice(0, 1 + run.below(3))
        return [...run.inMode(SUDOKU_MODE(run.rand() < 0.5 ? '2' : '3')), ...(cells.length > 1 ? dragSteps(run.puzzle, cells) : pressSteps(run.puzzle, cells[0])), ...typedSteps(marks.join(''))]
      }]
    ]
  },
  stars: {
    outside: cellsOutside,
    enter: (run, { num }) => [...run.inMode(run.puzzle.mode), ...pressSteps(run.puzzle, num)],
    noise: [
      [2, (run) => run.mistake((num) => [...run.inMode(run.puzzle.mode), ...pressSteps(run.puzzle, num)])],
      [3, (run) => run.mark((num) => [...run.inMode(run.puzzle.mode), ...pressSteps(run.puzzle, num, 'right')])],
      [1, (run) => run.mark((num) => [...run.inMode(SURFACE_MODE), ...pressSteps(run.puzzle, num)])]
    ]
  },
  edges: {
    outside: (puzzle) => puzzle.edges.filter((e) => !puzzle.answer.includes(e)),
    enter: (run, { a, b }) => [...run.inMode(run.puzzle.mode), ...dragSteps(run.puzzle, [a, b])],
    noise: [
      [2, (run) => run.mistake(({ a, b }) => [...run.inMode(run.puzzle.mode), ...dragSteps(run.puzzle, [a, b])])],
      [3, (run) => run.mark(({ mid }) => [...run.inMode(run.puzzle.mode), ...pressSteps(run.puzzle, mid, 'right')])]
    ]
  },
  shading: {
    // The run's own: the category its solver answers in, by the seed's parity so that any two seeds in a row cover
    // both (shading, or black squares), and how many entries of the other category it may still make.
    start: (run, seed) => ({ surface: seed % 2 === 1, others: run.puzzle.answer.length - 2 }),
    outside: cellsOutside,
    enter: (run, { num }) => (run.own.surface ? shade : square)(run, num),
    noise: [
      [2, (run) => run.own.surface
        ? run.mistake((num) => shade(run, num))
        : run.mistake((num) => square(run, num), (num) => [...run.inMode(SQUARE_MODE), ...pressSteps(run.puzzle, num), DELETE])],
      [2, (run) => run.mark((num) => [...run.inMode(SURFACE_MODE), ...pressSteps(run.puzzle, num, 'right')])],
      // An entry of the other category on a cell still to be entered, never on all of them, so the other category is
      // never complete.
      [1, (run) => {
        if (!run.own.others) return null
        run.own.others--
        return (run.own.surface ? square : shade)(run, run.pick(run.pending).num)
      }]
    ]
  }
}

function shade (run, num) {
  return [...run.inMode(SURFACE_MODE), ...pressSteps(run.puzzle, num)]
}

// A black square, Shape's `square_LL` variant 2, which the answer check counts: a click places the first variant and
// a 2 turns it into the black one.
function square (run, num) {
  return [...run.inMode(SQUARE_MODE), ...pressSteps(run.puzzle, num), ...typedSteps('2')]
}

const DELETE = { kind: 'key', call: 'key_space', args: [46, false, false] }

function cellsOutside (puzzle) {
  return puzzle.cells.filter((num) => !puzzle.answer.some((a) => a.num === num))
}

const SQUARE_MODE = { mode: 'symbol', submode: 'square_LL', style: 1 }

const SURFACE_MODE = { mode: 'surface', submode: '', style: 1 }

// Sudoku mode's sub-mode `submode`: 1 the digit, 2 corner marks, 3 centre marks.
const SUDOKU_MODE = (submode) => ({ mode: 'sudoku', submode, style: 9 })

const UNDO_REDO = [2, (run) => {
  const k = 1 + run.below(2)
  return [...Array(k).fill({ kind: 'undo' }), ...Array(k).fill({ kind: 'redo' })]
}]

// The steps of a solve of `puzzle` with `seed`: its answer in a seeded random order with noise between the entries,
// all of it resolved before the last correct entry, which is the solve's last step.
export function generateSolve (puzzle, seed) {
  const kit = KITS[puzzle.kind]
  const rand = random(seed)
  const steps = []
  const run = {
    puzzle,
    rand,
    below: (k) => Math.floor(rand() * k),
    pick: (list) => list[Math.floor(rand() * list.length)],
    shuffle: (list) => {
      const out = [...list]
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]]
      }
      return out
    },
    mode: puzzle.mode,
    inMode (mode) {
      if (sameMode(run.mode, mode)) return []
      run.mode = mode
      return [{ kind: 'mode', ...mode }]
    },
    pending: [],
    free: kit.outside?.(puzzle) ?? [],
    fixes: [],
    mark (make) {
      if (!run.free.length) return null
      return make(run.free.splice(run.below(run.free.length), 1)[0])
    },
    mistake (make, unmake = make) {
      return run.mark((place) => {
        run.fixes.push(() => unmake(place))
        return make(place)
      })
    }
  }
  const fix = [3, (run) => run.fixes.length ? run.fixes.shift()() : null]
  run.own = kit.start?.(run, seed)
  const noise = [...kit.noise, UNDO_REDO, fix]
  const total = noise.reduce((sum, [w]) => sum + w, 0)
  const order = run.shuffle(puzzle.answer)
  for (const [i, item] of order.entries()) {
    run.pending = order.slice(i + 1)
    while (run.pending.length && rand() < NOISE) {
      let roll = rand() * total
      const [, make] = noise.find(([w]) => (roll -= w) < 0) ?? noise.at(-1)
      steps.push(...make(run) ?? [])
    }
    if (!run.pending.length) while (run.fixes.length) steps.push(...run.fixes.shift()())
    steps.push(...kit.enter(run, item))
  }
  return steps
}

// Runs under the replay's paused clock, so the engine state a run ends on is the same on every run.
async function runSteps (browser, { name, source, steps, check = async () => null }) {
  const { context, page, errors } = await openPenpa(browser, source, { setup: pauseClock })
  try {
    await boardLoaded(page)
    const apply = engineDriver.start(page)
    let failure = null
    for (const [index, step] of steps.entries()) {
      const n = index + 1
      const at = `${name}: step ${n} (${stepWords(step)})`
      try {
        await apply(step)
      } catch (e) {
        failure = `${at} threw: ${e.message.split('\n')[0]}`
        break
      }
      if (!endsGroup(step) && n !== steps.length) continue
      const broken = errors.length ? `page error: ${errors[0]}` : await check(n, page)
      if (broken) {
        failure = `${at}: ${broken}`
        break
      }
    }
    const end = await page.evaluate(() => ({ gridtype: pu.gridtype, genre: pu.user_tags }))
    return { failure, final: await page.evaluate(readEngineState), ...end }
  } finally {
    await context.close()
  }
}

export function answerRun (browser, puzzle, steps) {
  return runSteps(browser, {
    name: puzzle.name,
    source: puzzle.source,
    steps,
    check: async (n, page) => {
      const last = n === steps.length
      const solved = await page.evaluate(() => pu.sol_flag)
      if (solved === (last ? 1 : 0)) return null
      return `the answer check reads ${solved ? 'solved' : 'unsolved'}, ${last ? 'after the last correct entry' : `before the last correct entry (step ${steps.length})`}`
    }
  })
}
