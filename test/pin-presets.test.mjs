// The built-in pin sets (docs/ui/pin-presets.js), read in Node with no page.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadScripts, plain } from './ui-sandbox.mjs'

const { sandbox } = loadScripts(['ui/tool-guide.js', 'ui/pin-presets.js'], { uiKit: { onDeskReady: () => {} } })
const presets = plain(sandbox.pinPresets.BUILT_IN).map(([, name, tools]) => ({ name, tools }))

// The tools a setter draws Sudoku clues with; other genres may pin some of them to solve.
const CLUE_TOOLS = [
  'special/thermo', 'special/arrows', 'cage/1', 'symbol/circle_SS', 'symbol/circle_L', 'symbol/square_L', 'symbol/circle_M',
  'symbol/arrow_eight', 'symbol/sudokuetc', 'number/1', 'number/5'
]

// A tool, and the tools that store all it stores (the table in research/pin-presets-audit-2026-12.md). Surface is not here:
// it has colours no other tool places.
const COVERED_BY = {
  'line/1': ['combi/linex', 'combi/linedir', 'combi/yajilin', 'combi/lineox', 'combi/hashi'],
  'line/4': ['combi/linex', 'combi/linedir', 'combi/yajilin'],
  'combi/linex': ['combi/linedir', 'combi/yajilin'],
  'lineE/1': ['combi/edgex', 'combi/edgexoi'],
  'lineE/4': ['combi/edgex', 'combi/edgexoi'],
  'combi/edgex': ['combi/edgexoi'],
  'number/1': ['sudoku/1']
}

describe('the built-in presets', () => {
  it('hold no two equal sets, and no tool another tool in its set covers', () => {
    assert.ok(presets.length > 0)
    const sets = presets.map(({ tools }) => [...tools].sort().join())
    assert.deepEqual(presets.filter((_, i) => sets.indexOf(sets[i]) !== i).map((p) => p.name), [], 'sets equal to an earlier one')
    const covered = presets.flatMap(({ name, tools }) => tools.flatMap((key) =>
      (COVERED_BY[key] ?? []).filter((other) => tools.includes(other)).map((other) => `${name}: ${key} is covered by ${other}`)))
    assert.deepEqual(covered, [])
  })

  it('pin no Sudoku clue-drawing tool, and every Sudoku preset pins the three entry modes first', () => {
    const sudoku = presets.filter(({ tools }) => tools.includes('sudoku/1'))
    assert.ok(sudoku.length > 0)
    for (const { name, tools } of sudoku) {
      assert.deepEqual(tools.slice(0, 3), ['sudoku/1', 'sudoku/2', 'sudoku/3'], `${name} starts with the entry modes`)
      assert.deepEqual(tools.filter((key) => CLUE_TOOLS.includes(key)), [], `${name} pins a clue tool`)
    }
  })
})
