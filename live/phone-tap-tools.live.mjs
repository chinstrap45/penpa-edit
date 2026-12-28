// The Tap rule with every tool of the phone page. Live, since the tools and their marks are the engine bridge's to list, which needs a
// page. A sweep, so nightly: a PR runs a case of each kind in test/engine-finger.test.mjs, and a real tap in live/phone-touch.live.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PLACES, SAMPLES, tapLanding } from '../test/tap-rule.mjs'
import { useBrowser } from './page.mjs'
import { boardLink, openPhone } from './phone-page.mjs'

/* global engine, pu */

const browser = useBrowser()

// Taps every place of `samples`, in cells from a cell's centre, with every tool, each mark it lets a finger choose, and Draw on edges off
// and on, and takes each back. Returns `[tool, mark, isOnEdges, landings]`, a landing as `x,y` in cells from that centre: on the board,
// or else the cursor; null where the tap did neither.
function tapWithEveryToolInPage (samples) {
  const { rows, columns } = engine.getGridAxes()
  const MIDDLE = 4
  const size = engine.getState().cellSize
  const tap = (row, column, [dx, dy]) => engine.tapBoard({ x: columns[column] + dx * size, y: rows[row] + dy * size })
  const { left, top } = engine.getCanvasBox()
  const fromCentre = ({ x, y }) => [left + x - columns[MIDDLE], top + y - rows[MIDDLE]].map((px) => Math.round(px / size * 100) / 100 + 0)
  const marks = () => ['symbol', 'surface', 'line', 'lineE', 'number'].flatMap((feature) => Object.keys(pu.pu_a[feature]).map(Number))
  const takeBack = () => {
    while (engine.undo()) {
      // each undo shortens the history, so the loop ends
    }
    pu.pu_a.polygon = []
    pu.drawing = false
  }
  const landingOf = (tool, at) => {
    tap(0, 0, [0, 0])
    takeBack()
    const isPart = tool.mode === 'number' && ['3', '9'].includes(tool.submode)
    const cursor = () => isPart ? pu.cursolS : pu.cursol
    const before = cursor()
    tap(MIDDLE, MIDDLE, at)
    const num = marks()[0] ?? pu.pu_a.polygon[0]?.[0] ?? (cursor() === before ? null : cursor())
    takeBack()
    return num === null ? null : fromCentre(pu.point[num]).join()
  }
  pu.redraw = () => {} // thousands of taps, and nothing looks at the board
  try {
    return [false, true].flatMap((isOnEdges) => {
      engine.setSetting('draw_edges', isOnEdges)
      return engine.listTools().flatMap((tool) => {
        engine.setTool({ mode: tool.mode, submode: tool.submode })
        const names = engine.listMarks(tool).map(({ mark }) => mark)
        return (names.length ? names : [null]).map((mark) => {
          if (mark) engine.pickMark(mark)
          return [`${tool.mode}/${tool.submode ?? ''}`, mark, isOnEdges, samples.map((at) => landingOf(tool, at))]
        })
      })
    })
  } finally {
    delete pu.redraw
  }
}

// Tools that a tap draws nothing with, on any place, and why.
const DRAWN_BY_A_DRAG = 'its mark runs from one place to another'
const TAPS_THAT_MARK_NOTHING = {
  ...Object.fromEntries(['line/1', 'line/2', 'line/3', 'line/5', 'lineE/1', 'lineE/2', 'lineE/3', 'lineE/5', 'lineE/6', 'wall/', 'cage/2',
    'combi/edgesub', 'combi/arrowS'].map((tool) => [tool, DRAWN_BY_A_DRAG])),
  ...Object.fromEntries(['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe'].map((submode) => [`special/${submode}`,
    `${DRAWN_BY_A_DRAG}; a tap only clears one that starts there (test/engine-finger.test.mjs)`])),
  ...Object.fromEntries(['1', '2', '3'].map((submode) => [`move/${submode}`, 'it only drags what is there']))
}

const COMBO_PLACES = { linedir: PLACES.edge, tents: PLACES.cellOrEdge, akari: PLACES.cellOrEdge, yajilin: PLACES.cellOrEdge, edgexoi: PLACES.cellOrEdge, star: PLACES.every, mines: PLACES.every, doublemines: PLACES.every }
// What a tap with the tool can mark on a square grid.
function placesOf (tool, mark, isOnEdges) {
  const [mode, submode] = tool.split('/')
  if (mark === 'combo') return COMBO_PLACES[submode] ?? PLACES.cell
  if (['edge-cross', 'arrowhead'].includes(mark) || ['line/4', 'lineE/4', 'combi/linex', 'combi/edgex'].includes(tool)) return PLACES.edge
  if (mark === 'dot' && COMBO_PLACES[submode] === PLACES.every) return PLACES.cornerOrEdge
  if (tool === 'special/polygon') return PLACES.corner
  if (isOnEdges && mode === 'sudoku') return PLACES.cellOrEdge
  return isOnEdges && ['number', 'symbol'].includes(mode) && !['2', '3', '9'].includes(submode) ? PLACES.every : PLACES.cell
}

// The quarter of a cell, or the side of it, that a digit goes in.
const PART_LANDINGS = {
  'number/3': ([x, y]) => [Math.sign(x) * 0.25, Math.sign(y) * 0.25].join(),
  'number/9': ([x, y]) => (Math.abs(x) > Math.abs(y) ? [Math.sign(x) * 0.3, 0] : [0, Math.sign(y) * 0.3]).join()
}

describe('a tap on the phone page', () => {
  it('lands by one rule with every tool, each of its marks, and Draw on edges off and on', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 9 }))
    const taps = await page.evaluate(tapWithEveryToolInPage, SAMPLES)
    const names = new Set(taps.map(([tool]) => tool))
    assert.ok(names.size > 100, `${names.size} tools`)
    assert.deepEqual(Object.keys(TAPS_THAT_MARK_NOTHING).filter((tool) => !names.has(tool)), [], 'every tool left out is one the page has')
    const wrong = taps.flatMap(([tool, mark, isOnEdges, landings]) => {
      const places = placesOf(tool, mark, isOnEdges)
      const landing = TAPS_THAT_MARK_NOTHING[tool] ? () => null : PART_LANDINGS[tool] ?? ((at) => tapLanding(at, places))
      const missed = SAMPLES.filter((at, i) => landings[i] !== landing(at)).length
      return missed ? [`${tool} ${mark} ${isOnEdges ? 'on edges' : ''}: ${missed} of ${SAMPLES.length}, ${landings.slice(0, 8).join(' ')}`] : []
    })
    assert.deepEqual(wrong, [])
  })
})
