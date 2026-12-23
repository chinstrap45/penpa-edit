// The calls that pick a mode's sub-mode and style take them as values, and the engine reads the choice from its own
// state: each of `MODE_PLANTS` (`live/plants.mjs`) turns its scenario here red.
// The key and click scenarios run on index.html, where Penpa+'s own handlers get every key.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MODE_PLANTS, plantSetup } from './plants.mjs'
import { newBoardSolveLink, openPenpa, takePageErrors, useBrowser } from './page.mjs'

const browser = useBrowser()

// Runs in the page: the current layer's `[sub-mode, style]` of `mode`, the tool in use, and whether each button of `ids` is pressed.
const readInPage = ({ mode, ids }) => ({
  tool: pu.mode[pu.mode.qa].edit_mode,
  values: pu.mode[pu.mode.qa][mode].slice(0, 2),
  pressed: ids.map((id) => document.getElementById(id).checked)
})
const read = (page, mode, ...ids) => page.evaluate(readInPage, { mode, ids })
const subModeOf = async (page, mode) => (await read(page, mode)).values[0]

// Runs in the page: a clock that moves a second at every look, so no two keys fall inside main.js's quick-release window.
const slowClockInPage = () => {
  let now = Date.now()
  Date.now = () => { now += 1000; return now }
}

const setMode = (page, mode) => page.evaluate((mode) => pu.mode_set(mode), mode)

async function importLink (page, link) {
  await page.evaluate((link) => import_url(link), link)
}

const SCENARIOS = {
  async remembered (page) {
    await page.evaluate(() => { pu.mode[pu.mode.qa].number.splice(0, 2, '5', 2) })
    await setMode(page, 'number')
    assert.deepEqual(await read(page, 'number', 'sub_number5', 'st_number2'), { tool: 'number', values: ['5', 2], pressed: [true, true] })
  },

  async values (page) {
    await setMode(page, 'number')
    await page.evaluate(() => { pu.submode_check('number', 3); pu.stylemode_check('number', '2') })
    assert.deepEqual(await read(page, 'number', 'sub_number3', 'st_number2'), { tool: 'number', values: ['3', 2], pressed: [true, true] })
    await page.evaluate(() => { pu.submode_check('number', '99'); pu.stylemode_check('number', 99) })
    assert.deepEqual((await read(page, 'number')).values, ['3', 2], 'a choice with no button changes nothing')
  },

  async composite (page) {
    for (const [tool, style] of [['linex', 'st_line3'], ['edgex', 'st_lineE3']]) {
      await page.evaluate((tool) => {
        document.getElementById('st_line2').checked = true
        document.getElementById('st_lineE2').checked = true
        pu.mode[pu.mode.qa].combi.splice(0, 2, tool, '')
      }, tool)
      await setMode(page, 'combi')
      assert.deepEqual(await read(page, 'combi', style), { tool: 'combi', values: [tool, 3], pressed: [true] })
    }
  },

  async holds (page) {
    await page.evaluate(slowClockInPage)
    await setMode(page, 'sudoku')
    for (const [key, lent] of [['Shift', '2'], ['Control', '3']]) {
      for (const before of ['1', '2', '3']) {
        await page.evaluate((before) => pu.submode_check('sudoku', before), before)
        await page.keyboard.down(key)
        assert.equal(await subModeOf(page, 'sudoku'), lent, `${key} held over ${before}`)
        await page.keyboard.up(key)
        assert.equal(await subModeOf(page, 'sudoku'), before, `${key} let go`)
      }
    }
  },

  async quickShift (page) {
    await setMode(page, 'sudoku')
    await page.evaluate(() => { const now = Date.now(); Date.now = () => now })
    await page.keyboard.press('Shift')
    await page.keyboard.press('5')
    assert.equal(await subModeOf(page, 'sudoku'), '2')
  },

  async multicolorKeys (page) {
    await setMode(page, 'multicolor')
    await page.keyboard.press('2')
    assert.deepEqual(await read(page, 'multicolor', 'st_surface8'), { tool: 'multicolor', values: ['', 8], pressed: [true] })
  },

  async multicolorAltKeys (page) {
    await setMode(page, 'multicolor')
    await page.keyboard.press('Alt+1')
    assert.deepEqual(await read(page, 'multicolor', 'st_surface11'), { tool: 'multicolor', values: ['', 11], pressed: [true] })
  },

  async surfaceKey (page) {
    await setMode(page, 'surface')
    await page.keyboard.press('2')
    assert.deepEqual(await read(page, 'surface', 'st_surface8'), { tool: 'surface', values: ['', 8], pressed: [true] })
  },

  async tab (page) {
    await page.evaluate(() => {
      UserSettings.tab_settings = ['sub_line3', 'sub_number10'].map((id) => PenpaText.modes.EN[PenpaText.modes.mapping.indexOf(id)])
    })
    await setMode(page, 'surface')
    const landed = []
    for (let press = 0; press < 2; press++) {
      await page.keyboard.press('Tab')
      landed.push(await page.evaluate(() => {
        const mode = pu.mode[pu.mode.qa].edit_mode
        return `${mode}/${pu.mode[pu.mode.qa][mode][0]}`
      }))
    }
    assert.deepEqual(landed.sort(), ['line/3', 'number/10'])
  },

  async shortcut (page) {
    await page.evaluate(() => { UserSettings.shortcuts_enabled = true })
    await setMode(page, 'surface')
    await page.keyboard.press('x')
    assert.deepEqual([(await read(page, 'sudoku')).tool, await subModeOf(page, 'sudoku')], ['sudoku', '2'])
  },

  async clicks (page) {
    await setMode(page, 'number')
    await page.dispatchEvent('#sub_number5_lb', 'mousedown')
    await page.dispatchEvent('#st_number2_lb', 'mousedown')
    await page.dispatchEvent('#sub_txt', 'mousedown') // a label with no button
    assert.deepEqual(await read(page, 'number', 'sub_number5', 'st_number2'), { tool: 'number', values: ['5', 2], pressed: [true, true] })
  },

  // Each radio button is ticked against the sub-mode, so only the engine's own state can give the right cage.
  async cage (page) {
    await setMode(page, 'cage')
    const seen = await page.evaluate(() => {
      const press = (submode, otherButton) => {
        pu.submode_check('cage', submode)
        document.getElementById(otherButton).checked = true
        pu.cageselection = []
        pu.drawing_mode = -1
        pu.mouse_mode = 'down_left'
        pu.mouse_cage(0, 0, pu.centerlist[12])
        const got = { killerCells: pu.cageselection.length, lineMode: pu.drawing_mode }
        pu.mouse_mode = 'out'
        pu.mouse_cage(0, 0, pu.centerlist[12])
        return got
      }
      const killer = press('1', 'sub_cage2')
      const free = press('2', 'sub_cage1')
      pu.submode_check('cage', '1')
      document.getElementById('sub_cage2').checked = true
      const drawn = () => { pu.redraw(); return document.getElementById('canvas').toDataURL() }
      pu.selection = []
      const bare = drawn()
      pu.selection = [pu.centerlist[12]]
      return { killer, free, highlighted: drawn() !== bare }
    })
    assert.deepEqual(seen, { killer: { killerCells: 1, lineMode: -1 }, free: { killerCells: 0, lineMode: 100 }, highlighted: true })
  },

  async multicolorClick (page) {
    await setMode(page, 'multicolor')
    await page.dispatchEvent('#st_surface8_lb', 'mousedown')
    assert.deepEqual(await read(page, 'multicolor', 'st_surface8'), { tool: 'multicolor', values: ['', 8], pressed: [true] })
  },

  async gokigen (page) {
    await importLink(page, 'https://puzz.link/p?gokigen/3/3/p')
    assert.equal(await subModeOf(page, 'lineE'), '2')
  },

  async tontti (page) {
    await importLink(page, 'https://puzz.link/p?tontti/3/3/j')
    assert.equal(await subModeOf(page, 'line'), '5')
  },

  async everyTool (page) {
    const missed = await page.evaluate(() => engine.listTools().flatMap(({ mode, submode, styles }) =>
      (styles.length ? styles.map((s) => s.style) : [null]).flatMap((style) => {
        engine.setTool({ mode, submode, style })
        const got = engine.getTool()
        return got.mode === mode && got.submode === submode && got.style === style ? [] : [{ asked: [mode, submode, style], got }]
      })))
    assert.deepEqual(missed, [])
  },

  async swatch (page) {
    await page.evaluate(() => { engine.setTool({ mode: 'multicolor', submode: null }); engine.colourSelection(3) })
    assert.deepEqual(await read(page, 'multicolor', 'st_surface3'), { tool: 'multicolor', values: ['', 3], pressed: [true] })
  }
}

// The scenarios that call the Engine API, which only solve.html has.
const ON_SOLVE_PAGE = ['everyTool', 'swatch']

async function run (t, name, plant) {
  const setup = plant && await plantSetup(plant)
  const solve = ON_SOLVE_PAGE.includes(name)
  const query = solve ? await newBoardSolveLink(browser()) : ''
  const { context, page } = await openPenpa(browser(), query, { served: true, solve, setup })
  t.after(() => context.close())
  if (solve) await page.evaluate(() => engine.ready)
  await SCENARIOS[name](page)
}

describe('a sub-mode and a style are given as values', () => {
  for (const name of Object.keys(SCENARIOS)) {
    it(name, (t) => run(t, name))
  }
})

describe('a planted change to a caller of submode_check or stylemode_check', () => {
  for (const plant of MODE_PLANTS) {
    it(`${plant.id} turns ${plant.scenario} red`, async (t) => {
      await assert.rejects(run(t, plant.scenario, plant), assert.AssertionError)
      takePageErrors()
    })
  }
})
