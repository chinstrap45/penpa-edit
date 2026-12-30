// Undo, colour, replay, layer and answer-check faults of the edit handlers (#1065, #1298).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu, cell, drag, multicolor */

// Runs in the engine: a number, shape and colour helpers over board coordinates (x, y), and the Move tool's own drag.
function defineHelpers () {
  globalThis.cell = (x, y) => pu.conflicts.xy_to_index(x, y)
  globalThis.multicolor = (layer, k, keys) => {
    pu.mode.qa = layer
    pu.mode[layer].edit_mode = 'multicolor'
    pu.selection = [k]
    for (const key of keys) pu.key_number(String(key))
    pu.selection = []
  }
  globalThis.drag = (layer, from, to, end = 'up') => {
    pu.mode.qa = layer
    pu.mode[layer].edit_mode = 'move'
    pu.mode[layer].move = ['1', 1]
    for (const [mouseMode, num] of [['down_left', from], ['move', to], [end, end === 'out' ? from : to]]) {
      pu.mouse_mode = mouseMode
      pu.mouse_move(0, 0, num)
    }
  }
}

function engineWithHelpers () {
  const engine = loadEngine()
  inEngine(engine, defineHelpers)
  return engine
}
const run = (body, given) => inEngine(engineWithHelpers(), body, given)

describe('the answer check on Multicolor cells', () => {
  function solveInEngine ({ option, stored, keys }) {
    const k = cell(2, 2)
    pu.answer_check.add(option)
    multicolor('pu_a', k, [1, 3])
    // A link made before the fix holds the colours in the order the setter pressed them.
    const answer = pu.make_solution()
    answer[0][0].splice(1, 2, ...stored)
    pu.solution = pu.multisolution ? answer : JSON.stringify(answer)
    delete pu.pu_a.surface[k]
    multicolor('pu_a', k, keys)
    pu.check_solution()
    return { surface: pu.pu_a.surface[k], solved: pu.sol_flag }
  }

  for (const option of ['sol_surface_exact', 'sol_or_surface_exact']) {
    for (const [name, stored] of [['in order', [1, 3]], ['in the wrong order', [3, 1]]]) {
      it(`accepts colours entered 3 then 1 against an answer stored ${name} (${option})`, () => {
        assert.deepEqual(run(solveInEngine, { option, stored, keys: [3, 1] }), { surface: [1, 3], solved: 1 })
      })
    }
  }

  it('accepts colours held in the wrong order by saved progress', () => {
    const solved = run(() => {
      const k = cell(2, 2)
      pu.answer_check.add('sol_surface_exact')
      pu.pu_a.surface[k] = [1, 3]
      pu.solution = JSON.stringify(pu.make_solution())
      pu.pu_a.surface[k] = [3, 1]
      pu.check_solution()
      return pu.sol_flag
    })
    assert.equal(solved, 1)
  })

  it('puts the colours a save holds in order for a check of several answers too', () => {
    const solved = run(() => {
      const k = cell(2, 2)
      pu.answer_check.add('sol_or_surface_exact')
      pu.pu_a.surface[k] = [1, 3]
      const answer = pu.make_solution()
      pu.solution = answer
      pu.pu_a.surface[k] = [3, 1]
      pu.check_solution()
      return { several: pu.multisolution, solved: pu.sol_flag }
    })
    assert.deepEqual(solved, { several: true, solved: 1 })
  })

  it('leaves a board unsolved when the answer it holds is not text', () => {
    const solved = run(() => {
      pu.solution = [[]]
      pu.check_solution()
      return pu.sol_flag
    })
    assert.equal(solved, 0)
  })

  it('refuses other colours', () => {
    assert.equal(run(solveInEngine, { option: 'sol_surface_exact', stored: [1, 3], keys: [1, 4] }).solved, 0)
  })
})

describe('a double-click in Multicolor', () => {
  it('selects by colour on a cell that has a digit and a colour', () => {
    const { selected, expected } = run(() => {
      const [both, sameColour, sameDigit] = [cell(1, 1), cell(2, 2), cell(3, 3)]
      for (const k of [both, sameDigit]) pu.pu_q.number[k] = ['5', 1, '1']
      for (const k of [both, sameColour]) pu.pu_q.surface[k] = 3
      pu.mode.qa = 'pu_q'
      pu.mode.pu_q.edit_mode = 'multicolor'
      pu.dblmouseevent(0, 0, both)
      return { selected: [...pu.selection].sort((a, b) => a - b), expected: [both, sameColour] }
    })
    assert.deepEqual(selected, expected)
  })
})

// Each side a row or column is added at, and how far that shifts a cell's (x, y).
const SIDES = [['resize_top', 0, 1], ['resize_bottom', 0, 0], ['resize_left', 1, 0], ['resize_right', 0, 0]]

describe('undo and redo after adding a row or column', () => {
  // `before` resizes between the edit and its undo; `between` between the undo and its redo.
  function moveInEngine ({ method, dx, dy, when }) {
    const from = () => cell(2, 2)
    const to = () => cell(4, 2)
    pu.pu_q.number[from()] = ['5', 1, '1']
    drag('pu_q', from(), to())
    let [x, y] = [0, 0]
    const resize = () => { pu[method](1); [x, y] = [dx, dy] }
    const where = () => Object.keys(pu.pu_q.number).map(Number)
    const expected = (cx) => [cell(cx + x, 2 + y)]
    if (when === 'before') resize()
    pu.undo()
    const undone = [where(), expected(2)]
    if (when === 'between') resize()
    pu.redo()
    return { undone, redone: [where(), expected(4)] }
  }

  // The thermometer is deleted by a click on its bulb.
  function thermoInEngine ({ method, dx, dy, when }) {
    const cells = () => [cell(2, 2), cell(3, 2), cell(4, 2)]
    pu.mode.qa = 'pu_q'
    pu.pu_q.thermo = [cells()]
    const bulb = cells()[0]
    pu.re_specialdown(bulb, 'thermo')
    pu.re_specialup(bulb, 'thermo')
    let [x, y] = [0, 0]
    const resize = () => { pu[method](1); [x, y] = [dx, dy] }
    const moved = () => cells().map((_, i) => cell(2 + i + x, 2 + y))
    if (when === 'before') resize()
    pu.undo()
    const undone = [JSON.parse(JSON.stringify(pu.pu_q.thermo)), [moved()]]
    if (when === 'between') resize()
    pu.redo()
    return { undone, redone: [pu.pu_q.thermo, [[]]] }
  }

  for (const [method, dx, dy] of SIDES) {
    for (const when of ['before', 'between']) {
      for (const [name, body] of [['a move', moveInEngine], ['a deleted thermometer', thermoInEngine]]) {
        it(`${name}: ${method}, resized ${when} the edit's undo and redo`, () => {
          const { undone, redone } = run(body, { method, dx, dy, when })
          assert.deepEqual(...undone)
          assert.deepEqual(...redone)
        })
      }
    }

    it(`undoes and redoes a thermometer drawn before ${method}`, () => {
      const { undone, redone, expected } = run(({ method, dx, dy }) => {
        pu.mode.qa = 'pu_q'
        pu.re_specialdown(cell(2, 2), 'thermo')
        pu.re_special(cell(3, 2), 'thermo')
        pu.re_specialup(cell(3, 2), 'thermo')
        pu[method](1)
        pu.undo()
        const undone = JSON.parse(JSON.stringify(pu.pu_q.thermo))
        pu.redo()
        return { undone, redone: pu.pu_q.thermo, expected: [[cell(2 + dx, 2 + dy), cell(3 + dx, 2 + dy)]] }
      }, { method, dx, dy })
      assert.deepEqual(undone, [])
      assert.deepEqual(redone, expected)
    })
  }
})

describe('the Move tool', () => {
  it('carries a shape\'s colour with it, through undo and redo', () => {
    const steps = run(() => {
      const [from, to] = [cell(2, 2), cell(4, 2)]
      pu.pu_q.symbol[from] = [1, 'circle_M', 2]
      pu.pu_q_col.symbol[from] = '#ff0000'
      const at = () => [from, to].map((k) => [Boolean(pu.pu_q.symbol[k]), pu.pu_q_col.symbol[k] ?? null])
      drag('pu_q', from, to)
      const moved = at()
      pu.undo()
      const undone = at()
      pu.redo()
      return [moved, undone, at()]
    })
    const atFrom = [[true, '#ff0000'], [false, null]]
    const atTo = [[false, null], [true, '#ff0000']]
    assert.deepEqual(steps, [atTo, atFrom, atTo])
  })

  it('clears a colour left at the cell an uncoloured item moves to', () => {
    const colour = run(() => {
      const [from, to] = [cell(2, 2), cell(4, 2)]
      pu.pu_q.symbol[from] = [1, 'circle_M', 2]
      pu.pu_q_col.symbol[to] = '#ff0000'
      drag('pu_q', from, to)
      return pu.pu_q_col.symbol[to] ?? null
    })
    assert.equal(colour, null)
  })

  it('replays an undone move as the item going back', () => {
    const { board, forward, backward, start, target } = run(() => {
      const [from, to] = [cell(2, 2), cell(4, 2)]
      pu.pu_a.number[from] = ['5', 2, '1']
      drag('pu_a', from, to)
      pu.undo()
      const board = Object.keys(pu.pu_a.number).map(Number)
      // The board as the replay starts it, then every replay entry played as Replay plays it.
      const entries = pu.pu_a.command_replay.__a.map((a, i) => [a, pu.pu_a_col.command_replay.__a[i]])
      pu.pu_a.number = { [from]: ['5', 2, '1'] }
      const at = () => Object.keys(pu.pu_a.number).map(Number)
      const forward = []
      for (const [entry, colour] of entries) {
        pu.pu_a.command_redo.push(entry)
        pu.pu_a_col.command_redo.push(colour)
        pu.redo(true)
        forward.push(at())
      }
      // Replay stepping backwards.
      const backward = []
      for (let i = 0; i < entries.length; i++) {
        pu.undo(true)
        backward.push(at())
      }
      return { board, forward, backward, start: from, target: to }
    })
    assert.deepEqual({ board, forward, backward }, { board: [start], forward: [[target], [start]], backward: [[target], [start]] })
  })

  for (const end of ['up', 'out']) {
    it(`writes a replay entry that moves the digit again (${end})`, () => {
      const { start, target, replayed } = run((end) => {
        const [from, to] = [cell(2, 2), cell(4, 2)]
        pu.pu_a.number[from] = ['5', 2, '1']
        drag('pu_a', from, to, end)
        const entry = pu.pu_a.command_replay.__a.at(-1)
        const colour = pu.pu_a_col.command_replay.__a.at(-1)
        // The board as the replay starts it, then the entry played as Replay plays it.
        pu.pu_a.number = { [from]: ['5', 2, '1'] }
        pu.pu_a.command_redo.push(entry)
        pu.pu_a_col.command_redo.push(colour)
        pu.redo(true)
        return { start: from, target: to, replayed: { entry: entry.slice(0, 3), cells: Object.keys(pu.pu_a.number).map(Number) } }
      }, end)
      assert.deepEqual(replayed, { entry: ['move', { number: start }, target], cells: [target] })
    })
  }
})

describe('cut and paste of a coloured cell', () => {
  function cutPasteInEngine ({ colour, over }) {
    const [from, to] = [cell(2, 2), cell(4, 2)]
    const paint = (k, c) => { pu.pu_q.surface[k] = 3; if (c) pu.pu_q_col.surface[k] = c }
    paint(from, colour)
    paint(to, over)
    pu.mode.qa = 'pu_q'
    const store = {}
    const event = { target: { id: '', tagName: 'CANVAS' }, clipboardData: { setData: (t, v) => { store[t] = v }, getData: (t) => store[t] || '' }, preventDefault () {} }
    const at = (k) => pu.pu_q_col.surface[k] ?? null
    pu.selection = [from]
    pu.cut_handler(event)
    const cut = at(from)
    pu.selection = [to]
    pu.paste_handler(event)
    const pasted = at(to)
    pu.undo()
    const pasteUndone = at(to)
    pu.undo()
    return { cut, pasted, pasteUndone, cutUndone: at(from) }
  }

  it('takes a shape\'s colour along', () => {
    const got = run(() => {
      const [from, to] = [cell(2, 2), cell(4, 2)]
      pu.pu_q.symbol[from] = [1, 'circle_M', 2]
      pu.pu_q_col.symbol[from] = '#ff0000'
      pu.mode.qa = 'pu_q'
      const store = {}
      const event = { target: { id: '', tagName: 'CANVAS' }, clipboardData: { setData: (t, v) => { store[t] = v }, getData: (t) => store[t] || '' }, preventDefault () {} }
      const at = (k) => pu.pu_q_col.symbol[k] ?? null
      pu.selection = [from]
      pu.cut_handler(event)
      const cut = at(from)
      pu.selection = [to]
      pu.paste_handler(event)
      const pasted = at(to)
      pu.undo()
      pu.undo()
      return { cut, pasted, cutUndone: at(from) }
    })
    assert.deepEqual(got, { cut: null, pasted: '#ff0000', cutUndone: '#ff0000' })
  })

  for (const [name, colour] of [['red', '#ff0000'], ['uncoloured', null]]) {
    it(`takes a ${name} cell's colour along`, () => {
      const got = run(cutPasteInEngine, { colour, over: '#0000ff' })
      assert.deepEqual(got, { cut: null, pasted: colour, pasteUndone: '#0000ff', cutUndone: colour })
    })
  }
})

describe('a Battleship press near a cell\'s edge, released just inside the next', () => {
  // `from` and `beside` are the marks the two cells hold before the press.
  function shortDrag ({ layer, from, beside }) {
    pu.mode.qa = layer
    pu.mode_set('combi')
    pu.subcombimode('battleship')
    const [a, b] = [cell(2, 2), cell(3, 2)]
    if (from) pu[layer].symbol[a] = from
    if (beside) pu[layer].symbol[b] = beside
    const marks = () => [a, b].map((k) => pu[layer].symbol[k] ?? null)
    const edge = (pu.point[a].x + pu.point[b].x) / 2
    const send = (action, x, num) => {
      pu.mouse_mode = action
      pu.mouseevent(x, pu.point[a].y, num)
    }
    send('down_left', edge - 1, a)
    send('move', edge + 1, b)
    send('up', edge + 1, b)
    const drawn = marks()
    const group = pu[layer].command_undo.__a.at(-1)[4] ?? 0
    const replayed = pu[layer].command_replay.__a.map((entry) => entry[1] === a)
    pu.undo()
    const undone = marks()
    pu.redo()
    return { drawn, undone, redone: marks(), group, replayed }
  }

  const ship = (version) => [version, 'battleship_B', 2]
  for (const layer of ['pu_q', 'pu_a']) {
    for (const [name, from, beside, drawn] of [
      ['an empty cell takes a ship', null, null, ship(2)],
      ['a ship\'s middle becomes a circle', ship(2), null, ship(1)],
      ['a circle becomes a dot', ship(1), null, ship(8)],
      ['a ship\'s end is cleared', ship(3), null, null],
      ['the mark beside it does not count', null, ship(1), ship(2)]
    ]) {
      it(`${name}, and undo and redo step that cell (${layer})`, () => {
        const got = run(shortDrag, { layer, from, beside })
        assert.deepEqual([got.drawn, got.undone, got.redone], [[drawn, beside], [from, beside], [drawn, beside]])
        assert.equal(got.group, 0)
        assert.equal(got.replayed.every(Boolean), true, 'the replay names the same cell')
      })
    }
  }
})

describe('a layer switched while a shape is being drawn', () => {
  // Corners are cells' (x, y). `closed` puts a finished polygon on the layer gone to; `by` draws with the mouse or a finger.
  function switchMidPolygon ({ from, to, closed, open, by }) {
    for (const layer of [to, from]) {
      pu.mode.qa = layer
      pu.mode_set('special')
      pu.submode_check('special', 'polygon')
    }
    const names = new Map()
    const at = ([x, y]) => {
      const num = pu.point[cell(x, y)].surround[0]
      names.set(num, `${x}${y}`)
      return num
    }
    const send = (action, num) => {
      const { x, y } = pu.point[num]
      if (by === 'finger') {
        if (action === 'down_left') pu.start_finger()
        if (action !== 'move') pu.fingerevent(action, x, y, num)
        return
      }
      pu.mouse_mode = action
      pu.mouseevent(x, y, num)
    }
    const click = (corner) => {
      for (const action of ['move', 'down_left', 'up']) send(action, at(corner))
    }
    const polygons = (layer) => pu[layer].polygon.map((polygon) => polygon.map((num) => names.get(num)))
    if (closed) {
      pu.mode_qa(to)
      closed.forEach(click)
      pu.mode_qa(from)
    }
    open.forEach(click)
    send('move', at([8, 8]))
    pu.mode_qa(to)
    const left = polygons(from)
    send('move', at([7, 7]))
    const hovered = polygons(to)
    const corners = [[1, 6], [3, 6], [3, 8], [1, 6]]
    corners.forEach(click)
    const drawn = polygons(to)
    pu.undo()
    return { left, hovered, drawn, undone: polygons(to), drawing: pu.drawing }
  }

  const open = [[2, 2], [5, 2], [5, 5]]
  const closed = [[6, 1], [8, 1], [8, 3], [6, 1]]
  for (const [key, from, to] of [['F3', 'pu_q', 'pu_a'], ['F2', 'pu_a', 'pu_q']]) {
    for (const [name, before] of [['an empty layer', null], ['a layer with a finished polygon', closed]]) {
      it(`${key} to ${name} ends a polygon, and the next polygon is a new one with its own undo step`, () => {
        const kept = before ? [['61', '81', '83']] : []
        assert.deepEqual(run(switchMidPolygon, { from, to, closed: before, open, by: 'mouse' }),
          { left: [['22', '52', '55']], hovered: kept, drawn: [...kept, ['16', '36', '38']], undone: kept, drawing: false })
      })
    }
  }

  it('keeps every corner of a polygon a finger tapped', () => {
    assert.deepEqual(run(switchMidPolygon, { from: 'pu_q', to: 'pu_a', closed: null, open, by: 'finger' }).left, [['22', '22', '52', '55']])
  })

  it('ends a thermometer\'s drag too, leaving one on the other layer as it was', () => {
    const got = run(() => {
      for (const layer of ['pu_a', 'pu_q']) {
        pu.mode_qa(layer)
        pu.mode_set('special')
        pu.submode_check('special', 'thermo')
      }
      const finished = [cell(6, 6), cell(6, 7)]
      pu.pu_a.thermo = [finished]
      const send = (action, num) => {
        pu.mouse_mode = action
        pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
      }
      send('down_left', cell(2, 2))
      send('move', cell(2, 3))
      pu.mode_qa('pu_a')
      send('move', cell(2, 4))
      send('up', cell(2, 4))
      return { problem: pu.pu_q.thermo, solution: pu.pu_a.thermo, expected: [[[cell(2, 2), cell(2, 3)]], [finished]] }
    })
    assert.deepEqual([got.problem, got.solution], got.expected)
  })

  it('leaves a polygon open when the layer picked is the one in use', () => {
    assert.equal(run(() => {
      pu.mode_set('special')
      pu.submode_check('special', 'polygon')
      pu.re_polygondown(pu.point[cell(2, 2)].surround[0])
      pu.mode_qa(pu.mode.qa)
      return pu.drawing
    }), true)
  })
})
