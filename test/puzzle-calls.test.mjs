// The PuzzleCalls hook (docs/js/tool_calls.js), run in Node against a stand-in Puzzle with no page: which kind each call reports as,
// the outermost-call rule, and Penpa+'s own replay (`undo(true)`).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, it } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../docs/js/tool_calls.js', import.meta.url), 'utf8')

// A Puzzle whose hooked methods log their calls and run `inside[name]` when one is set, to make a nested call.
function makeWorld () {
  const log = []
  const inside = {}
  class Puzzle {
    constructor () { this.replay = false }
  }
  const names = ['record', 'undo', 'redo', 'reset_board', 'mouseevent', 'dblmouseevent', 'key_number', 'key_space', 'key_shiftspace',
    'key_backspace', 'key_arrow', 'redraw', 'mode_set', 'submode_check', 'stylemode_check', 'subsymbolmode', 'subcombimode', 'set_orientation']
  for (const name of names) {
    Puzzle.prototype[name] = function (...args) {
      log.push(`run ${name}`)
      inside[name]?.call(this, ...args)
      return `${name} result`
    }
  }
  const context = vm.createContext({ Puzzle, console })
  vm.runInContext(source, context)
  return { Puzzle, log, inside, PuzzleCalls: vm.runInContext('PuzzleCalls', context), TOOL_CALLS: [...vm.runInContext('TOOL_CALLS', context)] }
}

describe('PuzzleCalls', () => {
  let world
  let seen
  beforeEach(() => {
    world = makeWorld()
    seen = []
    const note = (phase) => (call) => seen.push(`${phase} ${call.kind}:${call.name} [${[...call.kinds]}]`)
    world.PuzzleCalls.subscribe({ before: note('before'), after: note('after') })
  })

  it('reports each call by kind, around the call, and returns its result', () => {
    const pu = new world.Puzzle()
    const results = ['record', 'redo', 'reset_board', 'key_arrow', 'dblmouseevent', 'mode_set'].map((name) => pu[name]())
    assert.deepEqual(results, ['record', 'redo', 'reset_board', 'key_arrow', 'dblmouseevent', 'mode_set'].map((n) => `${n} result`))
    assert.deepEqual(seen, [
      'before edit:record [edit]', 'after edit:record [edit]',
      'before undo:redo [undo]', 'after undo:redo [undo]',
      'before restart:reset_board [restart]', 'after restart:reset_board [restart]',
      'before press:key_arrow [press]', 'after press:key_arrow [press]',
      'before press:dblmouseevent [press]', 'after press:dblmouseevent [press]',
      'before tool:mode_set [tool]', 'after tool:mode_set [tool]'
    ])
  })

  it('reports every call of TOOL_CALLS as a tool', () => {
    const pu = new world.Puzzle()
    world.TOOL_CALLS.forEach((name) => pu[name]())
    assert.deepEqual(seen.filter((s) => s.startsWith('after')).map((s) => s.split(' ')[1].split(':')[0]), world.TOOL_CALLS.map(() => 'tool'))
  })

  it('reports only the outermost call, and names the kinds made inside it', () => {
    const pu = new world.Puzzle()
    world.inside.mouseevent = function () { this.record(); this.mode_set() }
    world.inside.mode_set = function () { this.submode_check() }
    pu.mouseevent()
    assert.deepEqual(seen, ['before press:mouseevent [press]', 'after press:mouseevent [press,edit,tool]'])
    assert.deepEqual(world.log, ['run mouseevent', 'run record', 'run mode_set', 'run submode_check'])
  })

  it('reports the next call on its own once the outermost one has ended, even by a throw', () => {
    const pu = new world.Puzzle()
    world.inside.record = () => { throw new Error('boom') }
    assert.throws(() => pu.record(), /boom/)
    pu.undo()
    assert.deepEqual(seen, [
      'before edit:record [edit]', 'after edit:record [edit]',
      'before undo:undo [undo]', 'after undo:undo [undo]'
    ])
  })

  it('skips Penpa+\'s replay: undo(true), redo(true) and any call while puzzle.replay is on', () => {
    const pu = new world.Puzzle()
    pu.undo(true)
    pu.redo(true)
    pu.replay = true
    pu.record()
    pu.replay = false
    pu.undo(false)
    assert.deepEqual(seen, ['before undo:undo [undo]', 'after undo:undo [undo]'])
  })

  it('counts a replay call as the outermost, so a call inside it is not reported alone', () => {
    const pu = new world.Puzzle()
    world.inside.undo = function () { this.record() }
    pu.undo(true)
    assert.deepEqual(seen, [])
  })

  it('reports a replay to a subscriber that asks for it, and calls a missing phase of a subscriber never', () => {
    const replayed = []
    world.PuzzleCalls.subscribe({ after: (call) => replayed.push(call.name), replay: true })
    world.PuzzleCalls.subscribe({ before: () => replayed.push('before only') })
    const pu = new world.Puzzle()
    pu.undo(true)
    pu.redraw()
    assert.deepEqual(replayed, ['undo', 'before only', 'redraw'])
  })

  it('keeps going when a subscriber throws, and says so on the console', () => {
    const errors = []
    class Fresh { }
    Fresh.prototype.record = () => 'ok'
    const context = vm.createContext({ Puzzle: Fresh, console: { error: (...args) => errors.push(args[0]) } })
    for (const name of ['undo', 'redo', 'reset_board', 'mouseevent', 'dblmouseevent', 'key_number', 'key_space', 'key_shiftspace', 'key_backspace',
      'key_arrow', 'redraw', 'mode_set', 'submode_check', 'stylemode_check', 'subsymbolmode', 'subcombimode', 'set_orientation']) {
      Fresh.prototype[name] = () => name
    }
    vm.runInContext(source, context)
    vm.runInContext('PuzzleCalls.subscribe({ after () { throw new Error("bad") } })', context)
    assert.equal(new Fresh().record(), 'ok')
    assert.equal(errors.length, 1)
  })

  it('hooks a grid class that defines the method itself, as key_arrow differs by grid, and the classes it inherits it to', () => {
    const seenHere = []
    const context = vm.createContext({ console })
    vm.runInContext(`
      class Puzzle { key_arrow () { return 'base' } }
      for (const name of ['record', 'undo', 'redo', 'reset_board', 'mouseevent', 'dblmouseevent', 'key_number', 'key_space', 'key_shiftspace',
        'key_backspace', 'redraw', 'mode_set', 'submode_check', 'stylemode_check', 'subsymbolmode', 'subcombimode', 'set_orientation']) {
        Puzzle.prototype[name] = () => name
      }
      class Puzzle_square extends Puzzle { key_arrow () { return 'square' } }
      class Puzzle_sudoku extends Puzzle_square { }
    `, context)
    vm.runInContext(source, context)
    context.seen = seenHere
    vm.runInContext('PuzzleCalls.subscribe({ after: (call) => seen.push(call.name) })', context)
    assert.equal(vm.runInContext('new Puzzle_sudoku().key_arrow()', context), 'square')
    assert.equal(vm.runInContext('new Puzzle().key_arrow()', context), 'base')
    assert.deepEqual(seenHere, ['key_arrow', 'key_arrow'])
  })

  it('names every grid class of docs/js that defines a hooked method itself', () => {
    const hooked = [...world.TOOL_CALLS, 'record', 'undo', 'redo', 'reset_board', 'mouseevent', 'dblmouseevent', 'key_number', 'key_space',
      'key_shiftspace', 'key_backspace', 'key_arrow', 'redraw']
    const owners = []
    for (const file of readdirSync(new URL('../docs/js/', import.meta.url)).filter((f) => /^class_.*\.js$/.test(f))) {
      let current = null
      for (const line of readFileSync(new URL(`../docs/js/${file}`, import.meta.url), 'utf8').split('\n')) {
        current = line.match(/^class (\w+) extends Puzzle/)?.[1] ?? (/^class /.test(line) ? null : current)
        const method = line.match(/^ {4}(\w+)\(/)?.[1]
        if (current && hooked.includes(method)) owners.push(current)
      }
    }
    assert.ok(owners.includes('Puzzle_square'), 'the scan finds key_arrow on Puzzle_square (the premise)')
    for (const owner of new Set(owners)) {
      assert.ok(source.includes(`'${owner}'`), `${owner} defines a hooked method; name it in OWN_METHOD_CLASSES (tool_calls.js)`)
    }
  })
})
