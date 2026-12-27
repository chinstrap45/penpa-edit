// The links a set of made-up puzzles writes, character for character: a change to a writer that moves one byte fails.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global create_newboard, newgrid_form, pu */

const EXPECTED_FILE = new URL('./link-bytes.expected.json', import.meta.url)

// z, zG and a quoted key name are what the shortening of repeated names must not confuse.
const FIELDS = {
  title: 'Lamps, 1 = 2 z zG',
  author: 'Chris N, A&B',
  source: 'https://example.test/?a=1&b=2',
  rules: 'Place lamps.\nSecond line, x=y %',
  message: 'Well done, A & B = 1\n<b>bye</b><br>z "grid"',
  solver: 'Solver, S'
}

const PUZZLES = {
  square: { gridtype: 'square' },
  'square, custom colours and tags': { gridtype: 'square', colours: true, tags: ['classic'] },
  'square, several solutions': { gridtype: 'square', boxes: ['sol_surface', 'sol_or_number'] },
  'square, a solve page': { gridtype: 'square', solving: true },
  'square, a contest page': { gridtype: 'square', contest: true },
  'square, no message': { gridtype: 'square', message: '' },
  hex: { gridtype: 'hex' }
}

function writeLinks ({ fields, puzzle: { gridtype, colours, tags, boxes = ['sol_surface'], solving, contest, message } }) {
  create_newboard(gridtype, { ...newgrid_form(), size1: 5, size2: 5 })
  Object.assign(pu.share_info, fields, message === undefined ? {} : { message })
  pu.pu_q.number[pu.centerlist[1]] = ['z', 1, '1']
  pu.pu_q.surface[pu.centerlist[2]] = 1
  pu.pu_a.surface[pu.centerlist[3]] = 1
  pu.pu_a.number[pu.centerlist[4]] = ['2', 2, '1']
  for (const layer of ['pu_q', 'pu_a', 'pu_q_col', 'pu_a_col']) {
    for (const stack of ['command_redo', 'command_undo', 'command_replay']) pu[layer][stack].__a = [`${layer} ${stack}`]
  }
  if (colours) {
    pu.custom_colors_on = true
    pu.pu_q_col.surface[pu.centerlist[2]] = 'oklch(0.5 0.1 100)'
  }
  if (tags) pu.user_tags = tags
  for (const box of boxes) pu.answer_check.add(box)
  pu.solution = pu.make_solution()
  if (solving) pu.mmode = 'solve'
  if (contest) pu.comp = true
  const methods = ['maketext', 'maketext_duplicate', 'maketext_solve', 'maketext_solve_solution', 'maketext_compsolve', 'maketext_replay']
  return Object.fromEntries(methods.map((method) => [method, pu[method]()]))
}

const written = () => Object.fromEntries(Object.entries(PUZZLES)
  .map(([name, puzzle]) => [name, inEngine(loadEngine(), writeLinks, { fields: FIELDS, puzzle })]))


const EXPECTED = JSON.parse(readFileSync(EXPECTED_FILE, 'utf8'))

describe('the links of made-up puzzles', () => {
  const links = written()
  for (const name of Object.keys(PUZZLES)) {
    it(`are written as before: ${name}`, () => assert.deepEqual(links[name], EXPECTED[name]))
  }
})
