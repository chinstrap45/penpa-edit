// What `engine.listTools()` offers per grid type and page, against `tool-table.expected.json`: Penpa+'s menu lists on each grid's links.
// The file is the record: a change to it is a change to the tools offered. The styles' own table is checked against the menus in test/tool-table.test.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { boardLinksInPage, gridTypeInPage, newGridInPage } from './edit-new-grid.mjs'
import { openPenpa, useBrowser, withPage } from './page.mjs'
import { linkFromNewBoard } from './boards.mjs'

const browser = useBrowser()

const GRIDS = [
  'square', 'sudoku', 'kakuro', 'hex', 'tri', 'pyramid', 'iso', 'tetrakis_square', 'truncated_square', 'snub_square',
  'cairo_pentagonal', 'rhombitrihexagonal', 'deltoidal_trihexagonal', 'penrose_P3'
]

// The links of a new board of `grid`, the uniform grids at a small size.
const newGridLinks = (grid) => withPage(browser(), '', async (page) => {
  // A Penrose grid's second size is its order.
  const form = ['square', 'sudoku', 'kakuro'].includes(grid) ? {} : { size1: 3, ...(grid === 'penrose_P3' && { size2: 5 }) }
  await page.evaluate(newGridInPage, { type: grid, form })
  return page.evaluate(boardLinksInPage)
})

const EXPECTED = JSON.parse(readFileSync(new URL('tool-table.expected.json', import.meta.url), 'utf8'))

// `edit` is a square's edit link; a grid lacks `notOnGrid[grid]`, a solve link also `hiddenOnSolve`, a competitive one also `hiddenOnContest`.
function expectedTools (grid, kind) {
  const without = [EXPECTED.notOnGrid[grid], kind !== 'edit' && EXPECTED.hiddenOnSolve, kind === 'contest' && EXPECTED.hiddenOnContest]
  return EXPECTED.edit.filter((tool) => !without.some((list) => list && list.includes(tool)))
}

const listedInPage = () => engine.listTools().map((tool) => `${tool.mode}/${tool.submode}`)

async function onPage (query, options, act) {
  const opened = await openPenpa(browser(), query, options)
  try {
    await opened.page.evaluate(() => window.engine.ready)
    return await act(opened.page)
  } finally {
    await opened.context.close()
  }
}

async function listsTheExpectedTools (grid) {
  const links = await newGridLinks(grid)
  for (const [kind, query] of Object.entries(links)) {
    const { opened, listed } = await onPage(query, { [kind === 'edit' ? 'edit' : 'solve']: true }, async (page) =>
      ({ opened: await page.evaluate(gridTypeInPage), listed: await page.evaluate(listedInPage) }))
    assert.equal(opened, grid)
    assert.deepEqual(listed, expectedTools(grid, kind), `the ${kind} link`)
  }
}

const stylesInPage = () => {
  const tools = engine.listTools()
  return {
    composites: Object.fromEntries(tools.filter((tool) => tool.mode === 'combi').map((tool) => [tool.submode, tool.styles.map((s) => s.style)])),
    names: Object.fromEntries(tools.filter((tool) => ['lineE', 'wall', 'symbol', 'cage'].includes(tool.mode))
      .flatMap((tool) => tool.styles.map(({ style, name }) => [`${tool.mode} ${style}`, name])))
  }
}

async function squareStyles () {
  const { solve } = await newGridLinks('square')
  return onPage(solve, { solve: true }, (page) => page.evaluate(stylesInPage))
}

describe('engine.listTools on every grid type', () => {
  for (const grid of GRIDS) {
    it(`lists a ${grid} grid's tools on its solve, competitive and edit links`, () => listsTheExpectedTools(grid))
  }

  it('lists for each Composite tool its styles', async () => {
    assert.deepEqual((await squareStyles()).composites, EXPECTED.compositeStyles)
  })

  it('names each style', async () => {
    assert.deepEqual((await squareStyles()).names, EXPECTED.styleNames)
  })

  it('covers every grid type Penpa+ lists', async () => {
    assert.deepEqual([...GRIDS].sort(), (await linkFromNewBoard(browser(), () => Object.keys(penpa_modes))).sort())
  })

  it('throws where no puzzle is open', async () => {
    const { solve } = await newGridLinks('square')
    const message = await onPage(solve, { solve: true }, (page) => page.evaluate(() => {
      window.pu = undefined
      try {
        engine.listTools()
      } catch (error) {
        return error.message
      }
    }))
    assert.equal(message, 'engine: no puzzle is open')
  })
})

// Records each element lookup made while the tool list is being built. The bridge builds it once, at first use, so the
// page is watched from its first script; the two functions' names in the stack say a lookup was theirs, however deep,
// since V8 keeps only ten frames unless told otherwise.
function watchLookups () {
  window.catalogLookups = []
  Error.stackTraceLimit = Infinity
  const lookups = ['getElementById', 'querySelector', 'querySelectorAll', 'getElementsByClassName', 'getElementsByTagName', 'getElementsByName']
  for (const [owner, name] of [Document, Element].flatMap((owner) => lookups.filter((name) => Object.hasOwn(owner.prototype, name)).map((name) => [owner, name]))) {
    const original = owner.prototype[name]
    owner.prototype[name] = function (...args) {
      const stack = new Error().stack
      if (/\b(toolCatalog|buildCatalog)\b/.test(stack)) window.catalogLookups.push(`${name}(${args.join(', ')})`)
      return original.apply(this, args)
    }
  }
}

describe('engine.listTools looks no element up', () => {
  for (const kind of ['solve', 'edit']) {
    it(`on the ${kind} page`, async () => {
      const links = await newGridLinks('square')
      const opened = await openPenpa(browser(), links[kind], { [kind]: true, setup: (context) => context.addInitScript(watchLookups) })
      try {
        await opened.page.evaluate(() => engine.ready)
        assert.ok(await opened.page.evaluate(() => engine.listTools().length) > 0)
        assert.deepEqual(await opened.page.evaluate(() => window.catalogLookups), [])
        // The watch sees a lookup made under one of the names it watches for.
        assert.deepEqual(await opened.page.evaluate(() => {
          const buildCatalog = () => document.getElementById('planted')
          buildCatalog()
          return window.catalogLookups
        }), ['getElementById(planted)'])
      } finally {
        await opened.context.close()
      }
    })
  }
})
