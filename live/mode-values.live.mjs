import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'

const browser = useBrowser()

const readInPage = (mode) => ({
  tool: pu.mode[pu.mode.qa].edit_mode,
  values: pu.mode[pu.mode.qa][mode].slice(0, 2)
})
const read = (page, mode) => page.evaluate(readInPage, mode)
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
    assert.deepEqual(await read(page, 'number'), { tool: 'number', values: ['5', 2] })
  },

  async values (page) {
    await setMode(page, 'number')
    await page.evaluate(() => { pu.submode_check('number', 3); pu.stylemode_check('number', '2') })
    assert.deepEqual(await read(page, 'number'), { tool: 'number', values: ['3', 2] })
    await page.evaluate(() => { pu.submode_check('number', '99'); pu.stylemode_check('number', 99) })
    assert.deepEqual((await read(page, 'number')).values, ['3', 2], 'a choice the tool does not offer changes nothing')
  },

  async composite (page) {
    for (const tool of ['linex', 'edgex']) {
      await page.evaluate((tool) => { pu.mode[pu.mode.qa].combi.splice(0, 2, tool, '') }, tool)
      await setMode(page, 'combi')
      assert.deepEqual(await read(page, 'combi'), { tool: 'combi', values: [tool, 3] })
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
    assert.deepEqual(await read(page, 'multicolor'), { tool: 'multicolor', values: ['', 8] })
  },

  async multicolorAltKeys (page) {
    await setMode(page, 'multicolor')
    await page.keyboard.press('Alt+1')
    assert.deepEqual(await read(page, 'multicolor'), { tool: 'multicolor', values: ['', 11] })
  },

  async surfaceKey (page) {
    await setMode(page, 'surface')
    await page.keyboard.press('2')
    assert.deepEqual(await read(page, 'surface'), { tool: 'surface', values: ['', 8] })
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

  async cage (page) {
    await setMode(page, 'cage')
    const seen = await page.evaluate(() => {
      const press = (submode) => {
        pu.submode_check('cage', submode)
        pu.cageselection = []
        pu.drawing_mode = -1
        pu.mouse_mode = 'down_left'
        pu.mouse_cage(0, 0, pu.centerlist[12])
        const got = { killerCells: pu.cageselection.length, lineMode: pu.drawing_mode }
        pu.mouse_mode = 'out'
        pu.mouse_cage(0, 0, pu.centerlist[12])
        return got
      }
      const killer = press('1')
      const free = press('2')
      pu.submode_check('cage', '1')
      const drawn = () => { pu.redraw(); return document.getElementById('canvas').toDataURL() }
      pu.selection = []
      const bare = drawn()
      pu.selection = [pu.centerlist[12]]
      return { killer, free, highlighted: drawn() !== bare }
    })
    assert.deepEqual(seen, { killer: { killerCells: 1, lineMode: -1 }, free: { killerCells: 0, lineMode: 100 }, highlighted: true })
  },

  async gokigen (page) {
    await importLink(page, 'https://puzz.link/p?gokigen/3/3/p')
    assert.equal(await subModeOf(page, 'lineE'), '2')
  },

  async tontti (page) {
    await importLink(page, 'https://puzz.link/p?tontti/3/3/j')
    assert.equal(await subModeOf(page, 'line'), '5')
  }
}

async function run (t, name) {
  const { context, page } = await openPenpa(browser(), '', { served: true })
  t.after(() => context.close())
  await SCENARIOS[name](page)
}

describe('a sub-mode and a style are given as values', () => {
  for (const name of Object.keys(SCENARIOS)) {
    it(name, (t) => run(t, name))
  }
})
