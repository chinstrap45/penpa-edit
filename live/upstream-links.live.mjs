// The links the fork writes open on upstream's own code (ruled by Chris, 2026-11-14: links stay upstream's in both
// directions; fork-only state never goes in a link). Covers the Penpa links the save dialog and the progress store write;
// the .pp and .gmp file texts are for other tools and are not opened. The reading direction is the import snapshots' job.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { canonicalState, readEngineState } from './canonical-state.mjs'
import { buildNumberBoardInPage, PENPA_MARK, ANSWER_CELL, GIVEN_CELL, linkOfButtonInPage, openPenpa, shadeInPage, typeDigitInPage, useBrowser, withPage } from './page.mjs'
import { linkOfPenpaButton } from './penpa-button.mjs'
import { settle } from './settle.mjs'
import { unpackUpstreamDocs } from './upstream-docs.mjs'

const browser = useBrowser()

// `readEngineState` is defined in `docs/js/recorder.js`, which upstream's page lacks.
const RECORDER = fileURLToPath(new URL('../docs/js/recorder.js', import.meta.url))
const OTHER_CELL = 2
const SHADED_CELL = 3
const TYPED_DIGIT = '3'
// The header escapes comma, &, = and a line break in a link; no HTML, since only the fork reads it back as typed and upstream's reader would turn it into elements.
const HEADER = { title: 'Title, 1 = 2', author: 'Setter, A=B 5%', source: 'https://example.test/?a=1&b=2', rules: 'Rule 1\nline2, x=y' }
const FORK_ONLY_GLOBAL = 'header_text_to_html'

function decorateBoardInPage ({ cells, header }) {
  pu.pu_q.surface[pu.centerlist[cells.shaded]] = 1
  Object.assign(pu.share_info, header)
  return { centers: pu.centerlist.slice(0, cells.shaded + 1), given: pu.pu_q.number, answer: pu.pu_a.number }
}

async function storedProgressInPage () {
  UserSettings.save_current_puzzle = true
  await PenpaProgress.save()
  const stored = await localforage.getItem(PenpaProgress.getHash(pu.url))
  return stored.slice(stored.indexOf('#'))
}

// Upstream keeps the header in the Share form's boxes, the fork on Puzzle.
function readBoardInPage ({ headerKeys, forkOnlyGlobal }) {
  return {
    given: pu.pu_q.number,
    shaded: pu.pu_q.surface,
    solution: pu.solution,
    mode: pu.mmode,
    comp: pu.comp,
    header: Object.fromEntries(headerKeys.map((key) => [key, pu.share_info ? pu.share_info[key] : document.getElementById(`saveinfo${key}`).value])),
    forkOnlyGlobalDefined: typeof globalThis[forkOnlyGlobal] !== 'undefined'
  }
}

async function openAndRead (pageUrl, hash) {
  const opened = await openPenpa(browser(), hash, { url: pageUrl })
  try {
    if (pageUrl) await opened.page.addScriptTag({ path: RECORDER })
    const givens = await settle(() => opened.page.evaluate(() => Object.keys(pu.pu_q.number).length), 1)
    assert.equal(givens, 1, 'the given has loaded')
    const board = await opened.page.evaluate(readBoardInPage, { headerKeys: Object.keys(HEADER), forkOnlyGlobal: FORK_ONLY_GLOBAL })
    const state = canonicalState(await opened.page.evaluate(readEngineState))
    return { board, state }
  } finally {
    await opened.context.close()
  }
}

describe('links the fork writes, opened on upstream/master', () => {
  let upstream
  let board
  const links = {}
  before(async () => {
    upstream = unpackUpstreamDocs()
    await withPage(browser(), '', async (page) => {
      const cells = { given: GIVEN_CELL, answer: ANSWER_CELL, shaded: SHADED_CELL }
      await page.evaluate(buildNumberBoardInPage, cells)
      board = await page.evaluate(decorateBoardInPage, { cells, header: HEADER })
      for (const [kind, handler] of [['edit', 'savetext_edit'], ['duplicate', 'savetext_clone'], ['solve', 'savetext_solve'],
        ['comp', 'savetext_comp'], ['solution', 'savetext_withsolution']]) {
        links[kind] = await page.evaluate(linkOfButtonInPage, handler)
      }
    })
    const solver = await openPenpa(browser(), links.solution)
    try {
      const givens = await settle(() => solver.page.evaluate(() => Object.keys(pu.pu_q.number).length), 1)
      assert.equal(givens, 1, 'the solver\'s page has loaded the solution link')
      await solver.page.evaluate(typeDigitInPage, { index: OTHER_CELL, digit: TYPED_DIGIT })
      await solver.page.evaluate(shadeInPage, SHADED_CELL)
      for (const [kind, handler] of [['progress', 'savetext_clone'], ['solverSolve', 'savetext_solve'], ['solverComp', 'savetext_comp'],
        ['replay', 'savetext_withreplay'], ['editWithSolution', 'savetext_edit']]) {
        links[kind] = await solver.page.evaluate(linkOfButtonInPage, handler)
      }
      links.storedProgress = await solver.page.evaluate(storedProgressInPage)
    } finally {
      await solver.context.close()
    }
  })
  after(() => upstream?.remove())

  const cell = (i) => board.centers[i]
  const AUTHOR_ANSWER = () => `pu_a.number.${cell(ANSWER_CELL)} = ${JSON.stringify(board.answer[cell(ANSWER_CELL)])}`
  const SOLVER_ANSWER = () => [`pu_a.number.${cell(OTHER_CELL)} = ["${TYPED_DIGIT}",2,"1"]`, `pu_a.surface.${cell(SHADED_CELL)} = 1`]
  const NO_ANSWER = () => ['pu_a.number = {}']
  const KINDS = {
    edit: { mode: '', comp: false, solution: false, lines: () => [AUTHOR_ANSWER()] },
    duplicate: { mode: '', comp: false, solution: false, lines: () => [AUTHOR_ANSWER()] },
    solve: { mode: 'solve', comp: false, solution: false, lines: NO_ANSWER },
    comp: { mode: 'solve', comp: true, solution: false, lines: NO_ANSWER },
    solution: { mode: 'solve', comp: false, solution: true, lines: NO_ANSWER },
    progress: { mode: 'solve', comp: false, solution: true, lines: () => [...SOLVER_ANSWER(), 'pu_a.command_undo.length = 2'] },
    storedProgress: { mode: 'solve', comp: false, solution: true, lines: () => [...SOLVER_ANSWER(), 'pu_a.command_undo.length = 2'] },
    solverSolve: { mode: 'solve', comp: false, solution: false, lines: NO_ANSWER },
    solverComp: { mode: 'solve', comp: true, solution: false, lines: NO_ANSWER },
    replay: { mode: 'solve', comp: false, solution: false, lines: () => ['pu_a.command_redo.length = 2'] },
    editWithSolution: { mode: '', comp: false, solution: false, lines: () => SOLVER_ANSWER() }
  }
  for (const [kind, expected] of Object.entries(KINDS)) {
    it(`opens the ${kind} link to the board the fork opens, with its content`, async () => {
      const onFork = await openAndRead(undefined, links[kind])
      const onUpstream = await openAndRead(upstream.pageUrl, links[kind])
      assert.equal(onFork.board.forkOnlyGlobalDefined, true, 'the fork\'s page is the fork\'s')
      assert.equal(onUpstream.board.forkOnlyGlobalDefined, false, 'the page opened for upstream runs upstream\'s files')
      assert.deepEqual({ ...onUpstream.board, forkOnlyGlobalDefined: null }, { ...onFork.board, forkOnlyGlobalDefined: null })
      assert.equal(onUpstream.state, onFork.state)
      assert.deepEqual(onUpstream.board.given, { [cell(GIVEN_CELL)]: board.given[cell(GIVEN_CELL)] })
      assert.deepEqual(onUpstream.board.shaded, { [cell(SHADED_CELL)]: 1 })
      assert.equal(onUpstream.board.mode, expected.mode)
      assert.equal(onUpstream.board.comp, expected.comp)
      assert.equal(onUpstream.board.solution !== '', expected.solution)
      assert.deepEqual(onUpstream.board.header, HEADER)
      const lines = onUpstream.state.split('\n')
      for (const line of expected.lines()) assert.ok(lines.includes(line), `the state has "${line}"`)
    })
  }

  it('opens the link the solve page\'s Penpa+ button sends to upstream\'s site, on upstream\'s code, with the puzzle and the solver\'s entries', async () => {
    const sent = await linkOfPenpaButton(browser(), links.solution, { digitCell: OTHER_CELL, digit: TYPED_DIGIT, shadedCell: SHADED_CELL })
    assert.equal(sent.endsWith(`&${PENPA_MARK}`), true, 'the link carries the mark')
    const onUpstream = await openAndRead(upstream.pageUrl, sent)
    const onFork = await openAndRead(undefined, sent)
    assert.equal(onUpstream.board.forkOnlyGlobalDefined, false, 'the page opened for upstream runs upstream\'s files')
    assert.deepEqual({ ...onUpstream.board, forkOnlyGlobalDefined: null }, { ...onFork.board, forkOnlyGlobalDefined: null })
    assert.deepEqual(onUpstream.board.given, { [cell(GIVEN_CELL)]: board.given[cell(GIVEN_CELL)] })
    assert.deepEqual(onUpstream.board.shaded, { [cell(SHADED_CELL)]: 1 })
    assert.equal(onUpstream.board.mode, 'solve')
    assert.deepEqual(onUpstream.board.header, HEADER)
    const lines = onUpstream.state.split('\n')
    for (const line of SOLVER_ANSWER()) assert.ok(lines.includes(line), `the state has "${line}"`)
  })
})
