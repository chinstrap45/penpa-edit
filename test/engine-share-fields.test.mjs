// A link written from the Share fields on Puzzle brings them back, and nothing else reads them wrong.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { inEngine, loadEngine, openLink } from './engine-node.mjs'

const FIELDS = { title: 'Lamps', author: 'Chris', source: 'https://example.test/lamps', rules: 'Place lamps.\nSecond line', message: 'Well done', solver: 'Solver S' }
const GIVEN = 5
const ANSWER = 1

function writeLink ({ fields, method, given, answer }) {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  pu.pu_q.number[pu.centerlist[given]] = [1, 1, '1']
  pu.pu_a.surface[pu.centerlist[answer]] = 1
  Object.assign(pu.share_info, fields)
  pu.answer_check.add('sol_surface')
  const url = pu[method]()
  return url.slice(url.indexOf('#'))
}

const linkOf = (method, fields = FIELDS) => inEngine(loadEngine(), writeLink, { fields, method, given: GIVEN, answer: ANSWER })

// The fields each kind of link carries: the solver name only in the replay link's `q`, which is not read back into the field.
const carried = (...keys) => Object.fromEntries(Object.keys(FIELDS).map((key) => [key, keys.includes(key) ? FIELDS[key] : '']))
const HEADER_KEYS = ['title', 'author', 'source', 'rules']
const LINK_KINDS = {
  edit: { method: 'maketext', fields: carried(...HEADER_KEYS, 'message') },
  solve: { method: 'maketext_solve_solution', fields: carried(...HEADER_KEYS, 'message') },
  clone: { method: 'maketext_duplicate', fields: carried(...HEADER_KEYS, 'message') },
  contest: { method: 'maketext_compsolve', fields: carried(...HEADER_KEYS) },
  replay: { method: 'maketext_replay', fields: carried(...HEADER_KEYS) }
}

describe('a link written from the Share fields on Puzzle', () => {
  for (const [kind, { method, fields }] of Object.entries(LINK_KINDS)) {
    it(`brings them back as fields: ${kind}`, async () => {
      assert.deepEqual(inEngine(await openLink(linkOf(method)), () => pu.share_info), fields)
    })
  }
})

const TWO_LINES = 'Line one\nLine two, a & b = c'

describe('a two-line message', () => {
  for (const [kind, { method, fields }] of Object.entries(LINK_KINDS)) {
    if (!fields.message) continue
    it(`comes back as two lines: ${kind}`, async () => {
      const opened = await openLink(linkOf(method, { ...FIELDS, message: TWO_LINES }))
      assert.equal(inEngine(opened, () => pu.share_info.message), TWO_LINES)
    })
  }

  it('is told in two lines to a solver who finishes', async () => {
    const opened = await openLink(linkOf('maketext_solve_solution', { ...FIELDS, message: TWO_LINES }))
    assert.equal(inEngine(opened, (answer) => {
      pu.pu_a.surface[pu.centerlist[answer]] = 1
      return pu.check_solution().message
    }, ANSWER), TWO_LINES)
  })

  // Made by the writers as they were before the message was read back with its line breaks.
  it('comes back as two lines from a link made before', async () => {
    const link = JSON.parse(readFileSync(new URL('./link-bytes.expected.json', import.meta.url), 'utf8')).square.maketext
    const opened = await openLink(link.slice(link.indexOf('#')))
    assert.equal(inEngine(opened, () => pu.share_info.message), 'Well done, A & B = 1\n<b>bye</b><br>z "grid"')
  })
})

describe('what else reads the Share fields', () => {
  it('a new board keeps them', () => {
    assert.deepEqual(inEngine(loadEngine(), (fields) => {
      Object.assign(pu.share_info, fields)
      create_newboard()
      return pu.share_info
    }, FIELDS), FIELDS)
  })

  it('a replay link carries the solver name', () => {
    const q = new URLSearchParams(linkOf('maketext_replay').slice(1)).get('q')
    assert.equal(inEngine(loadEngine(), (q) => JSON.parse(decrypt_data(q)).sname, q), FIELDS.solver)
  })

  it('a link with no tags takes the genre from the title', async () => {
    const opened = await openLink(linkOf('maketext', { ...FIELDS, title: 'Sudoku' }))
    assert.deepEqual(inEngine(opened, () => pu.user_tags), ['classic'])
  })

  for (const [title, tags] of [['Star', []], ['Spiral', []], ['Star Battle', ['starbattle']], ['Spiral Galaxies', ['spiralgalaxies']]]) {
    it(`a link with no tags titled "${title}" opens with ${tags.length ? `the tag ${tags}` : 'no tag'}`, async () => {
      const opened = await openLink(linkOf('maketext', { ...FIELDS, title }))
      assert.deepEqual(inEngine(opened, () => ({ title: pu.share_info.title, tags: pu.user_tags })), { title, tags })
    })
  }

  it('a solved puzzle answers with the message', async () => {
    const opened = await openLink(linkOf('maketext_solve_solution'))
    assert.equal(inEngine(opened, (answer) => {
      pu.pu_a.surface[pu.centerlist[answer]] = 1
      return pu.check_solution().message
    }, ANSWER), FIELDS.message)
  })
})
