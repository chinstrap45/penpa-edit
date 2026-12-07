// Line + direction marks (combi/linedir) on the solve page: a right-button drag through cell centres draws the line and an
// arrowhead the way of the drag on each edge it crosses, in one stroke (#717); the cases are live/linedir-drag.mjs's.
import { openSolvePage, setTool, useBrowser } from './page.mjs'
import { linedirAngledCases, linedirDragCases } from './linedir-drag.mjs'

const browser = useBrowser()

linedirDragCases('the solve page', browser, {
  open: (query) => openSolvePage(browser(), query),
  useLinedir: (page) => setTool(page, { mode: 'combi', submode: 'linedir' }),
  useLinex: (page) => setTool(page, { mode: 'combi', submode: 'linex' }),
  undo: (page) => page.evaluate(() => engine.undo()),
  solved: (page) => page.evaluate(() => engine.getState().solved)
})

linedirAngledCases('the solve page', browser, {
  open: (query) => openSolvePage(browser(), query),
  offered: (page) => page.evaluate(() => engine.listTools().some((tool) => tool.mode === 'combi' && tool.submode === 'linedir')),
  useLinedir: (page) => setTool(page, { mode: 'combi', submode: 'linedir' }),
  undo: (page) => page.evaluate(() => engine.undo())
})
