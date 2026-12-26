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
