// The Tap rule and the Drag rule with every tool of the phone page. Live, since the tools and their marks are the engine bridge's to list, which needs a
// page. A sweep: a case of each kind is in test/engine-finger.test.mjs, and a real tap and drag in live/phone-touch.live.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LINE_TOOLS, PLACES, SAMPLES, dragPlaces, dragSamples, isClearedByASecondDrag, lineDrawn, tapLanding } from '../test/tap-rule.mjs'
import { useBrowser } from './page.mjs'
import { boardLink, openPhone } from './phone-page.mjs'

/* global engine, pu, Puzzle */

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

const PENS = ['pen', 'pendash', 'penarrow']
const COMBO_PLACES = { pen: PLACES.every, pendash: PLACES.every, penarrow: PLACES.every, linedir: PLACES.edge, tents: PLACES.cellOrEdge, akari: PLACES.cellOrEdge, yajilin: PLACES.cellOrEdge, edgexoi: PLACES.cellOrEdge, star: PLACES.every, mines: PLACES.every, doublemines: PLACES.every }
// What a tap with the tool can mark on a square grid.
function placesOf (tool, mark, isOnEdges) {
  const [mode, submode] = tool.split('/')
  if (mark === 'combo') return COMBO_PLACES[submode] ?? PLACES.cell
  if (['edge-cross', 'arrowhead'].includes(mark) || ['line/4', 'lineE/4', 'combi/linex', 'combi/edgex'].includes(tool)) return PLACES.edge
  if (PENS.includes(submode)) return mark === 'dot' ? PLACES.cell : PLACES.every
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

// Runs `paths`, by tool, each a list of places in cells from a cell's centre, twice over with each mark the tool lets a finger choose.
// Returns `[tool, mark, drags]`, a drag as the board after it and after the second, and `others`, the tools with no paths that drew a line
// from the middle of a cell.
function dragWithEveryToolInPage (paths) {
  const { rows, columns } = engine.getGridAxes()
  const MIDDLE = 4
  const size = engine.getState().cellSize
  const { left, top } = engine.getCanvasBox()
  const nameOf = (num) => [left + pu.point[num].x - columns[MIDDLE], top + pu.point[num].y - rows[MIDDLE]].map((px) => Math.round(px / size * 4) / 4 + 0).join()
  const PATHS = ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe']
  const board = () => [
    ...['line', 'lineE', 'wall', 'symbol', 'surface'].flatMap((feature) => Object.keys(pu.pu_a[feature]).map((key) => `${feature} ${key.split(',').map(nameOf).sort().join(' ')}`)),
    ...PATHS.flatMap((feature) => pu.pu_a[feature].filter((path) => path.length).map((path) => `${feature} ${path.map(nameOf).join(' ')}`))
  ].sort()
  const drag = (places) => {
    const [start, ...rest] = places.map(([x, y]) => ({ x: columns[MIDDLE] + x * size, y: rows[MIDDLE] + y * size }))
    engine.pressBoard(start)
    engine.dragBoard(rest)
    engine.releaseBoard(rest.at(-1))
    return board()
  }
  const takeBack = () => {
    while (engine.undo()) {
      // each undo shortens the history, so the loop ends
    }
    pu.pu_a.polygon = []
    pu.drawing = false
  }
  Puzzle.prototype.redraw = () => {} // tens of thousands of moves, and nothing looks at the board
  const others = []
  const drags = engine.listTools().filter(({ mode }) => mode !== 'move').flatMap((tool) => {
    engine.setTool({ mode: tool.mode, submode: tool.submode })
    const name = `${tool.mode}/${tool.submode ?? ''}`
    if (!paths[name]) {
      const drawn = drag([[0.1, 0.05], [1.1, 0.05]])
      if (drawn.some((mark) => /^(line|lineE|wall) \S+ /.test(mark))) others.push(name)
      takeBack()
      return []
    }
    const names = engine.listMarks(tool).map(({ mark }) => mark)
    return (names.length ? names : [null]).map((mark) => {
      if (mark) engine.pickMark(mark)
      return [name, mark, paths[name].map((places) => {
        pu.finger_lean = null
        const both = [drag(places), drag(places)]
        takeBack()
        return both
      })]
    })
  })
  return { drags, others }
}

describe('a drag on the phone page', () => {
  it('draws the line by one rule with every tool that draws one from cell to cell or corner to corner, and each of its marks', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 9 }))
    const RIGHT = [1, 0]
    const tools = [...LINE_TOOLS.cell, ...LINE_TOOLS.corner]
    const paths = Object.fromEntries(tools.map((tool) => [tool, dragSamples(tool, RIGHT).map((from) => dragPlaces(tool, from, RIGHT))]))
    const { drags, others } = await page.evaluate(dragWithEveryToolInPage, paths)
    assert.deepEqual([...new Set(drags.map(([tool]) => tool))].sort(), tools.sort(), 'the tools dragged with')
    assert.deepEqual(others, ['wall/', 'combi/edgesub'], 'the tools whose line starts at the nearest place they have')
    const wrong = drags.flatMap(([tool, mark, both]) => {
      const samples = dragSamples(tool, RIGHT)
      const missed = samples.filter((from, i) => both[i][0].join() !== lineDrawn(tool, from, RIGHT).join() || (isClearedByASecondDrag(tool) && both[i][1].length)).length
      return missed ? [`${tool} ${mark}: ${missed} of ${samples.length}, ${both.slice(0, 3).map(([drawn]) => drawn.join(' + ')).join(' | ')}`] : []
    })
    assert.deepEqual(wrong, [])
  })
})
