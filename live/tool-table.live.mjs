// `engine.listTools()` lists from the tool table (`docs/js/tool_table.js`, #913): on every grid type it lists what
// Penpa+'s own menus, as the page has hidden them for that grid, offer, and it reads no element to do it. Each of
// `TABLE_PLANTS` (`live/plants.mjs`) turns one of its checks red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { penpaBoardLinksInPage, penpaGridTypeInPage, penpaGridTypesInPage, penpaNewGridInPage } from './edit-new-grid.mjs'
import { linkFromNewBoard, openPenpa, useBrowser, useCompositeInPage, withPage } from './page.mjs'
import { plantSetup, TABLE_PLANTS } from './plants.mjs'

const browser = useBrowser()

const GRIDS = [
  'square', 'sudoku', 'kakuro', 'hex', 'tri', 'pyramid', 'iso', 'tetrakis_square', 'truncated_square', 'snub_square',
  'cairo_pentagonal', 'rhombitrihexagonal', 'deltoidal_trihexagonal', 'penrose_P3'
]

// The links of a new board of `grid`, the uniform grids at a small size.
const newGridLinks = (grid) => withPage(browser(), '', async (page) => {
  const boxes = ['square', 'sudoku', 'kakuro'].includes(grid) ? {} : { nb_size1: 3 }
  await page.evaluate(penpaNewGridInPage, { type: grid, boxes })
  return page.evaluate(penpaBoardLinksInPage)
})

// Each tool `listTools()` gives, and each tool the menus show: an entry Penpa+ leaves out of this grid or this mode of
// the page is hidden by `is_hidden` or `display: none`, on itself or an entry around it. `grid` is the open grid type.
function menusInPage (grid) {
  const shown = (node, box) => {
    for (let n = node; n && n !== box; n = n.parentElement) {
      if (n.classList.contains('is_hidden') || n.style.display === 'none') return false
    }
    return Boolean(node)
  }
  const subs = (mode) => {
    const box = document.getElementById(`mode_${mode}`)
    if (mode === 'symbol') {
      return [...box.querySelectorAll('span[id^=ms_]')].filter((node) => shown(node, box)).map((node) => node.id.slice(3))
    }
    if (mode === 'combi') {
      return penpa_modes[grid].combisub.filter((name) => shown(document.getElementById(`combisub_${name}`), box))
    }
    const radios = box ? [...box.querySelectorAll(`input[type=radio][id^="sub_${mode}"]`)] : []
    const offered = radios.filter((radio) => shown(document.getElementById(`${radio.id}_lb`), box) && penpa_modes[grid].sub.includes(radio.id.slice(4)))
    return offered.length ? offered.map((radio) => radio.value) : [null]
  }
  const menus = penpa_modes[grid].mode.filter((mode) => shown(document.getElementById(`mo_${mode}_lb`), null))
    .flatMap((mode) => subs(mode).map((submode) => `${mode}/${submode}`))
  return menus
}

const listedInPage = () => engine.listTools().map((tool) => `${tool.mode}/${tool.submode}`)

async function onPage (query, options, act) {
  const opened = await openPenpa(browser(), query, options)
  try {
    // index.html, where the menus are, has no Engine API to wait on.
    await opened.page.evaluate(() => window.engine?.ready)
    return await act(opened.page)
  } finally {
    await opened.context.close()
  }
}

async function listsWhatTheMenusOffer (grid, setup) {
  const links = await newGridLinks(grid)
  for (const [kind, query] of Object.entries(links)) {
    const { opened, listed } = await onPage(query, { [kind === 'edit' ? 'edit' : 'solve']: true, setup }, async (page) =>
      ({ opened: await page.evaluate(penpaGridTypeInPage), listed: await page.evaluate(listedInPage) }))
    // The built pages have no menus, so they are read off index.html on the same link.
    const menus = await onPage(query, {}, (page) => page.evaluate(menusInPage, grid))
    assert.equal(opened, grid)
    assert.ok(listed.length > 0, `the ${kind} link offers tools`)
    assert.deepEqual(listed, menus, `the ${kind} link`)
  }
}

// Each Composite tool's styles as listed, against the style box Penpa+ shows once it is the tool.
function compositeStylesInPage (tools) {
  return tools.map((tool) => {
    window.useCompositeInPage(tool.submode)
    const box = ['line', 'lineE'].find((name) => document.getElementById(`style_${name}`).style.display !== 'none')
    const shown = box ? [...document.querySelectorAll(`#style_${box} input[type=radio]`)].map((radio) => Number(radio.value)) : []
    return { submode: tool.submode, listed: tool.listed, shown }
  })
}

async function listsTheStylesPenpaShows (setup) {
  const { solve } = await newGridLinks('square')
  const listed = await onPage(solve, { solve: true, setup }, (page) => page.evaluate(() => engine.listTools()
    .filter((tool) => tool.mode === 'combi').map((tool) => ({ submode: tool.submode, listed: tool.styles.map((s) => s.style) }))))
  const tools = await onPage(solve, {}, async (page) => {
    await page.addScriptTag({ content: `window.useCompositeInPage = ${useCompositeInPage}` })
    return page.evaluate(compositeStylesInPage, listed)
  })
  assert.ok(tools.some((tool) => tool.shown.length > 0), 'some Composite tool has styles')
  assert.deepEqual(tools.map(({ submode, listed }) => [submode, listed]), tools.map(({ submode, shown }) => [submode, shown]))
}

// The styles whose menu label is words, as listed and as the menu words them.
const worded = () => engine.listTools().filter((tool) => ['lineE', 'wall', 'symbol', 'cage'].includes(tool.mode))
  .flatMap((tool) => tool.styles.map(({ style, name }) => ({ tool: `${tool.mode}/${tool.submode} ${style}`, id: `st_${tool.mode}${style}_lb`, name })))

function wordedStylesInPage (styles) {
  return styles.map((style) => ({ ...style, words: document.getElementById(style.id).textContent.trim().toLowerCase() }))
    .filter(({ words }) => words.length > 1)
}

async function namesStylesAsTheMenusWordThem (setup) {
  const { solve } = await newGridLinks('square')
  const listed = await onPage(solve, { solve: true, setup }, (page) => page.evaluate(worded))
  const styles = await onPage(solve, {}, (page) => page.evaluate(wordedStylesInPage, listed))
  assert.ok(styles.length > 0, 'some styles are worded')
  assert.deepEqual(styles.map(({ tool, name }) => [tool, name]), styles.map(({ tool, words }) => [tool, words]))
}

const SCENARIOS = { composite: listsTheStylesPenpaShows, names: namesStylesAsTheMenusWordThem }
const scenario = (name, setup) => SCENARIOS[name]?.(setup) ?? listsWhatTheMenusOffer(name, setup)

describe('engine.listTools on every grid type', () => {
  for (const grid of GRIDS) {
    it(`lists what the menus offer on a ${grid} grid's solve, competitive and edit links`, () => scenario(grid))
  }

  it('lists for each Composite tool the styles Penpa+ shows for it', () => scenario('composite'))

  it('names each worded style as the menu does', () => scenario('names'))

  it('covers every grid type Penpa+ lists', async () => {
    assert.deepEqual([...GRIDS].sort(), (await linkFromNewBoard(browser(), penpaGridTypesInPage)).sort())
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

describe('each planted bug in the tool list turns its check red', () => {
  for (const plant of TABLE_PLANTS) {
    it(plant.id, async () => {
      await assert.rejects(scenario(plant.scenario, await plantSetup(plant)), { name: 'AssertionError' })
    })
  }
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
      } finally {
        await opened.context.close()
      }
    })
  }
})
