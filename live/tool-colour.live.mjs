// A tool with no colour swatch of its own (every Special tool, Shape and Cage style) starts at its default and has a
// colour control on the Mode card: the control shows the colour the next shape gets, remembers a pick for that tool
// alone, and a colour picked in another tool never reaches it (#866).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterChange, newBoardSolveLink, openSolvePage, setTool, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'

const browser = useBrowser()

const open = async () => {
  const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
  await opened.page.evaluate(() => engine.setSetting('custom_colors_on', true))
  return opened
}

const control = (page) => page.getByRole('region', { name: 'Mode' }).getByLabel('Colour', { exact: true })

async function drawThermo (page, indexes) {
  const [first, ...rest] = indexes
  const start = await cellPixel(page, first)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (const index of rest) {
    const at = await cellPixel(page, index)
    await page.mouse.move(at.x, at.y, { steps: 3 })
  }
  await page.mouse.up()
}

// The colour Penpa+ draws the next shape in, which its picker holds, as `#rrggbb`.
const drawnColour = (page) => page.evaluate(() => tinycolor(pu.get_customcolor()).toHexString())

const thermoColours = (page, key = 'thermo') => page.evaluate((key) => (readEngineState().pu_a_col[key] ?? []).map((c) => c ?? null), key)

describe('the colour of a tool with no swatch', () => {
  it('starts a thermometer at its default after another tool picked a colour', async () => {
    const { page, context } = await open()
    try {
      await setTool(page, { mode: 'line', style: 3 })
      await page.evaluate(() => pu.update_customcolor('rgba(0,255,0,1)'))
      await setTool(page, { mode: 'special', submode: 'thermo' })
      await afterChange(page)
      await drawThermo(page, [0, 1, 2])
      assert.deepEqual((await thermoColours(page)).filter(Boolean), [], 'the default colour is stored as none')
      assert.equal(await control(page).inputValue(), await page.evaluate(() => tinycolor(CustomColor.default_special_style_color('thermo')).toHexString()))
    } finally {
      await context.close()
    }
  })

  it('shows a control for Special, Shape and Cage tools and none for a swatch tool or with custom colours off', async () => {
    const { page, context } = await open()
    try {
      for (const tool of [{ mode: 'special', submode: 'arrows' }, { mode: 'symbol', submode: 'circle_L' }, { mode: 'cage', style: 10 }]) {
        await setTool(page, tool)
        await afterChange(page)
        assert.equal(await control(page).count(), 1, `${tool.mode} has a colour control`)
      }
      for (const tool of [{ mode: 'line', style: 3 }, { mode: 'surface', style: 1 }]) {
        await setTool(page, tool)
        await afterChange(page)
        assert.equal(await control(page).count(), 0, `${tool.mode} has none`)
      }
      await setTool(page, { mode: 'special', submode: 'thermo' })
      await page.evaluate(() => engine.setSetting('custom_colors_on', false))
      await afterChange(page)
      assert.equal(await control(page).count(), 0, 'custom colours off')
    } finally {
      await context.close()
    }
  })

  it('draws a thermometer in the picked colour and keeps the pick for that tool alone', async () => {
    const { page, context } = await open()
    try {
      await setTool(page, { mode: 'special', submode: 'thermo' })
      await afterChange(page)
      const defaultThermo = await control(page).inputValue()
      await control(page).fill('#ff0000')
      await drawThermo(page, [0, 1, 2])
      assert.deepEqual((await thermoColours(page)).filter(Boolean), ['rgba(255,0,0,1)'])
      await setTool(page, { mode: 'special', submode: 'nobulbthermo' })
      await afterChange(page)
      assert.equal(await control(page).inputValue(), defaultThermo, 'another tool starts at its own default')
      await setTool(page, { mode: 'special', submode: 'thermo' })
      await afterChange(page)
      assert.equal(await control(page).inputValue(), '#ff0000', 'the pick is remembered')
      assert.equal(await drawnColour(page), '#ff0000', 'a sub-mode change inside Special keeps the pick')
      await setTool(page, { mode: 'special', submode: 'nobulbthermo' })
      assert.equal(await drawnColour(page), defaultThermo, 'the next shape of another tool gets its default')
      await setTool(page, { mode: 'line', style: 3 })
      await setTool(page, { mode: 'special', submode: 'thermo' })
      assert.equal(await drawnColour(page), '#ff0000', 'coming back to the mode gets the tool\'s pick')
      await setTool(page, { mode: 'special', submode: 'nobulbthermo' })
      await setTool(page, { mode: 'line', style: 3 })
      await page.evaluate(() => pu.mode_set('special')) // a mode key, which does not re-pick the sub-mode
      assert.equal(await drawnColour(page), defaultThermo, 'coming back to the mode gets the remembered tool\'s own colour')
      await setTool(page, { mode: 'cage', style: 10 })
      await afterChange(page)
      await control(page).fill('#0000ff')
      await setTool(page, { mode: 'cage', style: 7 })
      await afterChange(page)
      assert.notEqual(await control(page).inputValue(), '#0000ff', 'a Cage style has its own colour')
      await setTool(page, { mode: 'cage', style: 10 })
      await afterChange(page)
      assert.equal(await control(page).inputValue(), '#0000ff')
    } finally {
      await context.close()
    }
  })

  it("keeps a Shape's pick for that shape alone", async () => {
    const { page, context } = await open()
    try {
      await setTool(page, { mode: 'symbol', submode: 'circle_L' })
      await afterChange(page)
      const defaultShape = await control(page).inputValue()
      await control(page).fill('#00ff00')
      await setTool(page, { mode: 'symbol', submode: 'square_L' })
      await afterChange(page)
      assert.notEqual(await control(page).inputValue(), '#00ff00')
      assert.ok(defaultShape)
      await setTool(page, { mode: 'symbol', submode: 'circle_L' })
      await afterChange(page)
      assert.equal(await control(page).inputValue(), '#00ff00')
    } finally {
      await context.close()
    }
  })
})
