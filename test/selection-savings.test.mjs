// The pure helpers of `live/measure-selection.mjs` (#864).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { carryLine, changedLines, functionsTouched, lineSpan, median, parseHunks } from '../live/selection-savings.mjs'

describe('parseHunks', () => {
  it('reads counts, and a header with none means one line', () => {
    const diff = '@@ -3 +3,2 @@ x\n-a\n+b\n+c\n@@ -10,2 +11,0 @@\n-d\n-e\n@@ -20,3 +22 @@\n'
    assert.deepEqual(parseHunks(diff), [
      { oldStart: 3, oldCount: 1, newStart: 3, newCount: 2 },
      { oldStart: 10, oldCount: 2, newStart: 11, newCount: 0 },
      { oldStart: 20, oldCount: 3, newStart: 22, newCount: 1 }
    ])
  })
})

describe('changedLines', () => {
  it('lists added lines, and the two lines around a pure deletion', () => {
    assert.deepEqual(changedLines([{ oldStart: 3, oldCount: 1, newStart: 3, newCount: 2 }, { oldStart: 10, oldCount: 2, newStart: 11, newCount: 0 }]), [3, 4, 11, 12])
  })
})

describe('carryLine', () => {
  const hunks = [{ oldStart: 5, oldCount: 2, newStart: 5, newCount: 4 }, { oldStart: 20, oldCount: 0, newStart: 21, newCount: 3 }]
  it('shifts a line past a hunk by its net growth', () => {
    assert.equal(carryLine(4, hunks), 4)
    assert.equal(carryLine(8, hunks), 10)
    assert.equal(carryLine(21, hunks), 26)
  })
  it('drops a line a hunk rewrote', () => {
    assert.equal(carryLine(6, hunks), null)
  })
  it('keeps the line an insertion comes after in place', () => {
    assert.equal(carryLine(20, hunks), 22)
  })
})

describe('functionsTouched', () => {
  const functions = [{ start: 0, end: 100 }, { start: 10, end: 60 }, { start: 20, end: 30 }, { start: 70, end: 90 }]
  it('takes the innermost function holding the span', () => {
    assert.deepEqual(functionsTouched(functions, 22, 25), [{ start: 20, end: 30 }])
  })
  it('takes the script itself for a change outside every function', () => {
    assert.deepEqual(functionsTouched(functions, 95, 98), [{ start: 0, end: 100 }])
  })
  it('takes the function holding the last character as well as the one holding the first', () => {
    assert.deepEqual(functionsTouched(functions, 25, 75), [{ start: 20, end: 30 }, { start: 70, end: 90 }])
  })
  it('adds a function wholly inside a changed span', () => {
    assert.equal(functionsTouched(functions, 15, 35).length, 2)
  })
})

describe('median and lineSpan', () => {
  it('takes the middle, or the mean of the two', () => {
    assert.equal(median([3, 1, 2]), 2)
    assert.equal(median([4, 1, 2, 3]), 2.5)
    assert.equal(median([]), 0)
  })
  it('trims a line to its text', () => {
    assert.deepEqual(lineSpan('ab\n  cd  \nx', 2), [5, 7])
    assert.equal(lineSpan('ab\n\nx', 2), null)
  })
})
