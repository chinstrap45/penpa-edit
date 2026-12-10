// The UI driver on `solve.html`: a recording replays on the solve page through real mouse and keyboard, mode
// changes through the Mode card (the recordings do, in `live/ui-replay-<k>.live.mjs`), and a planted wrong tool in
// the Mode card fails it. The solve page is checked against the engine driver on Penpa+'s page, so a difference is the
// new page's. A drag in Edge/X is also checked at a cell size the recordings were not made at.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { openPenpa, useBrowser } from './page.mjs'
import { readRecording } from './recordings.mjs'
import { compareDrivers, dragSteps, pauseClock, uiDriver } from './replay.mjs'

const browser = useBrowser()

const TOOL_CARDS = fileURLToPath(new URL('../docs/ui/tool-cards.js', import.meta.url))
const APPLY_PICK = /engine\.setTool\(\{ mode: tool\.mode, submode: tool\.submode \}\)/
// A recording that picks Sudoku's first sub-mode and then enters digits.
const SUDOKU_ID = 'value/audit-c7-alphabet-digit'
// Drags from recordings made in Edge/X, on boards whose links open in that tool, through cell centres and edge
// midpoints, in the recording's board units. `size` is the cell size the desk gives that board in the
// replay's window. 38 does not divide 63 in floats, so there the tie also breaks if the wanted pick is made on the
// scaled point.
const EDGE_DRAGS = [
  { id: 'genre/slitherlink', size: 95, points: { 282: { x: 95, y: 114 }, 40: { x: 114, y: 114 }, 283: { x: 133, y: 114 } } },
  { id: 'genre/firefly', size: 63, points: { 43: { x: 228, y: 76 }, 475: { x: 247, y: 76 }, 44: { x: 266, y: 76 }, 476: { x: 285, y: 76 }, 45: { x: 304, y: 76 } } }
]

describe('the UI driver on solve.html', () => {
  for (const { id, size, points } of EDGE_DRAGS) {
    // At an edge's midpoint a cell's centre and a corner are equally near, and the Edge/X drag takes whichever the
    // pointer's pixel favours. The same drag at the recording's 38 px takes cells alone and draws nothing.
    it(`drags in Edge/X through the points the recording's pixels do, on ${id} at ${size} px a cell`, async () => {
      const recording = await readRecording(id)
      const { context, page } = await openPenpa(browser(), recording.header.source, { solve: true, setup: pauseClock })
      try {
        await page.evaluate((px) => engine.setCellSize(px), size)
        // Each drag runs left to right, an order `Object.keys` does not keep.
        const nums = Object.keys(points).map(Number).sort((a, b) => points[a].x - points[b].x)
        const steps = dragSteps({ points }, nums)
        const apply = uiDriver.start(page, steps)
        for (const step of steps) await apply(step)
        assert.deepEqual(await page.evaluate(() => ({ size: pu.size, tool: pu.mode.pu_a.combi[0], lineE: pu.pu_a.lineE })),
          { size, tool: 'edgex', lineE: {} })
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
