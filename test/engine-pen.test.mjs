// The pens, Draw, Draw dashed and Draw arrows, on the engine (#1277, #1278, #1335): a mouse's drags and clicks, a finger's marks, and the links a board with them writes.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine, openLink } from './engine-node.mjs'

/* global pu:writable, make_class, newgrid_form, performance, penpa_modes, Puzzle, tinycolor, Zlib, COMPRESS_SUB */

// Runs in the engine: with `submode` on `layer`, does `steps` in order. A step is `left` or `right`, the places the mouse passes
// through while the button is down, [x, y] in cells from the centre of the top left cell (one place is a click); `tap` or `drag`,
// the same for a finger; `choose`, a finger's mark; `undo`; `put`, [layer, feature, key, value] written by hand, a `key` as places;
// `press`, the right button down and left there; `hover`, the mouse moved there with no button; `pick`, another Composite tool; or
// `custom`, Custom Colors on, with a colour picked when it names one; `kind`, what a finger's drag draws; or `hide`, the cells the page hides. A `drag` `takenBack` is taken
// back in place of its release, and `undoAt` is the place it has reached when Undo is pressed; `watch` returns the kinds on the board after
// each of its places instead. `redo`; `fresh`, a new board; and `entry`, a number put in a cell with no press.
// Returns after each step the layer, as { feature: { places: value } }, `lineE` only where it holds something, and while solving, as
// `given`, the features of the given layer that hold something. After `history`, returns how many entries Undo, Redo and the replay have.
function useMouse ({ submode, style, layer, steps }) {
  pu.mode.qa = layer
  pu.mode_set('combi')
  pu.subcombimode(submode, true)
  if (style !== undefined) pu.stylemode_check('line', style)
  pu.ondown_key = 'mousedown'
  const origin = pu.point[pu.conflicts.xy_to_index(0, 0)]
  const pixels = ([across, down]) => [origin.x + across * pu.size, origin.y + down * pu.size]
  const nearest = ([x, y]) => pu.nearest_on_grid(x, y, pu.type, true)
  const numAt = (place) => nearest(pixels(place))
  const nameOf = (num) => [pu.point[num].x - origin.x, pu.point[num].y - origin.y].map((px) => Math.round(px / pu.size * 2) / 2).join()
  const keyOf = (places) => places.map(numAt).sort((a, b) => a - b).join()
  const send = (mode, click, place) => {
    const at = pixels(place)
    pu.mouse_mode = mode
    pu.mouse_click = click
    pu.mouseevent(...at, nearest(at))
  }
  return steps.map(({ left, right, tap, drag, choose, undo, put, press, hover, pick, custom, kind, takenBack, undoAt, watch, history, hide, redo, fresh, entry }) => {
    if (left || right) {
      const path = left ?? right
      const click = right ? 2 : 0
      pu.mouse_click_last = right ? 2 : 1
      send(right ? 'down_right' : 'down_left', click, path[0])
      path.slice(1).forEach((place) => send('move', click, place))
      send('up', 0, path.at(-1))
    } else if (tap) {
      const [x, y] = pixels(tap)
      pu.finger_tap(x, y, pu.tap_point(x, y))
    } else if (drag) {
      const act = (mode, place) => {
        const [x, y] = pixels(place)
        pu.fingerevent(mode, x, y, pu.finger_point(mode, x, y, nearest([x, y])))
      }
      const kinds = []
      pu.start_finger()
      act('down_left', drag[0])
      drag.slice(1).forEach((place, i) => {
        act('move', place)
        kinds.push(['line', 'lineE'].filter((feature) => Object.keys(pu[layer][feature]).length).join('+'))
        if (undoAt === i + 1) pu.undo()
      })
      if (takenBack) pu.take_back_finger()
      else act('up', drag.at(-1))
      if (watch) return kinds
    } else if (kind) Puzzle.dragKind = kind
    else if (hide) Puzzle.host.hidesPoint = (num) => hide.map(numAt).includes(num)
    else if (history) {
      return ['command_undo', 'command_redo', 'command_replay'].map((stack) => pu[layer][stack].size())
    } else if (press) {
      pu.mouse_click_last = 2
      send('down_right', 2, press)
    } else if (hover) send('move', 0, hover)
    else if (pick) pu.subcombimode(pick, true)
    else if (custom) {
      pu.custom_colors_on = true
      Puzzle.host.pickedColour = () => custom === true ? null : tinycolor(custom)
    } else if (choose) pu.choose_finger_mark(submode, choose)
    else if (undo) pu.undo()
    else if (redo) pu.redo()
    else if (entry) pu.set_value('number', numAt(entry), [' ', 1, '1'])
    else if (fresh) {
      pu = make_class('square', { size1: 10, size2: 10, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
      pu.reset_frame()
      pu.mode.qa = layer
      pu.mode_set('combi')
      pu.subcombimode(submode, true)
    } else {
      const [on, feature, places, value] = put
      pu[on][feature][keyOf(places)] = value
    }
    const read = (on, always) => Object.fromEntries(['line', 'symbol', 'lineE'].map((feature) => [feature, Object.fromEntries(Object.entries(pu[on][feature])
      .map(([key, value]) => [key.split(',').map(nameOf).join(' '), value]))])
      .filter(([feature, held]) => always.includes(feature) || Object.keys(held).length))
    const given = layer === 'pu_a' ? read('pu_q', []) : {}
    return { ...read(layer, ['line', 'symbol']), ...Object.keys(given).length && { given } }
  })
}

const run = (steps, { submode = 'pen', style, layer = 'pu_a' } = {}) =>
  inEngine(loadEngine(), useMouse, { submode, style, layer, steps })
const last = (steps, options) => run(steps, options).at(-1)
const EMPTY = { line: {}, symbol: {} }
const ROW = [[1, 1], [2, 1], [3, 1]]
const rowLines = (style) => ({ '1,1 2,1': style, '2,1 3,1': style })
const PENS = [['pen', 3, 12], ['pendash', 12, 3]]

describe('a pen\'s drag', () => {
  for (const [submode, own, other] of PENS) {
    it(`${submode}: draws a line of its own style, straight and across a corner to a diagonal neighbour, and one undo takes a drag back`, () => {
      const [straight, both, undone] = run([{ left: ROW }, { left: [[5, 5], [5.5, 5.5], [6, 6]] }, { undo: true }], { submode })
      assert.deepEqual(straight.line, rowLines(own))
      assert.deepEqual(both.line, { ...rowLines(own), '5,5 6,6': own })
      assert.deepEqual(undone, straight)
    })

    it(`${submode}: erases over its own kind, and replaces the other kind`, () => {
      assert.deepEqual(last([{ left: ROW }, { left: ROW }], { submode }), EMPTY)
      const [, replaced, undone] = run([{ put: ['pu_a', 'line', [[1, 1], [2, 1]], other] }, { left: ROW }, { undo: true }], { submode })
      assert.deepEqual(replaced.line, rowLines(own))
      assert.deepEqual(undone.line, { '1,1 2,1': other })
    })
  }

  it('draws in the style chosen for it', () => {
    assert.deepEqual(last([{ left: ROW }], { style: 8 }).line, rowLines(8))
    assert.deepEqual(last([{ left: ROW }], { submode: 'pendash', style: 13 }).line, rowLines(13))
  })

  it('erases a line of its kind in another colour, and leaves the other kind it crosses', () => {
    const lines = [{ put: ['pu_a', 'line', [[1, 1], [2, 1]], 8] }, { put: ['pu_a', 'line', [[2, 1], [3, 1]], 12] }]
    assert.deepEqual(last([...lines, { left: ROW }]).line, { '2,1 3,1': 12 })
  })

  it('goes on drawing when its first segment drew, and leaves a line of its own kind as it is', () => {
    const held = { put: ['pu_a', 'line', [[2, 1], [3, 1]], 8] }
    assert.deepEqual(last([held, { left: ROW }]).line, { '1,1 2,1': 3, '2,1 3,1': 8 })
  })

  it('leaves a given line alone while solving, and changes it while setting', () => {
    const given = { put: ['pu_q', 'line', [[1, 1], [2, 1]], 8] }
    assert.deepEqual(last([given, { left: ROW }]), { line: { '2,1 3,1': 3 }, symbol: {}, given: { line: { '1,1 2,1': 8 } } })
    assert.deepEqual(last([given, { left: ROW }], { layer: 'pu_q' }).line, {}, 'the setter erases it, as any line of the pen\'s kind')
  })
})

const symbol = (version, name) => [version, name, 2]
const RING = symbol(1, 'circle_SS')
const CORNER_CROSS = symbol(4, 'ox_E')
const CYCLES = [
  ['cell centre', [2, 2], '2,2', [['symbol', symbol(1, 'ox_E')], ['symbol', symbol(4, 'ox_E')], ['symbol', symbol(12, 'circle_SS')]]],
  ['edge', [2.45, 2.1], '2.5,2', [['line', 98], ['symbol', RING]]],
  ['inner corner', [2.4, 2.4], '2.5,2.5', [['symbol', CORNER_CROSS], ['symbol', RING]]],
  ['corner on the frame', [-0.5, -0.5], '-0.5,-0.5', [['symbol', CORNER_CROSS], ['symbol', RING]]]
]

describe('a pen\'s click', () => {
  for (const [name, place, at, marks] of CYCLES) {
    it(`steps the ${name}'s marks and ends on empty`, () => {
      const got = run(marks.concat(null).map(() => ({ left: [place] })))
      assert.deepEqual(got, [...marks.map(([feature, value]) => ({ ...EMPTY, [feature]: { [at]: value } })), EMPTY])
    })
  }

  it('takes a corner within 0.2 of a cell of it, before the edge', () => {
    const at = (x, y) => Object.keys(last([{ left: [[x, y]] }]).symbol)
    assert.deepEqual(at(2.5, 2.32), ['2.5,2.5'])
    assert.deepEqual(last([{ left: [[2.5, 2.28]] }]).line, { '2.5,2': 98 })
  })

  it('leaves a given mark and another tool\'s symbol as they are', () => {
    const given = { put: ['pu_q', 'symbol', [[2, 2]], symbol(2, 'star')] }
    assert.deepEqual(last([given, { left: [[2, 2]] }]), { ...EMPTY, given: { symbol: { '2,2': symbol(2, 'star') } } })
    const own = { put: ['pu_a', 'symbol', [[3, 3]], symbol(2, 'star')] }
    assert.deepEqual(last([own, { left: [[3, 3]] }]).symbol, { '3,3': symbol(2, 'star') })
  })
})

describe('a pen\'s clicks on a place something else holds', () => {
  it('keeps another tool\'s symbol on an edge that holds an x too', () => {
    const held = [{ put: ['pu_a', 'line', [[2.5, 2]], 98] }, { put: ['pu_a', 'symbol', [[2.5, 2]], symbol(1, 'inequality')] }]
    assert.deepEqual(last([...held, { left: [[2.5, 2]] }]), { line: { '2.5,2': 98 }, symbol: { '2.5,2': symbol(1, 'inequality') } })
  })

  it('marks nothing when released at another place', () => {
    assert.deepEqual(last([{ left: [[2, 2], [2.4, 2.4]] }]), EMPTY)
  })
})

const line = (from, to, style, layer = 'pu_a') => ({ put: [layer, 'line', [from, to], style] })
// A green bend, a red and a dashed piece joined to it, and a line apart from them.
const BEND = [line([1, 1], [2, 1], 3), line([2, 1], [2, 2], 3), line([2, 1], [3, 1], 8), line([2, 2], [3, 2], 12), line([5, 5], [6, 5], 3)]

describe('a pen\'s right button', () => {
  it('erases the mark there, and leaves the line under it', () => {
    const got = last([line([1, 1], [2, 1], 3), { left: [[1.45, 1]] }, { right: [[1.45, 1]] }])
    assert.deepEqual(got, { line: { '1,1 2,1': 3 }, symbol: {} })
  })

  it('with no mark there, erases the connected line of one kind and colour, in one undo step', () => {
    const got = run([...BEND, { right: [[1.3, 1]] }, { undo: true }])
    assert.deepEqual(got.at(-2).line, { '2,1 3,1': 8, '2,2 3,2': 12, '5,5 6,5': 3 })
    assert.deepEqual(got.at(-1), got[BEND.length - 1])
  })

  it('clicked with a slight move, takes the mark alone', () => {
    const got = last([line([1, 1], [2, 1], 3), { left: [[1.45, 1]] }, { right: [[1.45, 1], [1.5, 1.05]] }])
    assert.deepEqual(got, { line: { '1,1 2,1': 3 }, symbol: {} })
  })

  it('takes a connected line of one custom colour, and leaves the same style in another', () => {
    const coloured = (from, to, colour) => [line(from, to, 3), { put: ['pu_a_col', 'line', [from, to], colour] }]
    const steps = [{ custom: true }, ...coloured([1, 1], [2, 1], '#ff0000'), ...coloured([2, 1], [3, 1], '#0000ff'), { right: [[1.3, 1]] }]
    assert.deepEqual(last(steps).line, { '2,1 3,1': 3 })
  })

  it('erases nothing by hovering after another tool was picked while it was down', () => {
    const steps = [line([1, 1], [2, 1], 3), { press: [4, 4] }, { pick: 'linex' }, { pick: 'pen' }, { hover: [1.5, 1] }]
    assert.deepEqual(last(steps).line, { '1,1 2,1': 3 })
  })

  it('dragged, erases every mark and line it crosses, in one undo step, and no given', () => {
    const steps = [line([1, 3], [2, 3], 3), line([4, 2], [4, 3], 12), line([3, 3], [3, 4], 3, 'pu_q'), { put: ['pu_q', 'symbol', [[5, 3]], symbol(1, 'ox_E')] },
      { left: [[5, 3]] }, { left: [[6, 3]] }, { right: [[1, 3], [6, 3]] }, { undo: true }]
    const got = run(steps)
    assert.deepEqual(got.at(-2), { ...EMPTY, given: { line: { '3,3 3,4': 3 }, symbol: { '5,3': symbol(1, 'ox_E') } } })
    assert.deepEqual(got.at(-1), got.at(-3))
  })
})

// Draw arrows (#1278). An arrowhead's version is the way it points: 5 left, 6 up, 7 right, 8 down.
const head = (version) => symbol(version, 'inequality')
const RIGHT = 7
const LEFT = 5
const DOWN = 8
const arrows = (submode = 'penarrow') => ({ submode })
const BENT = [[1, 1], [2, 1], [2, 2]]
const BENT_DRAWN = { line: { '1,1 2,1': 3, '2,1 2,2': 3 }, symbol: { '1.5,1': head(RIGHT), '2,1.5': head(DOWN) } }
const ARROW_ROW = { line: rowLines(3), symbol: { '1.5,1': head(RIGHT), '2.5,1': head(RIGHT) } }

describe('Draw arrows\' drag', () => {
  it('draws a line with an arrowhead pointing each segment\'s way, in one undo step', () => {
    const [drawn, undone] = run([{ left: BENT }, { undo: true }], arrows())
    assert.deepEqual(drawn, BENT_DRAWN)
    assert.deepEqual(undone, EMPTY)
  })

  it('draws nothing on a diagonal move, and goes on from the cell it reaches', () => {
    assert.deepEqual(last([{ left: [[5, 5], [5.5, 5.5], [6, 6]] }], arrows()), EMPTY)
    assert.deepEqual(last([{ left: [[5, 5], [6, 6], [5, 6]] }], arrows()), { line: { '5,6 6,6': 3 }, symbol: { '5.5,6': head(LEFT) } })
  })

  it('erases over its own kind, either way round', () => {
    assert.deepEqual(last([{ left: ROW }, { left: [...ROW].reverse() }], arrows()), EMPTY)
    const back = last([{ left: ROW }, { left: ROW }], arrows())
    assert.deepEqual(back, EMPTY)
  })

  it('replaces a solid and a dashed segment, and leaves a given one', () => {
    for (const style of [3, 12]) {
      assert.deepEqual(last([line([1, 1], [2, 1], style), { left: ROW }], arrows()), ARROW_ROW)
    }
    assert.deepEqual(last([line([1, 1], [2, 1], 8, 'pu_q'), { left: ROW }], arrows()), { line: { '2,1 3,1': 3 }, symbol: { '2.5,1': head(RIGHT) }, given: { line: { '1,1 2,1': 8 } } })
  })

  it('points an arrow segment it crosses while drawing the way of the drag', () => {
    const steps = [{ left: [[3, 1], [2, 1]] }, { left: ROW }]
    assert.deepEqual(last(steps, arrows()), ARROW_ROW)
  })

  it('takes the place of an × and of a circle on the edge', () => {
    const held = [{ put: ['pu_a', 'line', [[1.5, 1]], 98] }, { put: ['pu_a', 'symbol', [[2.5, 1]], RING] }]
    assert.deepEqual(last([...held, { left: ROW }], arrows()), ARROW_ROW)
  })

  it('leaves a given mark and another tool\'s symbol on the edge as they are', () => {
    const given = { put: ['pu_q', 'symbol', [[1.5, 1]], head(1)] }
    const foreign = { put: ['pu_a', 'symbol', [[2.5, 1]], symbol(2, 'star')] }
    assert.deepEqual(last([given, foreign, { left: ROW }], arrows()), { line: rowLines(3), symbol: { '2.5,1': symbol(2, 'star') }, given: { symbol: { '1.5,1': head(1) } } })
  })

  for (const [submode, style] of [['pen', 3], ['pendash', 12]]) {
    it(`is replaced by a drag of ${submode}, which takes the arrowheads away`, () => {
      const steps = [{ left: ROW }, { pick: submode }, { left: ROW }, { undo: true }]
      const got = run(steps, arrows())
      assert.deepEqual(got[2], { line: rowLines(style), symbol: {} })
      assert.deepEqual(got[3], ARROW_ROW)
    })
  }
})

describe('an arrow segment under the right button', () => {
  it('goes with its whole line and arrowheads, leaving a solid line joined to it', () => {
    const got = run([{ left: BENT }, line([2, 2], [3, 2], 3), { right: [[1.1, 1]] }, { undo: true }], arrows())
    assert.deepEqual(got[2], { line: { '2,2 3,2': 3 }, symbol: {} })
    assert.deepEqual(got[3], got[1])
  })

  it('is erased whole by another pen\'s right click too', () => {
    assert.deepEqual(last([{ left: ROW }, { pick: 'pen' }, { right: [[1.1, 1]] }], arrows()), EMPTY)
  })

  for (const [name, path] of [['across an arrowhead', [[2.5, 0.5], [2.5, 1.5]]], ['starting on an arrowhead', [[2.5, 1], [2.5, 2]]]]) {
    it(`goes with its whole line under a right drag ${name}, leaving a solid line joined to it`, () => {
      const got = run([{ left: [[1, 1], [2, 1], [3, 1], [4, 1]] }, line([2, 1], [2, 0], 3), { right: path }, { undo: true }], arrows())
      assert.deepEqual(got[2], { line: { '2,0 2,1': 3 }, symbol: {} })
      assert.deepEqual(got[3], got[1])
    })
  }

  it('leaves no arrowhead behind where another tool\'s × lies on its edge', () => {
    const cross = { put: ['pu_a', 'line', [[1.5, 1]], 98] }
    assert.deepEqual(last([{ left: ROW }, cross, { right: [[1.1, 1]] }], arrows()), { line: { '1.5,1': 98 }, symbol: {} })
  })

  it('erases by a drag the segment a given mark keeps its arrowhead off', () => {
    const given = { put: ['pu_q', 'symbol', [[1.5, 1]], head(1)] }
    assert.deepEqual(last([given, { left: ROW }, { left: ROW }], arrows()), { ...EMPTY, given: { symbol: { '1.5,1': head(1) } } })
  })

  it('loses its arrowhead alone to a right click on the arrowhead', () => {
    assert.deepEqual(last([{ left: ROW }, { right: [[1.5, 1]] }], arrows()), { line: rowLines(3), symbol: { '2.5,1': head(RIGHT) } })
  })
})

describe('a click on an edge with arrowheads', () => {
  const click = (place) => ({ left: [place] })
  const clicks = (count, place, options) => run(Array(count).fill(click(place)), options)

  for (const [name, place, at, first, second] of [['side by side', [2.45, 2], '2.5,2', LEFT, RIGHT], ['one above the other', [2, 2.45], '2,2.5', 6, DOWN]]) {
    it(`steps ×, circle, each arrowhead and empty between cells ${name} with Draw arrows`, () => {
      const on = (feature, value) => ({ ...EMPTY, [feature]: { [at]: value } })
      assert.deepEqual(clicks(5, place, arrows()), [on('line', 98), on('symbol', RING), on('symbol', head(first)), on('symbol', head(second)), EMPTY])
    })
  }

  for (const submode of ['pen', 'pendash']) {
    it(`steps on from an arrowhead with ${submode}: the other way, then empty`, () => {
      const got = run([{ put: ['pu_a', 'symbol', [[2.5, 2]], head(LEFT)] }, click([2.5, 2]), click([2.5, 2]), click([2.5, 2])], arrows(submode))
      assert.deepEqual(got.slice(1), [{ line: {}, symbol: { '2.5,2': head(RIGHT) } }, EMPTY, { line: { '2.5,2': 98 }, symbol: {} }])
    })
  }
})

describe('a finger with Draw arrows', () => {
  it('places an arrowhead pointing to the side of the edge it is on, and clears it on a second tap', () => {
    const got = run([{ choose: 'arrowhead' }, { tap: [2.4, 2] }, { tap: [2.6, 2] }, { tap: [2.6, 2] }], arrows())
    assert.deepEqual(got.slice(1).map(({ symbol: held }) => held), [{ '2.5,2': head(LEFT) }, { '2.5,2': head(RIGHT) }, {}])
  })

  it('draws through the cell its drag cuts the corner of, having no diagonal to take', () => {
    const got = last([{ drag: [[1, 1], [1.55, 1.35], [2, 2]] }], arrows())
    assert.deepEqual(got.line, { '1,1 2,1': 3, '2,1 2,2': 3 })
  })

  it('draws a line with arrowheads with a drag', () => {
    assert.deepEqual(last([{ drag: ROW }], arrows()), ARROW_ROW)
  })
})

// Places along grid lines: corners lie half way between the cells' centres.
const EDGE_ROW = [[1.5, 1.5], [2.5, 1.5], [3.5, 1.5]]
const edgeLines = (style) => ({ '1.5,1.5 2.5,1.5': style, '2.5,1.5 3.5,1.5': style })
const edges = (lineE) => ({ ...EMPTY, lineE })
const edge = (from, to, style, layer = 'pu_a') => ({ put: [layer, 'lineE', [from, to], style] })
// [submode, its edges' style, another style of its kind, a style of the other kind].
const EDGE_PENS = [['pen', 3, 8, 12], ['pendash', 13, 12, 3]]

describe('a pen\'s drag from a corner', () => {
  for (const [submode, own, alike, other] of EDGE_PENS) {
    it(`${submode}: draws edges in style ${own} along the grid lines, in one undo step`, () => {
      const [drawn, undone] = run([{ left: [...EDGE_ROW, [3.5, 2.5]] }, { undo: true }], { submode })
      assert.deepEqual(drawn, edges({ ...edgeLines(own), '3.5,1.5 3.5,2.5': own }))
      assert.deepEqual(undone, EMPTY)
    })

    it(`${submode}: erases its own kind in another style too, and replaces the other, each in one undo step`, () => {
      const [, erased, undone] = run([{ left: EDGE_ROW }, { left: EDGE_ROW }, { undo: true }], { submode })
      assert.deepEqual([erased, undone], [EMPTY, edges(edgeLines(own))])
      assert.deepEqual(last([edge([1.5, 1.5], [2.5, 1.5], alike), edge([2.5, 1.5], [3.5, 1.5], other), { left: EDGE_ROW }], { submode }), edges({ '2.5,1.5 3.5,1.5': other }))
      const [, , replaced, back] = run([edge([1.5, 1.5], [2.5, 1.5], other), edge([2.5, 1.5], [3.5, 1.5], alike), { left: EDGE_ROW }, { undo: true }], { submode })
      assert.deepEqual(replaced, edges({ '1.5,1.5 2.5,1.5': own, '2.5,1.5 3.5,1.5': alike }))
      assert.deepEqual(back, edges({ '1.5,1.5 2.5,1.5': other, '2.5,1.5 3.5,1.5': alike }))
    })
  }

  it('draws bold edges with Draw dashed in either style, and its lines through centres in the style chosen', () => {
    for (const style of [12, 13]) {
      assert.deepEqual(last([{ left: EDGE_ROW }, { left: ROW }], { submode: 'pendash', style }), { ...edges(edgeLines(13)), line: rowLines(style) })
    }
  })

  it('gives Draw dashed\'s edges the custom colour picked: the right button takes them with a red one they join, and leaves a black one', () => {
    const red = [edge([0.5, 1.5], [1.5, 1.5], 13), { put: ['pu_a_col', 'lineE', [[0.5, 1.5], [1.5, 1.5]], 'rgba(255,0,0,1)'] }]
    const steps = [{ custom: '#ff0000' }, ...red, edge([3.5, 1.5], [4.5, 1.5], 13), { left: EDGE_ROW }, { right: [[2, 1.5]] }]
    assert.deepEqual(last(steps, { submode: 'pendash' }), edges({ '3.5,1.5 4.5,1.5': 13 }))
  })

  it('gives Draw dashed\'s edges no custom colour while the picker shows the thin dash\'s own', () => {
    const steps = [{ custom: '#444444' }, edge([3.5, 1.5], [4.5, 1.5], 12), { left: EDGE_ROW }, { right: [[2, 1.5]] }]
    assert.deepEqual(last(steps, { submode: 'pendash', style: 12 }), EMPTY)
  })

  it('draws edges with Draw in the style chosen', () => {
    assert.deepEqual(last([{ left: EDGE_ROW }], { style: 8 }), edges(edgeLines(8)))
  })

  it('starts within 0.2 of a cell of the corner, on the frame too, and draws a line through centres from anywhere else', () => {
    const between = (from, to) => last([{ left: [from, to] }])
    assert.deepEqual(between([1.4, 1.36], [2.5, 1.3]), edges({ '1.5,1.5 2.5,1.5': 3 }))
    assert.deepEqual(between([-0.4, -0.45], [0.5, -0.4]), edges({ '-0.5,-0.5 0.5,-0.5': 3 }))
    assert.deepEqual(between([1.45, 1.28], [2, 1]), { line: { '1,1 2,1': 3 }, symbol: {} })
    assert.deepEqual(between([1.45, 1], [2, 1]), { line: { '1,1 2,1': 3 }, symbol: {} }, 'the middle of an edge')
  })

  it('goes on along grid lines when it passes cell centres, and a line through centres when it passes corners', () => {
    assert.deepEqual(last([{ left: [[1.5, 1.5], [2.45, 1.6], [3, 1.9], [3.4, 1.6]] }]), edges(edgeLines(3)))
    assert.deepEqual(last([{ left: [[1, 1], [1.5, 1.4], [2, 1]] }]), { line: { '1,1 2,1': 3 }, symbol: {} })
  })

  it('draws no edge across a cell, nor past the frame', () => {
    assert.deepEqual(last([{ left: [[1.5, 1.5], [2.5, 2.5]] }]), EMPTY)
    assert.deepEqual(last([{ left: [[0.5, -0.5], [0.5, -1.5]] }]), EMPTY)
  })

  it('draws no edge from a corner with no grid line at it', () => {
    assert.equal(last([{ left: [[-1.5, 1.5], [-0.5, 1.5], [0.5, 1.5]] }]).lineE, undefined)
  })

  it('leaves a given edge alone while solving, and draws the rest', () => {
    const given = edge([1.5, 1.5], [2.5, 1.5], 12, 'pu_q')
    assert.deepEqual(last([given, { left: EDGE_ROW }]), { ...edges({ '2.5,1.5 3.5,1.5': 3 }), given: { lineE: { '1.5,1.5 2.5,1.5': 12 } } })
  })

  it('leaves the marks on the edges and corners it passes', () => {
    const marks = [{ left: [[1.5, 1.5]] }, { left: [[2, 1.5]] }, { left: [[3, 1.5]] }, { left: [[3, 1.5]] }]
    const got = run([...marks, { left: EDGE_ROW }])
    assert.deepEqual(got.at(-1), { ...got.at(-2), lineE: edgeLines(3) })
    assert.deepEqual(got.at(-2), { line: { '2,1.5': 98 }, symbol: { '1.5,1.5': CORNER_CROSS, '3,1.5': RING } })
  })

  it('draws nothing when it ends at the corner it began at, which a shaken click marks', () => {
    assert.deepEqual(last([{ left: [[1.5, 1.5], [1.6, 1.55]] }]), { ...EMPTY, symbol: { '1.5,1.5': CORNER_CROSS } })
  })

  it('leaves the next drag to draw a line through centres', () => {
    assert.deepEqual(last([{ left: EDGE_ROW }, { left: ROW }]), { ...edges(edgeLines(3)), line: rowLines(3) })
  })

  it('draws a line through centres with Draw arrows, as from anywhere', () => {
    assert.deepEqual(last([{ left: [[1.4, 1.4], [2, 1], [3, 1]] }], arrows()), ARROW_ROW)
  })
})

describe('edge lines under a pen\'s right button', () => {
  // A green bend, with a red and a dashed edge joined to it.
  const EDGE_BEND = [edge([1.5, 1.5], [2.5, 1.5], 3), edge([2.5, 1.5], [2.5, 2.5], 3), edge([2.5, 1.5], [3.5, 1.5], 8), edge([2.5, 2.5], [3.5, 2.5], 12)]

  it('go by a click, the whole connected one of one kind and colour, in one undo step', () => {
    const got = run([...EDGE_BEND, { right: [[2, 1.55]] }, { undo: true }])
    assert.deepEqual(got.at(-2), edges({ '2.5,1.5 3.5,1.5': 8, '2.5,2.5 3.5,2.5': 12 }))
    assert.deepEqual(got.at(-1), got.at(-3))
  })

  it('go thin and bold dashed alike, where they join', () => {
    const held = [edge([1.5, 1.5], [2.5, 1.5], 12), edge([2.5, 1.5], [3.5, 1.5], 13)]
    assert.deepEqual(last([...held, { right: [[2, 1.5]] }], { submode: 'pendash' }), EMPTY)
  })

  it('go apart from a line that crosses them: a click takes the nearer', () => {
    const crossed = [line([1, 1], [1, 2], 3), edge([0.5, 1.5], [1.5, 1.5], 3)]
    assert.deepEqual(last([...crossed, { right: [[1.15, 1.52]] }]), { line: { '1,1 1,2': 3 }, symbol: {} })
    assert.deepEqual(last([...crossed, { right: [[1.02, 1.35]] }]), edges({ '0.5,1.5 1.5,1.5': 3 }))
  })

  it('go in one custom colour, and stay in another', () => {
    const coloured = (from, to, colour) => [edge(from, to, 3), { put: ['pu_a_col', 'lineE', [from, to], colour] }]
    const steps = [{ custom: true }, ...coloured([1.5, 1.5], [2.5, 1.5], '#ff0000'), ...coloured([2.5, 1.5], [3.5, 1.5], '#0000ff'), { right: [[2, 1.5]] }]
    assert.deepEqual(last(steps), edges({ '2.5,1.5 3.5,1.5': 3 }))
  })

  it('go by a drag across them, with the lines it crosses, in one undo step, and no given', () => {
    const held = [line([1, 1], [1, 2], 3), edge([0.5, 1.5], [1.5, 1.5], 3), edge([2.5, 1.5], [2.5, 0.5], 12), edge([3.5, 1.5], [3.5, 0.5], 12, 'pu_q')]
    const got = run([...held, { right: [[0, 1], [1, 1.5], [4, 1]] }, { undo: true }])
    assert.deepEqual(got.at(-2), { ...EMPTY, given: { lineE: { '3.5,0.5 3.5,1.5': 12 } } })
    assert.deepEqual(got.at(-1), got.at(-3))
  })

  it('go by a drag that starts on an arrowhead, with its whole line', () => {
    const held = edge([1.5, 1.5], [1.5, 0.5], 3)
    assert.deepEqual(last([{ left: ROW }, held, { pick: 'pen' }, { right: [[1.5, 1], [1.8, 1.4]] }], arrows()), EMPTY)
  })

  it('stay with Draw arrows', () => {
    const held = edge([1.5, 1.5], [2.5, 1.5], 3)
    assert.deepEqual(last([held, { right: [[2, 1.5]] }], arrows()), edges({ '1.5,1.5 2.5,1.5': 3 }))
    assert.deepEqual(last([held, { right: [[2, 1], [2, 2]] }], arrows()), edges({ '1.5,1.5 2.5,1.5': 3 }))
  })
})

describe('a finger\'s drag from a corner', () => {
  for (const [submode, own] of EDGE_PENS) {
    it(`${submode}: draws edges, and erases them again`, () => {
      const got = run([{ drag: EDGE_ROW }, { drag: EDGE_ROW }], { submode })
      assert.deepEqual(got, [edges(edgeLines(own)), EMPTY])
    })
  }

  it('runs along the grid lines when it slants', () => {
    // About 40 degrees, in small moves.
    const slant = Array.from({ length: 71 }, (_, i) => [1.5 + i * 0.04, 1.5 + i * 0.0336])
    const steps = { '1.5,1.5 2.5,1.5': 3, '2.5,1.5 2.5,2.5': 3, '2.5,2.5 3.5,2.5': 3, '3.5,2.5 3.5,3.5': 3, '3.5,3.5 4.5,3.5': 3 }
    assert.deepEqual(last([{ drag: slant }]), edges(steps))
  })

  it('draws a line with arrowheads with Draw arrows', () => {
    assert.deepEqual(last([{ drag: [[1.4, 1.4], [2.4, 1.4], [3.4, 1.4]] }], arrows()), ARROW_ROW)
  })
})

const segment = (feature, from, to, style = 3) => ({ ...EMPTY, [feature]: { [`${from} ${to}`]: style } })

describe('a finger\'s drag with Draw', () => {
  const HISTORY = { history: true }
  const row = (...xs) => xs.map((x) => [x, 1])

  it('draws nothing until the finger is 0.7 of a cell from where it landed, and then its first segment at once', () => {
    for (const [from, feature, ends] of [[[1, 1], 'line', ['1,1', '2,1']], [[1.5, 1.5], 'lineE', ['1.5,1.5', '2.5,1.5']]]) {
      const across = (far) => last([{ drag: [from, [from[0] + 0.3, from[1]], [from[0] + far, from[1]]] }])
      assert.deepEqual(across(0.69), EMPTY)
      assert.deepEqual(across(0.71), segment(feature, ...ends))
    }
  })

  it('waits √2 as long on a slant, and then draws the diagonal', () => {
    const slant = (far) => last([{ drag: [[1, 1], [1.3, 1.3], [1 + far * Math.SQRT1_2, 1 + far * Math.SQRT1_2]] }])
    assert.deepEqual(slant(0.98), EMPTY)
    assert.deepEqual(slant(1), segment('line', '1,1', '2,2'))
  })

  it('draws the edge or the line both ends of its first stretch fit better, whichever a tap where it started would mark', () => {
    assert.deepEqual(last([{ drag: [[0.6, 1.2], [1, 1.35], [1.35, 1.45]] }]), segment('lineE', '0.5,1.5', '1.5,1.5'))
    assert.deepEqual(last([{ drag: [[1.26, 1.26], [1.7, 1.15], [2.02, 1.05]] }]), segment('line', '1,1', '2,1'))
  })

  it('keeps to the kind its first segment has', () => {
    assert.deepEqual(last([{ drag: [[1, 1], [1.8, 1], [2.3, 1.4], [2.7, 1.5], [3.1, 1.4]] }]), { line: rowLines(3), symbol: {} })
    assert.deepEqual(last([{ drag: [[1.5, 1.5], [2.3, 1.5], [2.8, 1.8], [3.2, 1.8]] }]), edges(edgeLines(3)))
  })

  it('takes the first segment back near its start, and draws only the way it then goes, in one undo step', () => {
    const drag = [[1, 1], [1.8, 1], [1.3, 1], [1, 1], [1, 1.4], [1, 1.8]]
    const [drawn, undone, history] = run([{ drag }, { undo: true }, HISTORY])
    assert.deepEqual([drawn, undone, history[0]], [segment('line', '1,1', '1,2'), EMPTY, 0])
    const lineThenEdge = [[1.25, 1.2], [1.95, 1.05], [1.25, 1.2], [1.4, 1.6], [1.45, 2.2]]
    assert.deepEqual(last([{ drag: lineThenEdge }]), segment('lineE', '1.5,1.5', '1.5,2.5'), 'and of the other kind')
  })

  it('takes the last segment back when it slides back along its path, and leaves what the path drew there before', () => {
    assert.deepEqual(last([{ drag: row(1, 2, 3, 4, 3.2) }]), { line: rowLines(3), symbol: {} })
    const loop = [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1], [2, 1]]
    const [round, back] = [run([{ drag: loop }]), run([{ drag: [...loop, [1, 1]] }])]
    assert.equal(Object.keys(round[0].line).length, 4)
    assert.deepEqual(back, round)
  })

  it('changes neither the board nor a history when it ends where it began, over nothing, its own kind and the other kind', () => {
    for (const held of [[], [line([1, 1], [2, 1], 3)], [line([1, 1], [2, 1], 12)]]) {
      const steps = [...held, { left: [[5, 5], [6, 5]] }, { left: [[5, 6], [6, 6]] }, { undo: true }, HISTORY, { drag: row(1, 1.5, 2, 3, 2, 1.5, 1) }, HISTORY]
      const got = run(steps)
      assert.deepEqual(got.at(-2), got.at(-4))
      assert.deepEqual(got.at(-1), got.at(-3))
    }
  })

  it('erases or replaces as its first segment says, after another was taken back', () => {
    const held = [line([1, 1], [2, 1], 3), line([1, 1], [1, 2], 12)]
    const drag = [[1, 1], [1.8, 1], [1, 1], [1, 1.8]]
    assert.deepEqual(last([...held, { drag }]).line, { '1,1 2,1': 3, '1,1 1,2': 3 })
    const back = last([{ left: ROW }, { left: [[3, 1], [4, 1]] }, { drag: row(1, 2, 3, 4, 3) }])
    assert.deepEqual(back.line, { '3,1 4,1': 3 }, 'and goes on erasing')
  })

  it('draws nothing along the frame when it goes out across it, and no segment out of it', () => {
    assert.deepEqual(last([{ drag: [[0, 2], [-0.4, 2], [-0.8, 2.05], [-1.2, 2.05]] }]), EMPTY)
    assert.deepEqual(last([{ drag: [[1, 2], [0.2, 2], [-0.4, 2], [-0.8, 2]] }]), segment('line', '0,2', '1,2'))
    assert.deepEqual(last([{ drag: [[0.5, 0.5], [0.5, -0.3], [0.5, -0.8], [0.5, -1.3]] }]), segment('lineE', '0.5,-0.5', '0.5,0.5'))
    const besideTheFrame = [[0.5, -0.5], [1.5, -0.5], [1.5, -1.3], [2.3, -1.3]]
    assert.deepEqual(last([{ drag: besideTheFrame }]), edges({ '0.5,-0.5 1.5,-0.5': 3, '1.5,-0.5 2.5,-0.5': 3 }), 'and goes on along the frame')
  })

  it('leaves nothing when it goes out and back beside its own way, at any slant', () => {
    const drags = Array.from({ length: 72 }, (_, i) => i * 5).flatMap((degrees) => [[5, 5], [5.3, 4.8], [4.75, 5.4], [5.45, 5.45]].map(([x, y]) => {
      const [across, down] = [Math.cos, Math.sin].map((of) => of(degrees * Math.PI / 180))
      const out = Array.from({ length: 15 }, (_, i) => [x + i * 0.25 * across, y + i * 0.25 * down])
      return [...out, ...out.toReversed().map(([a, b], i) => i === 14 ? [a, b] : [a - 0.15 * down, b + 0.15 * across])]
    }))
    const got = run(drags.flatMap((drag) => [{ drag }, HISTORY, { undo: true }]))
    const left = drags.filter((_, i) => got[3 * i + 1][0] !== 0 || Object.keys(got[3 * i].line).length || got[3 * i].lineE)
    assert.deepEqual(left.map((drag) => [drag[0], drag[1]]), [])
  })

  it('closes a triangle, and a square of four cells', () => {
    const along = (...corners) => corners.slice(1).flatMap((to, i) => Array.from({ length: 8 }, (_, step) => corners[i].map((at, axis) => at + (to[axis] - at) * step / 8))).concat([corners.at(-1)])
    assert.deepEqual(Object.keys(last([{ drag: along([1, 1], [2, 1], [2, 2], [1, 1]) }]).line).sort(), ['1,1 2,1', '1,1 2,2', '2,1 2,2'])
    assert.equal(Object.keys(last([{ drag: along([1, 1], [2, 1], [2, 2], [1, 2], [1, 1]) }]).line).length, 4)
    const past = along([1, 1], [2, 1], [2, 2], [1, 2], [1, 1], [2, 0], [1.3, 1.05])
    assert.equal(Object.keys(last([{ drag: past }]).line).length, 4, 'and keeps it when the finger goes on past it and back')
  })

  it('draws into no cell the page hides, and along the frame beside them, from over them too', () => {
    const hide = [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]
    for (const kind of ['both', 'lines']) {
      assert.deepEqual(last([{ hide }, { kind }, { drag: [[1.32, 2], [0.95, 2], [0.57, 2]] }]).line, {}, kind)
    }
    assert.deepEqual(last([{ hide }, { kind: 'lines' }, { drag: [[0.3, 2], [0.7, 2], [1.05, 2]] }]).line, {}, 'nor from one')
    const drawn = edges({ '0.5,0.5 0.5,1.5': 3, '0.5,1.5 0.5,2.5': 3 })
    assert.deepEqual(last([{ hide }, { drag: [[0.45, 0.5], [0.4, 0.9], [0.4, 1.3], [0.4, 1.8], [0.4, 2.3]] }]), drawn)
  })

  it('leaves a given line and a given edge alone', () => {
    const given = [line([1, 1], [2, 1], 8, 'pu_q'), edge([1.5, 1.5], [2.5, 1.5], 8, 'pu_q')]
    const got = run([...given, { drag: ROW }, { undo: true }, { drag: EDGE_ROW }, { drag: row(1, 2) }, HISTORY])
    assert.deepEqual(got[2].line, { '2,1 3,1': 3 })
    assert.deepEqual(got[4].lineE, { '2.5,1.5 3.5,1.5': 3 })
    assert.deepEqual(got[5], got[4])
    assert.equal(got[6][0], 1)
  })

  it('is taken back whole by a second finger, after a segment was taken back too', () => {
    const got = run([line([1, 1], [2, 1], 12), HISTORY, { drag: row(1, 2, 3, 4, 3), takenBack: true }, HISTORY])
    assert.deepEqual([got[2], got[3]], [got[0], got[1]])
  })

  it('draws no more after an Undo under it', () => {
    assert.deepEqual(last([{ drag: row(1, 2, 3, 4), undoAt: 2 }]), EMPTY)
  })

  it('marks as a tap when it never left its start, and marks nothing when it came back', () => {
    assert.deepEqual(last([{ drag: row(1, 1.3, 1) }]).symbol, { '1,1': symbol(1, 'ox_E') })
    assert.deepEqual(last([{ drag: row(1, 1.8, 1) }]), EMPTY)
    const given = line([1, 1], [2, 1], 8, 'pu_q')
    assert.deepEqual(last([given, { drag: row(1, 1.8, 1) }]).symbol, {}, 'over a given line, where it drew nothing')
  })
})

// The places of a drag through `corners`, `off` them all the way, a quarter of a cell apart, as board-touch.js sends them.
const wayThrough = (corners, off = [0, 0]) => corners.slice(1).flatMap((to, i) => {
  const count = Math.ceil(Math.hypot(...to.map((at, axis) => at - corners[i][axis])) / 0.25)
  return Array.from({ length: count }, (_, step) => corners[i].map((at, axis) => at + (to[axis] - at) * step / count))
}).concat([corners.at(-1)]).map((place) => place.map((at, axis) => at + off[axis]))
const flipsIn = (kinds) => kinds.filter((kind, i) => kind && kinds[i - 1] && kind !== kinds[i - 1]).length
const kindDrawn = ({ line, lineE = {} }) => ['line', 'lineE'].filter((_, i) => Object.keys([line, lineE][i]).length).join('+')

describe('the kind a finger\'s drag draws, judged by its whole way', () => {
  const rowOf = (feature, y, from, to) => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [`${from + i},${y} ${from + i + 1},${y}`, 3]))

  it('turns from an edge into a line, or a line into an edge, when it goes on clearly as the other, in one undo step', () => {
    const intoLine = { drag: wayThrough([[1.45, 1.45], [2, 2], [7, 2]]) }
    const intoEdge = { drag: wayThrough([[1.05, 1.05], [1.5, 1.5], [6.5, 1.5]]) }
    for (const [drag, kinds, drawn] of [
      [intoLine, ['lineE', 'line'], { ...EMPTY, line: { '1,1 2,2': 3, ...rowOf('line', 2, 2, 7) } }],
      [intoEdge, ['line', 'lineE'], edges(rowOf('lineE', 1.5, 1.5, 6.5))]
    ]) {
      const [seen] = run([{ ...drag, watch: true }])
      assert.deepEqual([seen.find(Boolean), seen.at(-1)], kinds)
      const [board, undone, history] = run([drag, { undo: true }, { history: true }])
      assert.deepEqual([board, undone, history[0]], [drawn, EMPTY, 0])
    }
  })

  it('draws bends of either kind through the cells or corners it goes by, from beside them all the way', () => {
    const bends = [[1, 1], [4, 1], [4, 3], [2, 3], [2, 5]]
    const segments = (shift) => bends.slice(1).flatMap((to, i) => {
      const [from, way] = [bends[i], to.map((at, axis) => Math.sign(at - bends[i][axis]))]
      return Array.from({ length: Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) }, (_, step) => [step, step + 1].map((far) => from.map((at, axis) => at + way[axis] * far + shift)))
    }).map((ends) => ends.toSorted((a, b) => a[1] - b[1] || a[0] - b[0]).join(' ')).sort()
    for (const off of [[0.2, 0.2], [-0.25, 0.15], [0.1, -0.3]]) {
      assert.deepEqual(Object.keys(last([{ drag: wayThrough(bends, off) }]).line).sort(), segments(0), `line, ${off}`)
      const corners = bends.map((place) => place.map((at) => at + 0.5))
      const drawn = last([{ drag: wayThrough(corners, off) }])
      assert.deepEqual([Object.keys(drawn.lineE).sort(), drawn.line], [segments(0.5), {}], `edge, ${off}`)
    }
  })

  it('tells by the way after the first segment, which alone fits the other kind', () => {
    const drag = [[1.3, 1.3], [1.6, 1.3], [2.05, 1.3], [2.3, 1.1], [2.6, 1], [3, 1], [3.5, 1], [4, 1]]
    assert.equal(kindDrawn(last([{ drag: drag.slice(0, 3) }])), 'lineE')
    assert.equal(kindDrawn(last([{ drag }])), 'line')
  })

  it('does not flicker while the finger is held or trembles, wherever that is, and settles in the end on a close call', () => {
    const TREMBLE = 0.07 // 3 px in a cell of 43
    const wrong = []
    for (const off of [0.15, 0.2, 0.22, 0.24, 0.25, 0.26, 0.28, 0.3]) {
      for (const far of [0.8, 1, 1.25, 1.5, 1.75, 2, 2.3]) {
        const drag = wayThrough([[1, 1], [1 + far, 1]], [off, off])
        const [x, y] = drag.at(-1)
        const trembles = Array.from({ length: 40 }, (_, i) => [x + TREMBLE * Math.cos(i * 2.4), y + TREMBLE * Math.sin(i * 2.4)])
        const flips = flipsIn(run([{ drag: [...drag, ...trembles], watch: true }])[0].slice(drag.length - 2))
        if (flips > 1) wrong.push([off, far, flips])
      }
    }
    assert.deepEqual(wrong, [])
    const [long] = run([{ drag: wayThrough([[0, 1], [8.5, 1]], [0.25, 0.25]), watch: true }])
    assert.equal(flipsIn(long.slice(-10)), 0)
  })

  it('leaves the lines and edges already there as they were but for those of the kind it ends as', () => {
    const held = [line([2, 2], [3, 2], 12), line([4, 2], [5, 2], 3), edge([1.5, 1.5], [2.5, 1.5], 3), edge([2.5, 1.5], [3.5, 1.5], 13)]
    const drag = wayThrough([[1.45, 1.45], [2.45, 1.5], [3, 2], [7, 2]])
    assert.ok(run([{ drag, watch: true }])[0].includes('lineE'), 'it draws edges on the way')
    const steps = run([...held, { drag }, { undo: true }])
    const [before, after, undone] = steps.slice(-3)
    assert.deepEqual([after.lineE, undone], [before.lineE, before])
    assert.deepEqual(after.line, { ...before.line, '1,1 2,1': 3, '2,1 3,2': 3, '3,2 4,2': 3, '5,2 6,2': 3, '6,2 7,2': 3 })
  })

  it('is taken back whole by a second finger after a flip, and draws no more after an Undo under it', () => {
    const drag = wayThrough([[1.45, 1.45], [2, 2], [7, 2]])
    const got = run([line([2, 2], [3, 2], 12), { history: true }, { drag, takenBack: true }, { history: true }, { drag, undoAt: 20 }])
    assert.deepEqual([got[2], got[3], got[4]], [got[0], got[1], got[0]])
  })

  it('leaves nothing when it slides all the way back after a flip', () => {
    const out = wayThrough([[1.45, 1.45], [2, 2], [7, 2]])
    const [board, history] = run([{ drag: [...out, ...out.toReversed()] }, { history: true }])
    assert.deepEqual([board, history], [EMPTY, [0, 0, 0]])
    // Back at its start the path as a line is taken away whole before the one as an edge, which has more segments.
    const slant = [[6.9, 5.15], [7.05, 5.35], [7.1, 5.6], [7.1, 5.85], [7.1, 5.9], [7.05, 5.7], [7.1, 5.35], [6.9, 5.15]]
    assert.deepEqual(last([{ drag: slant }]), EMPTY)
  })

  it('takes at most 8 ms a move on a long drag over a 30 by 30 board', () => {
    const slowest = inEngine(Object.assign(loadEngine(), { performance }), () => {
      pu = make_class('square', { ...newgrid_form(), size1: 30, size2: 30 })
      pu.reset_frame()
      pu.redraw = () => {} // the page draws once for all the places of a touch event
      pu.mode.qa = 'pu_a'
      pu.mode_set('combi')
      pu.subcombimode('pen', true)
      const { x, y } = pu.point[pu.conflicts.xy_to_index(0, 0)]
      const act = (mode, [across, down]) => {
        const at = [x + across * pu.size, y + down * pu.size]
        const start = performance.now()
        pu.fingerevent(mode, ...at, pu.finger_point(mode, ...at, pu.nearest_on_grid(...at, pu.type)))
        return performance.now() - start
      }
      const places = []
      for (let row = 0; row < 28; row += 2) {
        const across = Array.from({ length: 113 }, (_, i) => i * 0.25)
        if (row % 4) across.reverse()
        places.push(...across.map((at) => [at, row]), ...[0.5, 1, 1.5].map((down) => [across.at(-1), row + down]))
      }
      pu.start_finger()
      act('down_left', places[0])
      const moves = places.slice(1).map((place) => act('move', place))
      // The whole path taken off the board and drawn as the other kind, as a flip at the end of the drag does.
      const [lines, edges] = pu.pen_drag.tracks
      const flips = [edges, lines, edges, lines, edges].map((track) => {
        const start = performance.now()
        pu.pen_draw_track(track)
        return performance.now() - start
      })
      // Not the slowest itself, which a busy machine makes.
      return { move: moves.sort((a, b) => b - a)[Math.floor(moves.length / 100)], flip: flips.sort((a, b) => a - b)[2] }
    })
    assert.ok(slowest.move < 8 && slowest.flip < 8, JSON.stringify(slowest))
  })
})

describe('the kind a finger\'s next drag leans to', () => {
  const lineDrag = { drag: wayThrough([[1, 6], [4, 6]]) }
  const edgeDrag = { drag: wayThrough([[1.5, 6.5], [4.5, 6.5]]) }
  // Close calls, which each lean draws as its own kind. With no lean the first is a line and the second an edge.
  const NEAR_LINE = { drag: wayThrough([[1, 1], [4, 1]], [0.23, 0.23]) }
  const NEAR_EDGE = { drag: wayThrough([[1, 1], [4, 1]], [0.27, 0.27]) }
  const UNDO = { undo: true }
  // The kind `close` adds to the board after `steps`.
  const kindAfter = (steps, close, options) => {
    const [before, after] = run([...steps, close], options).slice(-2)
    const added = (feature) => Object.keys(after[feature] ?? {}).some((key) => !(key in (before[feature] ?? {})))
    return ['line', 'lineE'].filter(added).join('+')
  }
  const NOTHING = { left: [[8, 8], [8, 8]] }

  it('is none on a board no finger has drawn on, a newly opened one too', () => {
    assert.deepEqual([kindAfter([NOTHING], NEAR_LINE), kindAfter([NOTHING], NEAR_EDGE)], ['line', 'lineE'])
    assert.equal(kindAfter([edgeDrag, { fresh: true }, NOTHING], NEAR_LINE), 'line')
    assert.equal(kindAfter([lineDrag, { fresh: true }, NOTHING], NEAR_EDGE), 'lineE')
  })

  it('is the kind drawn last, with either tool and whatever the Drag key said, and loses to a clear drag', () => {
    assert.deepEqual([kindAfter([lineDrag], NEAR_EDGE), kindAfter([edgeDrag], NEAR_LINE)], ['line', 'lineE'])
    assert.deepEqual([kindAfter([edgeDrag, lineDrag], NEAR_EDGE), kindAfter([lineDrag, edgeDrag], NEAR_LINE)], ['line', 'lineE'])
    assert.equal(kindAfter([{ pick: 'pendash' }, edgeDrag, { pick: 'pen' }], NEAR_LINE), 'lineE')
    assert.equal(kindAfter([{ kind: 'edges' }, lineDrag, { kind: 'both' }], NEAR_LINE), 'lineE')
    const clear = [0, 0.5].map((shift) => ({ drag: wayThrough([[1, 1], [4, 1]], [shift + 0.1, shift + 0.1]) }))
    assert.deepEqual([kindAfter([edgeDrag], clear[0]), kindAfter([lineDrag], clear[1])], ['line', 'lineE'])
  })

  it('stays after a tap, a mouse\'s drag, another tool\'s drag, and a finger\'s drag that drew nothing or was taken back', () => {
    const given = edge([5.5, 8.5], [6.5, 8.5], 3, 'pu_q')
    for (const [name, steps] of Object.entries({
      tap: [{ tap: [7, 7] }],
      mouse: [{ left: EDGE_ROW }],
      'Draw arrows': [{ pick: 'penarrow' }, { drag: [[6, 7], [7, 7], [8, 7]] }, { pick: 'pen' }],
      'slid back': [{ drag: [[5.5, 7.5], [6.5, 7.5], [5.5, 7.5]] }],
      'taken back': [{ ...edgeDrag, takenBack: true }],
      'over a given': [given, { drag: [[5.5, 8.5], [6, 8.5], [6.4, 8.5]] }],
      'undone under the finger': [{ ...edgeDrag, undoAt: 8 }]
    })) {
      assert.equal(kindAfter([lineDrag, ...steps], NEAR_EDGE), 'line', name)
    }
  })

  it('turns to the other kind on an Undo of the drag just drawn, and no further', () => {
    assert.equal(kindAfter([lineDrag, UNDO], NEAR_LINE), 'lineE')
    assert.equal(kindAfter([edgeDrag, UNDO], NEAR_EDGE), 'line')
    assert.equal(kindAfter([edgeDrag, lineDrag, UNDO, UNDO], NEAR_LINE), 'lineE')
    assert.equal(kindAfter([lineDrag, UNDO, { redo: true }, UNDO], NEAR_LINE), 'lineE')
    assert.equal(last([NEAR_LINE, UNDO, NEAR_LINE]).lineE !== undefined, true, 'the same way again')
  })

  it('does not turn on an Undo after anything else between', () => {
    for (const [name, steps] of Object.entries({
      'a tap': [{ tap: [7, 7] }, UNDO, UNDO],
      'a tap undone alone': [{ tap: [7, 7] }, UNDO],
      'an entry undone alone': [{ entry: [7, 7] }, UNDO],
      'a mouse\'s line': [{ left: ROW }, UNDO, UNDO],
      'a drag that drew nothing': [{ drag: [[5, 7], [6, 7], [5, 7]] }, UNDO],
      'another tool': [{ pick: 'star' }, { pick: 'pen' }, UNDO]
    })) {
      assert.equal(kindAfter([lineDrag, ...steps], NEAR_EDGE), 'line', name)
    }
  })
})

describe('what a finger\'s drag draws, chosen', () => {
  const PLACES_IN_A_CELL = [-0.45, -0.2, 0.05, 0.3].flatMap((x) => [-0.4, -0.15, 0.1, 0.45].map((y) => [3 + x, 3 + y]))
  const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]]

  for (const [kind, feature, none] of [['lines', 'line', 'lineE'], ['edges', 'lineE', 'line']]) {
    it(`${kind}: draws that kind alone from every place in a cell, with both tools`, () => {
      for (const submode of ['pen', 'pendash']) {
        for (const from of PLACES_IN_A_CELL) {
          const drags = WAYS.flatMap(([x, y]) => [{ drag: [0, 0.25, 0.5, 0.75].map((far) => [from[0] + x * far, from[1] + y * far]) }, { undo: true }])
          const got = run([{ kind }, ...drags], { submode }).filter((_, i) => i % 2)
          assert.deepEqual(got.map((board) => [Object.keys(board[feature] ?? {}).length, Object.keys(board[none] ?? {}).length]), WAYS.map(() => [1, 0]), `${submode} from ${from}`)
        }
      }
    })
  }

  it('waits no longer on a slant with Edges, which has no diagonals', () => {
    const slant = [[1.5, 1.5], [1.8, 1.71], [1.5 + 0.71 * Math.cos(0.6), 1.5 + 0.71 * Math.sin(0.6)]]
    assert.deepEqual(last([{ kind: 'edges' }, { drag: slant }]), edges({ '1.5,1.5 2.5,1.5': 3 }))
    assert.deepEqual(last([{ drag: slant }]), EMPTY)
  })

  it('leaves a tap by the Tap rule, the mouse\'s drag and Draw arrows as they are', () => {
    for (const kind of ['lines', 'edges']) {
      assert.deepEqual(last([{ kind }, { tap: [2.4, 2.4] }]).symbol, { '2.5,2.5': RING })
      assert.deepEqual(last([{ kind }, { left: ROW }, { left: EDGE_ROW }]), { ...edges(edgeLines(3)), line: rowLines(3) })
      assert.deepEqual(last([{ kind }, { drag: ROW }], arrows()), ARROW_ROW)
    }
  })
})

describe('a finger with a pen', () => {
  it('places the chosen mark at the nearest place, a dot in a cell only, and clears it on a second tap', () => {
    const got = run([{ tap: [2.45, 2] }, { tap: [2.45, 2] }, { choose: 'cross' }, { tap: [2.4, 2.4] }, { choose: 'dot' }, { tap: [2.45, 2] }])
    assert.deepEqual(got[0], { line: {}, symbol: { '2.5,2': RING } })
    assert.deepEqual(got[1], EMPTY)
    assert.deepEqual(got[3].symbol, { '2.5,2.5': CORNER_CROSS })
    assert.deepEqual(got[5].symbol, { '2.5,2.5': CORNER_CROSS, '2,2': symbol(12, 'circle_SS') })
  })

  it('leaves a given mark as it is', () => {
    const given = { put: ['pu_q', 'symbol', [[2, 2]], symbol(2, 'star')] }
    assert.deepEqual(last([given, { tap: [2, 2] }]), { ...EMPTY, given: { symbol: { '2,2': symbol(2, 'star') } } })
  })

  it('with Combo, steps the marks of the place tapped', () => {
    const got = run([{ choose: 'combo' }, { tap: [2.5, 2] }, { tap: [2.5, 2] }, { tap: [2.5, 2] }])
    assert.deepEqual(got.slice(1), [{ line: { '2.5,2': 98 }, symbol: {} }, { line: {}, symbol: { '2.5,2': RING } }, EMPTY])
  })

  it('draws a line with a drag', () => {
    assert.deepEqual(last([{ drag: ROW }], { submode: 'pendash' }), { line: rowLines(12), symbol: {} })
  })
})

describe('a board with a pen in use', () => {
  // The board's tool in both modes, as `[submode, style]`, after `write`, and the link it wrote.
  function written ({ write }) {
    pu.ondown_key = 'mousedown'
    for (const [layer, submode] of [['pu_q', 'pendash'], ['pu_a', 'pen']]) {
      pu.mode.qa = layer
      pu.mode_set('combi')
      pu.subcombimode(submode, true)
    }
    const key = [pu.conflicts.xy_to_index(1, 1), pu.conflicts.xy_to_index(2, 1)].join()
    pu.pu_q.line[key] = 12
    pu.pu_q.symbol[pu.conflicts.xy_to_index(3, 3)] = [1, 'circle_SS', 2]
    pu.pu_a.line[key] = 3
    pu.pu_q.lineE[pu.point[pu.conflicts.xy_to_index(4, 4)].surround.slice(0, 2).sort((a, b) => a - b).join()] = 13
    const link = pu[write]()
    return { link, tools: [pu.mode.pu_q.combi.slice(0, 2), pu.mode.pu_a.combi.slice(0, 2)] }
  }

  const textOf = (context, link) => inEngine(context, (hash) => {
    const data = hash.split('&').find((part) => part.startsWith('p=')).slice(2)
    const text = new TextDecoder().decode(new Zlib.RawInflate(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))).decompress())
    return COMPRESS_SUB.reduceRight((out, [from, to]) => out.split(to).join(from), text)
  }, link.slice(link.indexOf('#') + 1))

  for (const write of ['maketext', 'maketext_duplicate', 'maketext_solve', 'maketext_compsolve', 'maketext_replay']) {
    it(`${write} names Line x in place of the pens, keeps the page's own tool, and opens here with the same lines, edges and marks`, async () => {
      const context = loadEngine()
      const { link, tools } = inEngine(context, written, { write })
      assert.deepEqual(tools, [['pendash', 12], ['pen', 3]])
      const text = textOf(context, link)
      assert.match(text, /linex/)
      assert.doesNotMatch(text, /"pen(dash)?"/)
      const opened = await openLink(link.slice(link.indexOf('#')))
      const board = inEngine(opened, () => ({ line: Object.values(pu.pu_q.line), symbol: Object.values(pu.pu_q.symbol), lineE: Object.values(pu.pu_q.lineE), tool: pu.mode[pu.mode.qa].combi[0] }))
      assert.deepEqual(board, { line: [12], symbol: [[1, 'circle_SS', 2]], lineE: [13], tool: 'linex' })
    })
  }
})

describe('a board written with Draw arrows in use', () => {
  it('names Line x and opens here with the same lines and arrowheads', async () => {
    const context = loadEngine()
    const link = inEngine(context, () => {
      pu.ondown_key = 'mousedown'
      pu.mode.qa = 'pu_q'
      pu.mode_set('combi')
      pu.subcombimode('penarrow', true)
      const num = (across, down) => pu.conflicts.xy_to_index(across, down)
      pu.pu_q.line[[num(1, 1), num(2, 1)].join()] = 3
      pu.pu_q.symbol[pu.re_combi_linedir_edge_between(num(1, 1), num(2, 1))] = [7, 'inequality', 2]
      return pu.maketext_duplicate()
    })
    const opened = await openLink(link.slice(link.indexOf('#')))
    const board = inEngine(opened, () => ({ line: Object.values(pu.pu_q.line), symbol: Object.values(pu.pu_q.symbol), tool: pu.mode[pu.mode.qa].combi[0] }))
    assert.deepEqual(board, { line: [3], symbol: [[7, 'inequality', 2]], tool: 'linex' })
  })
})

describe('picking a pen', () => {
  // The style of each tool picked in turn, after `chosen` styles are set on the tool they are picked with.
  function styles (picks) {
    pu.mode.qa = 'pu_a'
    pu.mode_set('combi')
    return picks.map(([submode, chosen]) => {
      pu.subcombimode(submode, true)
      if (chosen !== undefined) pu.stylemode_check('line', chosen)
      return pu.mode.pu_a.combi[1]
    })
  }

  it('leaves the other Composite tools\' style as it was, and keeps each pen\'s own', () => {
    const got = inEngine(loadEngine(), styles, [['linex', 8], ['pendash'], ['linex'], ['pendash', 13], ['pen'], ['pendash'], ['linex']])
    assert.deepEqual(got, [8, 12, 8, 13, 3, 13, 8])
  })
})

describe('the mouse moving with a pen', () => {
  function redraws () {
    pu.mode.qa = 'pu_a'
    pu.mode_set('combi')
    pu.subcombimode('pen', true)
    let drawn = 0
    pu.redraw = () => drawn++
    const { x, y } = pu.point[pu.conflicts.xy_to_index(2, 2)]
    pu.mouse_click = 0
    for (const dx of [0, 1, 2]) {
      pu.mouse_mode = 'move'
      pu.mouseevent(x + dx, y, pu.conflicts.xy_to_index(2, 2))
    }
    return drawn
  }

  it('draws the board no more while nothing changes', () => {
    assert.equal(inEngine(loadEngine(), redraws), 0)
  })
})

describe('the pens\' grids', () => {
  it('offers them on the square grids alone', () => {
    const grids = inEngine(loadEngine(), () => Object.entries(penpa_modes).filter(([, lists]) => ['pen', 'pendash', 'penarrow'].some((pen) => lists.combisub.includes(pen))).map(([grid]) => grid))
    assert.deepEqual(grids, ['square', 'sudoku', 'kakuro'])
  })
})
