// Tier C's made-up boards: its solvers refuse a board that does not have exactly one answer.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BOARDS, IMPORTS, solveSlitherlink, solveStarbattle, solveSudoku } from '../live/tier-c-puzzles.mjs'

describe("tier C's solvers", () => {
  it('refuse a sudoku with two answers', () => {
    assert.throws(() => solveSudoku(Array(36).fill(0), 6), /the 6x6 sudoku has more than one solution/)
  })

  it('refuse a star battle with two answers', () => {
    const rows = Array.from({ length: 16 }, (_, i) => Math.floor(i / 4))
    assert.throws(() => solveStarbattle(rows, 4, 1), /the 4x4 star battle has more than one solution/)
  })

  it('refuse a slitherlink with two answers', () => {
    assert.throws(() => solveSlitherlink([null, null], 1, 2), /the 1x2 slitherlink has more than one solution/)
  })
})

describe("tier C's boards", () => {
  it('are none of the imported ones', () => {
    assert.deepEqual(Object.keys(BOARDS), Object.keys(IMPORTS))
    for (const [name, link] of Object.entries(BOARDS)) assert.notEqual(link, IMPORTS[name], name)
  })
})
