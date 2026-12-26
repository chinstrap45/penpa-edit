// The history stacks each link writer leaves out of a puzzle's layers, and keeps in the open puzzle (#922). Each of
// `STACK_PLANTS` (`live/plants.mjs`) turns it red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { linkTextInPage } from '../live/page.mjs'
import { plantIn, STACK_PLANTS } from '../live/plants.mjs'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global create_newboard, pu */

// Runs in the page: one entry, named after its place, in every history stack of every layer, then the link `method` writes
// (on a solve page if `solving`, keeping undo history if `saveUndo`). Returns the link and whether the open puzzle still
// holds all twelve.
function stacksInPage ({ method, solving, saveUndo }) {
  create_newboard('square', { size1: 4, size2: 4, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
  const layers = ['pu_q', 'pu_a', 'pu_q_col', 'pu_a_col']
  const stacks = ['command_redo', 'command_undo', 'command_replay']
  for (const layer of layers) {
    for (const stack of stacks) pu[layer][stack].__a = [`${layer}:${stack.slice('command_'.length)}`]
  }
  if (solving) pu.mmode = 'solve'
  globalThis.saveUndo = saveUndo
  const url = pu[method]()
  pu.mmode = 'edit'
  const kept = layers.every((layer) => stacks.every((stack) => pu[layer][stack].__a[0] === `${layer}:${stack.slice('command_'.length)}`))
  return { url, kept }
}

// In a page: the stacks each layer line of the link's text holds.
function writtenStacksInPage (text) {
  return text.split('\n').filter((line) => line.startsWith('{') && line.includes('"command_redo"'))
    .map((line) => ['command_redo', 'command_undo', 'command_replay'].flatMap((stack) => JSON.parse(line)[stack].__a))
}

const q = (layer, ...stacks) => stacks.map((stack) => `${layer}:${stack}`)
const ALL = ['redo', 'undo', 'replay']

// The link each case writes, and the stacks its layer lines hold, in the link's order.
const CASES = {
  'an edit link without the undo history': {
    given: { method: 'maketext', saveUndo: false },
    written: [q('pu_q', 'replay'), [], q('pu_q_col', 'replay'), []]
  },
  'an edit link with the undo history': {
    given: { method: 'maketext', saveUndo: true },
    written: [q('pu_q', ...ALL), q('pu_a', 'redo', 'undo'), q('pu_q_col', ...ALL), q('pu_a_col', 'redo', 'undo')]
  },
  'a clone link': {
    given: { method: 'maketext_duplicate' },
    written: [q('pu_q', 'replay'), [], q('pu_q_col', 'replay'), []]
  },
  'a clone link on a solve page': {
    given: { method: 'maketext_duplicate', solving: true },
    written: [q('pu_q', 'replay'), q('pu_a', 'undo', 'replay'), q('pu_q_col', 'replay'), q('pu_a_col', 'undo', 'replay')]
  },
  'a solve link': {
    given: { method: 'maketext_solve' },
    written: [q('pu_q', 'replay'), q('pu_q_col', 'replay')]
  },
  'a contest link': {
    given: { method: 'maketext_compsolve' },
    written: [q('pu_q', 'replay'), q('pu_q_col', 'replay')]
  }
}

function check (plant, { given, written }) {
  const engine = loadEngine({ plant: plant && { file: plant.file, source: (text) => plantIn(text, plant) } })
  const { url, kept } = inEngine(engine, stacksInPage, given)
  const text = inEngine(engine, linkTextInPage, url)
  assert.deepEqual({ written: inEngine(engine, writtenStacksInPage, text), kept }, { written, kept: true })
}

describe('the history stacks in a link', () => {
  for (const [name, expected] of Object.entries(CASES)) {
    it(name, () => check(null, expected))
  }

  for (const plant of STACK_PLANTS) {
    it(`"${plant.case}" fails with ${plant.id} planted`, () => {
      assert.throws(() => check(plant, CASES[plant.case]), assert.AssertionError)
    })
  }
})
