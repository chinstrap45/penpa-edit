// The UI driver compared with the engine driver on Penpa+'s page and on the fork's page for the recording (`edit.html` for a setter's, else `solve.html`), split into parts run side by side. A PR replays the
// hand-made recordings and a sample (the Safety net map's standing ruling, #6); REPLAY_UI_CORPUS=all (the nightly) replays every one. Not a check itself, so
// `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { shareOf, useBrowser } from './page.mjs'
import { isSetterRecording, listRecordings, readRecording } from './recordings.mjs'
import { compareDrivers } from './replay.mjs'
import { TIER_C_FOLDER } from './tier-c.mjs'
import { corpusTestTitle } from './ui-corpus-title.mjs'

export const UI_REPLAY_PARTS = 4

const TARGETS = [
  { name: "Penpa+'s page", takes: () => true, options: {} },
  { name: 'solve.html', takes: (recording) => !isSetterRecording(recording), options: { solve: true } },
  { name: 'edit.html', takes: isSetterRecording, options: { edit: true } }
]

// Tier C's full solves replayed on every PR: those whose replay takes seconds. The 9x9 sudoku and the killer take tens
// of seconds each.
const TIER_C_SAMPLE = ['or-shading', 'slitherlink', 'sudoku-6x6', 'starbattle'].map((name) => `${TIER_C_FOLDER}/${name}`)

// The generated recordings (a header `tier`) replayed on every PR: one for each input the UI driver makes differently
// from a plain press, so a change that breaks one fails the PR rather than the night.
//   genre/compass: a drag along points halfway between two others on Penpa+'s page, aimed from its whole-pixel origin;
//   genre/shimaguni: Surface's two-digit colour, a `1` and then a digit within main.js's 300 ms window;
//   paint/multicolor-clear-keys: Multicolor's colour digits, remapped;
//   genre-tool/combi-linedir: a press outside the frame, which makes no engine call, then a drag onto the board;
//   genre/alternation: a click under Shape mode's key panel, which floats over the board until moved aside;
//   genre/masyu: a drag through points halfway between two others on solve.html, whose scaled cells leave no whole pixel
//   on the recorded point;
//   genre/yin-yang: a drag whose point on the board's edge scales to a pixel just outside the canvas on solve.html;
//   grid/uniform-special: a point exactly midway between two, whose whole pixel the lower index wins, so only a pixel
//   a step further out reaches the recorded one;
//   setter/square, setter/penrose-p3: the layer switch and the setter-only tools, on a square grid and a tiling.
const GENERATED_SAMPLE = ['genre/compass', 'genre/shimaguni', 'paint/multicolor-clear-keys', 'genre-tool/combi-linedir',
  'genre/alternation', 'genre/masyu', 'genre/yin-yang', 'grid/uniform-special', 'setter/square', 'setter/penrose-p3']

async function uiReplayIds (ids, all = process.env.REPLAY_UI_CORPUS === 'all') {
  if (all) return ids
  const chosen = []
  for (const id of ids) {
    if (!(await readRecording(id)).header.tier || TIER_C_SAMPLE.includes(id) || GENERATED_SAMPLE.includes(id)) chosen.push(id)
  }
  return chosen
}

export const UI_REPLAY_CALL = 'await uiReplayPart(import.meta.url)'

export async function uiReplayPartIds (part, all) {
  return shareOf(await uiReplayIds(await listRecordings(), all), part, UI_REPLAY_PARTS)
}

export async function uiReplayPart (fileUrl) {
  const part = Number(/ui-replay-(\d+)\.live\.mjs$/.exec(fileUrl)[1])
  const browser = useBrowser()
  const recordings = await Promise.all((await uiReplayPartIds(part)).map(async (id) => ({ id, recording: await readRecording(id) })))
  for (const { name, takes, options } of TARGETS) {
    describe(`the UI driver on ${name}, recordings part ${part + 1} of ${UI_REPLAY_PARTS}`, () => {
      for (const { id, recording } of recordings.filter((r) => takes(r.recording))) {
        it(corpusTestTitle(id), async () => {
          assert.equal(await compareDrivers(browser(), recording, { id, ...options }), null)
        })
      }
    })
  }
}
