// The UI driver on `solve.html`: a recording replays on the solve page through real mouse and keyboard, mode
// changes through the Mode card (the recordings do, in `live/ui-replay-<k>.live.mjs`), and a planted wrong tool in
// the Mode card fails it. The solve page is checked against the engine driver on Penpa+'s page, so a difference is the
// new page's. A drag in Edge/X is also checked at a cell size the recordings were not made at.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readEngineState } from './canonical-state.mjs'
import { openPenpa, useBrowser } from './page.mjs'
import { readRecording } from './recordings.mjs'
import { compareDrivers, dragSteps, pauseClock, uiDriver } from './replay.mjs'

const browser = useBrowser()

const TOOL_CARDS = fileURLToPath(new URL('../docs/ui/tool-cards.js', import.meta.url))
const APPLY_PICK = /engine\.setTool\(\{ mode: tool\.mode, submode: tool\.submode \}\)/
// A recording that picks Sudoku's first sub-mode and then enters digits.
const SUDOKU_ID = 'value/audit-c7-alphabet-digit'
// Drags from recordings made in Edge/X, on boards whose links open in that tool: `[num, x, y]` through cell centres and
// edge midpoints in the recording's board units, then on to two corners, whose edge shows the board took the drag. At
// the recording's 38 px the first part takes cells alone and draws nothing.
// 95 px is the size whose pixels drew an extra edge on slitherlink (#622). 38 does not divide 63 in floats, so there the
// tie also breaks if the wanted pick is made on the scaled point.
const EDGE_DRAGS = [
  {
    id: 'genre/slitherlink',
    size: 95,
    drag: [[282, 95, 114], [40, 114, 114], [283, 133, 114], [129, 95, 171], [130, 133, 171]],
    edge: '129,130'
  },
  {
    id: 'genre/firefly',
    size: 63,
    drag: [[43, 228, 76], [475, 247, 76], [44, 266, 76], [476, 285, 76], [45, 304, 76], [198, 209, 133], [199, 247, 133]],
    edge: '198,199'
  }
]

describe('the UI driver on solve.html', () => {
  for (const { id, size, drag, edge } of EDGE_DRAGS) {
    // At an edge's midpoint a cell's centre and a corner are equally near, and the Edge/X drag takes whichever the
    // pointer's pixel favours.
    it(`draws only the corners' edge dragging in Edge/X on ${id} at ${size} px a cell`, async () => {
      const recording = await readRecording(id)
      const { context, page } = await openPenpa(browser(), recording.header.source, { solve: true, setup: pauseClock })
      try {
        await page.evaluate((px) => engine.setCellSize(px), size)
        const points = Object.fromEntries(drag.map(([num, x, y]) => [num, { x, y }]))
        const steps = dragSteps({ points }, drag.map(([num]) => num))
        const apply = uiDriver.start(page, steps)
        for (const step of steps) await apply(step)
        const { cellSize, submode } = await page.evaluate(() => ({ cellSize: engine.getState().cellSize, submode: engine.getTool().submode }))
        const { lineE } = (await page.evaluate(readEngineState)).pu_a
        assert.deepEqual({ cellSize, submode, lineE }, { cellSize: size, submode: 'edgex', lineE: { [edge]: 3 } })
      } finally {
        await context.close()
      }
    })
  }

  describe('with a planted wrong tool in the Mode card', () => {
    it('fails the replay: a pick that switches to Sudoku\'s second sub-mode', async () => {
      const source = await readFile(TOOL_CARDS, 'utf8')
      const planted = source.replace(APPLY_PICK, "engine.setTool({ mode: tool.mode, submode: tool.submode === '1' ? '2' : tool.submode })")
      assert.notEqual(planted, source, 'the line to plant in is in tool-cards.js')
      await assert.rejects(
        compareDrivers(browser(), await readRecording(SUDOKU_ID), {
          id: SUDOKU_ID,
          solve: true,
          served: true,
          setup: (context) => context.route(/\/ui\/tool-cards\.js(\?|$)/, (route) => route.fulfill({ contentType: 'text/javascript', body: planted }))
        }),
        /sudoku has no sub-mode 1 and style 9 to switch to/
      )
    })
  })
})
