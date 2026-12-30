// The Engine's calls are added a topic file at a time (docs/js/engine_calls.js).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../docs/js/engine_calls.js', import.meta.url), 'utf8')
const engineCalls = vm.runInThisContext(`${source}; engineCalls`)

const made = (topics) => {
  const published = []
  return { ...engineCalls(topics, (engine) => published.push(engine)), published }
}

describe('the Engine\'s calls', () => {
  it('throws on a name added twice, and adds none of that topic\'s', () => {
    const { engine, addToEngine } = made(['a', 'b'])
    addToEngine('a', { undo: () => 'a' })
    assert.throws(() => addToEngine('b', { redo: () => 'b', undo: () => 'b' }), /^Error: engine\.undo is added twice$/)
    assert.deepEqual(Object.keys(engine), ['undo'])
    assert.equal(engine.undo(), 'a')
  })

  it('throws on a topic it does not list, and adds none of its calls', () => {
    const { engine, addToEngine } = made(['a'])
    assert.throws(() => addToEngine('b', { redo () {} }), /^Error: the Engine lists no topic b$/)
    assert.deepEqual(Object.keys(engine), [])
  })

  it('keeps a getter a getter', () => {
    const { engine, addToEngine } = made(['a'])
    let seen = 0
    addToEngine('a', { get seen () { return seen } })
    seen = 1
    assert.equal(engine.seen, 1)
  })

  it('publishes the whole object once, when the last topic has added its own', () => {
    const { engine, addToEngine, published } = made(['a', 'b'])
    addToEngine('b', { redo () {} })
    assert.deepEqual(published, [])
    addToEngine('a', { undo () {} })
    assert.equal(published.length, 1)
    assert.equal(published[0], engine)
    addToEngine('a', { erase () {} })
    assert.equal(published.length, 1)
  })

  it('publishes nothing when a topic is missing', () => {
    const { addToEngine, published } = made(['a', 'b'])
    addToEngine('a', { undo () {} })
    assert.deepEqual(published, [])
  })
})
