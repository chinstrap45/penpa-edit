// The Settings dialog of `solve.html`: `engine.getSettings` / `setSetting` over the fixed list, the dialog's sections, every change
// saved at once, conflict detection off for one puzzle only, Clear saved progress, and the keys. The UI is found by role and
// accessible name, the board by what Penpa+ would save (`readEngineState`, defined by recorder.js). Every page is served over
// https://penpa.test/.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { AKARI_SOLVE, board, boardCanvasInPage, linkFromNewBoard, makeNumberSolveLink, NURIKABE_IMPORT, openSolvePage, solveLinkOfImport, setTool, typedDigits, useBrowser, waitForDesk, openSettings, closeSettings, flipSwitch, cellSize, showSection, setTheme, animationsDone, dialogAtRest, addContrastHelpers, WCAG_AA_TEXT, storedSolveProgress } from './page.mjs'
import { cellPixel, clickCell } from './replay.mjs'
import { IMPORTS } from './tier-c-puzzles.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const CELL = 12

const SETTING_NAMES = [
  'sudoku_centre_size', 'sudoku_normal_size', 'outline_text', 'secondcolor', 'custom_colors_on',
  'conflict_detection', 'check_pencil_marks', 'ignore_line_style', 'starbattle_dots',
  'local_storage', 'auto_save_history', 'reload_button', 'shortcuts_enabled', 'draw_edges'
]

// One control per setting: how the dialog shows it, what a fresh browser holds, and the value a click on the UI gives it.
const CONTROLS = [
  { name: 'sudoku_centre_size', section: 'Board', on: 'sudoku-9x9', select: 'Sudoku centre marks', choose: 'Large', from: 1, to: 2 },
  { name: 'sudoku_normal_size', section: 'Board', on: 'sudoku-9x9', select: 'Sudoku digits', choose: 'Bottom', from: 1, to: 2 },
  { name: 'outline_text', section: 'Board', toggle: 'Outline on text', from: true, to: false },
  { name: 'secondcolor', section: 'Board', select: 'Surface second colour', choose: 'Blue', from: 2, to: 5 },
  { name: 'custom_colors_on', section: 'Board', toggle: 'Custom colours', from: false, to: true },
  { name: 'conflict_detection', section: 'Checking', select: 'Conflict detection', choose: 'Off for every puzzle', from: 1, to: 3 },
  { name: 'check_pencil_marks', section: 'Checking', toggle: 'Check pencil marks', from: false, to: true },
  { name: 'ignore_line_style', section: 'Checking', toggle: 'Any colour matches a green line', from: false, to: true },
  { name: 'starbattle_dots', section: 'Checking', on: 'starbattle', select: 'Star battle dots', choose: 'Low range', from: 1, to: 2 },
  { name: 'local_storage', section: 'Progress', toggle: 'Save progress in this browser', from: true, to: false },
  { name: 'auto_save_history', section: 'Progress', toggle: 'Save a copy to the browser history on every save', from: false, to: true },
  { name: 'reload_button', section: 'Progress', toggle: 'Ask before leaving the page', from: false, to: true },
  { name: 'shortcuts_enabled', section: 'Keyboard', toggle: 'Z, X, C, V, B and N shortcuts', from: true, to: false }
]

const openSolve = (query = AKARI_SOLVE, options = {}) => openSolvePage(browser(), query, { served: true, ...options })

function acceptLeaving (page) {
  page.removeAllListeners('dialog')
  page.on('dialog', (d) => d.accept())
}

async function reload (page) {
  acceptLeaving(page)
  await page.reload()
  await waitForDesk(page)
}

async function openLink (page, query) {
  const solvePage = page.url().split('#')[0]
  acceptLeaving(page)
  await page.goto('about:blank')
  await page.goto(solvePage + query)
  await waitForDesk(page)
}

let otherPuzzle
const otherLink = async () => (otherPuzzle ??= await makeNumberSolveLink(browser()))

// The solve link of the puzzle `name` of `IMPORTS`, or of Nurikabe, whose genre tag is neither Sudoku nor Star Battle.
const importedLinks = new Map()
const importLink = (name) => {
  if (!importedLinks.has(name)) importedLinks.set(name, solveLinkOfImport(browser(), name === 'nurikabe' ? NURIKABE_IMPORT : IMPORTS[name]))
  return importedLinks.get(name)
}

const CLEAR_BUTTON = 'Clear this puzzle\'s saved progress'
const CONFIRM_CLEAR = 'Clear progress'

const settings = (page) => page.evaluate(() => engine.getSettings())

async function useControl (page, panel, control) {
  if (control.toggle) {
    await flipSwitch(page, control.toggle)
  } else {
    await panel.getByRole('combobox', { name: control.select }).click()
    await panel.getByRole('option', { name: control.choose }).click()
  }
}

async function typeDigit (page, index, digit) {
  await setTool(page, { mode: 'number', submode: '1' })
  await clickCell(page, index)
  await page.keyboard.press(digit)
  await settleTo(() => typedDigits(page), [digit], 'the digit is on the board')
}

const saveProgress = (page) => page.evaluate(() => engine.saveProgress())

describe('engine.getSettings and engine.setSetting', () => {
  it('lists the fixed settings and the theme, and no other', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    assert.deepEqual(Object.keys(await settings(page)).sort(), [...SETTING_NAMES, 'theme'].sort(), 'the fixed list, and the theme the top bar reads')
  })

  it('throws on an unknown name and on a value the setting does not take, and changes nothing', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const before = await settings(page)
    const failure = (name, value) => page.evaluate(([n, v]) => {
      try {
        engine.setSetting(n, v)
        return null
      } catch (e) {
        return `${e.name}: ${e.message}`
      }
    }, [name, value])
    assert.match(await failure('no_such_setting', true), /^RangeError: .*no_such_setting/)
    assert.match(await failure('color_theme', 2), /^RangeError/, 'a Penpa+ setting outside the list is unknown')
    assert.match(await failure('outline_text', 1), /^TypeError: .*outline_text/)
    assert.match(await failure('sudoku_centre_size', 9), /^RangeError: .*sudoku_centre_size/)
    assert.match(await failure('sudoku_centre_size', '2'), /^RangeError/)
    assert.deepEqual(await settings(page), before)
  })

  for (const control of CONTROLS) {
    it(`sets ${control.name} and saves it at once`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      assert.equal((await settings(page))[control.name], control.from, 'a fresh browser holds the default')
      await page.evaluate(([n, v]) => engine.setSetting(n, v), [control.name, control.to])
      assert.equal((await settings(page))[control.name], control.to)
      await reload(page)
      assert.equal((await settings(page))[control.name], control.to, 'the value is back after a reload')
      await openLink(page, await otherLink())
      assert.equal((await settings(page))[control.name], control.to, 'the value holds on another puzzle')
    })
  }
})

const SECTIONS = ['Page', 'Board', 'Checking', 'Progress', 'Keyboard', 'Help', 'About']
const LAPTOP = { width: 1366, height: 768 }
const HELP_TIPS = [
  'The cards sit in three columns. Drag a title to move a card and the bars to resize; fold one with its arrow, close it with ×, and the Cards menu brings it back.',
  'Pin tools in Pinned. Z X C V B N pick the first six; Tab, Shift+Tab or the mouse wheel anywhere without a scroll bar steps through them. Recent keeps your last tools.',
  'Mode lists every tool this grid has.',
  'Try starts a trial. Keep or Discard it later.',
  'Penpa+ opens this puzzle in Penpa+, which keeps its own progress.'
]

const chosenSections = (page) => page.getByRole('tab').evaluateAll((tabs) => tabs.filter((tab) => tab.getAttribute('aria-selected') === 'true').map((tab) => tab.textContent))
const shownPanels = (page) => page.getByRole('tabpanel').evaluateAll((panels) => panels.map((panel) => panel.getAttribute('aria-labelledby')).map((id) => document.getElementById(id).textContent))

function dialogBoxInPage () {
  const host = document.querySelector('wa-dialog[open]')
  const box = (node) => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, width: Math.round(r.width), height: Math.round(r.height) } }
  return {
    panel: box(host.shadowRoot.querySelector('[part~="dialog"]')),
    content: box(host.querySelector('.ui-set')),
    rail: box(host.querySelector('[role="tablist"]'))
  }
}

// The top and bottom border widths of each row shown in the chosen section.
const rowLines = (page) => page.evaluate(() => [...document.querySelectorAll('wa-dialog[open] [role="tabpanel"]:not([hidden]) .ui-setting:not([hidden])')]
  .map((row) => [getComputedStyle(row).borderTopWidth, getComputedStyle(row).borderBottomWidth]))

describe('the Settings dialog', () => {
  it('has a rail of seven sections and opens on Page every time', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    assert.deepEqual(await page.getByRole('tablist').getByRole('tab').allTextContents(), SECTIONS)
    assert.deepEqual(await chosenSections(page), ['Page'])
    assert.deepEqual(await shownPanels(page), ['Page'])
    await showSection(page, 'Progress')
    assert.deepEqual(await chosenSections(page), ['Progress'])
    assert.deepEqual(await shownPanels(page), ['Progress'])
    await closeSettings(page)
    await openSettings(page)
    assert.deepEqual(await chosenSections(page), ['Page'])
  })

  it('moves between sections with Up and Down, round both ends, focus going with it', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    await page.getByRole('tab', { name: 'Page', exact: true }).focus()
    const at = async () => ({ chosen: await chosenSections(page), focused: await page.evaluate(() => document.activeElement.textContent) })
    const steps = [['ArrowDown', 'Board'], ['ArrowUp', 'Page'], ['ArrowUp', 'About'], ['ArrowDown', 'Page']]
    for (const [key, section] of steps) {
      await page.keyboard.press(key)
      assert.deepEqual(await at(), { chosen: [section], focused: section }, `${key} to ${section}`)
    }
    await showSection(page, 'Progress')
    assert.deepEqual(await page.getByRole('tab').evaluateAll((tabs) => tabs.map((tab) => tab.tabIndex)), [-1, -1, -1, 0, -1, -1, -1], 'Tab stops on the chosen section alone')
  })

  it('keeps one size whatever the section, scrolls only the section, and fits a 1366x768 window', async (t) => {
    const { context, page } = await openSolve(AKARI_SOLVE, { contextOptions: { viewport: LAPTOP } })
    t.after(() => context.close())
    await openSettings(page)
    await dialogAtRest(page)
    const first = await page.evaluate(dialogBoxInPage)
    assert.deepEqual([first.panel.width, first.content.height, first.rail.width], [680, 430, 156])
    assert.ok(first.panel.top >= 0 && first.panel.bottom <= LAPTOP.height, `the dialog fits the window: ${JSON.stringify(first.panel)}`)
    for (const section of SECTIONS) {
      await showSection(page, section)
      assert.deepEqual(await page.evaluate(dialogBoxInPage), first, `${section} leaves the dialog as it was`)
    }
    await page.setViewportSize({ width: LAPTOP.width, height: 360 })
    await settleTo(() => page.evaluate(() => Math.round(document.querySelector('wa-dialog[open] .ui-set').getBoundingClientRect().height)), 252, '70vh in a short window')
    const panel = await showSection(page, 'Help')
    const scrolled = await panel.evaluate((node) => {
      const rail = () => document.querySelector('wa-dialog[open] [role="tablist"]').getBoundingClientRect().top
      const before = rail()
      node.parentElement.scrollTop = 1000
      return { pane: node.parentElement.scrollTop > 0, railStill: rail() === before }
    })
    assert.deepEqual(scrolled, { pane: true, railStill: true })
    const rail = await page.evaluate(() => {
      const box = document.querySelector('wa-dialog[open] .ui-set').getBoundingClientRect()
      const list = document.querySelector('wa-dialog[open] [role="tablist"]')
      list.scrollTop = 1000
      const last = [...list.querySelectorAll('[role="tab"]')].at(-1).getBoundingClientRect()
      return {
        inside: list.getBoundingClientRect().bottom <= box.bottom + 1,
        lastInView: last.top >= box.top - 1 && last.bottom <= box.bottom + 1
      }
    })
    assert.deepEqual(rail, { inside: true, lastInView: true }, 'a short window scrolls the rail so About stays reachable')
  })

  it('puts today\'s rows in their sections, and the help in Help and About', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    const progress = await showSection(page, 'Progress')
    assert.equal(await progress.getByRole('button', { name: CLEAR_BUTTON, exact: true }).count(), 1)
    const own = await showSection(page, 'Page')
    assert.equal(await own.getByRole('combobox', { name: 'Theme', exact: true }).count(), 1)
    assert.equal(await own.getByRole('button', { name: 'Reset layout' }).count(), 1)
    assert.equal(await own.getByRole('button', { name: 'Show the welcome' }).count(), 0)
    const keyboard = await showSection(page, 'Keyboard')
    assert.equal(await keyboard.getByRole('switch', { name: 'Z, X, C, V, B and N shortcuts' }).count(), 1)
    assert.equal(await keyboard.getByRole('button', { name: 'Keyboard shortcuts' }).count(), 1)
    assert.deepEqual(await keyboard.locator('wa-switch, wa-button').allTextContents(), ['Z, X, C, V, B and N shortcuts', 'Keyboard shortcuts'])
    const help = await showSection(page, 'Help')
    assert.equal(await help.getByRole('switch').count(), 0)
    assert.equal(await help.getByRole('button', { name: 'Keyboard shortcuts' }).count(), 0)
    assert.equal(await help.getByRole('button', { name: 'Show the welcome' }).count(), 1)
    assert.deepEqual(await help.getByRole('listitem').allTextContents(), HELP_TIPS)
    const about = await showSection(page, 'About')
    assert.match(await about.textContent(), /MIT licence.*Message me on Discord: @ChinStrap/s)
  })

  it('names the row each Default button resets', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    await flipSwitch(page, 'Show board coordinates')
    for (const label of ['Coordinate colour', 'Coordinate band colour (light theme)', 'Highlight colour']) {
      assert.equal(await page.getByRole('button', { name: `Default ${label}`, exact: true }).count(), 1, label)
    }
  })

  it('links Zach Wegner\'s copy to its repository', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    const about = await showSection(page, 'About')
    assert.equal(await about.getByRole('link', { name: 'Zach Wegner\'s Penpa+ copy' }).getAttribute('href'), 'https://github.com/zwegner/penpa-edit')
  })

  it('draws a 1px line between the rows shown, and none above the first or below the last', async (t) => {
    // A Nurikabe hides the first two Board rows, so the third is the first shown.
    const { context, page } = await openSolve(await importLink('nurikabe'))
    t.after(() => context.close())
    await openSettings(page)
    for (const section of ['Board', 'Checking', 'Progress', 'Page', 'Keyboard', 'Help']) {
      await showSection(page, section)
      const lines = await rowLines(page)
      assert.deepEqual(lines, lines.map((row, i) => [i === 0 ? '0px' : '1px', '0px']), section)
    }
  })

  it('lines a row\'s switch or 190px select up on the right of its label, its help under the label', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const dialog = await openSettings(page)
    await showSection(page, 'Board')
    await dialogAtRest(page)
    const boxes = await dialog.evaluate((host) => {
      const rect = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: Math.round(r.width) } }
      const row = (selector) => host.querySelector(selector).closest('.ui-setting')
      const select = host.querySelector('wa-select[label="Surface second colour"]')
      const toggle = [...host.querySelectorAll('wa-switch')].find((node) => node.textContent === 'Custom colours')
      const part = (node, name) => rect(node.shadowRoot.querySelector(`[part~="${name}"]`))
      return {
        row: rect(row('wa-select[label="Surface second colour"]')),
        selectLabel: part(select, 'form-control-label'),
        selectBox: part(select, 'combobox'),
        switchLabel: part(toggle, 'label'),
        switchTrack: part(toggle, 'control'),
        help: rect(toggle.closest('.ui-setting').querySelector('.ui-help'))
      }
    })
    assert.equal(boxes.selectBox.width, 190)
    for (const [label, control] of [[boxes.selectLabel, boxes.selectBox], [boxes.switchLabel, boxes.switchTrack]]) {
      assert.ok(Math.abs(label.left - boxes.row.left) <= 1, `the label starts the row: ${JSON.stringify([boxes.row, label])}`)
      assert.ok(Math.abs(control.right - boxes.row.right) <= 1, `the control ends it: ${JSON.stringify([boxes.row, control])}`)
    }
    assert.ok(boxes.help.top >= boxes.switchLabel.bottom && Math.abs(boxes.help.left - boxes.row.left) <= 1 && boxes.help.width <= 340, `help under the label: ${JSON.stringify(boxes.help)}`)
  })

  it('brings focus that fell out of the dialog back to the chosen section\'s name, not to another\'s', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    await showSection(page, 'Page')
    // A Tab keydown with no focus to move, as where headless Chromium's own Tab leaves an open dialog.
    await page.evaluate(() => {
      document.activeElement.blur()
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      return new Promise((resolve) => setTimeout(resolve))
    })
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Page')
  })

  const COLOURS = {
    light: { rail: 'oklch(0.975 0.005 90)', railEdge: 'oklch(0.88 0.015 90)', name: 'oklch(0.42 0.015 90)', chosen: 'oklch(0.42 0.12 255)', chosenFill: 'oklch(0.94 0.025 255)', line: 'oklch(0.92 0.01 90)' },
    dark: { rail: 'oklch(0.2 0.012 264)', railEdge: 'oklch(0.34 0.02 264)', name: 'oklch(0.8 0.012 264)', chosen: 'oklch(0.93 0.03 255)', chosenFill: 'oklch(0.36 0.055 255)', line: 'oklch(0.34 0.02 264)' }
  }
  for (const [theme, want] of Object.entries(COLOURS)) {
    it(`has the approved rail and row colours in the ${theme} theme`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await setTheme(page, theme)
      const dialog = await openSettings(page)
      await animationsDone(page)
      const got = await dialog.evaluate((host) => {
        const style = (selector) => getComputedStyle(host.querySelector(selector))
        return {
          rail: style('[role="tablist"]').backgroundColor,
          railEdge: style('[role="tablist"]').borderRightColor,
          name: style('[role="tab"][aria-selected="false"]').color,
          chosen: style('[role="tab"][aria-selected="true"]').color,
          chosenFill: style('[role="tab"][aria-selected="true"]').backgroundColor,
          line: style('[role="tabpanel"]:not([hidden]) .ui-setting:not([hidden]) ~ .ui-setting:not([hidden])').borderTopColor
        }
      })
      assert.deepEqual(got, want)
    })
  }

  for (const [theme, colour] of [['light', 'oklch(0.48 0.13 255)'], ['dark', 'oklch(0.74 0.09 255)']]) {
    it(`draws the About links in the page's accent, underlined and readable, in the ${theme} theme`, async (t) => {
      const { context, page } = await openSolve()
      t.after(() => context.close())
      await setTheme(page, theme)
      await openSettings(page)
      const about = await showSection(page, 'About')
      await animationsDone(page)
      await addContrastHelpers(page)
      const links = await about.getByRole('link').evaluateAll((nodes) => nodes.map((node) => {
        const { parse, over, ratio } = window.__helpers()
        const style = getComputedStyle(node)
        const ground = window.__groundOf(node, parse, over)
        return { colour: style.color, underlined: style.textDecorationLine, ratio: ratio(over(parse(style.color), ground), ground) }
      }))
      assert.equal(links.length, 8)
      assert.deepEqual(links.map((link) => [link.colour, link.underlined]), links.map(() => [colour, 'underline']))
      assert.deepEqual(links.filter((link) => link.ratio < WCAG_AA_TEXT), [])
    })
  }

  it('gives About the same space under the header line as the first row of another section', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const dialog = await openSettings(page)
    await dialogAtRest(page)
    // How far under the section area's top line the first thing drawn in the section starts, inside any padding of its own.
    const space = async (section, selector) => {
      await showSection(page, section)
      return dialog.evaluate((host, selector) => {
        const node = [...host.querySelectorAll(`[role="tabpanel"]:not([hidden]) ${selector}`)][0]
        return Math.round(node.getBoundingClientRect().top + parseFloat(getComputedStyle(node).paddingTop) - host.querySelector('.ui-set').getBoundingClientRect().top)
      }, selector)
    }
    assert.equal(await space('About', 'p'), await space('Board', '.ui-setting:not([hidden])'))
  })

  it('has soft plain buttons in the light theme, and leaves the danger button red', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    const base = (name) => page.getByRole('button', { name, exact: true }).evaluate((node) => {
      const style = getComputedStyle(node.getRootNode().host.shadowRoot.querySelector('[part~="base"]'))
      return { fill: style.backgroundColor, edge: style.borderTopColor, text: style.color }
    })
    await showSection(page, 'Page')
    await page.mouse.move(0, 0)
    await animationsDone(page)
    const soft = { fill: 'oklch(0.955 0.01 90)', edge: 'oklch(0.87 0.015 90)', text: 'oklch(0.3 0.015 90)' }
    assert.deepEqual(await base('Reset layout'), soft)
    await showSection(page, 'Progress')
    // The same danger button outside Settings' sections, where no rule of theirs reaches it.
    await page.evaluate(async () => {
      const button = Object.assign(document.createElement('wa-button'), { size: 's', variant: 'danger', appearance: 'outlined', textContent: 'Untouched' })
      document.querySelector('wa-dialog[open]').append(button)
      await button.updateComplete
    })
    await page.mouse.move(0, 0)
    await animationsDone(page)
    assert.deepEqual(await base(CLEAR_BUTTON), await base('Untouched'))
  })

  for (const control of CONTROLS) {
    it(`changes ${control.name} from ${control.section}, and shows it again after a reload`, async (t) => {
      const { context, page } = await openSolve(control.on ? await importLink(control.on) : AKARI_SOLVE)
      t.after(() => context.close())
      await openSettings(page)
      const panel = await showSection(page, control.section)
      await useControl(page, panel, control)
      await settleTo(async () => (await settings(page))[control.name], control.to)
      await closeSettings(page)
      await reload(page)
      assert.equal((await settings(page))[control.name], control.to, 'the value is back after a reload')
      await openSettings(page)
      const again = await showSection(page, control.section)
      if (control.toggle) {
        assert.equal(await again.getByRole('switch', { name: control.toggle }).isChecked(), control.to)
      } else {
        assert.equal(await again.getByRole('combobox', { name: control.select }).inputValue(), control.choose)
      }
      await closeSettings(page)
      await openLink(page, await otherLink())
      assert.equal((await settings(page))[control.name], control.to, 'the value holds on another puzzle')
    })
  }
})

describe('the Settings dialog shows what the open puzzle uses', () => {
  const GENRE_CONTROLS = ['Sudoku centre marks', 'Sudoku digits', 'Star battle dots']
  const shown = async (query) => {
    const { context, page } = await openSolve(query)
    try {
      const dialog = await openSettings(page)
      const names = []
      for (const name of GENRE_CONTROLS) {
        if (await dialog.locator(`.ui-setting:not([hidden]) wa-select[label="${name}"]`).count() > 0) names.push(name)
      }
      return names
    } finally {
      await context.close()
    }
  }

  it('shows no Sudoku or Star Battle setting on a Nurikabe', async () => {
    assert.deepEqual(await shown(await importLink('nurikabe')), [])
  })

  it('shows every genre setting on a puzzle with no genre tag', async () => {
    assert.deepEqual(await shown(await makeNumberSolveLink(browser())), GENRE_CONTROLS)
  })

  it('shows the Sudoku settings on a Sudoku and no Star Battle one', async () => {
    assert.deepEqual(await shown(await importLink('sudoku-9x9')), ['Sudoku centre marks', 'Sudoku digits'])
  })

  it('shows the Star Battle setting on a Star Battle and no Sudoku one', async () => {
    assert.deepEqual(await shown(await importLink('starbattle')), ['Star battle dots'])
  })
})

describe('the Settings dialog is readable', () => {
  const HELP = {
    'Surface second colour': ['combobox', 'The colour Surface uses for its second shading style.'],
    'Custom colours': ['switch', 'Adds a colour picker to the Special, Shape and Cage tools.'],
    'Any colour matches a green line': ['switch', 'A line of any colour counts as the answer\'s green line when the puzzle is checked.'],
    'Save a copy to the browser history on every save': ['switch', 'Keeps the puzzle in the browser\'s history list each time it is saved.']
  }

  it('gives each of the four Penpa+ words a help line under its control', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const dialog = await openSettings(page)
    for (const [label, [role, help]] of Object.entries(HELP)) {
      const control = role === 'switch' ? page.locator('wa-switch', { hasText: label }) : page.locator(`wa-select[label="${label}"]`)
      const row = dialog.locator('.ui-setting').filter({ has: control })
      assert.equal(await row.locator('.ui-help').textContent(), help, label)
    }
  })

  it('logs no Web Awesome deprecation warning while loading the page and opening the Settings dialog', async (t) => {
    const warnings = []
    const { context, page } = await openSolve(AKARI_SOLVE, { setup: (ctx) => ctx.on('page', (p) => p.on('console', (m) => { if (/deprecated/i.test(m.text())) warnings.push(m.text()) })) })
    t.after(() => context.close())
    await openSettings(page)
    assert.deepEqual(warnings, [])
  })

  it('closes the dialog on Reset layout, so the result is seen', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    await (await showSection(page, 'Page')).getByRole('button', { name: 'Reset layout' }).click()
    await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'hidden' })
  })
})

describe('conflict detection off for this puzzle only', () => {
  // The Bridge keeps it: the dialog is never opened here.
  it('survives a reload when set through the Bridge alone, under the existing key', async (t) => {
    const { context, page } = await openSolve(AKARI_SOLVE)
    t.after(() => context.close())
    await page.evaluate(() => engine.setSetting('conflict_detection', 2))
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('chinstrap.conflict-off:')))
    assert.equal(keys.length, 1, 'one per-puzzle key, with the existing prefix')
    await reload(page)
    assert.equal((await settings(page)).conflict_detection, 2, 'off again after the reload')
    await page.evaluate(() => engine.setSetting('conflict_detection', 1))
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('chinstrap.conflict-off:'))), false, 'the key is gone once it is on')
  })

  it('is off again on reopening puzzle A and on for puzzle B', async (t) => {
    const linkB = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(AKARI_SOLVE)
    t.after(() => context.close())
    const dialog = await openSettings(page)
    await (await showSection(page, 'Checking')).getByRole('combobox', { name: 'Conflict detection' }).click()
    await page.getByRole('option', { name: 'Off for this puzzle' }).click()
    await settleTo(async () => (await settings(page)).conflict_detection, 2)
    assert.equal(await dialog.getByText('This puzzle only').isVisible(), true, 'the setting is tagged')
    await closeSettings(page)

    await reload(page)
    assert.equal((await settings(page)).conflict_detection, 2, 'A: off again after a reload')
    await openSettings(page)
    assert.equal(await (await showSection(page, 'Checking')).getByText('This puzzle only').isVisible(), true, 'A: tagged again')
    await closeSettings(page)

    await openLink(page, linkB)
    assert.equal((await settings(page)).conflict_detection, 1, 'B: on')
    await openSettings(page)
    assert.equal(await (await showSection(page, 'Checking')).getByText('This puzzle only').isVisible(), false, 'B: not tagged')
    await closeSettings(page)

    await openLink(page, AKARI_SOLVE)
    assert.equal((await settings(page)).conflict_detection, 2, 'A: off when opened again later')
  })

  // Penpa+'s history copy rewrites the link's `#` part on every save, with the solver's progress in it; the setting is the
  // puzzle's, so it holds across it.
  it('is off again after a reload of a link the history copy rewrote', async (t) => {
    const { context, page } = await openSolve(AKARI_SOLVE)
    t.after(() => context.close())
    await openSettings(page)
    await (await showSection(page, 'Checking')).getByRole('combobox', { name: 'Conflict detection' }).click()
    await page.getByRole('option', { name: 'Off for this puzzle' }).click()
    await settleTo(async () => (await settings(page)).conflict_detection, 2)
    await closeSettings(page)
    await page.evaluate(() => engine.setSetting('auto_save_history', true))
    const before = await page.evaluate(() => location.hash)
    await page.evaluate(() => PenpaProgress.save())
    assert.notEqual(await page.evaluate(() => location.hash), before, 'the save rewrote the link')
    await reload(page)
    assert.equal((await settings(page)).conflict_detection, 2, 'off again after the reload')
  })

  it('is on again once the visitor turns it back on', async (t) => {
    const { context, page } = await openSolve(AKARI_SOLVE)
    t.after(() => context.close())
    const dialog = await openSettings(page)
    await (await showSection(page, 'Checking')).getByRole('combobox', { name: 'Conflict detection' }).click()
    await page.getByRole('option', { name: 'Off for this puzzle' }).click()
    // A click on the select while its list is still closing toggles it shut again.
    await page.getByRole('option', { name: 'On', exact: true }).waitFor({ state: 'hidden' })
    await dialog.getByRole('combobox', { name: 'Conflict detection' }).click()
    await page.getByRole('option', { name: 'On', exact: true }).click()
    await settleTo(async () => (await settings(page)).conflict_detection, 1)
    await closeSettings(page)
    await reload(page)
    assert.equal((await settings(page)).conflict_detection, 1)
  })
})

describe('Clear saved progress', () => {
  it('removes the puzzle\'s saved progress, and the progress was there before', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, CELL)
    await page.keyboard.press('7')
    await settleTo(() => typedDigits(page), ['7'], 'the digit is on the board')

    // The page saves on unload, and a reload can cut that write short: save now and wait until it is stored.
    await saveProgress(page)
    const stored = async () => Boolean(await storedSolveProgress(page))
    await settleTo(stored, true, 'the progress is stored before the reload')
    await reload(page)
    await settleTo(() => typedDigits(page), ['7'], 'the digit came back from the saved progress')

    const dialog = await openSettings(page)
    await showSection(page, 'Progress')
    await dialog.getByRole('button', { name: CLEAR_BUTTON, exact: true }).click()
    await page.getByRole('button', { name: CONFIRM_CLEAR, exact: true }).click()
    await closeSettings(page)
    await reload(page)
    await settleTo(() => typedDigits(page), [], 'the saved progress is gone')
  })

  it('asks first: Cancel leaves the saved progress, and the question says it is this puzzle only', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    await typeDigit(page, CELL, '7')
    await saveProgress(page)
    assert.notEqual(await storedSolveProgress(page), null, 'the progress is stored')
    const dialog = await openSettings(page)
    await showSection(page, 'Progress')
    await dialog.getByRole('button', { name: CLEAR_BUTTON, exact: true }).click()
    assert.match(await page.locator('wa-dialog[label="Clear this puzzle\'s saved progress?"]').textContent(), /this puzzle only/)
    const cancel = page.getByRole('button', { name: 'Cancel' })
    await cancel.click()
    await cancel.waitFor({ state: 'hidden' })
    assert.notEqual(await storedSolveProgress(page), null, 'Cancel leaves the saved progress')
    assert.equal(await page.getByRole('switch', { name: 'Save progress in this browser' }).isChecked(), true, 'saving is still on')
  })

  it('leaves the global Save progress switch as it was and notes that this puzzle was cleared', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    await typeDigit(page, CELL, '7')
    await saveProgress(page)
    const dialog = await openSettings(page)
    await showSection(page, 'Progress')
    await dialog.getByRole('button', { name: CLEAR_BUTTON, exact: true }).click()
    await page.getByRole('button', { name: CONFIRM_CLEAR, exact: true }).click()
    await dialog.getByRole('status').filter({ hasText: /^This puzzle's saved progress was cleared\./ }).waitFor()
    assert.equal(await storedSolveProgress(page), null, 'the progress is gone')
    assert.equal(await page.getByRole('switch', { name: 'Save progress in this browser' }).isChecked(), true, 'the global switch still shows saving on')
    assert.equal((await settings(page)).local_storage, true, 'the setting is still on')
  })
})

describe('engine.clearSavedProgress', () => {
  it('resolves only once the progress is gone from storage', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    await typeDigit(page, CELL, '7')
    await saveProgress(page)
    assert.notEqual(await storedSolveProgress(page), null, 'the progress is stored')
    const left = await page.evaluate(async () => {
      // Slow storage: every removal starts a task later, so one nobody waits for is still pending when the call returns.
      const remove = localforage.removeItem.bind(localforage)
      localforage.removeItem = (key) => new Promise((resolve) => setTimeout(resolve)).then(() => remove(key))
      const hash = PenpaProgress.getHash(pu.url)
      await engine.clearSavedProgress()
      return SolveProgress.read(hash)
    })
    assert.equal(left, null)
  })
})

describe('the Progress settings', () => {
  it('save progress in this browser: off, a save stores nothing and the digit is not back after a reload', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    await openSettings(page)
    await flipSwitch(page, 'Save progress in this browser')
    await settleTo(async () => (await settings(page)).local_storage, false)
    await closeSettings(page)
    // Choosing the tool in `openSolve` was saved while the setting was still on; the store holds that and no digit.
    const before = await storedSolveProgress(page)
    assert.notEqual(before, null, 'the tool chosen while the setting was on was saved')
    await typeDigit(page, CELL, '7')
    await saveProgress(page)
    assert.deepEqual(await storedSolveProgress(page), before, 'nothing more is stored')
    await reload(page)
    assert.deepEqual(await typedDigits(page), [], 'the digit is not back')
  })

  it('save a copy to the browser history: a save adds a history entry only while it is on', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    const where = () => page.evaluate(() => ({ hash: location.hash, entries: history.length }))
    await typeDigit(page, CELL, '7')
    const start = await where()
    await page.evaluate(() => PenpaProgress.save())
    assert.deepEqual(await where(), start, 'off: the address and the history are as they were')

    await openSettings(page)
    await flipSwitch(page, 'Save a copy to the browser history on every save')
    await settleTo(async () => (await settings(page)).auto_save_history, true)
    await closeSettings(page)
    await page.evaluate(() => PenpaProgress.save())
    const after = await where()
    assert.equal(after.entries, start.entries + 1, 'on: the save added a history entry')
    assert.notEqual(after.hash, start.hash, 'on: the address carries the copy')
    assert.match(after.hash, /[#&]l=solvedup(&|$)/, 'on: the copy is a solving copy')
  })

  it('ask before leaving the page: a reload asks only while it is on', async (t) => {
    const { context, page } = await openSolve(AKARI_SOLVE)
    t.after(() => context.close())
    const asked = []
    const reloadCounting = async () => {
      page.removeAllListeners('dialog')
      page.on('dialog', (d) => { asked.push(d.type()); d.accept() })
      // Chromium asks only on a page the visitor has used.
      await clickCell(page, CELL)
      await page.reload()
      await waitForDesk(page)
    }
    await reloadCounting()
    assert.deepEqual(asked, [], 'off: no question')

    await openSettings(page)
    await flipSwitch(page, 'Ask before leaving the page')
    await settleTo(async () => (await settings(page)).reload_button, true)
    await closeSettings(page)
    await reloadCounting()
    assert.deepEqual(asked, ['beforeunload'], 'on: the page asked once')
  })
})

describe('the keys', () => {
  it('never reach the board from the dialog, and Escape returns focus to the board', async (t) => {
    const link = await makeNumberSolveLink(browser())
    const { context, page } = await openSolve(link)
    t.after(() => context.close())
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, CELL)
    const before = await board(page)
    assert.equal(before.selection.length, 1, 'a cell is selected, so a digit would be entered')

    await openSettings(page)
    await (await showSection(page, 'Checking')).getByRole('combobox', { name: 'Conflict detection' }).focus()
    await page.keyboard.press('7')
    await (await showSection(page, 'Board')).getByRole('switch', { name: 'Outline on text' }).focus()
    await page.keyboard.press('7')
    await page.keyboard.press('Backspace')
    assert.deepEqual(await board(page), before, 'the board is as it was')

    await closeSettings(page)
    await page.keyboard.press('5')
    await settleTo(() => typedDigits(page), ['5'], 'a digit after Escape reaches the board')
  })

  it('make Z jump to the first pin with the shortcuts setting on, and do nothing with it off', async (t) => {
    const { context, page } = await openSolve(AKARI_SOLVE)
    t.after(() => context.close())
    const [firstPin] = await page.evaluate(() => engine.tabSet())
    const { mode, submode } = (await page.evaluate(() => engine.listTools())).find((t) => t.mode !== firstPin.mode)
    const start = { mode, submode }
    const modeNow = () => page.evaluate(() => engine.getTool().mode)

    await openSettings(page)
    await flipSwitch(page, 'Z, X, C, V, B and N shortcuts')
    await closeSettings(page)
    await setTool(page, start)
    await page.keyboard.press('z')
    assert.equal(await modeNow(), start.mode, 'Z does nothing with shortcuts off')

    await openSettings(page)
    await flipSwitch(page, 'Z, X, C, V, B and N shortcuts')
    await closeSettings(page)
    await page.keyboard.press('z')
    await settleTo(modeNow, firstPin.mode, 'Z jumps to the first pin with shortcuts on')
  })
})

// The sudoku board holds an author's answer because Penpa+ checks for conflicts only on a puzzle that has one.
function settingBoardInPage ({ sudoku, colour, lineAnswer }) {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  const cell = (x, y) => pu.centerlist[y * 4 + x]
  const solveLink = (checked) => {
    pu.answer_check.clear()
    pu.answer_check.add(checked)
    return pu.maketext_solve_solution()
  }
  let url = null
  if (sudoku) {
    set_genre_tags(['classic'])
    for (const [x, y, value] of [[0, 0, 1], [2, 0, 1], [3, 3, 2]]) pu.pu_q.number[cell(x, y)] = [String(value), 1, '1']
    pu.pu_a.number[cell(1, 1)] = ['3', 2, '1']
    url = solveLink('sol_number')
  } else if (colour) {
    pu.pu_q.surface[cell(1, 1)] = 1
    pu.pu_q_col.surface[cell(1, 1)] = 'rgba(255,0,0,1)'
    UserSettings.custom_colors_on = true
    url = pu.maketext_solve()
  } else if (lineAnswer) {
    pu.pu_a.line[[cell(0, 0), cell(1, 0)].join(',')] = 3
    url = solveLink('sol_loopline')
  }
  return url.slice(url.indexOf('#'))
}

const settingLinks = new Map()
const settingLink = (kind) => {
  if (!settingLinks.has(kind)) settingLinks.set(kind, linkFromNewBoard(browser(), settingBoardInPage, { [kind]: true }))
  return settingLinks.get(kind)
}

async function boardPicture (page) {
  const canvas = await page.evaluateHandle(boardCanvasInPage)
  try {
    return await canvas.evaluate((c) => c.toDataURL())
  } finally {
    await canvas.dispose()
  }
}

const setSetting = (page, name, value) => page.evaluate(([n, v]) => engine.setSetting(n, v), [name, value])

// The bridge's setters draw before they return, so no wait is needed.
async function assertRedrawn (page, name, from, to) {
  await setSetting(page, name, from)
  const before = await boardPicture(page)
  await setSetting(page, name, to)
  assert.notEqual(await boardPicture(page), before, `${name} ${JSON.stringify(to)} changes the board`)
  await setSetting(page, name, from)
  assert.equal(await boardPicture(page), before, `${name} ${JSON.stringify(from)} draws it as before`)
}

const placedSymbols = (page) => page.evaluate(() => readEngineState().pu_a.symbol)

describe('each Board and Checking setting, on a board where it applies', () => {
  describe('on a classic sudoku', () => {
    let opened
    before(async () => { opened = await openSolve(await settingLink('sudoku')) })
    after(async () => { await opened?.context.close() })

    it('sudoku_normal_size moves the digits', async () => {
      await assertRedrawn(opened.page, 'sudoku_normal_size', 1, 2)
    })

    it('conflict_detection shows the two given 1s in conflict only while it is on', async () => {
      await assertRedrawn(opened.page, 'conflict_detection', 1, 3)
    })

    it('check_pencil_marks marks a corner mark that conflicts with a given', async () => {
      const { page } = opened
      // A corner 2 beside the given 2 of the bottom row.
      await setTool(page, { mode: 'sudoku', submode: '2' })
      await clickCell(page, 14)
      await page.keyboard.press('2')
      await settleTo(async () => Object.keys((await board(page)).entered.numberS ?? {}).length, 1)
      await assertRedrawn(page, 'check_pencil_marks', false, true)
    })

    it('outline_text outlines a given on a shaded cell', async () => {
      const { page } = opened
      await setTool(page, { mode: 'surface', submode: null, style: 4 })
      await clickCell(page, 0)
      await settleTo(async () => Object.keys((await board(page)).entered.surface ?? {}).length, 1)
      await assertRedrawn(page, 'outline_text', true, false)
    })

    it('sudoku_centre_size sets the size a centre mark is entered at', async () => {
      const { page } = opened
      const sizeAt = (index) => page.evaluate((i) => readEngineState().pu_a.number[pu.centerlist[i]]?.[2] ?? null, index)
      await setTool(page, { mode: 'sudoku', submode: '3' })
      // Penpa+ keeps a centre mark as a number of size "6", large, or "5", small.
      await setSetting(page, 'sudoku_centre_size', 2)
      await clickCell(page, 5)
      await page.keyboard.press('4')
      await settleTo(() => sizeAt(5), '6', 'Large: a large mark')
      await setSetting(page, 'sudoku_centre_size', 3)
      await clickCell(page, 6)
      await page.keyboard.press('4')
      await settleTo(() => sizeAt(6), '5', 'Small: a small mark')
    })

    it('secondcolor is the colour a right click paints in Surface', async () => {
      const { page } = opened
      const shadeAt = (index) => page.evaluate((i) => readEngineState().pu_a.surface[pu.centerlist[i]] ?? null, index)
      await setTool(page, { mode: 'surface', submode: null })
      for (const [colour, index] of [[5, 9], [7, 10]]) {
        await setSetting(page, 'secondcolor', colour)
        await clickCell(page, index, { button: 'right' })
        await settleTo(() => shadeAt(index), colour, `second colour ${colour}`)
      }
    })

    it('starbattle_dots decides whether a right click near a corner puts a dot there', async () => {
      const { page } = opened
      await setTool(page, { mode: 'combi', submode: 'star' })
      const nearCorner = async () => {
        const centre = await cellPixel(page, 6)
        const size = await cellSize(page)
        return { x: centre.x + size * 0.42, y: centre.y + size * 0.42 }
      }
      const rightClickNearCorner = async () => {
        const before = JSON.stringify(await placedSymbols(page))
        const { x, y } = await nearCorner()
        await page.mouse.click(x, y, { button: 'right' })
        await settleTo(async () => JSON.stringify(await placedSymbols(page)) !== before, true)
        const placed = await placedSymbols(page)
        await page.evaluate(() => engine.undo())
        return placed
      }
      const cellPoint = String(await page.evaluate(() => pu.centerlist[6]))
      await setSetting(page, 'starbattle_dots', 1)
      const high = await rightClickNearCorner()
      assert.deepEqual(Object.entries(high).map(([point, [, shape]]) => [point === cellPoint, shape]), [[false, 'circle_SS']], 'High range: a dot on the corner')
      await setSetting(page, 'starbattle_dots', 3)
      const off = await rightClickNearCorner()
      assert.deepEqual(Object.keys(off), [cellPoint], 'Off: the mark goes in the cell')
    })
  })

  it('custom_colors_on draws a given\'s own colour only while it is on', async (t) => {
    const { context, page } = await openSolve(await settingLink('colour'))
    t.after(() => context.close())
    assert.equal((await settings(page)).custom_colors_on, true, 'a link with colours of its own turns it on')
    await assertRedrawn(page, 'custom_colors_on', true, false)
  })

  for (const on of [false, true]) {
    it(`ignore_line_style ${on ? 'on' : 'off'}: a red line ${on ? 'matches' : 'does not match'} the author's green line`, async (t) => {
      const { context, page } = await openSolve(await settingLink('lineAnswer'))
      t.after(() => context.close())
      await setSetting(page, 'ignore_line_style', on)
      await setTool(page, { mode: 'line', submode: '1', style: 8 })
      const [from, to] = [await cellPixel(page, 0), await cellPixel(page, 1)]
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 5 })
      await page.mouse.up()
      await settleTo(async () => Object.keys((await board(page)).entered.line ?? {}).length, 1)
      const solved = () => page.evaluate(() => engine.getState().solved)
      await settleTo(solved, on)
    })
  }
})

describe('the desk\'s own settings in the dialog', () => {
  it('switches the theme, and keeps it for the next visit', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    await openSettings(page)
    await (await showSection(page, 'Page')).getByRole('combobox', { name: 'Theme', exact: true }).click()
    await page.getByRole('option', { name: 'Dark' }).click()
    await settleTo(async () => (await settings(page)).theme, 'dark')
    await closeSettings(page)
    await reload(page)
    assert.equal((await settings(page)).theme, 'dark', 'dark after a reload')
    await openSettings(page)
    assert.equal(await (await showSection(page, 'Page')).getByRole('combobox', { name: 'Theme', exact: true }).inputValue(), 'Dark')
  })

  it('resets the layout', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const mouse = page.getByRole('region', { name: 'Mouse' })
    const start = await mouse.boundingBox()
    await page.getByRole('button', { name: 'Close Mouse card' }).click()
    await mouse.waitFor({ state: 'hidden' })
    await openSettings(page)
    await (await showSection(page, 'Page')).getByRole('button', { name: 'Reset layout' }).click()
    await settleTo(() => mouse.boundingBox(), start)
  })

  it('has no preset delete group (a preset is deleted from the preset list)', async (t) => {
    const { context, page } = await openSolve()
    t.after(() => context.close())
    const dialog = await openSettings(page)
    assert.equal(await dialog.getByRole('tab', { name: 'Pins' }).count(), 0, 'no Pins section')
    assert.equal(await dialog.getByRole('button', { name: 'Delete preset' }).count(), 0, 'no delete button')
    assert.equal(await dialog.getByRole('combobox', { name: 'Your presets' }).count(), 0, 'no preset select')
  })
})
