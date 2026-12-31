import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, afterChange, closeSettings, openPenpa, openSettings, openSolvePage, scaleText, setTheme, setTool, showSection, useBrowser, waitForDesk, WCAG_GRAPHIC } from './page.mjs'
import { dragColumnBar, moveCard } from './desk-layout.mjs'
import { cellPixel } from './replay.mjs'
import { editLinkOfNewBoard, reopen } from './setter-page.mjs'
import { newBoardSolveLink } from './boards.mjs'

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

const drawnColour = (page) => page.evaluate(() => tinycolor(pu.get_customcolor()).toHexString())

const thermoColours = (page, layer) => page.evaluate((layer) => (pu[`${layer}_col`].thermo ?? []).filter(Boolean), layer)

describe('the colour of a tool with no swatch', () => {
  for (const layer of ['pu_a', 'pu_q']) {
    it(`starts a thermometer at its default after another tool picked a colour, in ${layer}`, async () => {
      const { page, context } = await open()
      try {
        await page.evaluate((layer) => pu.mode_qa(layer), layer)
        await setTool(page, { mode: 'line', style: 3 })
        // What a pick does: the colour reaches the engine, then the tool.
        await page.evaluate(() => {
          pickColour('rgba(0,255,0,1)')
          pu.update_customcolor('rgba(0,255,0,1)')
        })
        assert.equal(await drawnColour(page), '#00ff00')
        await setTool(page, { mode: 'special', submode: 'thermo' })
        await afterChange(page)
        const defaultThermo = await page.evaluate(() => tinycolor(CustomColor.default_special_style_color('thermo')).toHexString())
        assert.equal(await drawnColour(page), defaultThermo)
        await drawThermo(page, [0, 1, 2])
        assert.equal(await page.evaluate((layer) => pu[layer].thermo.length, layer), 1, 'a thermometer was drawn')
        assert.deepEqual(await thermoColours(page, layer), [], 'the default colour is stored as none')
        assert.equal(await control(page).inputValue(), defaultThermo)
      } finally {
        await context.close()
      }
    })
  }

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
      assert.deepEqual(await thermoColours(page, 'pu_a'), ['rgba(255,0,0,1)'])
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
      await control(page).fill('#00ff00')
      assert.equal(await drawnColour(page), '#00ff00')
      await setTool(page, { mode: 'symbol', submode: 'square_L' })
      await afterChange(page)
      assert.notEqual(await control(page).inputValue(), '#00ff00')
      assert.notEqual(await drawnColour(page), '#00ff00')
      await setTool(page, { mode: 'symbol', submode: 'circle_L' })
      await afterChange(page)
      assert.equal(await control(page).inputValue(), '#00ff00')
      assert.equal(await drawnColour(page), '#00ff00')
    } finally {
      await context.close()
    }
  })

  it('shows a colour set by a script at once, and refuses a tool with no control or a value that is no colour', async () => {
    const { page, context } = await open()
    try {
      await setTool(page, { mode: 'special', submode: 'arrows' })
      await afterChange(page)
      await page.evaluate(() => engine.setToolColour('#123456'))
      await afterChange(page)
      assert.equal(await control(page).inputValue(), '#123456')
      assert.equal(await drawnColour(page), '#123456')
      await assert.rejects(page.evaluate(() => engine.setToolColour('not a colour')), /not a colour/)
      await setTool(page, { mode: 'line', style: 3 })
      await assert.rejects(page.evaluate(() => engine.setToolColour('#123456')), /takes no colour/)
    } finally {
      await context.close()
    }
  })

  it('gives a tool the last colour picked, as a link load does', async () => {
    const { page, context } = await open()
    try {
      await setTool(page, { mode: 'special', submode: 'thermo' })
      await afterChange(page)
      await control(page).fill('#ff0000')
      // A load reads the one colour last picked from the link; the per-tool picks are not saved.
      await page.evaluate(() => {
        pu.custom_colors = {}
        pickColour('#000000')
        pu.mode_set('special', 'url')
      })
      assert.equal(await drawnColour(page), '#ff0000')
    } finally {
      await context.close()
    }
  })
})

describe('the click colours of Surface', () => {
  const modeCard = (page) => page.getByRole('region', { name: 'Mode' })
  const swatches = (page) => modeCard(page).getByRole('group', { name: 'Style' }).getByRole('button')
  const swatch = (page, name) => modeCard(page).getByRole('button', { name, exact: true })
  // [name, tooltip, the filled mouse buttons], one entry a mouse mark. A button's side is read from where it is drawn.
  const marks = (page) => swatches(page).evaluateAll((all) => all.flatMap((b) => [...b.querySelectorAll('.ui-mousemark')].map((mark) => {
    const middle = ({ left, right }) => (left + right) / 2
    const filled = [...mark.querySelectorAll('.is-filled')].map((part) => part.getBoundingClientRect())
    const sides = filled.map((part) => (middle(part) < middle(mark.getBoundingClientRect()) ? 'left' : 'right'))
    return [b.getAttribute('aria-label'), b.title, sides.join('+')]
  })))
  const second = (page) => page.evaluate(() => engine.getSettings().secondcolor)
  const setSecond = (page, style) => page.evaluate((s) => engine.setSetting('secondcolor', s), style)
  const leftMark = (name) => [name, name, 'left']
  const rightMark = (name) => [`${name}, right-click colour`, `${name}, right-click colour`, 'right']
  const bothMark = (name) => [`${name}, right-click colour`, `${name}, right-click colour`, 'left+right']
  // In the order the swatches are drawn.
  const assertMarks = async (page, wanted, message) => {
    await afterChange(page)
    assert.deepEqual(await marks(page), wanted, message)
  }
  const GREEN = 2
  const BLACK = 4
  const BLUE = 5
  const RED = 6

  for (const edit of [false, true]) {
    it(`each carry a mouse mark that follows a click, a right-click and Settings, on the ${edit ? 'Setter' : 'solve'} page`, async () => {
      const { page, context } = edit
        ? await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 6 }), { edit: true })
        : await openSolvePage(browser(), await newBoardSolveLink(browser()))
      try {
        await waitForDesk(page)
        await setTool(page, { mode: 'surface', style: BLACK })
        await assertMarks(page, [leftMark('black'), rightMark('green')])

        await swatch(page, 'red').click({ button: 'right' })
        await assertMarks(page, [leftMark('black'), rightMark('red')])
        assert.equal(await second(page), RED)
        assert.equal(await page.evaluate(() => engine.getTool().style), BLACK, 'the left-click colour stays')

        const at = await cellPixel(page, 3)
        await page.mouse.click(at.x, at.y, { button: 'right' })
        assert.deepEqual(await page.evaluate((edit) => Object.values(edit ? pu.pu_q.surface : pu.pu_a.surface), edit), [RED])

        await reopen(page, page.url())
        await setTool(page, { mode: 'surface', style: BLACK })
        await assertMarks(page, [leftMark('black'), rightMark('red')], 'the choice is saved')

        await openSettings(page)
        const board = await showSection(page, 'Board')
        await board.getByRole('combobox', { name: 'Surface right-click colour' }).click()
        await board.getByRole('option', { name: 'Blue', exact: true }).click()
        await closeSettings(page)
        await assertMarks(page, [leftMark('black'), rightMark('blue')], 'a change from Settings moves the mark')

        await swatch(page, 'blue, right-click colour').click()
        await assertMarks(page, [bothMark('blue')], 'one colour for both clicks')

        await swatch(page, 'green').click()
        await assertMarks(page, [leftMark('green'), rightMark('blue')])
      } finally {
        await context.close()
      }
    })
  }

  it('leave every digit clear of the mark, which grows with the text scale and is hidden from a screen reader', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    const measured = () => swatches(page).evaluateAll((all) => {
      const mark = document.querySelector('.ui-mousemark')
      const box = mark.getBoundingClientRect()
      const pen = document.createElement('canvas').getContext('2d')
      // A text's own box is taller than its ink, so the top of the digit is measured from its baseline.
      const inkTop = (text) => {
        const { fontWeight, fontSize, fontFamily } = getComputedStyle(text)
        // At a digit's own size the measure is rounded to a whole pixel.
        const times = 20
        pen.font = `${fontWeight} ${parseFloat(fontSize) * times}px ${fontFamily}`
        const drawn = text.getScreenCTM()
        return drawn.f + drawn.d * (text.getAttribute('y') - pen.measureText(text.textContent).actualBoundingBoxAscent / times)
      }
      const covered = all.map((b) => b.querySelector('text')).filter((text) => {
        const digit = text.getBoundingClientRect()
        return digit.left < box.right && digit.right > box.left && inkTop(text) < box.bottom && digit.bottom > box.top
      })
      return { digits: all.length, covered: covered.map((text) => text.textContent), width: box.width, height: box.height, hidden: mark.getAttribute('aria-hidden') }
    })
    try {
      // The two-digit swatches, whose digits come nearest the mark.
      for (const style of [11, 12]) {
        await setTool(page, { mode: 'surface', style })
        await setSecond(page, style)
        await afterChange(page)
        const { digits, covered, hidden } = await measured()
        assert.deepEqual({ digits, covered, hidden }, { digits: 12, covered: [], hidden: 'true' }, `the mark on style ${style}`)
      }
      await scaleText(page, 1)
      const small = await measured()
      await scaleText(page, 1.5)
      const large = await measured()
      assert.deepEqual([large.width / small.width, large.height / small.height, large.covered], [1.5, 1.5, []])
    } finally {
      await context.close()
    }
  })

  it('show the whole mark of a colour whose neighbour is marked too, and leave a press there to the neighbour', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    try {
      await setTool(page, { mode: 'surface', style: BLACK })
      await assertMarks(page, [leftMark('black'), rightMark('green')])
      const mark = swatch(page, 'black').locator('.ui-mousemark')
      // On the mouse's lower right, where it lies over the green swatch.
      const { x, y, width, height } = await mark.boundingBox()
      const over = { x: x + width * 0.8, y: y + height * 0.72 }
      await mark.evaluate((node) => { node.style.pointerEvents = 'auto' }) // so that the page can be asked what is drawn there
      assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).getAttribute('class'), over), 'ui-mouse-body')
      await mark.evaluate((node) => node.style.removeProperty('pointer-events'))
      await page.mouse.click(over.x, over.y)
      await assertMarks(page, [bothMark('green')])
    } finally {
      await context.close()
    }
  })

  it('show the whole mark of the last swatch in the narrowest column', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: { viewport: { width: 1100, height: 768 } } })
    try {
      await setTool(page, { mode: 'surface', style: BLACK })
      await moveCard(page, 'Mode', 'below', 'Mouse')
      await dragColumnBar(page, 'left', -400)
      await setSecond(page, BLUE)
      await assertMarks(page, [leftMark('black'), rightMark('blue')])
      const { card, past } = await swatch(page, 'blue, right-click colour').locator('.ui-mousemark').evaluate((mark) => {
        const body = mark.closest('.ui-body')
        return { card: body.closest('.ui-card').offsetWidth, past: mark.getBoundingClientRect().right - (body.getBoundingClientRect().left + body.clientWidth) }
      })
      assert.equal(card, 200, 'the column is at its least width')
      assert.ok(past <= 0, `the mark reaches ${past}px past the card's body`)
    } finally {
      await context.close()
    }
  })

  it('draw the filled button, the outline and the light edge so that each stands out, on the dark card too', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    try {
      await setTool(page, { mode: 'surface', style: BLACK })
      await addContrastHelpers(page)
      await setTheme(page, 'dark')
      await afterChange(page)
      const ratios = await swatch(page, 'black').locator('.ui-mousemark').evaluate((mark) => {
        const { parse, over, ratio } = window.__helpers()
        const paint = (part, property) => parse(getComputedStyle(mark.querySelector(part))[property])
        const [edge, outline, body, filled] = [paint('.ui-mouse-edge', 'stroke'), paint('.ui-mouse-body', 'stroke'), paint('.ui-mouse-body', 'fill'), paint('.is-filled', 'fill')]
        const card = window.__groundOf(mark.closest('.ui-body'), parse, over)
        return { 'filled button on the mouse': ratio(filled, body), 'outline on the edge': ratio(outline, edge), 'edge on the card': ratio(edge, card) }
      })
      for (const [what, ratio] of Object.entries(ratios)) {
        assert.ok(ratio >= WCAG_GRAPHIC, `${what}: ${ratio.toFixed(2)}`)
      }
    } finally {
      await context.close()
    }
  })

  it('mark no swatch of another tool, and a right-click on a Multicolor swatch sets nothing', async () => {
    const { page, context } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    try {
      // Line's style 2 has the number of Surface's right-click colour.
      await setTool(page, { mode: 'line', style: GREEN })
      await assertMarks(page, [], 'Line')
      await setTool(page, { mode: 'multicolor', submode: null })
      await afterChange(page)
      await swatch(page, 'red').click({ button: 'right' })
      await assertMarks(page, [], 'Multicolor')
      assert.equal(await second(page), GREEN)
    } finally {
      await context.close()
    }
  })
})
