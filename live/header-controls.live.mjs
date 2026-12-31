// The controls of the Board card's header and of the corners, and the Rules card's header (#1094): where each is, what fits, and the menus.
// Live, since places, widths, wrapping and focus are the browser's.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { afterChange, allowClipboard, controlButton, cellSize, chooseSetterItem, flipSettingsSwitch, LAPTOP, loadLink, moreItem, narrowBoard, openMore, openPenpa, openSolvePage, openView, resetLayoutInSettings, saveSetting, setterMenuItem, setTheme, textRatio, addContrastHelpers, UPSTREAM_PAGE, WCAG_GRAPHIC, useBrowser, viewIsOpen, waitForDesk } from './page.mjs'
import { assertNear, BOARD_MIN_PX, cardsOutside, columnBar, DESK_MARGIN_PX, dragColumnBar, FAR_PX, outside, overlapping, overlappingCards, readDesk, readDeskInPage, readHeaderInPage, RIGHT_COLUMN_MIN_PX, RIGHT_COLUMN_SQUEEZED_PX, setRightCardsClosed, SLACK_PX, steady, tabTo, TEXT_SCALE_FROM, TEXT_SCALE_MAX } from './desk-layout.mjs'
import { settleTo } from './settle.mjs'
import { CLOSEABLE_CARDS, cardsMenuItem, openCardsMenu } from './cards-menu.mjs'
import { LONG_RULES_PUZZLE, linkFromNewBoard, puzzleSolveLinkInPage, shadeManyInPage } from './boards.mjs'

const browser = useBrowser()

const NARROW = { width: 1024, height: 768 }
const WIDE = { width: 1920, height: 950 }
const LARGEST = { width: 3840, height: 2160 }
const RULES = LONG_RULES_PUZZLE.rules
const TITLED = { title: 'A Made-up Sudoku', author: 'ChinStrap', rules: RULES, tabs: ['Surface', 'Line Normal'], size: 9 }
const DIALOG_NAME = 'Add or remove rows and columns'
const VIEW_CONTROLS = ['Zoom out', 'Zoom in', 'Fit', 'Board coordinates']
const SETTER_VIEW_CONTROLS = [...VIEW_CONTROLS, 'Show Solution']
const ACTIONS = ['Restart', 'Copy replay link', 'Save image', 'Set a puzzle', DIALOG_NAME, 'Open in Penpa+']
const FIXED = ['Cards', 'Help', 'Settings']
const LONG_TITLE = 'A made-up title of so many words that it takes more than one line of any side column'

describe('the page\'s controls', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function openSolve ({ viewport = LAPTOP, puzzle = TITLED } = {}) {
    opened = await openSolvePage(browser(), await linkFromNewBoard(browser(), puzzleSolveLinkInPage, puzzle), { served: true, contextOptions: { viewport } })
    return opened.page
  }

  async function openSetter ({ viewport = LAPTOP } = {}) {
    opened = await openPenpa(browser(), '', { edit: true, contextOptions: { viewport } })
    await waitForDesk(opened.page)
    return opened.page
  }

  const PAGES = { 'solve page': openSolve, 'Setter page': openSetter }

  // Each part's shown controls, left to right.
  async function placesOf (page) {
    const controls = (await page.evaluate(readHeaderInPage)).sort((a, b) => a.x - b.x)
    const inside = (part) => controls.filter((control) => control.part === part).map(({ name }) => name)
    return { topLeft: inside('corner-left'), boardLeft: inside('board-left'), boardRight: inside('board-right'), topRight: inside('corner-right') }
  }

  const divider = (page) => page.locator('.ui-board-left > .ui-head-divider')

  const menuControls = (page) => page.locator('.ui-view-panel').evaluate((panel) => [...panel.querySelectorAll('.ui-zoom wa-button, .ui-solution-toggle, .ui-coordinates-toggle')]
    .map((node) => node.querySelector('.ui-sr-only')?.textContent ?? node.textContent.trim().replace(/^[\d\s]+/, '')))

  it('are where they belong on the solve page, with no View', async () => {
    const page = await openSolve()
    assert.deepEqual(await placesOf(page), {
      topLeft: [],
      boardLeft: ['Undo', 'Redo', 'Try', 'clock', 'Pause'],
      boardRight: ['ZSurface', ...VIEW_CONTROLS],
      topRight: [...ACTIONS, ...FIXED]
    })
    assert.equal(await divider(page).count(), 2)
    assert.deepEqual(await menuControls(page), [])
  })

  for (const viewport of [LAPTOP, { width: 1536, height: 730 }, { width: 1920, height: 1080 }, { width: 2560, height: 1300 }]) {
    it(`show every action as an icon, with no "⋯", at ${viewport.width}x${viewport.height}`, async () => {
      const page = await openSolve({ viewport })
      const read = await steady(page, readHeaderInPage)
      assert.deepEqual((await placesOf(page)).topRight, [...ACTIONS, ...FIXED])
      assert.deepEqual([overlapping(read), outside(read)], [[], []])
    })
  }

  // The names of the actions in "⋯", in its order.
  const overflowInPage = () => [...document.querySelectorAll('.ui-more wa-dropdown-item')].map((item) => item.textContent.trim())

  // Cards, Help, Settings and "⋯" alone fit in it, never the actions' icons.
  const LEAST_WIDTH_PX = { [LAPTOP.width]: RIGHT_COLUMN_SQUEEZED_PX, [LARGEST.width]: Math.round(RIGHT_COLUMN_SQUEEZED_PX * TEXT_SCALE_MAX) }

  for (const viewport of [LAPTOP, LARGEST]) {
    it(`keep the right column's least width at ${viewport.width}x${viewport.height}`, async () => {
      const page = await openSolve({ viewport })
      await settleTo(() => columnBar(page, 'right').getAttribute('aria-valuemin'), String(LEAST_WIDTH_PX[viewport.width]), 'with no "⋯" on show')
      await dragColumnBar(page, 'right', FAR_PX)
      assert.equal((await steady(page, readDeskInPage, [])).corner.w, LEAST_WIDTH_PX[viewport.width])
    })
  }

  it('go into "⋯" in order as the column narrows, come back as it widens, and never overlap or stick out', async () => {
    // At its text scale of 1.5 the least column holds one action.
    const page = await openSolve({ viewport: { width: 2560, height: 1440 } })
    // The first two go together: "⋯" is as wide as an icon, so with one action in it nothing is gained.
    const steps = [[], ['Set a puzzle', 'Open in Penpa+'], ['Set a puzzle', DIALOG_NAME, 'Open in Penpa+'], ['Save image', 'Set a puzzle', DIALOG_NAME, 'Open in Penpa+'], ['Copy replay link', 'Save image', 'Set a puzzle', DIALOG_NAME, 'Open in Penpa+']]
    // Less than an icon's 51px there, so no step is passed over.
    const DRAG_PX = 45
    async function outAfterEachDrag (dx, last) {
      const seen = []
      for (let drags = 0; drags < 20; drags++) {
        const read = await steady(page, readHeaderInPage)
        const out = await page.evaluate(overflowInPage)
        assert.deepEqual([overlapping(read), outside(read)], [[], []], `with ${out.length} in "⋯"`)
        assert.deepEqual((await placesOf(page)).topRight, [...ACTIONS.filter((name) => !out.includes(name)), ...(out.length ? ['More'] : []), ...FIXED])
        if (JSON.stringify(seen.at(-1)) !== JSON.stringify(out)) seen.push(out)
        if (out.length === last) return seen
        await dragColumnBar(page, 'right', dx)
      }
      assert.fail(`the drags ended with ${JSON.stringify(seen)}`)
    }
    assert.deepEqual(await outAfterEachDrag(DRAG_PX, ACTIONS.length - 1), steps)
    assert.deepEqual(await outAfterEachDrag(-DRAG_PX, 0), [...steps].reverse())
  })

  async function setActionsOut (page, out) {
    await setRightCardsClosed(page, out)
    await settleTo(() => page.evaluate(overflowInPage), out ? ACTIONS : [])
    const read = await steady(page, readHeaderInPage)
    assert.deepEqual([overlapping(read), outside(read)], [[], []])
  }

  it('keep the focus as an action moves into "⋯" and out of it', async () => {
    const page = await openSolve()
    await controlButton(page, 'Restart').focus()
    await dragColumnBar(page, 'right', (await steady(page, readDeskInPage, [])).corner.w - RIGHT_COLUMN_MIN_PX)
    await settleTo(() => page.evaluate(overflowInPage), ['Set a puzzle', DIALOG_NAME, 'Open in Penpa+'])
    assert.equal(await focusedName(page), 'Restart', 'its icon stayed')
    await dragColumnBar(page, 'right', -FAR_PX)
    await settleTo(() => page.evaluate(overflowInPage), [])
    await controlButton(page, 'Set a puzzle').focus()
    await dragColumnBar(page, 'right', FAR_PX)
    await settleTo(() => focusedName(page), 'More', 'its icon went into "⋯"')
    await dragColumnBar(page, 'right', -FAR_PX)
    await settleTo(() => focusedName(page), 'Open in Penpa+', '"⋯" went, and the last action to leave it has the focus')
    await setActionsOut(page, true)
    await settleTo(() => focusedName(page), 'More')
    await page.keyboard.press('Enter')
    await settleTo(() => focusedName(page), 'Restart')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focusedName(page), 'Copy replay link')
    await setActionsOut(page, false)
    await settleTo(() => focusedName(page), 'Copy replay link', 'the open menu\'s item is an icon again')
    assert.equal(await page.locator('.ui-more').evaluate((node) => node.open), false)
  })

  const ACTION_EFFECTS = {
    Restart: (page) => page.getByRole('dialog', { name: 'Restart the puzzle?' }).waitFor(),
    'Copy replay link': (page) => page.getByText('Copied the replay link.').waitFor(),
    'Save image': (page) => page.getByRole('dialog', { name: 'Save image' }).waitFor(),
    'Set a puzzle': (page) => settleTo(() => page.context().pages().map((p) => new URL(p.url()).pathname).filter((path) => path === '/edit.html').length, 1),
    [DIALOG_NAME]: (page) => page.getByRole('dialog', { name: DIALOG_NAME }).waitFor(),
    'Open in Penpa+': (page) => page.waitForURL(UPSTREAM_PAGE)
  }

  for (const place of ['its icon', '"⋯"']) {
    for (const [name, worked] of Object.entries(ACTION_EFFECTS)) {
      it(`do what they say by keyboard: ${name} from ${place}`, async () => {
        const page = await openSolve()
        await allowClipboard(page.context())
        // Tab on the board changes the tool.
        await controlButton(page, 'Try').focus()
        if (place === 'its icon') {
          await tabTo(page, controlButton(page, name))
        } else {
          await setActionsOut(page, true)
          await tabTo(page, controlButton(page, 'More'))
          await page.keyboard.press('Enter')
          await settleTo(() => focusedName(page), 'Restart')
          for (const next of ACTIONS.slice(1, ACTIONS.indexOf(name) + 1)) {
            await page.keyboard.press('ArrowDown')
            assert.equal(await focusedName(page), next)
          }
        }
        await page.keyboard.press('Enter')
        await worked(page)
      })
    }
  }

  it('are where they belong on the Setter page', async () => {
    const page = await openSetter()
    assert.deepEqual(await placesOf(page), {
      topLeft: ['Puzzle', 'Grid'],
      boardLeft: ['Undo', 'Redo', 'ProblemSolution'],
      boardRight: ['Surface', ...SETTER_VIEW_CONTROLS],
      topRight: ['Test solve', 'Share', 'Cards', 'Help', 'Settings']
    })
    assert.equal(await divider(page).isVisible(), true)
    assert.deepEqual(await menuControls(page), [])
    await chooseSetterItem(page, 'Add or remove rows and columns')
    await page.getByRole('dialog', { name: 'Add or remove rows and columns' }).waitFor()
  })

  it('keep Test solve and Share on the Setter page but in a column squeezed by hand, where "⋯" holds them', async () => {
    const page = await openSetter()
    const whole = ['Test solve', 'Share', ...FIXED]
    await setRightCardsClosed(page, true)
    await assertHeaderFits(page, 'every card closed')
    assert.deepEqual((await placesOf(page)).topRight, whole)
    await setRightCardsClosed(page, false)
    await dragColumnBar(page, 'right', FAR_PX)
    await assertHeaderFits(page, 'squeezed')
    assert.deepEqual((await placesOf(page)).topRight, ['More', ...FIXED])
    await openMore(page)
    assert.deepEqual(await page.evaluate(overflowInPage), ['Test solve', 'Share'])
    await moreItem(page, 'Share').click()
    await page.getByRole('dialog', { name: 'Share' }).getByRole('button', { name: 'Close', exact: true }).last().click()
    await page.getByRole('dialog', { name: 'Share' }).waitFor({ state: 'hidden' })
    await resetLayoutInSettings(page)
    await assertHeaderFits(page, 'after Reset layout')
    assert.deepEqual((await placesOf(page)).topRight, whole)
  })

  // The longest tool name, and a clock past an hour.
  const fillHeaderInPage = () => {
    const nameLength = (tool) => window.toolGuide.nameParts(tool).name.length
    engine.setTool(engine.listTools().reduce((a, b) => nameLength(b) > nameLength(a) ? b : a))
    if (document.querySelector('.ui-timer')) {
      sw_timer.stop()
      sw_timer.start({ startValues: { seconds: 3 * 3600 + 55 }, precision: 'secondTenths' })
      sw_timer.pause()
    }
  }

  async function assertHeaderFits (page, when) {
    const read = await steady(page, readHeaderInPage)
    assert.deepEqual([overlapping(read), outside(read)], [[], []], when)
  }

  const isToolNameWhole = (page) => page.locator('.ui-tool-text').evaluate((node) => node.scrollWidth <= node.clientWidth)
  const isInHeader = async (page) => (await placesOf(page)).boardRight.includes('Zoom out')

  // Firefox reads a whole prompt's scrollHeight 1px over its clientHeight.
  const PROMPT_ROUNDING_PX = 1

  const textScaleInPage = () => Number(getComputedStyle(document.querySelector('.ui-root')).getPropertyValue('--ui-text-scale'))

  const promptSizesAtScale1 = (node, scale) => {
    const style = getComputedStyle(node)
    return [style.fontSize, style.paddingTop, style.paddingLeft, style.borderTopLeftRadius].map((size) => Math.round(parseFloat(size) / scale * 10) / 10)
  }

  async function assertPickPromptFits (page, { paddingTop = 1 } = {}) {
    const hadView = await controlButton(page, 'View').isVisible()
    await openView(page)
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    const prompt = page.locator('.ui-pick-line')
    await prompt.waitFor()
    assert.deepEqual(await prompt.evaluate(promptSizesAtScale1, await page.evaluate(textScaleInPage)), [11, paddingTop, 8, 4], 'the prompt grows with the text scale')
    await assertHeaderFits(page, 'the pick prompt')
    // The open View menu hangs from this button, and the focus goes back to it.
    if (hadView) assert.equal(await controlButton(page, 'View').isVisible(), true, 'View stays on show')
    assert.equal(await prompt.evaluate((node, slack) => node.scrollWidth <= node.clientWidth + slack && node.scrollHeight <= node.clientHeight + slack, PROMPT_ROUNDING_PX), true, 'the prompt is whole, but for rounding')
    const line = await prompt.boundingBox()
    const others = (await page.evaluate(readHeaderInPage)).filter(({ name }) => !name.includes('Escape'))
    assert.deepEqual(overlapping([...others, { name: 'the prompt', x: line.x, y: line.y, w: line.width, h: line.height }]), [], 'the prompt covers no control')
  }

  // The switch's halves, and the header's height, in the text scale's units.
  const switchInPage = (scale) => {
    const halves = [...document.querySelectorAll('.ui-layer')].map((node) => node.getBoundingClientRect())
    return { heights: halves.map((r) => r.height / scale), widths: halves.map((r) => r.width), head: document.querySelector('.ui-card-board > .ui-head').getBoundingClientRect().height - Math.round(28 * scale) }
  }

  async function assertSwitchTargets (page) {
    const { heights, widths, head } = await steady(page, switchInPage, await page.evaluate(textScaleInPage))
    assert.equal(heights.length, 2)
    assert.ok(Math.min(...heights) >= 24 - SLACK_PX / 2 && Math.min(...widths) >= 24, JSON.stringify({ heights, widths }))
    assert.equal(head, 0, 'the header is no taller')
  }

  for (const [name, open] of Object.entries(PAGES)) {
    for (const viewport of [NARROW, LAPTOP, WIDE, LARGEST]) {
      it(`clear one another on the ${name} at ${viewport.width}x${viewport.height}, with the longest tool name, an hour on the clock and the pick prompt`, async () => {
        const page = await open({ viewport })
        await flipSettingsSwitch(page, 'Show board coordinates')
        await page.evaluate(fillHeaderInPage)
        await assertHeaderFits(page, 'the longest tool name')
        if (name === 'Setter page') await assertSwitchTargets(page)
        await assertPickPromptFits(page)
      })
    }
  }

  // The tightest default desk and the largest text scale.
  const DEFAULT_SIZES = [{ width: 1280, height: 720 }, LARGEST]

  for (const viewport of DEFAULT_SIZES) {
    it(`hold − + Fit and Board coordinates in the solve page's header, with no View, at ${viewport.width}x${viewport.height}, with the longest tool name whole`, async () => {
      const page = await openSolve({ viewport })
      await page.evaluate(fillHeaderInPage)
      await assertHeaderFits(page, 'the longest tool name')
      assert.deepEqual((await placesOf(page)).boardRight.slice(1), VIEW_CONTROLS)
      assert.equal(await isToolNameWhole(page), true)
    })
  }

  for (const viewport of [LAPTOP, WIDE, LARGEST]) {
    it(`hold − + Fit, Board coordinates and Show Solution in the Setter page's header, with no View, at ${viewport.width}x${viewport.height}`, async () => {
      const page = await openSetter({ viewport })
      await assertHeaderFits(page, 'the first tool')
      assert.deepEqual((await placesOf(page)).boardRight.slice(1), SETTER_VIEW_CONTROLS)
      assertNear((await page.locator('.ui-solution-toggle > span').boundingBox()).width, 1, 'the width of the eye\'s name, clipped away')
      assert.equal(await isToolNameWhole(page), true)
    })
  }

  it('keep the focus on Show Solution as it moves into View and out, or put it on View', async () => {
    const page = await openSetter({ viewport: WIDE })
    const eye = page.getByRole('button', { name: 'Show Solution', exact: true })
    await eye.focus()
    await narrowBoard(page)
    await settleTo(() => focusedName(page), 'View', 'the closed View took Show Solution')
    await openView(page)
    assert.ok((await page.locator('.ui-solution-toggle > span').boundingBox()).width > 20, 'the menu row reads its name')
    await eye.focus()
    await narrowBoard(page, null)
    await settleTo(() => isInHeader(page), true)
    assert.equal(await focusedName(page), 'Show Solution', 'the open View gave up the control that had the focus')
  })

  it('overlap nothing in the Setter page\'s header at 1366x768, on the Problem or the Solution', async () => {
    const page = await openSetter()
    await page.evaluate(fillHeaderInPage)
    for (const layer of ['problem', 'solution']) {
      await page.evaluate((shown) => engine.setLayer(shown), layer)
      await assertHeaderFits(page, layer)
      assert.equal(await isToolNameWhole(page), true, layer)
    }
  })

  for (const [name, open, controls] of [['solve page', openSolve, VIEW_CONTROLS], ['Setter page', openSetter, SETTER_VIEW_CONTROLS]]) {
    it(`go into View together as the Board narrows and come out as it widens, on the ${name}`, async () => {
      const page = await open({ viewport: WIDE })
      await page.evaluate(fillHeaderInPage)
      const seen = []
      for (const width of [900, 600, 500, 420, 500, 600, 900]) {
        await narrowBoard(page, width)
        await assertHeaderFits(page, `a ${width}px Board`)
        const inHeader = await isInHeader(page)
        if (seen.at(-1) !== inHeader) seen.push(inHeader)
        assert.deepEqual(await menuControls(page), inHeader ? [] : controls, `a ${width}px Board`)
        if (inHeader) assert.equal(await isToolNameWhole(page), true, `a ${width}px Board cuts the name before the controls leave`)
      }
      assert.deepEqual(seen, [true, false, true])
    })
  }

  const effects = {
    'Zoom in': async (page, press) => {
      const before = await cellSize(page)
      await press(page.getByRole('button', { name: 'Zoom in', exact: true }))
      await settleTo(async () => (await cellSize(page)) > before, true, 'Zoom in')
    },
    'Zoom out': async (page, press) => {
      const before = await cellSize(page)
      await press(page.getByRole('button', { name: 'Zoom out', exact: true }))
      await settleTo(async () => (await cellSize(page)) < before, true, 'Zoom out')
    },
    Fit: async (page, press) => {
      const fitted = await cellSize(page)
      await page.evaluate(() => window.boardView.zoomBoardTo(engine.getState().cellSize + 20))
      await press(page.getByRole('button', { name: 'Fit', exact: true }))
      await settleTo(() => cellSize(page), fitted, 'Fit')
    },
    'Board coordinates': async (page, press) => {
      const shown = () => page.evaluate(() => window.boardView.isWanted('coordinates'))
      const before = await shown()
      await press(page.locator('.ui-coordinates-toggle'))
      await settleTo(shown, !before, 'the numbers')
    },
    'the options arrow': async (page, press) => {
      await press(page.getByRole('button', { name: 'Board coordinates options', exact: true }))
      await page.getByRole('dialog', { name: 'Board coordinates', exact: true }).waitFor()
      await page.keyboard.press('Escape')
      await page.getByRole('dialog', { name: 'Board coordinates', exact: true }).waitFor({ state: 'hidden' })
    }
  }
  const GESTURES = {
    'a right press': (page, toggle) => toggle.click({ button: 'right' }),
    'a hold': async (page, toggle) => {
      await toggle.hover()
      await page.mouse.down()
      await page.getByRole('dialog', { name: 'Board coordinates', exact: true }).waitFor()
      await page.mouse.up()
    },
    'Shift+F10': async (page, toggle) => {
      await toggle.focus()
      await page.keyboard.press('Shift+F10')
    }
  }

  for (const place of ['the header', 'View']) {
    for (const way of ['mouse', 'keyboard']) {
      it(`do what they say by ${way} from ${place}`, async () => {
        const page = await openSolve()
        if (place === 'View') await narrowBoard(page)
        await settleTo(() => isInHeader(page), place === 'the header')
        const press = way === 'mouse'
          ? (control) => control.click()
          : async (control) => {
            await control.focus()
            await page.keyboard.press('Enter')
          }
        for (const [name, effect] of Object.entries(effects)) {
          // A press outside View, or a focus taken from it, closes it.
          await openView(page)
          await effect(page, press)
          assert.equal(await isInHeader(page), place === 'the header', `after ${name}`)
        }
        const dialog = page.getByRole('dialog', { name: 'Board coordinates', exact: true })
        for (const [name, gesture] of Object.entries(GESTURES)) {
          if ((name === 'Shift+F10') !== (way === 'keyboard')) continue
          await openView(page)
          await gesture(page, page.locator('.ui-coordinates-toggle'))
          await dialog.waitFor()
          await page.keyboard.press('Escape')
          await dialog.waitFor({ state: 'hidden' })
        }
      })
    }
  }

  it('keep the focus on a control as it moves into View and out, or put it on View', async () => {
    const page = await openSolve()
    const fit = page.getByRole('button', { name: 'Fit', exact: true })
    await fit.focus()
    await narrowBoard(page)
    await settleTo(() => focusedName(page), 'View', 'the closed View took Fit')
    await narrowBoard(page, null)
    await settleTo(() => focusedName(page), 'Zoom out', 'View went, and the first control has the focus')
    await narrowBoard(page)
    await settleTo(() => focusedName(page), 'View')
    await page.keyboard.press('Enter')
    await settleTo(() => focusedName(page), 'Zoom out')
    await fit.focus()
    await narrowBoard(page, null)
    await settleTo(() => isInHeader(page), true)
    assert.equal(await focusedName(page), 'Fit', 'the open View gave up the control that had the focus')
    await narrowBoard(page)
    await settleTo(() => isInHeader(page), false)
    await openView(page)
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('dialog', { name: 'Board coordinates', exact: true }).waitFor()
    await narrowBoard(page, null)
    // The menu's own close moves the focus once it has finished hiding.
    await page.getByRole('dialog', { name: 'Board coordinates', exact: true }).waitFor({ state: 'hidden' })
    await settleTo(() => focusedName(page), 'Board coordinates options', 'the options menu closed to its arrow')
  })

  it('close an open View left with nothing in it, the focus on no control of it', async () => {
    const page = await openSolveWithView()
    await openView(page)
    await page.evaluate(() => document.activeElement.blur())
    await narrowBoard(page, null)
    await settleTo(() => viewIsOpen(page), false)
  })

  it('close View on one Escape after the options menu has been used in the header', async () => {
    const page = await openSolve()
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Board coordinates', exact: true })
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await narrowBoard(page)
    await settleTo(() => isInHeader(page), false)
    await openView(page)
    await page.keyboard.press('Escape')
    await settleTo(() => viewIsOpen(page), false)
  })

  // The colour painted behind the button's icon.
  const toggleGroundInPage = () => {
    const { parse, over } = window.__helpers()
    return window.__groundOf(document.querySelector('.ui-coordinates-toggle').shadowRoot.querySelector('[part~="base"]'), parse, over)
  }
  // Least contrast between the button's ground off and on for the two to be told apart.
  const ON_APART = 1.2

  for (const theme of ['light', 'dark']) {
    it(`draw the coordinates button apart on and off, each clear of its ground, in the ${theme} theme`, async () => {
      const page = await openSolve()
      await setTheme(page, theme)
      await addContrastHelpers(page)
      const looks = []
      for (const wanted of [false, true]) {
        await page.evaluate((on) => window.boardView.setWanted('coordinates', on), wanted)
        await page.locator('.ui-coordinates-toggle').evaluate((node) => Promise.all(node.shadowRoot.querySelector('[part~="base"]').getAnimations().map((a) => a.finished)))
        looks.push(await steady(page, toggleGroundInPage))
        const ratio = await textRatio(page.locator('.ui-coordinates-toggle [part~="base"]'))
        assert.ok(ratio >= WCAG_GRAPHIC, `${wanted ? 'on' : 'off'}: ${ratio}`)
      }
      const apart = await page.evaluate(([off, on]) => window.__helpers().ratio(off, on), looks)
      assert.ok(apart >= ON_APART, `on against off: ${apart}`)
    })
  }

  for (const [viewport, cellPx] of [[LAPTOP, 70], [WIDE, 89]]) {
    it(`leave 35px above the board, and a 9x9's cells ${cellPx}px, at ${viewport.width}x${viewport.height}`, async () => {
      const page = await openSolve({ viewport })
      const top = await page.locator('.ui-card-board > .ui-body').evaluate((node) => node.getBoundingClientRect().top)
      assert.equal(top, 35)
      assert.equal(await cellSize(page), cellPx)
    })
  }

  // The Board's least width at text scale 1, and at the greatest.
  const BOARD_LEAST_PX = [[LAPTOP, BOARD_MIN_PX], [LARGEST, BOARD_MIN_PX * TEXT_SCALE_MAX]]

  // The Board as narrow as it goes, with every card inside the window, clear of the others.
  async function assertBoardAtLeast (page, width) {
    const desk = await readDesk(page)
    assertNear(desk.cards.Board.w, width, 'the Board')
    assert.deepEqual([cardsOutside(desk), overlappingCards(desk.cards)], [[], []])
    assert.equal(await page.locator('.ui-card-board').evaluate((node) => getComputedStyle(node).minWidth), `${width}px`, 'the style sheet\'s least width')
    const bar = columnBar(page, 'right')
    assert.equal(await bar.getAttribute('aria-valuenow'), await bar.getAttribute('aria-valuemax'), 'the right column has no more room to take')
  }

  for (const [name, open, left] of [['solve page', openSolve, ['Undo', 'Redo', 'Try', 'clock', 'Pause']], ['Setter page', openSetter, ['Undo', 'Redo', 'ProblemSolution']]]) {
    for (const [viewport, least] of BOARD_LEAST_PX) {
      it(`keep the header's controls and the pick prompt clear of one another in a Board dragged to its least width, ${least}px, on the ${name} at ${viewport.width}x${viewport.height}, each a 24px target`, async () => {
        const page = await open({ viewport })
        await flipSettingsSwitch(page, 'Show board coordinates')
        await dragColumnBar(page, 'right', -FAR_PX)
        if (name === 'Setter page') await dragColumnBar(page, 'left', FAR_PX)
        await page.evaluate(fillHeaderInPage)
        await assertHeaderFits(page, 'the least width')
        await assertBoardAtLeast(page, least)
        assert.deepEqual((await placesOf(page)).boardLeft, left)
        assert.deepEqual((await placesOf(page)).boardRight, ['View'])
        const small = (await page.evaluate(readHeaderInPage)).filter(({ name: control, part, w, h }) => part.startsWith('board') && control !== 'clock' && (w < 24 - SLACK_PX || h < 24 - SLACK_PX))
        assert.deepEqual(small, [])
        if (name === 'Setter page') await assertSwitchTargets(page)
        await assertPickPromptFits(page, { paddingTop: 0 })
      })
    }
  }

  it('fit a Board saved narrower than its least width, which opens at it and follows the text scale', async () => {
    const page = await openSolve({ viewport: LARGEST })
    const room = LARGEST.width - 4 * DESK_MARGIN_PX - BOARD_MIN_PX
    await saveSetting(page, 'layout', { left: 1000, right: room - 1000, board: BOARD_MIN_PX, deskWidth: LARGEST.width, byHand: ['left', 'right'] })
    await page.reload()
    await waitForDesk(page)
    await page.evaluate(fillHeaderInPage)
    await assertHeaderFits(page, 'the saved Board')
    await assertBoardAtLeast(page, BOARD_MIN_PX * TEXT_SCALE_MAX)
    // The desk stays as wide, so nothing is measured again.
    const height = 1440
    await page.setViewportSize({ width: LARGEST.width, height })
    await assertBoardAtLeast(page, BOARD_MIN_PX * height / TEXT_SCALE_FROM.height)
    await assertHeaderFits(page, 'the shorter window')
  })

  // The space between each pair of neighbours in the Board header, left to right, measured between what is drawn: an icon, a word, a
  // digit, a divider or the layer switch's border.
  const drawnGapsInPage = () => {
    const textBox = (node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect() }
    const drawn = (node) => {
      if (node.matches('.ui-head-divider, .ui-layer-switch, .ui-tool-name')) return node.getBoundingClientRect()
      const icon = node.querySelector('svg')
      return icon ? icon.getBoundingClientRect() : textBox(node)
    }
    const head = document.querySelector('.ui-card-board > .ui-head')
    const nodes = [...head.querySelectorAll('.ui-board-left > *, .ui-tool-name, .ui-view-inline > .ui-head-divider, .ui-view-inline .ui-zoom wa-button, .ui-view-inline :is(.ui-coordinates-toggle, .ui-coordinates-arrow, .ui-solution-toggle), .ui-view > wa-button')].filter((node) => node.getBoundingClientRect().width > 0 && !node.matches('wa-tooltip'))
    const boxes = nodes.map((node) => ({ isLeft: node.closest('.ui-board-left') !== null, ...drawn(node).toJSON() }))
    const gaps = boxes.slice(1).map((box, i) => ({ gap: box.x - (boxes[i].x + boxes[i].width), between: boxes[i].isLeft && !box.isLeft }))
    const dividers = nodes.flatMap((node, i) => node.matches('.ui-head-divider') ? [[gaps[i - 1].gap, gaps[i].gap]] : [])
    return { inside: gaps.filter((gap) => !gap.between).map((gap) => gap.gap), between: gaps.find((gap) => gap.between).gap, dividers }
  }

  for (const [name, open] of Object.entries(PAGES)) {
    for (const viewport of [NARROW, LAPTOP, WIDE]) {
      it(`space each group more tightly than the groups, evenly round each divider, on the ${name} at ${viewport.width}x${viewport.height}`, async () => {
        const page = await open({ viewport })
        await page.evaluate(fillHeaderInPage)
        await steady(page, readHeaderInPage)
        const { inside, between, dividers } = await page.evaluate(drawnGapsInPage)
        const read = JSON.stringify({ inside, between, dividers })
        assert.ok(Math.max(...inside) < between - SLACK_PX, read)
        // The controls at the header's end bring one of their own.
        assert.equal(dividers.length, (name === 'solve page' ? 2 : 1) + (await isInHeader(page) ? 1 : 0))
        for (const [before, after] of dividers) {
          assert.ok(Math.abs(before - after) <= 2 && Math.min(before, after) >= 12 && Math.max(before, after) <= 18, read)
        }
      })
    }
  }

  for (const [name, open] of Object.entries(PAGES)) {
    it(`keep each group tighter than the groups in a Board dragged to its least width on the ${name}`, async () => {
      const page = await open()
      await dragColumnBar(page, 'right', -FAR_PX)
      if (name === 'Setter page') await dragColumnBar(page, 'left', FAR_PX)
      await page.evaluate(fillHeaderInPage)
      await steady(page, readHeaderInPage)
      const { inside, between } = await page.evaluate(drawnGapsInPage)
      // A button's icon has up to 1.5px of its box clear on each side, which the drawn gap between two icons adds.
      assert.ok(between - Math.max(...inside) > 3, JSON.stringify({ inside, between }))
    })
  }

  it('move nothing on the left as the tool, the clock\'s digits or the solved tick change', async () => {
    const page = await openSolve({ viewport: WIDE })
    // Everything of the left group up to the clock, and the clock's own left edge.
    const left = async () => (await steady(page, readHeaderInPage)).filter(({ part }) => part === 'board-left')
      .filter(({ name }) => name !== 'Pause').map(({ name, x, w }) => ({ name, x, w: name === 'clock' ? 0 : w }))
    const before = await left()
    await page.evaluate(fillHeaderInPage)
    assert.deepEqual(await left(), before, 'a long tool name and an hour on the clock')
    await page.locator('.ui-timer').evaluate((node) => { node.textContent = '\u2713 3:00:55' })
    assert.deepEqual(await left(), before, 'the solved tick')
  })

  const focusedName = (page) => page.evaluate(() => {
    const node = document.activeElement
    return node.querySelector('.ui-sr-only')?.textContent ?? node.textContent.trim().replace(/^[\d\s]+(?=Board)/, '')
  })

  async function openSolveWithView () {
    const page = await openSolve()
    await narrowBoard(page)
    await controlButton(page, 'View').waitFor()
    return page
  }

  for (const [name, open, rest] of [['solve page', openSolve, ['Redo', 'Try', 'Pause', ...VIEW_CONTROLS, 'Board coordinates options']], ['Setter page', openSetter, ['Redo', 'Problem', ...VIEW_CONTROLS, 'Board coordinates options', 'Show Solution']]]) {
    it(`take the focus by Tab in the order drawn on the ${name}`, async () => {
      const page = await open()
      // Undo and Redo both enabled, so both take the focus.
      await page.evaluate(shadeManyInPage, 2)
      await page.evaluate(() => engine.undo())
      // The buttons are enabled a frame later.
      await afterChange(page)
      await controlButton(page, 'Undo').focus()
      for (const next of rest) {
        await page.keyboard.press('Tab')
        assert.equal(await focusedName(page), next)
      }
    })
  }

  it('open View by keyboard, keep it open while − and + are pressed, move in it by the arrows, and close it with one Escape', async () => {
    const page = await openSolveWithView()
    const before = await cellSize(page)
    await controlButton(page, 'View').focus()
    await page.keyboard.press('Enter')
    await settleTo(() => focusedName(page), 'Zoom out')
    await page.keyboard.press('ArrowRight')
    assert.equal(await focusedName(page), 'Zoom in')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await settleTo(async () => (await cellSize(page)) > before, true, 'the board is zoomed')
    assert.equal(await viewIsOpen(page), true, 'View is still open')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    assert.match(await focusedName(page), /Board coordinates$/)
    await page.keyboard.press('Escape')
    await settleTo(() => viewIsOpen(page), false)
    await settleTo(() => focusedName(page), 'View')
  })

  it('keep View open under the coordinates menu, one Escape for each', async () => {
    const page = await openSolveWithView()
    await openView(page)
    const coordinates = page.locator('.ui-coordinates-menu')
    await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
    await page.getByRole('dialog', { name: 'Board coordinates', exact: true }).waitFor()
    assert.equal(await viewIsOpen(page), true)
    await page.keyboard.press('Escape')
    await settleTo(() => coordinates.evaluate((node) => node.open), false)
    assert.equal(await viewIsOpen(page), true, 'the first Escape closes the inner menu alone')
    await page.keyboard.press('Escape')
    await settleTo(() => viewIsOpen(page), false)
  })

  it('close View when the focus leaves it by Tab', async () => {
    const page = await openSolveWithView()
    await openView(page)
    await tabTo(page, controlButton(page, 'Cards'))
    await settleTo(() => viewIsOpen(page), false)
  })

  it('close View on a right press outside it, before the button is let go', async () => {
    const page = await openSolveWithView()
    await openView(page)
    const mouseCard = await page.getByRole('region', { name: 'Mouse' }).boundingBox()
    await page.mouse.move(mouseCard.x + mouseCard.width / 2, mouseCard.y + mouseCard.height / 2)
    await page.mouse.down({ button: 'right' })
    assert.equal(await viewIsOpen(page), false)
    await page.mouse.up({ button: 'right' })
  })

  it('show View opened again while it is still hiding', async () => {
    const page = await openSolveWithView()
    await openView(page)
    await page.locator('.ui-view-menu').evaluate((node) => {
      node.addEventListener('wa-hide', () => setTimeout(() => { node.open = true }), { once: true })
      window.hideEnded = new Promise((resolve) => node.addEventListener('wa-after-hide', () => setTimeout(resolve), { once: true }))
      node.open = false
    })
    await page.evaluate(() => window.hideEnded)
    assert.equal(await page.getByRole('button', { name: 'Zoom in' }).isVisible(), true)
  })

  it('open "⋯" by keyboard, move in it by the arrows, and close it with one Escape', async () => {
    const page = await openSolve()
    await setActionsOut(page, true)
    await controlButton(page, 'More').focus()
    await page.keyboard.press('Enter')
    await settleTo(() => focusedName(page), 'Restart')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focusedName(page), 'Copy replay link')
    await page.keyboard.press('Escape')
    await moreItem(page, 'Restart').waitFor({ state: 'hidden' })
    await settleTo(() => focusedName(page), 'More')
  })

  it('disable Restart and the change of the grid\'s size in "⋯" while the board is paused', async () => {
    const page = await openSolve()
    await setActionsOut(page, true)
    const disabled = () => page.evaluate(() => [...document.querySelectorAll('.ui-more wa-dropdown-item')].filter((item) => item.disabled).map((item) => item.textContent.trim()))
    await controlButton(page, 'Pause').click()
    await settleTo(disabled, ['Restart', 'Save image', DIALOG_NAME])
    await controlButton(page, 'Resume').click()
    await settleTo(disabled, [])
  })

  it('stay on show and usable over a side whose cards are all closed', async () => {
    const page = await openSetter()
    for (const name of [...CLOSEABLE_CARDS, 'Answer check']) {
      const close = page.getByRole('button', { name: `Close the ${name} card` })
      if (await close.count()) await close.click()
    }
    const read = await steady(page, readHeaderInPage)
    assert.deepEqual([overlapping(read), outside(read)], [[], []])
    await openCardsMenu(page)
    await cardsMenuItem(page, 'Mode').click()
    await page.keyboard.press('Escape')
    await page.getByRole('region', { name: 'Mode' }).waitFor()
    await controlButton(page, 'Puzzle').click()
    await setterMenuItem(page, 'New grid').waitFor()
  })

  it('leave the pause cover under the Board card\'s header, whose Resume still works', async () => {
    const page = await openSolve()
    await controlButton(page, 'Pause').click()
    const gap = await page.getByRole('region', { name: 'Paused' }).evaluate((cover) =>
      cover.getBoundingClientRect().top - cover.closest('.ui-card').querySelector('.ui-head').getBoundingClientRect().bottom)
    assertNear(gap, 0, 'the gap between the header and the cover')
    await controlButton(page, 'Resume').click()
    await page.getByRole('region', { name: 'Paused' }).waitFor({ state: 'hidden' })
  })
})

describe('the Rules card\'s header', () => {
  let opened
  afterEach(async () => { await opened?.context.close() })

  async function open (puzzle, options) {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...TITLED, ...puzzle })
    opened = await openSolvePage(browser(), link, { served: true, contextOptions: { viewport: LAPTOP }, ...options })
    return opened.page
  }

  const card = (page) => page.getByRole('region', { name: 'Rules' })
  const fold = (page) => card(page).getByRole('button', { name: 'Fold the Rules card', exact: true })

  // Each part's box, and how many lines the title takes.
  const headInPage = () => {
    const head = document.querySelector('.ui-card-rules > .ui-head')
    const box = (selector) => { const r = head.querySelector(selector).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
    const title = head.querySelector('.ui-title')
    const style = getComputedStyle(title)
    const { right, bottom } = head.getBoundingClientRect()
    return {
      font: [style.fontSize, style.fontWeight],
      lines: Math.round(title.getBoundingClientRect().height / parseFloat(style.lineHeight)),
      cut: title.scrollWidth > title.clientWidth || head.scrollHeight > head.clientHeight,
      title: box('.ui-title'),
      author: box('.ui-author'),
      buttons: box('.ui-rules-text'),
      head: { right, bottom }
    }
  }
  const bodyHides = (page) => card(page).locator('.ui-body').evaluate((node) => node.scrollHeight - node.clientHeight)

  it('shows the title and author on one line where there is room, the text size buttons at the bottom right', async () => {
    const page = await open({}, { contextOptions: { viewport: WIDE } })
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), TITLED.title)
    const read = await page.evaluate(headInPage)
    assert.deepEqual([read.font, read.lines], [['24px', '700'], 1])
    assert.ok(read.author.top < read.title.bottom && read.author.left > read.title.right, `beside the title: ${JSON.stringify(read)}`)
    assert.ok(read.head.right - read.buttons.right < 16 && read.head.bottom - read.buttons.bottom < 12, `at the bottom right: ${JSON.stringify(read)}`)
    assert.equal(await card(page).getByRole('heading', { name: 'Rules' }).count(), 0, 'in place of "Rules"')
  })

  it('wraps a long title and puts the author under it, cutting neither it nor the rules', async () => {
    // Rules that just fit under that header, so a height measured without it cuts them.
    const page = await open({ title: LONG_TITLE, rules: RULES.slice(0, 175) })
    const read = await page.evaluate(headInPage)
    assert.ok(read.lines > 1, `${read.lines} lines`)
    assert.equal(read.cut, false)
    assert.ok(read.author.top >= read.title.bottom - SLACK_PX, `the author is under the title: ${JSON.stringify(read)}`)
    await settleTo(() => bodyHides(page), 0, 'the rules show whole')
  })

  it('folds to its title and author, and has no × and no entry in the Cards menu', async () => {
    const page = await open()
    await fold(page).click()
    await card(page).locator('.ui-body').waitFor({ state: 'hidden' })
    assert.equal(await page.getByRole('heading', { level: 1 }).isVisible(), true)
    assert.equal(await card(page).getByText(`by ${TITLED.author}`).isVisible(), true)
    assert.equal(await page.getByRole('button', { name: 'Close the Rules card' }).count(), 0)
    await openCardsMenu(page)
    assert.equal(await cardsMenuItem(page, 'Rules').count(), 0)
  })

  it('has the answer check line alone under it with no rules, and nothing to fold', async () => {
    const page = await open({ rules: '' })
    assert.equal(await page.getByRole('heading', { level: 1 }).isVisible(), true)
    assert.equal(await card(page).locator('.ui-body').textContent(), 'No answer check')
    assert.equal(await card(page).getByText('No answer check').isVisible(), true)
    assert.equal(await fold(page).count(), 0)
    assert.equal(await card(page).getByRole('button', { name: 'Bigger rules text' }).count(), 0)
    // The fold is every puzzle's, so one saved here would hide the next one's rules.
    await page.getByRole('heading', { level: 1 }).dblclick()
    await loadLink(page, await linkFromNewBoard(browser(), puzzleSolveLinkInPage, TITLED))
    await fold(page).waitFor()
  })

  it('has the rules, then the answer check line at the end, which folds away with them', async () => {
    const page = await open()
    assert.equal(await card(page).locator('.ui-body').evaluate((node) => node.lastElementChild.textContent), 'No answer check')
    assert.equal(await page.getByText('No answer check').isVisible(), true)
    await fold(page).click()
    await page.getByText('No answer check').waitFor({ state: 'hidden' })
  })

  it('does not fold on a double-click of a text size button', async () => {
    const page = await open()
    await card(page).getByRole('button', { name: 'Bigger rules text' }).dblclick()
    assert.equal(await fold(page).count(), 1)
    assert.equal(await card(page).locator('.ui-body').isVisible(), true)
  })

  it('says "Rules" with neither a title nor rules', async () => {
    const page = await open({ title: '', author: '', rules: '' })
    assert.equal(await card(page).getByRole('heading', { name: 'Rules', exact: true }).isVisible(), true)
  })

  it('is back on a page whose saved layout has Rules closed', async () => {
    const page = await open()
    await saveSetting(page, 'closedCards', ['rules', 'mouse'])
    await page.reload()
    await waitForDesk(page)
    await card(page).waitFor()
    assert.equal(await page.getByRole('region', { name: 'Mouse' }).count(), 0, 'the other closed card stays closed (the premise)')
  })
})
