import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { fuzz, FUZZ_SEEDS, FUZZ_STEPS } from './fuzz.mjs'
import { AKARI_SOLVE, jsRequest, makeNumberSolveLink, takePageErrors, useBrowser } from './page.mjs'
import { makeSurfaceSolveLink, replay } from './replay.mjs'

const browser = useBrowser()

// The engine files the plants are made in.
const ENGINE = {
  'class_p_draw.js': fileURLToPath(new URL('../docs/js/class_p_draw.js', import.meta.url)),
  'class_p_history.js': fileURLToPath(new URL('../docs/js/class_p_history.js', import.meta.url)),
  'class_p_links.js': fileURLToPath(new URL('../docs/js/class_p_links.js', import.meta.url)),
  'class_p_mouse.js': fileURLToPath(new URL('../docs/js/class_p_mouse.js', import.meta.url))
}
const PUZZLES = [
  { name: 'surface-4x4', link: makeSurfaceSolveLink },
  { name: 'number-4x4', link: makeNumberSolveLink },
  { name: 'akari', link: async () => AKARI_SOLVE }
]
const PLANT_PUZZLE = PUZZLES[0].name
const PLANT_SEED = 1
const PLANT_STEPS = 40
const AFTER_DRAW = /(\r?\n +PatchRedraw\.paint\(this, svgcall\)[^\n]*\n)/

// `raises` names an error a plant logs on purpose, which the test takes.
const PLANTS = [
  {
    file: 'class_p_mouse.js',
    invariant: 'no page error, from a step that throws',
    from: /(\n {2}mouseevent \(x, y, num, ctrl_key = false, e = null, obj = null\) \{\n)/,
    to: '$1        if (this.mouse_mode === "up") throw new Error("planted");\n',
    failure: /^step \d+ \(up at point \d+\) threw: planted$/,
    replays: ({ thrown }) => assert.match(thrown ?? 'no throw', /could not be replayed: planted$/)
  },
  {
    // `redraw`'s own catch logs the throw with `console.error`.
    file: 'class_p_draw.js',
    invariant: 'no page error, from a console.error',
    from: AFTER_DRAW,
    to: '$1            if (this.pu_a.command_undo.__a.length > 1) throw new Error("planted draw");\n',
    failure: /^step \d+ \(.*\): page error: console\.error: .*planted draw/,
    raises: /planted draw/
  },
  {
    file: 'class_p_draw.js',
    invariant: 'no page error on the reloaded page',
    from: AFTER_DRAW,
    to: '$1            if (location.hash.includes("l=solvedup")) console.error("planted reload");\n',
    failure: /^step \d+ \(.*\): the save\/load round trip's page raised: console\.error: planted reload$/,
    raises: /planted reload/
  },
  {
    // Only Penpa+'s replay redo logs it, which the fuzz's redo-all makes and no step does.
    file: 'class_p_history.js',
    invariant: 'no page error in undo-all then redo-all',
    from: /(\n {2}redo \(replay = false\) \{\n)/,
    to: '$1        if (replay) console.error("planted redo");\n',
    failure: /^step \d+ \(.*\), in undo-all then redo-all,: page error: console\.error: planted redo$/,
    raises: /planted redo/
  },
  {
    file: 'class_p_links.js',
    invariant: 'no page error in making the Clone link',
    from: /(\n {2}maketext_duplicate \(\) \{\n)/,
    to: '$1        console.error("planted clone");\n',
    failure: /^step \d+ \(.*\), in making the Clone link,: page error: console\.error: planted clone$/,
    raises: /planted clone/
  },
  {
    file: 'class_p_draw.js',
    invariant: 'one draw() per redraw()',
    from: /(\n +const verdict = this\.check_solution\(\)\n)/,
    to: '$1                    if (check_sol && this.pu_a.command_undo.__a.length) this.redraw(false, false);\n',
    failure: /^step \d+ \(.*\) ran a redraw\(\) with 2 draw\(\) calls$/
  },
  {
    file: 'class_p_history.js',
    invariant: 'undo-all then redo-all',
    from: /(\n {2}redo \(replay = false\) \{\n)/,
    to: '$1        if (this.mode.qa === "pu_a" && this.pu_a.command_redo.__a.length > 1 && !this.planted) { this.planted = true; this.pu_a.command_redo.__a.shift(); this.pu_a_col.command_redo.__a.shift(); }\n',
    failure: /^step \d+ \(.*\): undo-all then redo-all changed the state:\n/
  },
  {
    file: 'class_p_links.js',
    invariant: 'save/load round trip',
    from: /(\n {2}maketext_duplicate \(\) \{\n)/,
    to: '$1        if (this.pu_a.command_undo.__a.length > 2) { this.pu_a.command_undo.__a.pop(); }\n',
    failure: /^step \d+ \(.*\): the save\/load round trip changed the state:\n/,
    // The engine driver always round-trips at the recording's last step, so it reports the same loss there.
    replays: ({ report }, recording) => {
      assert.match(report ?? 'no report', /: its duplicate link loads a different board\n/)
      assert.equal(report.match(/^planted: step (\d+) /)?.[1], String(recording.steps.length))
    }
  }
]

describe('the fuzz', () => {
  const sources = {}
  before(async () => {
    for (const { name, link } of PUZZLES) sources[name] = await link(browser())
  })

  for (const { name } of PUZZLES) {
    for (const seed of FUZZ_SEEDS) {
      it(`keeps every invariant on ${name} with seed ${seed}`, async () => {
        const { failure, saved, steps } = await fuzz(browser(), { name, source: sources[name] }, { seed, count: FUZZ_STEPS })
        assert.equal(failure, null, `the failing run is saved as ${saved}`)
        assert.equal(steps.length, FUZZ_STEPS)
      })
    }
  }

  describe('with a bug planted', () => {
    let saveDir
    before(async () => {
      saveDir = await mkdtemp(join(tmpdir(), 'penpa-fuzz-'))
    })
    after(async () => { if (saveDir) await rm(saveDir, { recursive: true, force: true }) })

    for (const plant of PLANTS) {
      it(`catches a broken ${plant.invariant} and saves a recording that replays to the board it failed on`, async () => {
        const source = await readFile(ENGINE[plant.file], 'utf8')
        const planted = source.replace(plant.from, plant.to)
        assert.notEqual(planted, source, `the line to plant at is in ${plant.file}`)
        const setup = (context) => context.route(jsRequest(plant.file), (route) => route.fulfill({
          contentType: 'text/javascript', body: planted
        }))
        const { failure, saved } = await fuzz(browser(), { name: PLANT_PUZZLE, source: sources[PLANT_PUZZLE] }, {
          seed: PLANT_SEED, count: PLANT_STEPS, saveDir, served: true, setup
        })
        if (plant.raises) {
          const raised = takePageErrors()
          assert.ok(raised.length && raised.every((e) => plant.raises.test(e)), `only the planted error was raised:\n${raised.join('\n')}`)
        }
        assert.match(failure ?? 'no failure', plant.failure)
        const recording = JSON.parse(await readFile(saved, 'utf8'))
        assert.deepEqual(recording.header.fuzz, { puzzle: PLANT_PUZZLE, seed: PLANT_SEED })
        assert.match(recording.header.commit, /^[0-9a-f]{7,40}$/)
        assert.equal(String(recording.steps.length), failure.match(/^step (\d+) /)[1])
        const replayed = await replay(browser(), recording, { id: 'planted', served: true, setup }).catch((e) => ({ thrown: e.message }))
        // The replay page may raise the planted error again; the fuzz's own pages' were taken above.
        if (plant.raises) takePageErrors()
        if (plant.replays) {
          plant.replays(replayed, recording)
        } else {
          assert.equal(replayed.report, null)
        }
      })
    }
  })
})
