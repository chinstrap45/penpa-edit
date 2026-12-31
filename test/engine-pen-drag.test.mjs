// A finger's drag with Draw and Draw dashed, on the engine: the Drag rule (GLOSSARY.md), which kind it draws and which the next leans to.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'
import { ARROW_ROW, arrows, edge, EDGE_PENS, EDGE_ROW, edgeLines, edges, EMPTY, last, line, RING, ROW, rowLines, run, symbol } from './pen-steps.mjs'

/* global pu:writable, make_class, newgrid_form, performance */

// The places of a drag through `corners`, `off` them all the way, a quarter of a cell apart, as board-touch.js sends them.
const wayThrough = (corners, off = [0, 0]) => corners.slice(1).flatMap((to, i) => {
  const count = Math.ceil(Math.hypot(...to.map((at, axis) => at - corners[i][axis])) / 0.25)
  return Array.from({ length: count }, (_, step) => corners[i].map((at, axis) => at + (to[axis] - at) * step / count))
}).concat([corners.at(-1)]).map((place) => place.map((at, axis) => at + off[axis]))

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

  it('keeps to its kind when it only wavers towards the other', () => {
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
    assert.deepEqual(Object.keys(last([{ drag: wayThrough([[1, 1], [2, 1], [2, 2], [1, 1]]) }]).line).sort(), ['1,1 2,1', '1,1 2,2', '2,1 2,2'])
    assert.equal(Object.keys(last([{ drag: wayThrough([[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]) }]).line).length, 4)
    const past = wayThrough([[1, 1], [2, 1], [2, 2], [1, 2], [1, 1], [2, 0], [1.3, 1.05]])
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

const lineDrag = { drag: wayThrough([[1, 6], [4, 6]]) }
const edgeDrag = { drag: wayThrough([[1.5, 6.5], [4.5, 6.5]]) }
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

  it('does not flicker while the finger is held or trembles, wherever that is, in large cells and small', () => {
    const wrong = []
    const offs = Array.from({ length: 11 }, (_, i) => 0.14 + i * 0.02)
    for (const [cell, tremble] of [[43, 0.07], [20, 0.15]]) { // 3 px in each
      const ways = offs.flatMap((off) => [-0.05, 0, 0.05].flatMap((more) =>
        [0.65, 0.7, 0.8, 1, 1.5, 2, 2.5].map((far) => wayThrough([[1, 1], [1 + far, 1]], [off, off + more]))))
      const drags = ways.map((way) => {
        const [x, y] = way.at(-1)
        return [...way, ...Array.from({ length: 40 }, (_, i) => [x + tremble * Math.cos(i * 2.4), y + tremble * Math.sin(i * 2.4)])]
      })
      run(drags.flatMap((drag) => [{ fresh: cell }, { drag, watch: true }])).filter((_, i) => i % 2).forEach((kinds, i) => {
        const flips = flipsIn(kinds.slice(ways[i].length - 1).filter(Boolean))
        if (flips > 1) wrong.push([cell, ...ways[i][0], ways[i].length, flips])
      })
    }
    assert.deepEqual(wrong, [])
  })

  it('turns at most five times in eight cells of a close call that never clears', () => {
    const drags = Array.from({ length: 26 }, (_, i) => wayThrough([[0, 1], [8.5, 1]], [0.2 + i * 0.004, 0.25]))
    const turns = run(drags.flatMap((drag) => [{ fresh: 38 }, { drag, watch: true }])).filter((_, i) => i % 2).map(flipsIn)
    assert.deepEqual(turns.filter((count) => count > 5), [])
    assert.ok(Math.max(...turns) > 1, 'some do turn back')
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
    // And the other way round, the edges having gained a corner on the first move back.
    const short = wayThrough([[4.53, 3.13], [5.47, 2.6], [4.53, 3.13]])
    assert.deepEqual([last([{ drag: short }]), last([edgeDrag, { undo: true }, lineDrag, { undo: true }, { drag: short }])], [EMPTY, EMPTY])
  })

  it('takes under 8 ms in 99 moves of 100 of a long drag over a 30 by 30 board, and in turning its whole path into the other kind', () => {
    const taken = inEngine(Object.assign(loadEngine(), { performance }), () => {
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
    assert.ok(taken.move < 8 && taken.flip < 8, JSON.stringify(taken))
  })
})

describe('the kind a finger\'s next drag leans to', () => {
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
    assert.equal(kindAfter([edgeDrag, { fresh: 38 }, NOTHING], NEAR_LINE), 'line')
    assert.equal(kindAfter([lineDrag, { fresh: 38 }, NOTHING], NEAR_EDGE), 'lineE')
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
      'taken back, and a mouse\'s drag': [{ ...edgeDrag, takenBack: true }, { left: [[6, 8], [7, 8]] }],
      'over a given': [given, { drag: [[5.5, 8.5], [6, 8.5], [6.4, 8.5]] }],
      'undone under the finger': [{ ...edgeDrag, undoAt: 8 }]
    })) {
      assert.equal(kindAfter([lineDrag, ...steps], NEAR_EDGE), 'line', name)
    }
  })

  it('is the kind of a drag that ended as the finger left the board', () => {
    assert.equal(kindAfter([{ ...edgeDrag, leaves: true }], NEAR_LINE), 'lineE')
  })

  it('turns to the other kind on an Undo of the drag just drawn, and no further', () => {
    assert.equal(kindAfter([lineDrag, UNDO], NEAR_LINE), 'lineE')
    assert.equal(kindAfter([edgeDrag, UNDO], NEAR_EDGE), 'line')
    assert.equal(kindAfter([edgeDrag, lineDrag, UNDO, UNDO], NEAR_LINE), 'lineE')
    assert.equal(kindAfter([lineDrag, UNDO, { redo: true }, UNDO], NEAR_LINE), 'lineE')
    assert.equal(kindDrawn(last([NEAR_LINE, UNDO, NEAR_LINE])), 'lineE', 'the same way again')
  })

  it('does not turn on an Undo after anything else between', () => {
    for (const [name, steps] of Object.entries({
      'a tap': [{ tap: [7, 7] }, UNDO, UNDO],
      'a tap undone alone': [{ tap: [7, 7] }, UNDO],
      'an entry undone alone': [{ entry: [7, 7] }, UNDO],
      'a mouse\'s line': [{ left: ROW }, UNDO, UNDO],
      'a drag that drew nothing': [{ drag: [[5, 7], [6, 7], [5, 7]] }, UNDO],
      'the Drag key': [{ kind: 'lines' }, { kind: 'both' }, UNDO],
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
    // And the other way round, the edges having gained a corner on the first move back.
    const short = wayThrough([[4.53, 3.13], [5.47, 2.6], [4.53, 3.13]])
    assert.deepEqual([last([{ drag: short }]), last([edgeDrag, { undo: true }, lineDrag, { undo: true }, { drag: short }])], [EMPTY, EMPTY])
  })

  it('leaves a tap by the Tap rule, the mouse\'s drag and Draw arrows as they are', () => {
    for (const kind of ['lines', 'edges']) {
      assert.deepEqual(last([{ kind }, { tap: [2.4, 2.4] }]).symbol, { '2.5,2.5': RING })
      assert.deepEqual(last([{ kind }, { left: ROW }, { left: EDGE_ROW }]), { ...edges(edgeLines(3)), line: rowLines(3) })
      assert.deepEqual(last([{ kind }, { drag: ROW }], arrows()), ARROW_ROW)
    }
  })
})
