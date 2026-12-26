// The links the fork's engine writes carry the same bytes as the links Penpa+'s own code writes for the same puzzle state (ruled by
// Chris, 2026-12-21, kept by Split order, #88 decision 6, #909). Each `pu.maketext*` method is called on the fork and on upstream's
// unchanged code (`live/upstream-docs.mjs`), and what follows the page address must match: the fork's links may name their own pages.
// The links upstream-links.live.mjs opens on upstream are written by the save dialog; this file compares the writers themselves.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, describe, it } from 'node:test'
import { ANSWER_CELL, GIVEN_CELL, jsRequest, openPenpa, useBrowser } from './page.mjs'
import { unpackUpstreamDocs } from './upstream-docs.mjs'

const browser = useBrowser()

const CLASS_P = new URL('../docs/js/class_p.js', import.meta.url)
const OTHER_CELL = 2
const SHADED_CELL = 3
const TYPED_DIGIT = '3'
// The header escapes comma, &, = and a line break in a link.
const HEADER = {
  title: 'Title, 1 = 2',
  author: 'Setter, A=B 5%',
  source: 'https://example.test/?a=1&b=2',
  rules: 'Rule 1\nline2, x=y',
  message: 'Well done, A & B = 1\nbye',
  solver: 'Solver, C'
}
const ANSWER_CHECK_BOX = 'sol_surface'

// The `pu.maketext*` method that writes each kind of link.
const WRITERS = {
  edit: 'maketext',
  solve: 'maketext_solve_solution',
  clone: 'maketext_duplicate',
  contest: 'maketext_compsolve',
  replay: 'maketext_replay'
}

// Runs in the page, on the fork's and on upstream's: a square grid with a given, an author's answer, header fields, an answer check
// and a solver's entries, then every link kind. Nothing here is the fork's, so both pages run the same steps.
function writeLinksInPage ({ cells, header, box, writers, digit }) {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  pu.pu_q.number[pu.centerlist[cells.given]] = [1, 1, '1']
  pu.pu_a.number[pu.centerlist[cells.answer]] = [2, 2, '1']
  pu.pu_q.surface[pu.centerlist[cells.shaded]] = 1
  // Upstream keeps these, and the answer check below, in its forms' boxes, the fork on Puzzle.
  if (pu.share_info) {
    Object.assign(pu.share_info, header)
  } else {
    for (const [key, value] of Object.entries(header)) document.getElementById(key === 'message' ? 'custom_message' : `saveinfo${key}`).value = value
  }
  if (pu.answer_check) {
    pu.answer_check.add(box)
  } else {
    document.getElementById(box).checked = true
  }
  pu.solution = pu.make_solution()
  pu.mmode = 'solve'
  pu.mode_set('number')
  pu.cursol = pu.centerlist[cells.other]
  pu.selection = [pu.cursol]
  pu.key_number(digit)
  pu.mode_set('surface')
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[cells.shaded], 1)
  pu.redraw()
  const links = Object.fromEntries(Object.entries(writers).map(([kind, method]) => [kind, pu[method]()]))
  // The page saves a solver's progress as it closes, and a page with no link to name it by cannot.
  pu.mmode = 'edit'
  return links
}

// The text from the first `?` or `#`: the page address is the one thing the two may differ in.
const afterAddress = (link) => link.slice(link.search(/[?#]/))

async function linksOf (pageUrl, setup) {
  const opened = await openPenpa(browser(), '', { url: pageUrl, setup })
  try {
    const cells = { given: GIVEN_CELL, answer: ANSWER_CELL, other: OTHER_CELL, shaded: SHADED_CELL }
    return await opened.page.evaluate(writeLinksInPage, { cells, header: HEADER, box: ANSWER_CHECK_BOX, writers: WRITERS, digit: TYPED_DIGIT })
  } finally {
    await opened.context.close()
  }
}

describe('the links pu.maketext* writes, on the fork and on upstream/master', () => {
  let upstream
  let onUpstream
  before(async () => {
    upstream = unpackUpstreamDocs()
    onUpstream = await linksOf(upstream.pageUrl)
  })
  after(() => upstream?.remove())

  for (const kind of Object.keys(WRITERS)) {
    it(`writes the ${kind} link with the bytes upstream writes`, async () => {
      const onFork = await linksOf()
      assert.ok(afterAddress(onUpstream[kind]).length > 100, 'upstream wrote a link with puzzle data')
      assert.equal(afterAddress(onFork[kind]), afterAddress(onUpstream[kind]))
    })
  }

  it('fails when one byte of a maketext method\'s output changes', async () => {
    const source = await readFile(CLASS_P, 'utf8')
    const planted = source.replace("return url + '#m=edit&p=' + ba\n", "return url + '#m=edit&p=' + ba + '0'\n")
    assert.notEqual(planted, source, 'the line to plant at is in class_p.js')
    const setup = (context) => context.route(jsRequest('class_p.js'), (route) => route.fulfill({ contentType: 'text/javascript', body: planted }))
    const onFork = await linksOf(undefined, setup)
    assert.notEqual(afterAddress(onFork.edit), afterAddress(onUpstream.edit))
    assert.equal(afterAddress(onFork.solve), afterAddress(onUpstream.solve), 'only the planted link differs')
  })
})
