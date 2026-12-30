// Whatever interrupts a drag or an open polygon ends it: what it had put on the board stays with its undo step, and the rest of it
// does nothing (#1310).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu, cell, corner, send, use, shown, TOOL_TABLE */
/* eslint-disable camelcase -- Penpa+'s own stack names */

// Runs in the engine: points by grid x and y, one mouse event at a point, a tool pick, and what the board holds.
function defineHelpers () {
  globalThis.cell = (x, y) => pu.conflicts.xy_to_index(x, y)
  globalThis.corner = (x, y) => pu.point[cell(x, y)].surround[0]
  globalThis.send = (action, num) => {
    pu.mouse_mode = action
    pu.ondown_key = 'mousedown'
    pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
  }
  globalThis.use = (mode, submode, style = 1) => {
    pu.mode_set(mode)
    if (submode !== null) pu.mode[pu.mode.qa][mode] = [submode, style]
    pu.type = pu.type_set()
  }
  // Every mark of both layers, and how many undo entries each has.
  globalThis.shown = () => JSON.parse(JSON.stringify(Object.fromEntries(['pu_q', 'pu_a'].map((qa) => {
    const { command_undo, command_redo, command_replay, ...marks } = pu[qa]
    return [qa, { ...marks, steps: command_undo.__a.length }]
  }))))
}

function run (body, given) {
  const engine = loadEngine()
  inEngine(engine, defineHelpers)
  inEngine(engine, defineInterruptions)
  return inEngine(engine, body, given)
}

// Runs in the engine: the interruption named `how`.
function defineInterruptions () {
  globalThis.TOOL_TABLE_COMPOSITES = TOOL_TABLE.composites.map(({ submode }) => submode)
  globalThis.interrupt = {
    'layer switch': () => pu.mode_qa(pu.mode.qa === 'pu_a' ? 'pu_q' : 'pu_a'),
    undo: () => pu.undo(),
    redo: () => pu.redo(),
    erase: () => pu.erase_marks(pu.layer_marks(null)),
    reset: () => pu.rotate_reset(),
    resize: () => pu.resize_bottom(1, 'white'),
    'tool change': () => pu.end_gesture(),
    Restart: () => pu.reset_board()
  }
}
const INTERRUPTIONS = ['layer switch', 'undo', 'redo', 'erase', 'reset', 'resize', 'tool change', 'Restart']

// Runs in the engine: a Line drag over three cells with one more to come, interrupted by `how`.
function lineDrag (how) {
  pu.mode.qa = 'pu_a'
  use('line', '1', 3)
  send('down_left', cell(2, 2))
  send('move', cell(3, 2))
  send('move', cell(4, 2))
  globalThis.interrupt[how]()
  const after = shown()
  send('move', cell(5, 2))
  send('up', cell(5, 2))
  return { after, later: shown(), drawing: pu.drawing, last: pu.last }
}

// Runs in the engine: two corners of a polygon and the one that trails the mouse, interrupted by `how`; then the next press.
function openPolygon (how) {
  pu.mode.qa = 'pu_a'
  use('special', 'polygon', '')
  for (const at of [corner(2, 2), corner(5, 2)]) {
    send('move', at)
    send('down_left', at)
    send('up', at)
  }
  send('move', corner(5, 5))
  globalThis.interrupt[how]()
  const after = shown()
  send('move', corner(7, 7))
  const hovered = shown()
  pu.mode.qa = 'pu_a'
  use('special', 'polygon', '')
  send('down_left', corner(7, 7))
  const open = pu.pu_a.polygon.at(-1)
  return { after, hovered, startsAt: [open.length, open[0] === corner(7, 7)] }
}

for (const how of INTERRUPTIONS) {
  describe(how, () => {
    it('ends a Line drag: the rest of the drag draws nothing', () => {
      const got = run(lineDrag, how)
      assert.deepEqual(got.later, got.after)
      assert.deepEqual([got.drawing, got.last], [false, -1])
    })

    it('ends an open polygon: no vertex follows the mouse, and the next press starts another', () => {
      const got = run(openPolygon, how)
      assert.deepEqual(got.hovered, got.after)
      assert.deepEqual(got.startsAt, [2, true])
      // An erased polygon stays as an empty one.
      for (const polygon of got.after.pu_a.polygon.filter((p) => p.length)) assert.equal(polygon.length, 2, 'the trailing vertex is gone')
    })
  })
}

// Runs in the engine: a press and drag with each tool, ended by the engine with the button still down; then the drag goes on.
function everyTool ({ tools, right }) {
  const results = {}
  for (const [name, mode, submode] of tools) {
    if (mode === 'combi' && !globalThis.TOOL_TABLE_COMPOSITES.includes(submode)) return { [`no tool ${submode}`]: false }
    pu.reset_board()
    pu.mode.qa = 'pu_a'
    use(mode, submode, mode === 'combi' ? '' : 1)
    if (mode === 'combi') pu.subcombimode(submode, true)
    pu.mouse_click = pu.mouse_click_last = right ? 2 : 0
    send(right ? 'down_right' : 'down_left', cell(2, 2))
    send('move', cell(3, 2))
    pu.end_gesture()
    const after = JSON.stringify(shown())
    send('move', cell(4, 2))
    send('move', cell(5, 2))
    send('up', cell(5, 2))
    results[name] = JSON.stringify(shown()) === after
  }
  return results
}

const COMPOSITES = ['linex', 'lineox', 'edgex', 'edgexoi', 'linedir', 'yajilin', 'rassisillai', 'tents', 'hashi', 'akari', 'mines', 'doublemines',
  'star', 'battleship', 'blpo', 'blwh', 'shaka', 'edgesub', 'magnets', 'arrowS', 'numfl', 'alfl', 'pen', 'pendash', 'penarrow']
const DRAGS = [
  ...[['surface', ''], ['line', '1'], ['line', '2'], ['line', '3'], ['lineE', '1'], ['lineE', '3'], ['wall', ''], ['cage', '1'], ['cage', '2'],
    ['special', 'thermo'], ['special', 'arrows']].map(([mode, submode]) => [`${mode} ${submode}`, mode, submode]),
  ...COMPOSITES.map((name) => [name, 'combi', name])
]

describe('a drag ended with the button still down', () => {
  for (const [button, right] of [['left', false], ['right', true]]) {
    it(`does no more, in any tool, with the ${button} button`, () => {
      const got = run(everyTool, { tools: DRAGS, right })
      assert.deepEqual(Object.keys(got).filter((name) => !got[name]), [])
    })
  }
})

describe('a layer switched in the middle of a drag', () => {
  it('records a Move on the layer it was made on, and leaves nothing for the next one', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      pu.pu_a.number[cell(2, 2)] = ['1', 1, '1']
      use('move', '1')
      send('down_left', cell(2, 2))
      send('move', cell(3, 2))
      pu.mode_qa('pu_q')
      const steps = [pu.pu_a.command_undo.__a.length, pu.pu_q.command_undo.__a.length]
      const left = Object.keys(pu.start_point)
      pu.mode_qa('pu_a')
      pu.undo()
      return { steps, left, back: pu.pu_a.number[cell(2, 2)]?.[0] }
    })
    assert.deepEqual(got, { steps: [1, 0], left: [], back: '1' })
  })

  for (const [name, there] of [['with no thermometer there', []], ['with one there', [[0]]]]) {
    it(`draws nothing more of a Thermometer ${name}`, () => {
      const got = run((other) => {
        pu.mode.qa = 'pu_q'
        use('special', 'thermo', '')
        pu.pu_a.thermo = other.map(() => [cell(2, 6), cell(3, 6)])
        send('down_left', cell(2, 2))
        send('move', cell(3, 2))
        pu.mode_qa('pu_a')
        use('special', 'thermo', '')
        const before = shown()
        send('move', cell(4, 2))
        return { before, after: shown() }
      }, there)
      assert.deepEqual(got.after, got.before)
    })
  }

  it('drops a Thermometer that had only its bulb, with its undo step', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      use('special', 'thermo', '')
      send('down_left', cell(2, 2))
      pu.mode_qa('pu_q')
      return [pu.pu_a.thermo.length, pu.pu_a.command_undo.__a.length]
    })
    assert.deepEqual(got, [0, 0])
  })

  it('places no ship when a Surface drag goes on into Battleship', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_q'
      use('surface', '')
      send('down_left', cell(2, 2))
      pu.mode_qa('pu_a')
      use('combi', 'battleship', '')
      send('move', cell(3, 2))
      send('up', cell(3, 2))
      return Object.keys(pu.pu_a.symbol)
    })
    assert.deepEqual(got, [])
  })
})

describe('a tool changed with a finger\'s polygon open', () => {
  it('keeps every corner', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      use('special', 'polygon', '')
      for (const num of [corner(2, 2), corner(5, 2)]) {
        pu.start_finger()
        for (const action of ['down_left', 'up']) pu.fingerevent(action, pu.point[num].x, pu.point[num].y, num)
      }
      pu.end_gesture()
      return pu.pu_a.polygon.map((polygon) => [polygon.length, polygon.at(-1) === corner(5, 2)])
    })
    // A finger's first corner is held twice, so two taps are three entries, the last the second corner.
    assert.deepEqual(got, [[3, true]])
  })
})

describe('erasing in the middle of a Thermometer\'s first cell', () => {
  it('is one step that undo takes back whole', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      pu.pu_a.number[cell(6, 6)] = ['1', 1, '1']
      use('special', 'thermo', '')
      send('down_left', cell(2, 2))
      pu.erase_marks(pu.layer_marks(null))
      const erased = [Object.keys(pu.pu_a.number).length, pu.pu_a.thermo.length]
      pu.undo()
      return { erased, back: Object.keys(pu.pu_a.number).length, thermo: pu.pu_a.thermo.length, steps: pu.pu_a.command_undo.__a.length }
    })
    assert.deepEqual(got, { erased: [0, 0], back: 1, thermo: 0, steps: 0 })
  })
})

describe('a pen\'s edge drag ended with no release', () => {
  it('leaves the tool looking at its own places again', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      use('combi', 'pen', 3)
      const own = pu.type.join()
      send('down_left', corner(2, 2))
      const narrowed = pu.type.join() !== own
      pu.end_gesture()
      return { narrowed, restored: pu.type.join() === own }
    })
    assert.deepEqual(got, { narrowed: true, restored: true })
  })
})

describe('a mouse\'s polygon with one corner', () => {
  const oneCorner = (how) => {
    pu.mode.qa = 'pu_a'
    pu.pu_a.number[cell(6, 6)] = ['1', 1, '1']
    use('special', 'polygon', '')
    send('move', corner(2, 2))
    send('down_left', corner(2, 2))
    send('up', corner(2, 2))
    send('move', corner(5, 5))
    globalThis.interrupt[how]()
    return [pu.pu_a.polygon.length, pu.pu_a.command_undo.__a.length]
  }

  it('goes with its undo step at a layer switch or a tool change', () => {
    for (const how of ['layer switch', 'tool change']) assert.deepEqual(run(oneCorner, how), [0, 0], how)
  })

  it('takes the one Undo that takes it', () => {
    assert.deepEqual(run(oneCorner, 'undo'), [0, 0])
  })
})

describe('a taken-back finger over a mouse\'s open polygon', () => {
  it('leaves the trailing vertex to go at the tool change', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      use('special', 'polygon', '')
      for (const num of [corner(2, 2), corner(5, 2)]) {
        send('move', num)
        send('down_left', num)
        send('up', num)
      }
      send('move', corner(5, 5))
      pu.start_finger()
      pu.before_finger.at = [0, 0, corner(7, 7)]
      pu.take_back_finger()
      pu.end_gesture()
      return pu.pu_a.polygon.map((polygon) => polygon.length)
    })
    assert.deepEqual(got, [2])
  })
})

describe('a thermometer picked up, or a rectangle of Surface, ended with the button down', () => {
  it('moves no end of the thermometer any further', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      use('special', 'thermo', '')
      for (const [action, num] of [['down_left', cell(2, 2)], ['move', cell(3, 2)], ['up', cell(3, 2)], ['down_left', cell(3, 2)]]) send(action, num)
      const picked = Boolean(pu.special_edit)
      pu.end_gesture()
      const after = JSON.stringify(shown())
      send('move', cell(4, 2))
      send('up', cell(4, 2))
      return { picked, same: JSON.stringify(shown()) === after, held: pu.special_edit }
    })
    assert.deepEqual(got, { picked: true, same: true, held: null })
  })

  it('shades no rectangle at the release', () => {
    const got = run(() => {
      pu.mode.qa = 'pu_a'
      use('surface', '')
      pu.ondown_key = 'mousedown'
      pu.rect_surface_draw = true
      pu.drawing = true
      pu.selection = [cell(2, 2), cell(3, 2)]
      pu.end_gesture()
      return [pu.rect_surface_draw, pu.selection.length]
    })
    assert.deepEqual(got, [false, 0])
  })
})
