// The Trial model (docs/ui/trial.js), run in Node with no page: its stages are history lengths, and a discard names the one
// length the history goes back to.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const sandbox = { window: {} }
vm.createContext(sandbox)
vm.runInContext(readFileSync(new URL('../docs/ui/trial.js', import.meta.url), 'utf8'), sandbox)
const { createTrial } = sandbox.window.trial

describe('the Trial model', () => {
  it('starts with no trial', () => {
    const trial = createTrial()
    assert.equal(trial.depth, 0)
  })

  it('Try adds a stage at the history length, and nesting deepens it', () => {
    const trial = createTrial()
    trial.try(2)
    trial.try(5)
    assert.equal(trial.depth, 2)
  })

  it('Keep ends the innermost stage and leaves the outer one', () => {
    const trial = createTrial()
    trial.try(2)
    trial.try(5)
    trial.keep(1)
    assert.equal(trial.depth, 1)
    assert.equal(trial.discard(1), 2, 'the outer stage is the one left to discard')
  })

  it('Discard names the innermost stage\'s start and ends it', () => {
    const trial = createTrial()
    trial.try(2)
    trial.try(5)
    assert.equal(trial.discard(1), 5)
    assert.equal(trial.depth, 1)
  })

  it('a nested discard of every stage names the outermost start', () => {
    const trial = createTrial()
    trial.try(2)
    trial.try(5)
    trial.try(7)
    assert.equal(trial.discard(trial.depth), 2)
    assert.equal(trial.depth, 0)
  })

  it('Keep all ends every stage', () => {
    const trial = createTrial()
    trial.try(2)
    trial.try(5)
    trial.keep(trial.depth)
    assert.equal(trial.depth, 0)
  })

  it('a discard with no stage names nothing', () => {
    assert.equal(createTrial().discard(1), null)
  })

  it('a hand undo to a stage\'s start keeps it, and past it ends it', () => {
    const trial = createTrial()
    trial.try(2)
    trial.try(5)
    trial.sync(5)
    assert.equal(trial.depth, 2, 'back at the start is not past it')
    trial.sync(4)
    assert.equal(trial.depth, 1, 'before the inner start ends the inner stage only')
    trial.sync(0)
    assert.equal(trial.depth, 0)
  })

  it('a hand undo past two stages at once ends both', () => {
    const trial = createTrial()
    trial.try(3)
    trial.try(3)
    trial.sync(2)
    assert.equal(trial.depth, 0)
  })

  it('a redo back past a stage\'s start does not bring it back', () => {
    const trial = createTrial()
    trial.try(2)
    trial.sync(1)
    trial.sync(6)
    assert.equal(trial.depth, 0)
  })

  it('clear ends every stage, as a restart does', () => {
    const trial = createTrial()
    trial.try(2)
    trial.clear()
    assert.equal(trial.depth, 0)
  })
})
