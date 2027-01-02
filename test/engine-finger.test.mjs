// A finger's press on the engine (spec #1131): it has the chosen colour alone, places the chosen mark of a tool that has more than one or goes
// through them with Combo, and can be taken back whole.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'
import { CELL_OR_CORNER_TOOLS, LINE_TOOLS, PLACES, SAMPLES, dragPlaces, dragSamples, isClearedByASecondDrag, lineDrawn, tapLanding } from './tap-rule.mjs'

/* global UserSettings, make_class, newgrid_form, penpa_modes, pu:writable */

// Runs in the engine: `fingers`, each a list of grid cells [x, y] one finger passes through, with `tool`. One marked `takenBack` is taken
// back in place of its release. Returns the whole state after each. `device` is what the page took itself to be on.
function useFingers ({ tool: [mode, submode, style], fingers, device }) {
  pu.mode.qa = 'pu_a'
  pu.mode_set(mode)
  pu.mode.pu_a[mode] = [submode, style]
  pu.type = pu.type_set()
  pu.ondown_key = device
  const state = () => {
    const kept = ['pu_a', 'pu_a_col', 'selection', 'cursol', 'last_press', 'drawing']
    return JSON.stringify(Object.fromEntries(kept.map((name) => [name, pu[name]])))
  }
  return fingers.map(({ cells, takenBack, undo }) => {
    if (undo) {
      pu.undo()
      return state()
    }
    const at = cells.map(([x, y]) => pu.conflicts.xy_to_index(x, y))
    const send = (action, num) => pu.fingerevent(action, pu.point[num].x, pu.point[num].y, num)
    pu.start_finger()
    send('down_left', at[0])
    for (const num of at.slice(1)) send('move', num)
    if (takenBack) pu.take_back_finger()
    else send('up', at.at(-1))
    return state()
  })
}

const run = (tool, fingers, device = 'mousedown') => inEngine(loadEngine(), useFingers, { tool, fingers, device }).map((state) => JSON.parse(state))
const tap = { cells: [[2, 2]] }

describe('a finger\'s press', () => {
  for (const device of ['mousedown', 'touchstart']) {
    it(`shades with the chosen colour and clears it on the next tap, on a page that took itself for ${device}`, () => {
      const [first, second, third] = run(['surface', '', 1], [tap, tap, tap], device).map(({ pu_a: answer }) => Object.values(answer.surface))
      assert.deepEqual([first, second, third], [[1], [], [1]])
    })
  }
})

// Runs in the engine: `steps` with Composite's `submode`. A step is a mark to `choose`, `undo`, another tool to `visit`, a `given` symbol, or
// the places one finger passes through, [x, y] in cells from the centre of the top left one, `takenBack` in place of its release. One
// place is a tap.
// Returns after each what the board holds, as { feature: { place: value } } with a place in the same cells, and the undo entries.
function useMarks ({ submode, style, steps }) {
  const setTool = (to) => {
    pu.mode_set('combi')
    pu.mode.pu_a.combi = [to, style]
    pu.type = pu.type_set()
  }
  pu.mode.qa = 'pu_a'
  setTool(submode)
  const origin = pu.point[pu.conflicts.xy_to_index(0, 0)]
  const nameOf = (num) => [pu.point[num].x - origin.x, pu.point[num].y - origin.y].map((px) => Math.round(px / pu.size * 2) / 2).join()
  const pixels = ([across, down]) => [origin.x + across * pu.size, origin.y + down * pu.size]
  const send = (action, place) => {
    const [x, y] = pixels(place)
    const far = (num) => (pu.point[num].x - x) ** 2 + (pu.point[num].y - y) ** 2
    const nearest = Object.keys(pu.point).filter((num) => pu.type.includes(pu.point[num].type)).reduce((a, b) => far(b) < far(a) ? b : a)
    pu.fingerevent(action, x, y, pu.finger_point(action, x, y, Number(nearest)))
  }
  return steps.map(({ choose, undo, visit, given, places, takenBack }) => {
    if (choose) pu.choose_finger_mark(submode, choose)
    else if (undo) pu.undo()
    else if (visit) {
      setTool(visit)
      setTool(submode)
    } else if (given) pu.pu_q.symbol[pu.conflicts.xy_to_index(...given.at)] = given.symbol
    else if (places.length === 1 && !takenBack) {
      const [x, y] = pixels(places[0])
      pu.finger_tap(x, y, pu.tap_point(x, y))
    } else {
      pu.start_finger()
      send('down_left', places[0])
      places.slice(1).forEach((place) => send('move', place))
      if (takenBack) pu.take_back_finger()
      else send('up', places.at(-1))
    }
    const held = ['symbol', 'surface', 'line', 'lineE'].map((feature) => [feature, Object.fromEntries(Object.entries(pu.pu_a[feature])
      .map(([key, value]) => [key.split(',').map(nameOf).join(' '), value]))])
    return { board: Object.fromEntries(held.filter(([, marks]) => Object.keys(marks).length)), undoEntries: pu.pu_a.command_undo.__a.length }
  })
}

// Runs in the engine: on a board of each grid type, taps each mark of each tool twice near the middle cell. Returns the taps that did not
// place one mark and then clear it, and the arrowheads that point away from the cell.
function tapOnEveryGrid () {
  const wrong = []
  for (const gridtype of Object.keys(penpa_modes)) {
    UserSettings.gridtype = gridtype
    pu = make_class(gridtype, { ...newgrid_form(), size1: 6, size2: 6, rotational: 5 })
    pu.reset_frame()
    pu.pu_q.symbol = {} // Kakuro's black cells are given ones
    pu.mode.qa = 'pu_a'
    pu.mode_set('combi')
    const cell = pu.centerlist[Math.floor(pu.centerlist.length / 2)]
    const [edge] = pu.point[cell].neighbor
    const [x, y] = ['x', 'y'].map((axis) => pu.point[cell][axis] * 0.3 + pu.point[edge][axis] * 0.7)
    const count = () => ['symbol', 'surface', 'line', 'lineE'].flatMap((feature) => Object.keys(pu.pu_a[feature])).length
    for (const submode of penpa_modes[gridtype].combisub) {
      pu.mode.pu_a.combi = [submode, 3]
      pu.type = pu.type_set()
      for (const { mark } of pu.finger_marks(submode)) {
        pu.choose_finger_mark(submode, mark)
        const counts = [1, 2].map(() => {
          pu.finger_tap(x, y, pu.tap_point(x, y))
          const [version, name] = pu.pu_a.symbol[edge] ?? []
          if (name === 'inequality' && !pu.grid_is_square() && pu.re_combi_linedir_arrow_toward(edge, cell)[0] !== version) wrong.push(`${gridtype} ${submode} ${mark} points away`)
          return count()
        })
        if (counts.join() !== '1,0') wrong.push(`${gridtype} ${submode} ${mark}: ${counts}`)
      }
    }
  }
  return wrong
}
const marksAfter = (submode, steps, style = 3) => inEngine(loadEngine(), useMarks, { submode, style, steps }).map(({ board }) => board)
const at = (...places) => ({ places })
const choose = (mark) => ({ choose: mark })
const CELL = '2,2'

// Penpa+'s own values for the marks, as [mark, feature, value], in the ticket's order.
const EDGE_CROSS = ['edge-cross', 'line', 98]
const GREEN_DOT = ['dot', 'symbol', [12, 'circle_SS', 2]]
const CROSS = ['cross', 'symbol', [0, 'star', 2]]
const MARKS = {
  star: [['star', 'symbol', [2, 'star', 2]], CROSS, GREEN_DOT],
  blwh: [['white-circle', 'symbol', [1, 'circle_M', 2]], ['black-circle', 'symbol', [2, 'circle_M', 2]]],
  tents: [['tent', 'symbol', [2, 'tents', 2]], ['dot', 'symbol', [8, 'ox_B', 2]], EDGE_CROSS],
  mines: [['mine', 'symbol', [4, 'sun_moon', 2]], CROSS, GREEN_DOT],
  doublemines: [['mine', 'symbol', [4, 'sun_moon', 2]], ['two-mines', 'symbol', [5, 'sun_moon', 2]], CROSS, GREEN_DOT],
  akari: [['bulb', 'symbol', [3, 'sun_moon', 2]], ['dot', 'symbol', [8, 'ox_B', 1]], EDGE_CROSS],
  battleship: [['ship-middle', 'symbol', [2, 'battleship_B', 2]], ['ship-circle', 'symbol', [1, 'battleship_B', 2]],
    ['dot', 'symbol', [8, 'battleship_B', 2]], ['water', 'symbol', [7, 'battleship_B', 2]]],
  magnets: [['plus', 'symbol', [2, 'math_G', 2]], ['minus', 'symbol', [3, 'math_G', 2]], ['shade', 'surface', 1]],
  blpo: [['shade', 'surface', 1], ['dot', 'symbol', [8, 'ox_B', 2]]],
  yajilin: [['shade', 'surface', 1], ['dot', 'symbol', [8, 'ox_B', 1]], EDGE_CROSS],
  lineox: [['circle', 'symbol', [1, 'ox_E', 2]], ['cross', 'symbol', [4, 'ox_E', 2]]],
  rassisillai: [['circle', 'symbol', [1, 'ox_G', 1]], ['shade', 'surface', 7]],
  linedir: [EDGE_CROSS, ['arrowhead', 'symbol', [7, 'inequality', 2]]],
  edgexoi: [['yellow', 'surface', 7], ['second-colour', 'surface', 2], ['edge-cross', 'lineE', 98]]
}
const DRAWS_LINES = { tents: 'line', akari: 'line', yajilin: 'line', lineox: 'line', rassisillai: 'line', linedir: 'line', edgexoi: 'lineE' }
// Just right of the edge between two cells, and where a mark tapped there lands.
const BY_THE_EDGE = [2.6, 2]
const EDGE = '2.5,2'
const landing = ([mark, , value]) => mark === 'edge-cross' || mark === 'arrowhead' || value === GREEN_DOT[2] ? EDGE : '3,2'

describe('a finger in a tool with more than one mark', () => {
  for (const [submode, marks] of Object.entries(MARKS)) {
    it(`${submode}: starts on the first mark, places each where it lands near an edge, and clears it on the second tap`, () => {
      const boardOf = (mark) => ({ [mark[1]]: { [landing(mark)]: mark[2] } })
      const tap = at(BY_THE_EDGE)
      assert.deepEqual(marksAfter(submode, [tap, tap]), [boardOf(marks[0]), {}])
      const steps = marks.flatMap(([name]) => [choose(name), tap, tap])
      assert.deepEqual(marksAfter(submode, steps), marks.flatMap((mark) => [{}, boardOf(mark), {}]))
    })

    it(`${submode}: replaces each mark by another at the same place, and one undo puts it back`, () => {
      for (const before of marks) {
        for (const after of marks.filter((mark) => mark !== before && landing(mark) === landing(before))) {
          const [, first, , second, undone] = marksAfter(submode, [choose(before[0]), at(BY_THE_EDGE), choose(after[0]), at(BY_THE_EDGE), { undo: true }])
          assert.deepEqual(second, { [after[1]]: { [landing(after)]: after[2] } }, `${before[0]} to ${after[0]}`)
          assert.deepEqual(undone, first, `${before[0]} back from ${after[0]}`)
        }
      }
    })

    it(`${submode}: leaves nothing of a tap that a second finger takes back`, () => {
      const [placed, takenBack] = inEngine(loadEngine(), useMarks, { submode, style: 3, steps: [at(BY_THE_EDGE), { ...at(BY_THE_EDGE), takenBack: true }] })
      assert.deepEqual(takenBack, placed)
    })
  }

  for (const [submode, feature] of Object.entries(DRAWS_LINES)) {
    it(`${submode}: draws its line in a drag with every mark, from near an edge too, and places no mark`, () => {
      const [path, segments] = feature === 'lineE'
        ? [[[0.5, 0.5], [1.5, 0.5], [2.5, 0.5]], ['0.5,0.5 1.5,0.5', '1.5,0.5 2.5,0.5']]
        : [[[1.4, 1], [2, 1], [3, 1]], ['1,1 2,1', '2,1 3,1']]
      for (const [mark] of MARKS[submode]) {
        const [, { [feature]: lines, ...others }] = marksAfter(submode, [choose(mark), at(...path)])
        assert.deepEqual([Object.keys(lines).sort(), others], [segments, {}], mark)
      }
      const [first] = MARKS[submode]
      const [, back] = marksAfter(submode, [choose(first[0]), at(path[0], path[1], path[0])])
      assert.deepEqual(back.symbol ?? back.surface, undefined, 'a line that ends in its first cell marks nothing')
    })
  }

  for (const [submode, marks] of Object.entries(MARKS).filter(([name]) => !DRAWS_LINES[name])) {
    it(`${submode}: lays a mark on every cell a drag crosses, over the tool's other marks, and clears that mark alone in one begun on it`, () => {
      for (const [mark, feature, value] of marks.filter((mark) => mark[0] !== 'ship-middle' && mark !== GREEN_DOT)) {
        const [other, otherFeature, otherValue] = marks.find(([name]) => name !== mark)
        const row = at([1, 1], [2, 1], [3, 1])
        const steps = [choose(other), at([2, 1]), choose(mark), row, { undo: true }, row, choose(other), at([2, 1]), choose(mark), row]
        const [, one, , laid, undone, , , , , cleared] = marksAfter(submode, steps)
        assert.deepEqual(laid, { [feature]: { '1,1': value, '2,1': value, '3,1': value } }, mark)
        assert.deepEqual(undone, one, `${mark}: the drag is one undo step`)
        assert.deepEqual(cleared, { [otherFeature]: { '2,1': otherValue } }, `${mark}: another mark stays`)
      }
    })
  }

  for (const [submode, marks] of Object.entries(MARKS)) {
    it(`${submode}: goes through its marks on repeated taps with Combo, and drags, as Penpa+ does on touch`, () => {
      const cycle = (place, key, values) => {
        const taps = marksAfter(submode, [choose('combo'), ...Array(values.length + 1).fill(at(place))]).slice(1)
        assert.deepEqual(taps, [...values.map(([, feature, value]) => ({ [feature]: { [key]: value } })), {}], `taps at ${key}`)
      }
      const onEdge = submode === 'linedir'
        ? [EDGE_CROSS, ['', 'symbol', [5, 'inequality', 2]], ['', 'symbol', [7, 'inequality', 2]]]
        : marks.filter((mark) => landing(mark) === EDGE)
      const onCell = marks.filter((mark) => landing(mark) !== EDGE)
      if (onCell.length) cycle([2, 2], CELL, onCell)
      if (onEdge.length) cycle([2.5, 2], EDGE, onEdge)

      const [, dragged] = marksAfter(submode, [choose('combo'), DRAWS_LINES[submode] === 'lineE' ? at([0.5, 0.5], [1.5, 0.5]) : at([1, 1], [2, 1], [3, 1])])
      const [[, feature, value]] = marks
      const first = { [feature]: { '1,1': value } }
      const DRAGS = { blwh: { [feature]: { '1,1': value, '2,1': value, '3,1': value } }, battleship: { symbol: { '1,1': [3, 'battleship_B', 2] } } }
      const LINE = { lineE: { lineE: { '0.5,0.5 1.5,0.5': 3 } }, line: { line: { '1,1 2,1': submode === 'akari' ? 12 : 3, '2,1 3,1': submode === 'akari' ? 12 : 3 } } }
      assert.deepEqual(dragged, LINE[DRAWS_LINES[submode]] ?? DRAGS[submode === 'blpo' ? 'blwh' : submode] ?? first)
    })
  }

  it('lays the dots of Stars + × on the corners and edges a drag passes over, and on none it passes by', () => {
    const [, along, , across] = marksAfter('star', [choose('dot'), at([1.5, 1.5], [2, 1.5], [2.5, 1.5]), at([1.5, 1.5], [2, 1.5], [2.5, 1.5]), at([1.5, 4], [2, 4], [2.5, 4])])
    assert.deepEqual(Object.keys(along.symbol).sort(), ['1.5,1.5', '2,1.5', '2.5,1.5'])
    assert.deepEqual(Object.keys(across.symbol).sort(), ['1.5,4', '2.5,4'])
  })

  it('makes a ship end of a drag with the ship middle chosen, on a middle too', () => {
    const drag = at([2, 2], [2.4, 2], [3, 2])
    const [end] = marksAfter('battleship', [drag])
    assert.deepEqual([Object.keys(end.symbol), end.symbol[CELL][1]], [[CELL], 'battleship_B'])
    assert.ok([3, 4, 5, 6].includes(end.symbol[CELL][0]), `an end, not version ${end.symbol[CELL][0]}`)
    assert.deepEqual(marksAfter('battleship', [at([2, 2]), drag])[1], end)
    assert.deepEqual(marksAfter('battleship', [drag, at([2, 2])])[1], { symbol: { [CELL]: [2, 'battleship_B', 2] } }, 'a tap replaces the end')
  })

  it('points an arrowhead to the side of the edge the finger is on, turns it and clears it', () => {
    const taps = (...places) => marksAfter('linedir', [choose('arrowhead'), ...places.map((place) => at(place))]).slice(1).map(({ symbol }) => symbol)
    const head = (version, edge) => ({ [edge]: [version, 'inequality', 2] })
    assert.deepEqual(taps([2.4, 2], [2.6, 2], [2.6, 2]), [head(5, EDGE), head(7, EDGE), undefined])
    assert.deepEqual(taps([2, 2.4], [2, 2.6], [2, 2.6]), [head(6, '2,2.5'), head(8, '2,2.5'), undefined])
    // On the frame, from outside it and from inside.
    assert.deepEqual(taps([-0.6, 2], [-0.4, 2]), [head(5, '-0.5,2'), head(7, '-0.5,2')])
  })

  it('places and clears every mark on every grid type, and an arrowhead between hexagons or triangles points to the finger\'s side', () => {
    const wrong = inEngine(loadEngine(), tapOnEveryGrid)
    assert.deepEqual(wrong, [])
  })

  it('leaves a given circle and a given ship piece alone, in a tap and in a drag', () => {
    for (const [submode, symbol, mark] of [['blwh', [1, 'circle_M', 2], 'black-circle'], ['battleship', [2, 'battleship_B', 2], 'water']]) {
      const [, , tapped, dragged] = marksAfter(submode, [{ given: { at: [2, 2], symbol } }, choose(mark), at([2, 2]), at([2, 2], [3, 2])])
      assert.deepEqual([tapped, Object.keys(dragged.symbol)], [{}, ['3,2']], submode)
    }
    const drag = at([2, 2], [2.4, 2], [3, 2])
    assert.deepEqual(marksAfter('battleship', [{ given: { at: [2, 2], symbol: [2, 'battleship_B', 2] } }, drag, at([2, 2])]), [{}, {}, {}], 'no ship end either')
  })

  it('puts no × of Edges + inside / outside or of Edges + × on an edge line, as Penpa+ does', () => {
    for (const [submode, mark] of [['edgexoi', 'edge-cross'], ['edgexoi', 'combo'], ['edgex', 'combo']]) {
      const [drawn, , tapped] = marksAfter(submode, [at([1.5, 1.5], [1.5, 2.5]), choose(mark), at([1.6, 2])])
      assert.deepEqual([Object.keys(drawn.lineE), tapped], [['1.5,1.5 1.5,2.5'], drawn], `${submode} ${mark}`)
    }
  })

  it('takes the dots round a cell away with a mine, in the same undo step, as Penpa+ does', () => {
    const [, dotted, , mined, undone] = marksAfter('mines', [choose('dot'), at([2.5, 2]), choose('mine'), at([2, 2]), { undo: true }])
    assert.deepEqual(mined, { symbol: { [CELL]: [4, 'sun_moon', 2] } })
    assert.deepEqual(undone, dotted)
  })

  it('marks the outer cell from just outside the frame', () => {
    assert.deepEqual(marksAfter('star', [at([-0.55, 2])]), [{ symbol: { '0,2': [2, 'star', 2] } }])
  })

  it('keeps the chosen mark through another tool', () => {
    assert.deepEqual(marksAfter('star', [choose('cross'), { visit: 'tents' }, at([2, 2])]).at(-1), { symbol: { [CELL]: CROSS[2] } })
    assert.deepEqual(marksAfter('star', [choose('combo'), { visit: 'tents' }, at([2, 2]), at([2, 2])]).at(-1), { symbol: { [CELL]: CROSS[2] } })
  })
})

// Runs in the engine: taps every place of `samples`, in cells from a cell's centre, with a tool, and undoes each. Returns where each
// landed, as `x,y` from that centre: on the board, or else the cursor.
function tapOver ({ tool: [mode, submode], samples, settings }) {
  Object.assign(UserSettings, settings)
  Object.assign(pu, settings)
  pu.mode.qa = 'pu_a'
  pu.mode_set(mode)
  pu.mode.pu_a[mode] = [submode, 3]
  pu.type = pu.type_set()
  if (pu.finger_marks(submode).length) pu.choose_finger_mark(submode, 'combo')
  const centre = pu.point[pu.conflicts.xy_to_index(4, 4)]
  const marks = () => ['symbol', 'surface', 'line', 'lineE'].flatMap((feature) => Object.keys(pu.pu_a[feature]))
  return samples.map(([dx, dy]) => {
    const [x, y] = [centre.x + dx * pu.size, centre.y + dy * pu.size]
    const tap = () => pu.finger_tap(x, y, pu.tap_point(x, y))
    tap()
    const num = marks()[0] ?? pu.cursol
    const landing = [pu.point[num].x - centre.x, pu.point[num].y - centre.y].map((px) => Math.round(px / pu.size * 2) / 2 + 0).join()
    if (['linex', 'edgex'].includes(submode)) tap()
    else pu.undo()
    return landing + (marks().length ? ' stays' : '')
  })
}

// Runs in the engine: on a board of each grid type, taps a little nearer the middle cell's centre than half way to its nearest edge and
// a little farther, with the Composite tools that mark cells and edges, and with two that mark edges alone. Returns the taps that marked
// anything but the cell and then the edge, or with those two the edge each time.
function tapHalfWay () {
  const wrong = []
  for (const gridtype of Object.keys(penpa_modes)) {
    UserSettings.gridtype = gridtype
    pu = make_class(gridtype, { ...newgrid_form(), size1: 6, size2: 6, rotational: 5 })
    pu.reset_frame()
    pu.pu_q.symbol = {}
    pu.mode.qa = 'pu_a'
    pu.mode_set('combi')
    const cell = pu.centerlist[Math.floor(pu.centerlist.length / 2)]
    const far = (num) => Math.hypot(pu.point[num].x - pu.point[cell].x, pu.point[num].y - pu.point[cell].y)
    const edge = pu.point[cell].neighbor.reduce((a, b) => far(b) < far(a) ? b : a)
    for (const submode of penpa_modes[gridtype].combisub.filter((name) => ['tents', 'akari', 'yajilin', 'edgexoi', 'linex', 'edgex'].includes(name))) {
      pu.mode.pu_a.combi = [submode, 3]
      pu.type = pu.type_set()
      pu.choose_finger_mark(submode, 'combo')
      const cellPlace = ['linex', 'edgex'].includes(submode) ? edge : cell
      for (const [part, place] of [[0.45, cellPlace], [0.55, edge]]) {
        const [x, y] = ['x', 'y'].map((axis) => pu.point[cell][axis] * (1 - part) + pu.point[edge][axis] * part)
        pu.finger_tap(x, y, pu.tap_point(x, y))
        const marked = ['symbol', 'surface', 'line', 'lineE'].flatMap((feature) => Object.keys(pu.pu_a[feature]))
        if (marked.join() !== String(place)) wrong.push(`${gridtype} ${submode} at ${part}: ${marked}, not ${place}`)
        pu.undo()
      }
    }
  }
  return wrong
}

// Runs in the engine: a bulb of a thermometer tapped at `offset` cells from its centre. Returns how many cells the thermometer has left.
function tapBulb (offset) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('special')
  pu.mode.pu_a.special = ['thermo', '']
  pu.type = pu.type_set()
  const cells = [pu.conflicts.xy_to_index(4, 4), pu.conflicts.xy_to_index(5, 4)]
  pu.pu_a.thermo = [cells]
  const [x, y] = [pu.point[cells[0]].x + offset * pu.size, pu.point[cells[0]].y + offset * pu.size]
  pu.finger_tap(x, y, pu.tap_point(x, y))
  return pu.pu_a.thermo[0].length
}

describe('a finger\'s tap', () => {
  const [HIGH, LOW, OFF] = [1, 2, 3].map((dots) => ({ starbattle_dots: dots }))
  const ON_EDGES = { draw_edges: true }
  const CASES = [
    ...['linex', 'edgex', 'linedir'].map((submode) => [['combi', submode], PLACES.edge]),
    ...['tents', 'akari', 'yajilin', 'edgexoi'].map((submode) => [['combi', submode], PLACES.cellOrEdge]),
    [['combi', 'star'], PLACES.every, HIGH], [['combi', 'star'], PLACES.every, LOW], [['combi', 'star'], PLACES.cell, OFF],
    [['combi', 'mines'], PLACES.every], [['combi', 'doublemines'], PLACES.every],
    [['sudoku', '1'], PLACES.cell], [['sudoku', '1'], PLACES.cellOrEdge, ON_EDGES], [['number', '1'], PLACES.every, ON_EDGES], [['symbol', 'circle_L'], PLACES.every, ON_EDGES]
  ]
  for (const [tool, places, settings = {}] of CASES) {
    it(`${tool.join(' ')} ${JSON.stringify(settings)}: marks ${places.join(', ')}, each where the finger is on it, wherever in the cell`, () => {
      const landed = inEngine(loadEngine(), tapOver, { tool, samples: SAMPLES, settings })
      assert.deepEqual(landed, SAMPLES.map((at) => tapLanding(at, places)))
    })
  }

  it('marks the cell nearer its centre than half way to the edge on every grid type, and the edge there with a tool that marks no cell', () => {
    assert.deepEqual(inEngine(loadEngine(), tapHalfWay), [])
  })

  it('marks a cell just outside the frame with Combo, and an edge between two such cells', () => {
    assert.deepEqual(marksAfter('blwh', [choose('combo'), at([-1, 2])])[1], { symbol: { '-1,2': [1, 'circle_M', 2] } })
    assert.deepEqual(marksAfter('edgex', [at([-1, 2.5])]), [{ lineE: { '-1,2.5': 98 } }])
  })

  it('clears a thermometer from anywhere in its bulb\'s cell', () => {
    assert.deepEqual([0, 0.4].map((offset) => inEngine(loadEngine(), tapBulb, offset)), [0, 0])
  })

  it('has no part in the drag after it', () => {
    const row = at([1.15, 1], [2, 1], [3, 1])
    const [tapped, dragged] = marksAfter('linex', [at([5, 5.2]), row])
    assert.deepEqual(dragged, { line: { ...tapped.line, '1,1 2,1': 3, '2,1 3,1': 3 } })
  })
})

// Runs in the engine: each of `paths`, places in cells from a cell's centre, dragged twice with a tool. Returns what each drew and what the
// second drag left, as `feature` and the points in cells from that centre.
function dragAlongPaths ({ tool, mark, paths }) {
  pu.redraw = () => {} // thousands of moves, and nothing looks at the board
  const [mode, submode] = tool.split('/')
  pu.mode.qa = 'pu_a'
  pu.mode_set(mode)
  pu.mode.pu_a[mode] = [submode, 3]
  pu.type = pu.type_set()
  if (mark) pu.choose_finger_mark(submode, mark)
  const centre = pu.point[pu.conflicts.xy_to_index(4, 4)]
  const nameOf = (num) => [pu.point[num].x - centre.x, pu.point[num].y - centre.y].map((px) => Math.round(px / pu.size * 2) / 2 + 0).join()
  const board = () => {
    const lines = ['line', 'lineE', 'symbol', 'surface'].flatMap((feature) => Object.keys(pu.pu_a[feature]).map((key) => `${feature} ${key.split(',').map(nameOf).sort().join(' ')}`))
    const drawn = ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe'].flatMap((feature) => pu.pu_a[feature].filter((path) => path.length).map((path) => `${feature} ${path.map(nameOf).join(' ')}`))
    return [...lines, ...drawn].sort()
  }
  const drag = (places) => {
    const send = (action, place) => {
      const [x, y] = [centre.x + place[0] * pu.size, centre.y + place[1] * pu.size]
      pu.fingerevent(action, x, y, pu.finger_point(action, x, y, pu.nearest_on_grid(x, y, pu.type, true)))
    }
    pu.start_finger()
    send('down_left', places[0])
    places.slice(1).forEach((place) => send('move', place))
    send('up', places.at(-1))
  }
  return paths.map((places) => {
    pu.finger_lean = null
    drag(places)
    const drawn = board()
    drag(places)
    const left = board()
    while (pu.pu_a.command_undo.size()) pu.undo()
    return { drawn, left }
  })
}

// Runs in the engine: on a board of each grid type, drags with each tool of `lineTools` it has, with Combo, from beside every edge of
// the middle cell to its centre and on to a cell beside it, or from beside every corner to the one next to it. Returns the drags
// that drew anything but that one segment.
function dragOnEveryGrid ({ lineTools }) {
  const wrong = []
  for (const gridtype of Object.keys(penpa_modes)) {
    UserSettings.gridtype = gridtype
    pu = make_class(gridtype, { ...newgrid_form(), size1: 6, size2: 6, rotational: 5 })
    pu.reset_frame()
    pu.pu_q.symbol = {}
    pu.redraw = () => {}
    pu.mode.qa = 'pu_a'
    const cell = pu.centerlist[Math.floor(pu.centerlist.length / 2)]
    const beside = pu.point[cell].adjacent.find((num) => pu.centerlist.includes(num))
    const corners = pu.point[cell].surround
    const between = (a, b, part) => ['x', 'y'].map((axis) => pu.point[a][axis] * (1 - part) + pu.point[b][axis] * part)
    const { combisub, sub } = penpa_modes[gridtype]
    const has = ([mode, submode]) => mode === 'combi' ? combisub.includes(submode) : sub.includes(mode + submode)
    for (const [through, mode, submode] of Object.entries(lineTools).flatMap(([through, tools]) => tools.map((tool) => [through, ...tool.split('/')])).filter(([, ...tool]) => has(tool))) {
      pu.mode_set(mode)
      pu.mode.pu_a[mode] = [submode, 3]
      pu.type = pu.type_set()
      pu.choose_finger_mark(submode, 'combo')
      const paths = through === 'cell'
        ? pu.point[cell].neighbor.map((edge) => [[cell, beside], [between(cell, edge, 0.6), between(cell, cell, 0), between(cell, beside, 0.6), between(cell, beside, 1.1)]])
        : corners.map((corner) => {
          const next = corners.find((num) => pu.point[corner].adjacent.includes(num))
          return [[corner, next], [between(corner, cell, 0.4), between(corner, next, 0.6), between(corner, next, 1)]]
        })
      for (const [ends, places] of paths) {
        const send = (action, [x, y]) => pu.fingerevent(action, x, y, pu.finger_point(action, x, y, pu.nearest_on_grid(x, y, pu.type, true)))
        pu.start_finger()
        send('down_left', places[0])
        places.forEach((place) => send('move', place))
        send('up', places.at(-1))
        const drawn = mode === 'special' ? pu.pu_a[submode].map((path) => path.join()) : ['symbol', 'surface', 'line', 'lineE'].flatMap((feature) => Object.keys(pu.pu_a[feature]))
        const isHalved = (mode === 'line' && submode === '5') || (mode === 'lineE' && submode === '6')
        const [a, b] = ends
        const middle = isHalved && pu.point[a][through === 'cell' ? 'neighbor' : 'edge_to_vertex'].find((edge) => pu.point[edge][through === 'cell' ? 'neighbor' : 'edge_to_vertex'].includes(b))
        const wanted = mode === 'special' ? [ends.join()] : isHalved ? [pu.line_key(a, middle), pu.line_key(b, middle)] : [pu.line_key(a, b)]
        if (submode === 'penarrow') wanted.push(String(pu.re_combi_linedir_edge_between(a, b))) // its arrowhead
        if (drawn.sort().join(' ') !== wanted.sort().join(' ')) wrong.push(`${gridtype} ${mode} ${submode}: ${drawn.join(' ')}, not ${wanted.join(' ')}`)
        while (pu.pu_a.command_undo.size()) pu.undo()
      }
    }
  }
  return wrong
}

// Runs in the engine: a path from cell 5,4 to 6,4, and then a drag on a slant from the cell at its left into the first one's corner.
// Returns the paths left, as cells.
function dragBesideAPath (submode) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('special')
  pu.mode.pu_a.special = [submode, 3]
  pu.type = pu.type_set()
  const cell = (x) => pu.conflicts.xy_to_index(x, 4)
  const names = new Map([4, 5, 6].map((x) => [cell(x), `${x},4`]))
  pu.pu_a[submode] = [[cell(5), cell(6)]]
  const { x, y } = pu.point[cell(4)]
  const send = (action, [across, down]) => {
    const place = [x + across * pu.size, y + down * pu.size]
    pu.fingerevent(action, ...place, pu.finger_point(action, ...place, pu.nearest_on_grid(...place, pu.type)))
  }
  pu.start_finger()
  send('down_left', [0.35, 0.2])
  send('move', [0.6, 0.4])
  send('up', [0.6, 0.4])
  return [pu.pu_a[submode].map((path) => path.map((num) => names.get(num)))]
}

// Runs in the engine: Undo pressed under a finger that has drawn nothing with Line + edge ×, which is then cut off. Returns the × left
// and whether there is a mark to redo.
function undoUnderADragCutOff () {
  pu.mode.qa = 'pu_a'
  pu.mode_set('combi')
  pu.mode.pu_a.combi = ['linex', 3]
  pu.type = pu.type_set()
  const { x, y } = pu.point[pu.conflicts.xy_to_index(4, 4)]
  const at = x + 0.4 * pu.size
  pu.finger_tap(at, y, pu.tap_point(at, y))
  pu.start_finger()
  pu.fingerevent('down_left', at, y, pu.finger_point('down_left', at, y))
  pu.undo()
  pu.take_back_finger()
  return [Object.keys(pu.pu_a.line).length, pu.pu_a.command_redo.size()]
}

describe('a finger\'s drag that draws a line', () => {
  const COMBO = 'combo'
  const marksOf = (tool) => {
    const marks = MARKS[tool.split('/')[1]]
    return marks ? [...marks.map(([mark]) => mark), COMBO] : [undefined]
  }
  const drags = (tool, paths, mark) => inEngine(loadEngine(), dragAlongPaths, { tool, paths, mark })
  const DIRECTIONS = [[1, 0], [0, -1]]
  const tools = [...LINE_TOOLS.cell, ...LINE_TOOLS.corner]
  const startsAt = (tool) => CELL_OR_CORNER_TOOLS.includes(tool) ? 'cell or corner its way is clearly nearest to' : `${LINE_TOOLS.cell.includes(tool) ? 'cell under' : 'corner nearest'} the finger, wherever in the cell that is`

  for (const tool of tools) {
    it(`${tool}: starts at the ${startsAt(tool)}, with every mark, slow and fast`, () => {
      for (const direction of DIRECTIONS) {
        for (const step of [0.25, 0.04]) {
          const samples = dragSamples(tool, direction)
          const wanted = samples.map((from) => lineDrawn(tool, from, direction))
          const paths = samples.map((from) => dragPlaces(tool, from, direction, step))
          for (const mark of step === 0.25 ? marksOf(tool) : marksOf(tool).slice(-1)) {
            const got = drags(tool, paths, mark)
            assert.deepEqual(got.map(({ drawn }) => drawn), wanted, `${mark} ${direction}, ${step} of a cell at a time`)
            if (isClearedByASecondDrag(tool)) assert.deepEqual(got.flatMap(({ left }) => left), [], `${mark} ${direction}, again`)
          }
        }
      }
    })
  }

  it('starts at the cell under the finger, or the corner nearest it, on every grid type', () => {
    assert.deepEqual(inEngine(loadEngine(), dragOnEveryGrid, { lineTools: LINE_TOOLS }), [])
  })

  it('runs from cell to cell across a corner with the tools that draw slanted lines, through neither cell beside it, slow and fast', () => {
    const OFF_THE_SLANT = [[0, 0], [0.15, -0.15], [-0.15, 0.15], [0.1, -0.1], [0, 0.25]]
    for (const step of [0.25, 0.04]) {
      const paths = OFF_THE_SLANT.map((from) => dragPlaces('line/2', from, [1, 1], step))
      for (const tool of ['line/2', 'special/thermo']) {
        assert.deepEqual(drags(tool, paths).map(({ drawn }) => drawn), paths.map(() => lineDrawn(tool, [0, 0], [1, 1])), `${tool}, ${step}`)
      }
    }
  })

  it('keeps to a slant that the screen reports as steps across and down', () => {
    const [x, y] = [0.15, -0.15]
    const STEP = 0.02
    const stairs = Array.from({ length: 201 }, (_, i) => [x + Math.ceil(i / 2) * STEP, y + Math.floor(i / 2) * STEP])
    for (const tool of ['line/2', 'special/thermo']) {
      assert.deepEqual(drags(tool, [stairs]).map(({ drawn }) => drawn), [lineDrawn(tool, [0, 0], [1, 1])], tool)
    }
  })

  it('leaves the path of a cell alone when it ends in that cell\'s corner on a slant, and draws nothing', () => {
    for (const submode of ['thermo', 'arrows']) {
      const [state] = inEngine(loadEngine(), dragBesideAPath, submode)
      assert.deepEqual(state, [['5,4', '6,4']], submode)
    }
  })

  it('starts in the outer cell from just outside the frame', () => {
    assert.deepEqual(marksAfter('tents', [at([-0.55, 2], [0, 2], [1, 2])]), [{ line: { '0,2 1,2': 3 } }])
  })

  it('marks nothing when it comes back to the cell it started in, with Combo, and the next tap marks', () => {
    for (const [submode, place] of [['hashi', [4, 4]], ['tents', [4, 4]], ['lineox', [4, 4]], ['rassisillai', [4, 4]], ['yajilin', [3.5, 4]], ['akari', [3.5, 4]]]) {
      const [drawn, tapped] = marksAfter(submode, [choose(COMBO), at([1, 1], [2, 1], [1, 1]), at(place)]).slice(1)
      assert.deepEqual(Object.keys(drawn).filter((feature) => feature !== 'line'), [], submode)
      const placesOf = (board) => Object.values(board).flatMap(Object.keys)
      assert.deepEqual(placesOf(tapped).filter((num) => !placesOf(drawn).includes(num)), [place.join()], submode)
    }
  })

  it('leaves no mark when it is cut off after an Undo under it', () => {
    assert.deepEqual(inEngine(loadEngine(), undoUnderADragCutOff), [0, 1])
  })

  it('marks as a tap does when it draws nothing and ends at the place it began, and nothing when it ends at another', () => {
    for (const [submode, feature] of [['linex', 'line'], ['tents', 'line'], ['edgex', 'lineE']]) {
      const chosen = submode === 'tents' ? [choose(COMBO)] : []
      const [marked, cleared] = marksAfter(submode, [...chosen, at([2.4, 1.9], [2.3, 1.8]), at([2.4, 1.9], [2.3, 1.8])]).slice(chosen.length)
      assert.deepEqual([marked, cleared], [{ [feature]: { [EDGE]: 98 } }, {}], submode)
      assert.deepEqual(marksAfter(submode, [...chosen, at([2.4, 1.9], [2.1, 1.6])]).at(-1), {}, submode)
    }
  })
})

// An undo leaves null for the colour of a mark that has none of its own.
const withoutNullColours = ({ pu_a_col: { surface, symbol, thermo, ...colours }, ...rest }) => {
  const real = (marks) => Object.fromEntries(Object.entries(marks).filter(([, colour]) => colour !== null))
  return { ...rest, colours: { ...colours, surface: real(surface), symbol: real(symbol), thermo: thermo.filter((colour) => colour !== null) } }
}

const TOOLS = {
  Surface: ['surface', '', 1],
  Line: ['line', '1', 3],
  'Free line': ['line', '3', 3],
  'Line + cell ○ ×': ['combi', 'lineox', 3],
  'Line + edge ×': ['combi', 'linex', 3],
  'Black and white': ['combi', 'blwh', ''],
  Cage: ['cage', '1', 10],
  Thermometer: ['special', 'thermo', ''],
  Digits: ['sudoku', '1', 1]
}

describe('a finger\'s press taken back', () => {
  const drag = { cells: [[2, 5], [3, 5], [4, 5]] }
  const takenBack = { cells: [[4, 5], [4, 6], [5, 6]], takenBack: true }
  const later = { cells: [[6, 2], [7, 2]] }

  for (const [name, tool] of Object.entries(TOOLS)) {
    it(`${name}: leaves the marks, both histories, the replay and the selection as they were, and the next drag draws as if it never was`, () => {
      const [, , before, after, next] = run(tool, [drag, later, { undo: true }, takenBack, later])
      const [, , , expected] = run(tool, [drag, later, { undo: true }, later])
      assert.deepEqual(withoutNullColours(after), withoutNullColours(before))
      // Groups are numbered on, so the histories are told apart by length alone.
      const board = ({ pu_a: { command_undo: undo, command_redo: redo, command_replay: replay, ...marks }, pu_a_col: colours, ...rest }) =>
        ({ marks, ...rest, history: [undo, redo, replay].map((stack) => stack.__a.length) })
      assert.deepEqual(board(next), board(expected))
    })
  }

  it('leaves a polygon that is still open as it was, with its corners so far', () => {
    const corner = (x, y) => ({ cells: [[x, y]] })
    const [, before, after] = run(['special', 'polygon', ''], [corner(2, 2), corner(5, 2), { cells: [[5, 5], [6, 6]], takenBack: true }])
    assert.deepEqual(after, before)
    const [fresh] = run(['special', 'polygon', ''], [{ cells: [[5, 5], [6, 6]], takenBack: true }])
    assert.deepEqual([fresh.pu_a.polygon, fresh.drawing], [[], false])
  })
})

// Runs in the engine: `steps` with Polygon, each the corner [x, y] one finger taps or the mouse clicks, `takenBack` for a finger taken
// back (`undoMidway` with Undo pressed before that), a `hover` of the mouse, a `layer` to be on, a `switchTo` one as F2 and F3 go
// there, `undo` or `redo`. Returns the polygons of the layer `of` as corner cells, and `drawing`.
function usePolygon ({ by, steps, of = 'pu_a' }) {
  for (const layer of ['pu_q', 'pu_a']) {
    pu.mode.qa = layer
    pu.mode_set('special')
    pu.mode[layer].special = ['polygon', '']
  }
  pu.type = pu.type_set()
  const corners = new Map()
  const send = (action, num) => {
    const { x, y } = pu.point[num]
    if (by === 'finger') return pu.fingerevent(action, x, y, num)
    pu.mouse_mode = action
    pu.mouseevent(x, y, num)
  }
  const at = (corner) => {
    const num = pu.point[pu.conflicts.xy_to_index(...corner)].surround[0]
    corners.set(num, corner.join(''))
    return num
  }
  for (const { corner, takenBack, undoMidway, hover, layer, switchTo, undo, redo } of steps) {
    if (undo) pu.undo()
    else if (redo) pu.redo()
    else if (layer) pu.mode.qa = layer
    else if (switchTo) pu.mode_qa(switchTo)
    else if (hover) send('move', at(hover))
    else {
      const num = at(corner)
      if (by === 'finger') pu.start_finger()
      else send('move', num)
      send('down_left', num)
      if (undoMidway) pu.undo()
      if (takenBack) pu.take_back_finger()
      else send('up', num)
    }
  }
  return { polygons: Object.values(pu[of].polygon).map((polygon) => polygon.map((num) => corners.get(num))), drawing: pu.drawing }
}

// Runs in the engine: a Line drag along a row, with Undo of a closed polygon pressed after its press, or the layer switched. Returns how
// many lines are drawn and how many corners each polygon has.
function lineDragAfterPolygon (during) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('special')
  pu.mode.pu_a.special = ['polygon', '']
  pu.type = pu.type_set()
  const send = (action, num) => {
    pu.mouse_mode = action
    pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
  }
  const corner = (x, y) => pu.point[pu.conflicts.xy_to_index(x, y)].surround[0]
  for (const num of [corner(2, 2), corner(5, 2), corner(2, 2)]) {
    send('move', num)
    send('down_left', num)
    send('up', num)
  }
  pu.mode_set('line')
  pu.mode.pu_a.line = ['1', 3]
  pu.type = pu.type_set()
  const [first, ...rest] = [2, 3, 4].map((x) => pu.conflicts.xy_to_index(x, 6))
  send('down_left', first)
  if (during === 'undo') pu.undo()
  else pu.mode_qa('pu_q')
  rest.forEach((num) => send('move', num))
  send('up', rest.at(-1))
  return { lines: Object.keys(pu.pu_a.line).length, corners: pu.pu_a.polygon.map((polygon) => polygon.length) }
}

describe('a press on Polygon after undo or redo took the open polygon', () => {
  const [a, b, c, d] = [[2, 2], [5, 2], [5, 5], [2, 5]].map((corner) => ({ corner }))
  const undo = { undo: true }
  const redo = { redo: true }
  const draw = (by, steps) => inEngine(loadEngine(), usePolygon, { by, steps })

  for (const by of ['finger', 'mouse']) {
    it(`starts a new polygon after Undo, by ${by}`, () => {
      assert.deepEqual(draw(by, [a, b, undo, c]), { polygons: [['55', '55']], drawing: true })
    })

    it(`starts a new polygon after Undo and Redo, and leaves the redone one with the corners it was given, by ${by}`, () => {
      const redone = by === 'mouse' ? ['22', '52'] : ['22', '22', '52']
      const hovered = by === 'mouse' ? [{ hover: d.corner }] : []
      assert.deepEqual(draw(by, [a, b, ...hovered, undo, redo, c]), { polygons: [redone, ['55', '55']], drawing: true })
    })

    it(`starts a new polygon after Undo, and adds nothing to the closed one before it, by ${by}`, () => {
      const closed = draw(by, [a, b, c, a]).polygons
      assert.deepEqual(draw(by, [a, b, c, a, d, b, undo, c]), { polygons: [...closed, ['55', '55']], drawing: true })
    })
  }

  const [problem, solution] = [{ layer: 'pu_q' }, { layer: 'pu_a' }]

  it('starts a new polygon after a Redo while the other layer has one open', () => {
    const closed = draw('mouse', [a, b, c, a]).polygons
    const got = draw('mouse', [a, b, c, a, undo, problem, a, solution, redo, d])
    assert.deepEqual(got, { polygons: [...closed, ['25', '25']], drawing: true })
  })

  it('takes no corner off a closed polygon that is undone while the other layer has one open', () => {
    const closed = draw('mouse', [a, b, c, a]).polygons
    assert.deepEqual(draw('mouse', [a, b, c, a, problem, a, solution, undo, redo]).polygons, closed)
  })

  it('ends a Line drag when an Undo takes a polygon under it', () => {
    assert.deepEqual(inEngine(loadEngine(), lineDragAfterPolygon, 'undo'), { lines: 0, corners: [] })
  })

  it('draws a polygon with no Undo as before, closed by a click on its first corner', () => {
    assert.deepEqual(draw('mouse', [a, b, c, a]), { polygons: [['22', '52', '55']], drawing: false })
  })

  it('starts a new polygon after a finger that Undo was pressed under is taken back', () => {
    const got = draw('finger', [a, b, { ...c, undoMidway: true, takenBack: true }, d])
    assert.deepEqual(got, { polygons: [['25', '25']], drawing: true })
  })
})

describe('a layer switched while a polygon is being drawn', () => {
  const [a, b, c, d] = [[2, 2], [5, 2], [5, 5], [2, 5]].map((corner) => ({ corner }))
  const elsewhere = { hover: [8, 8] }
  const finished = [[6, 1], [8, 1], [8, 3], [6, 1]].map((corner) => ({ corner }))
  const draw = (steps, of, by = 'mouse') => inEngine(loadEngine(), usePolygon, { by, steps, of })

  for (const [key, from, to] of [['F3', 'pu_q', 'pu_a'], ['F2', 'pu_a', 'pu_q']]) {
    for (const [name, before, kept] of [['an empty layer', [], []], ['a layer with a finished polygon', finished, [['61', '81', '83']]]]) {
      it(`${key} to ${name} ends it, and the next polygon is a new one with its own undo step`, () => {
        const cut = [{ switchTo: to }, ...before, { switchTo: from }, a, b, c, elsewhere, { switchTo: to }, elsewhere]
        assert.deepEqual(draw(cut, from), { polygons: [['22', '52', '55']], drawing: false })
        assert.deepEqual(draw(cut, to), { polygons: kept, drawing: false })
        const next = [...cut, d, a, b, d]
        assert.deepEqual(draw(next, to), { polygons: [...kept, ['25', '22', '52']], drawing: false })
        assert.deepEqual(draw([...next, { undo: true }], to), { polygons: kept, drawing: false })
      })
    }
  }

  it('keeps every corner a finger tapped', () => {
    assert.deepEqual(draw([a, b, c, { switchTo: 'pu_q' }], 'pu_a', 'finger'), { polygons: [['22', '22', '52', '55']], drawing: false })
  })

  it('leaves it open when the layer picked is the one in use', () => {
    assert.deepEqual(draw([a, b, { switchTo: 'pu_a' }], 'pu_a'), { polygons: [['22', '52', '52']], drawing: true })
  })

  it('takes no corner off a finished polygon in the middle of a Line drag', () => {
    assert.deepEqual(inEngine(loadEngine(), lineDragAfterPolygon, 'layer').corners, [2])
  })
})

// Runs in the engine: `steps` with Sudoku's digits, each the cells one finger passes through (`hold` where it was held first, `takenBack`
// in place of its release), a digit to `type`, `all`, or `stop`. Returns after each the selected cells, whether it still picks, and how many digits.
function pickCells ({ steps, hidden = [] }) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('sudoku')
  pu.mode.pu_a.sudoku = ['1', 1]
  pu.type = pu.type_set()
  const id = ([x, y]) => pu.conflicts.xy_to_index(x, y)
  const send = (action, num) => pu.fingerevent(action, pu.point[num].x, pu.point[num].y, num)
  const names = new Map(Array.from({ length: 100 }, (_, i) => [i % 10, Math.floor(i / 10)]).map((cell) => [id(cell), cell.join('')]))
  const isHidden = new Set(hidden.map(id))
  Puzzle.host.hidesPoint = (num) => isHidden.has(num)
  return steps.map(({ hold, drag = hold, type, stop, all, takenBack }) => {
    if (stop) pu.stop_picking()
    else if (all) pu.select_all_cells()
    else if (type) pu.key_number(type)
    else {
      const [first, ...rest] = drag.map(id)
      pu.start_finger()
      send(hold ? 'hold' : 'down_left', first)
      rest.forEach((num) => send('move', num))
      if (takenBack) pu.take_back_finger()
      else send('up', rest.at(-1) ?? first)
    }
    return JSON.stringify([pu.selection.map((num) => names.get(num)).sort().join(' '), pu.picks_cells, Object.keys(pu.pu_a.number).length])
  })
}
const pickSteps = (steps, hidden) => inEngine(loadEngine(), pickCells, { steps, hidden }).map((state) => JSON.parse(state))
const through = (...cells) => ({ drag: cells })

describe('picking cells one by one', () => {
  it('starts with a held cell, and then each tap adds a cell or takes it out, until it is stopped', () => {
    const steps = [through([0, 0]), { hold: [[2, 2]] }, through([4, 4]), through([2, 2]), { type: '7' }, { stop: true }, through([5, 5])]
    assert.deepEqual(pickSteps(steps), [
      ['00', false, 0], ['00 22', true, 0], ['00 22 44', true, 0], ['00 44', true, 0], ['00 44', true, 2], ['00 44', false, 2], ['55', false, 2]
    ])
  })

  it('keeps a held cell that was already selected', () => {
    assert.deepEqual(pickSteps([through([2, 2]), { hold: [[2, 2]] }]), [['22', false, 0], ['22', true, 0]])
  })

  it('adds every cell of a drag that began on a cell not selected, or takes every one out, and no rectangle', () => {
    assert.deepEqual(pickSteps([{ hold: [[1, 1], [2, 1], [2, 2]] }, through([4, 2], [3, 2], [2, 2]), through([2, 1], [2, 2], [5, 5], [3, 2])]), [
      ['11 21 22', true, 0], ['11 21 22 32 42', true, 0], ['11 42', true, 0]
    ])
  })

  it('selects every cell that is not hidden, once each, and goes on picking, with no history step', () => {
    const names = (rows) => rows.flatMap((y) => Array.from({ length: 10 }, (_, x) => `${x}${y}`)).sort()
    const all = names([1, 2, 3, 4, 5, 6, 7, 8, 9]).join(' ')
    const top = Array.from({ length: 10 }, (_, x) => [x, 0])
    const steps = [{ hold: [[2, 2]] }, { all: true }, { all: true }, through([4, 4]), { type: '7' }]
    const but44 = all.replace('44 ', '')
    assert.deepEqual(pickSteps(steps, top), [['22', true, 0], [all, true, 0], [all, true, 0], [but44, true, 0], [but44, true, 89]])
  })

  it('ends when the last cell is taken out, on the release', () => {
    assert.deepEqual(pickSteps([{ hold: [[1, 1], [2, 1]] }, through([1, 1], [2, 1], [3, 1]), through([4, 4])]), [['11 21', true, 0], ['', false, 0], ['44', false, 0]])
  })

  it('is taken back with the touch that started it, or goes on when a later touch is', () => {
    const steps = [through([0, 0]), { hold: [[2, 2], [3, 2]], takenBack: true }, { hold: [[2, 2]] }, { ...through([2, 2], [0, 0]), takenBack: true }]
    assert.deepEqual(pickSteps(steps), [['00', false, 0], ['00', false, 0], ['00 22', true, 0], ['00 22', true, 0]])
  })
})
