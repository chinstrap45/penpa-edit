// How often a finger's drag with Draw is taken for the wrong kind: `node test/finger-guess-rates.mjs [drags]`. The finger's error is assumed,
// as research/finger-line-or-edge-2026-12.md says, and no drag is taken back. Not a test: it drives the engine of its own checkout, so a
// copy in another checkout's test/ gives that one's rates.
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

const DRAGS = Number(process.argv[2] ?? 20000)
const PHONE_MM = 65

// Runs in the engine: straight drags of three cells, aimed at cell centres or at grid corners, each undone. Returns how many drew each kind.
function dragMany ({ drags, cellMm, aimsAtCorner }) {
  const [SPREAD_MM, LOW_MM, CORRELATION, LENGTH, STEPS] = [1.5, 0.5, 0.4, 3, 12]
  let seed = 1358
  const random = () => { // mulberry32
    seed = (seed + 0x6D2B79F5) | 0
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  pu.redraw = () => {}
  pu.mode.qa = 'pu_a'
  pu.mode_set('combi')
  pu.subcombimode('pen', true)
  const origin = pu.point[pu.conflicts.xy_to_index(0, 0)]
  const counts = { line: 0, lineE: 0, none: 0 }
  for (let drag = 0; drag < drags; drag++) {
    const start = [4, 4].map((at) => at + (aimsAtCorner ? 0.5 : 0))
    const way = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(random() * 4)]
    const errors = [0, LOW_MM].map((low) => {
      const first = normal()
      const second = CORRELATION * first + Math.sqrt(1 - CORRELATION ** 2) * normal()
      return [first, second].map((error) => (error * SPREAD_MM + low) / cellMm)
    })
    const placeAt = (part) => ['x', 'y'].map((axis, i) => origin[axis] + pu.size * (start[i] + way[i] * LENGTH * part + errors[i][0] * (1 - part) + errors[i][1] * part))
    const send = (action, [x, y]) => pu.fingerevent(action, x, y, pu.finger_point(action, x, y, pu.nearest_on_grid(x, y, pu.type)))
    pu.start_finger()
    send('down_left', placeAt(0))
    for (let step = 1; step <= STEPS; step++) send('move', placeAt(step / STEPS))
    send('up', placeAt(1))
    const kind = ['line', 'lineE'].find((feature) => Object.keys(pu.pu_a[feature]).length)
    counts[kind ?? 'none']++
    while (pu.pu_a.command_undo.size()) pu.undo()
    for (const stack of ['command_redo', 'command_replay']) for (const layer of ['pu_a', 'pu_a_col']) pu[layer][stack].__a.length = 0
  }
  return counts
}

const percent = (count) => `${(100 * count / DRAGS).toFixed(1)}%`
console.log(`${DRAGS} drags of each kind\n\n| Grid | Line drawn as edge | Edge drawn as line | Drew nothing |\n|---|---|---|---|`)
for (const wide of [6, 9, 10]) {
  const [lines, edges] = [false, true].map((aimsAtCorner) => inEngine(loadEngine(), dragMany, { drags: DRAGS, cellMm: PHONE_MM / wide, aimsAtCorner }))
  console.log(`| ${wide} wide | ${percent(lines.lineE)} | ${percent(edges.line)} | ${percent((lines.none + edges.none) / 2)} |`)
}
