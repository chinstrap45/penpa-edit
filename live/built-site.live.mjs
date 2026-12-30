// The site as Pages deploys it (`live/build-site.mjs`, this checkout as both branches): the solve, Setter and phone pages
// load every script and style sheet they name, and their engine has the names the checkout's own files give it. A cut
// into more files that the build, a page or its load order misses shows here. Blind to GitHub Pages' own serving, a real
// phone and tablets.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { AKARI_SOLVE, DESK_SIZE, openPenpa, PHONE_SCREEN, useBrowser, waitForDesk } from './page.mjs'
import { shadeFirstCellInPage } from './boards.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SITE = 'https://built.test'

let folder
before(() => {
  folder = mkdtempSync(join(tmpdir(), 'penpa-built-'))
  execFileSync(process.execPath, [join(ROOT, 'live/build-site.mjs'), ROOT, ROOT, join(folder, 'site')])
})
after(() => rmSync(folder, { recursive: true, force: true }))

// The shaded cells of the layer being drawn on: the Setter page's is the question's.
const shadedInPage = () => Object.keys(window.pu[window.pu.mode.qa].surface).length

function namesInPage () {
  return { engine: Object.keys(window.engine).sort(), puzzle: Object.getOwnPropertyNames(Object.getPrototypeOf(Object.getPrototypeOf(window.pu)).constructor.prototype).sort() }
}

// Opens `name` from the built folder, or from the checkout's `docs/` (`built: false`), and gives back what it has.
async function open (name, query, { built = true, contextOptions } = {}) {
  const missing = []
  const opened = await openPenpa(browser(), query, {
    url: `${built ? SITE : 'https://penpa.test'}/${name}.html`,
    served: !built,
    solve: name === 'solve',
    edit: name === 'edit',
    contextOptions,
    ready: () => typeof window.engine !== 'undefined' && typeof window.pu !== 'undefined',
    setup: (context) => built && context.route(`${SITE}/**`, (route) => {
      const path = join(folder, 'site', new URL(route.request().url()).pathname)
      if (!existsSync(path)) missing.push(path)
      return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 })
    })
  })
  return { ...opened, missing }
}

const PAGES = [
  ['solve', AKARI_SOLVE, DESK_SIZE],
  ['edit', '', DESK_SIZE],
  ['phone', AKARI_SOLVE, PHONE_SCREEN]
]

describe('the site as it is deployed', () => {
  for (const [name, query, contextOptions] of PAGES) {
    it(`opens the ${name} page with every file it names and the engine whole`, { timeout: 90000 }, async () => {
      const source = await open(name, query, { built: false, contextOptions })
      const expected = await source.page.evaluate(namesInPage)
      const { page, missing } = await open(name, query, { contextOptions })
      if (name === 'phone') await page.evaluate(() => window.phoneReady)
      else await waitForDesk(page)
      assert.deepEqual(await page.evaluate(namesInPage), expected)
      assert.ok(expected.engine.length > 100 && expected.puzzle.length > 300, `${expected.engine.length} engine calls, ${expected.puzzle.length} puzzle methods`)
      const sheets = await page.evaluate(() => [...document.styleSheets].filter((sheet) => sheet.href).map((sheet) => [sheet.href, sheet.cssRules.length]))
      assert.ok(sheets.length > 0, 'the page has style sheets')
      assert.deepEqual(sheets.filter(([, rules]) => rules === 0), [])
      await page.evaluate(() => engine.setTool({ mode: 'surface', style: 1 }))
      await page.evaluate(shadeFirstCellInPage)
      await settleTo(() => page.evaluate(shadedInPage), 1)
      await page.evaluate(() => engine.undo())
      await settleTo(() => page.evaluate(shadedInPage), 0)
      assert.deepEqual(missing, [])
    })
  }
})
