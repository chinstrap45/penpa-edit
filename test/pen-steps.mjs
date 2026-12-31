// What the tests of the pens do on the engine's board, and what they expect there.
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu:writable, make_class, Puzzle, tinycolor, UserSettings */

// Runs in the engine: with `submode` on `layer`, does `steps` in order. A step is `left` or `right`, the places the mouse passes
// through while the button is down, [x, y] in cells from the centre of the top left cell (one place is a click); `tap` or `drag`,
// the same for a finger; `choose`, a finger's mark; `undo`; `put`, [layer, feature, key, value] written by hand, a `key` as places;
// `press`, the right button down and left there; `hover`, the mouse moved there with no button; `pick`, another Composite tool; or
// `custom`, Custom Colors on, with a colour picked when it names one; `kind`, what a finger's drag draws; or `hide`, the cells the page hides. A `drag` `takenBack` is taken
// back in place of its release, and `undoAt` is the place it has reached when Undo is pressed; `watch` returns the kinds on the board after
// each of its places instead, and one that `leaves` ends as the finger goes off the board. `redo`; `fresh`, a new board,
// its cells so many pixels wide; and `entry`, a number put in a cell with no press.
// Returns after each step the layer, as { feature: { places: value } }, `lineE` only where it holds something, and while solving, as
// `given`, the features of the given layer that hold something. After `history`, returns how many entries Undo, Redo and the replay have.
function useMouse ({ submode, style, layer, steps }) {
  pu.mode.qa = layer
  pu.mode_set('combi')
  pu.subcombimode(submode, true)
  if (style !== undefined) pu.stylemode_check('line', style)
  pu.ondown_key = 'mousedown'
  let origin = pu.point[pu.conflicts.xy_to_index(0, 0)]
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
  return steps.map(({ left, right, tap, drag, choose, undo, put, press, hover, pick, custom, kind, takenBack, undoAt, watch, history, hide, redo, fresh, entry, leaves }) => {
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
      else if (leaves) send('out', 0, [0, 0])
      else act('up', drag.at(-1))
      if (watch) return kinds
    } else if (kind) pu.choose_drag_kind(kind)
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
      UserSettings.displaysize = fresh
      pu = make_class('square', { size1: 10, size2: 10, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
      pu.reset_frame()
      pu.mode.qa = layer
      pu.mode_set('combi')
      pu.subcombimode(submode, true)
      origin = pu.point[pu.conflicts.xy_to_index(0, 0)]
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

export const run = (steps, { submode = 'pen', style, layer = 'pu_a' } = {}) =>
  inEngine(loadEngine(), useMouse, { submode, style, layer, steps })
export const last = (steps, options) => run(steps, options).at(-1)
export const EMPTY = { line: {}, symbol: {} }
export const ROW = [[1, 1], [2, 1], [3, 1]]
export const rowLines = (style) => ({ '1,1 2,1': style, '2,1 3,1': style })
export const symbol = (version, name) => [version, name, 2]
export const RING = symbol(1, 'circle_SS')
export const line = (from, to, style, layer = 'pu_a') => ({ put: [layer, 'line', [from, to], style] })
// Draw arrows (#1278). An arrowhead's version is the way it points: 5 left, 6 up, 7 right, 8 down.
export const head = (version) => symbol(version, 'inequality')
export const RIGHT = 7
export const arrows = (submode = 'penarrow') => ({ submode })
export const ARROW_ROW = { line: rowLines(3), symbol: { '1.5,1': head(RIGHT), '2.5,1': head(RIGHT) } }
// Places along grid lines: corners lie half way between the cells' centres.
export const EDGE_ROW = [[1.5, 1.5], [2.5, 1.5], [3.5, 1.5]]
export const edgeLines = (style) => ({ '1.5,1.5 2.5,1.5': style, '2.5,1.5 3.5,1.5': style })
export const edges = (lineE) => ({ ...EMPTY, lineE })
export const edge = (from, to, style, layer = 'pu_a') => ({ put: [layer, 'lineE', [from, to], style] })
// [submode, its edges' style, another style of its kind, a style of the other kind].
export const EDGE_PENS = [['pen', 3, 8, 12], ['pendash', 13, 12, 3]]
