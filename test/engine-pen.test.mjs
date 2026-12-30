// Pen and Pen dashed on the engine (#1277): a mouse's drags and clicks, a finger's marks, and the links a board with them writes.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine, openLink } from './engine-node.mjs'

/* global pu, penpa_modes, Zlib, COMPRESS_SUB */

// Runs in the engine: with `submode` on `layer`, does `steps` in order. A step is `left` or `right`, the places the mouse passes
// through while the button is down, [x, y] in cells from the centre of the top left cell (one place is a click); `tap` or `drag`,
// the same for a finger; `choose`, a finger's mark; `undo`; `put`, [layer, feature, key, value] written by hand, a `key` as places;
// `press`, the right button down and left there; `hover`, the mouse moved there with no button; `pick`, another Composite tool; or
// `custom`, Custom Colors on.
// Returns after each step the layer, as { feature: { places: value } }.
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
  return steps.map(({ left, right, tap, drag, choose, undo, put, press, hover, pick, custom }) => {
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
      pu.start_finger()
      act('down_left', drag[0])
      drag.slice(1).forEach((place) => act('move', place))
      act('up', drag.at(-1))
    } else if (press) {
      pu.mouse_click_last = 2
      send('down_right', 2, press)
    } else if (hover) send('move', 0, hover)
    else if (pick) pu.subcombimode(pick, true)
    else if (custom) pu.custom_colors_on = true
    else if (choose) pu.choose_finger_mark(submode, choose)
    else if (undo) pu.undo()
    else {
      const [on, feature, places, value] = put
      pu[on][feature][keyOf(places)] = value
    }
    return Object.fromEntries(['line', 'symbol'].map((feature) => [feature, Object.fromEntries(Object.entries(pu[layer][feature])
      .map(([key, value]) => [key.split(',').map(nameOf).join(' '), value]))]))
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
    assert.deepEqual(last([given, { left: ROW }]).line, { '2,1 3,1': 3 })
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
    assert.deepEqual(last([given, { left: [[2, 2]] }]), EMPTY)
    const own = { put: ['pu_a', 'symbol', [[3, 3]], symbol(2, 'star')] }
    assert.deepEqual(last([own, { left: [[3, 3]] }]).symbol, { '3,3': symbol(2, 'star') })
  })
})

describe('a pen\'s clicks on a place something else holds', () => {
  it('keeps another tool\'s symbol on an edge that holds an x too', () => {
    const held = [{ put: ['pu_a', 'line', [[2.5, 2]], 98] }, { put: ['pu_a', 'symbol', [[2.5, 2]], symbol(5, 'inequality')] }]
    assert.deepEqual(last([...held, { left: [[2.5, 2]] }]), { line: { '2.5,2': 98 }, symbol: { '2.5,2': symbol(5, 'inequality') } })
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
    assert.deepEqual(got.at(-2), EMPTY)
    assert.deepEqual(got.at(-1), got.at(-3))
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
    assert.deepEqual(last([given, { tap: [2, 2] }]), EMPTY)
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
    const link = pu[write]()
    return { link, tools: [pu.mode.pu_q.combi.slice(0, 2), pu.mode.pu_a.combi.slice(0, 2)] }
  }

  const textOf = (context, link) => inEngine(context, (hash) => {
    const data = hash.split('&').find((part) => part.startsWith('p=')).slice(2)
    const text = new TextDecoder().decode(new Zlib.RawInflate(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))).decompress())
    return COMPRESS_SUB.reduceRight((out, [from, to]) => out.split(to).join(from), text)
  }, link.slice(link.indexOf('#') + 1))

  for (const write of ['maketext', 'maketext_duplicate', 'maketext_solve', 'maketext_compsolve', 'maketext_replay']) {
    it(`${write} names Line x in place of the pens, keeps the page's own tool, and opens here with the same lines and marks`, async () => {
      const context = loadEngine()
      const { link, tools } = inEngine(context, written, { write })
      assert.deepEqual(tools, [['pendash', 12], ['pen', 3]])
      const text = textOf(context, link)
      assert.match(text, /linex/)
      assert.doesNotMatch(text, /"pen(dash)?"/)
      const opened = await openLink(link.slice(link.indexOf('#')))
      const board = inEngine(opened, () => ({ line: Object.values(pu.pu_q.line), symbol: Object.values(pu.pu_q.symbol), tool: pu.mode[pu.mode.qa].combi[0] }))
      assert.deepEqual(board, { line: [12], symbol: [[1, 'circle_SS', 2]], tool: 'linex' })
    })
  }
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
    const grids = inEngine(loadEngine(), () => Object.entries(penpa_modes).filter(([, lists]) => lists.combisub.includes('pen') || lists.combisub.includes('pendash')).map(([grid]) => grid))
    assert.deepEqual(grids, ['square', 'sudoku', 'kakuro'])
  })
})
