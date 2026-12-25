// Tier C's made-up boards: its solvers refuse a board that does not have exactly one answer.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { random } from '../live/fuzz.mjs'
import { BOARDS, IMPORTS, killerCages, solveSlitherlink, solveStarbattle, solveSudoku } from '../live/tier-c-puzzles.mjs'

describe("tier C's solvers", () => {
  it('refuse a sudoku with two answers', () => {
    assert.throws(() => solveSudoku(Array(36).fill(0), 6), /the 6x6 sudoku has more than one solution/)
  })

  // Rows 0 and 2 of this 4x4 can trade the digits of columns 0 and 1.
  const open = [0, 0, 3, 4, 3, 4, 1, 2, 0, 0, 4, 3, 4, 3, 2, 1]

  it("settle a sudoku by a killer cage's sum", () => {
    assert.throws(() => solveSudoku(open, 4), /more than one solution/)
    assert.deepEqual(solveSudoku(open, 4, [{ cells: [0, 4], sum: 4 }]).slice(0, 2), [1, 2])
  })

  it('let no digit repeat in a killer cage', () => {
    assert.throws(() => solveSudoku(open, 4, [{ cells: [0, 9], sum: 4 }]), /the 4x4 killer sudoku has no solution/)
  })

  it('refuse killer cages that alone leave two answers', () => {
    const grid = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1]
    assert.throws(() => killerCages(grid, 4, random(1)), /the 4x4 killer sudoku has more than one solution/)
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
