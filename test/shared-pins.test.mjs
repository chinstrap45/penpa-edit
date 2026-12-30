// The pins, the presets and the tool lists on a page with no desk: the solve page in headless Chromium, with every script of docs/ui/
// but the four that hold their data and rules left empty. Nothing is drawn, so nothing here clicks.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { openPenpa, PENPA_ORIGIN, SETTINGS_KEY, settingsEntry, useBrowser } from '../live/page.mjs'
import { newBoardSolveLink } from '../live/boards.mjs'

const SHARED = ['ui-kit.js', 'tool-guide.js', 'pin-list.js', 'preset-list.js']
const LINE = { mode: 'line', submode: '1', style: null }
const CORNER = { mode: 'sudoku', submode: '2', style: null }
const SURFACE = { mode: 'surface', submode: null, style: null }
const WALL = { mode: 'wall', submode: null, style: null }

describe('a page with no desk', () => {
  const browser = useBrowser()
  let link
  before(async () => { link = await newBoardSolveLink(browser(), ['Line Normal', 'Sudoku Corner', 'Surface']) })

  async function openBare () {
    const { page } = await openPenpa(browser(), link, {
      served: true,
      url: `${PENPA_ORIGIN}/solve.html`,
      ready: () => window.engine !== undefined,
      setup: (context) => context.route(/\/ui\/[^?]+\.js(\?|$)/, (route) => SHARED.some((file) => route.request().url().includes(`/ui/${file}`))
        ? route.fallback()
        : route.fulfill({ contentType: 'text/javascript', body: '' }))
    })
    await page.evaluate(() => engine.ready)
    assert.deepEqual(await page.evaluate(() => [window.deskReady, window.pinBoard, document.querySelector('.ui-card, .ui-desk')].map((x) => x ?? null)), [null, null, null], 'no desk')
    return page
  }

  it('lists, pins, unpins, moves and undoes, and each change is there the next time', async () => {
    const page = await openBare()
    const steps = await page.evaluate(({ LINE, SURFACE, WALL }) => {
      const pins = window.pinList.openPins()
      const names = () => pins.snapshot().map(window.toolGuide.toolKey)
      const seen = [names()]
      const step = (act) => { act(); seen.push(names()) }
      step(() => pins.toggle(WALL))
      let undo
      step(() => pins.remove(LINE, (back) => { undo = back }))
      step(() => undo())
      step(() => pins.move(SURFACE, LINE, true))
      seen.push(window.pinList.openPins().snapshot().map(window.toolGuide.toolKey))
      return seen
    }, { LINE, SURFACE, WALL })
    assert.deepEqual(steps, [
      ['line/1', 'sudoku/2', 'surface/'],
      ['line/1', 'sudoku/2', 'surface/', 'wall/'],
      ['sudoku/2', 'surface/', 'wall/'],
      ['line/1', 'sudoku/2', 'surface/', 'wall/'],
      ['surface/', 'line/1', 'sudoku/2', 'wall/'],
      ['surface/', 'line/1', 'sudoku/2', 'wall/']
    ])
  })

  it('opens the pins saved in the stored form, with their styles and colours, and saves a new style in it', async () => {
    const page = await openBare()
    const read = await page.evaluate(() => {
      const key = `chinstrap.pins:${engine.getOriginalPuzzleId()}`
      localStorage.setItem(key, '{"pins":[{"mode":"surface","submode":null,"style":3},{"mode":"wall","submode":null,"style":null}],"colours":{"surface/":4,"wall/":1,"line/1":0}}')
      const pins = window.pinList.openPins()
      const opened = { pins: pins.snapshot(), colours: [0, 1].map((i) => pins.colourNumber(pins.at(i))) }
      pins.setStyle({ mode: 'surface', submode: null }, 5)
      return { opened, stored: localStorage.getItem(key), last: localStorage.getItem('chinstrap.pins-last') }
    })
    assert.deepEqual(read.opened, { pins: [{ ...SURFACE, style: 3 }, WALL], colours: [4, 1] })
    const stored = '{"pins":[{"mode":"surface","submode":null,"style":5},{"mode":"wall","submode":null,"style":null}],"colours":{"surface/":4,"wall/":1,"line/1":0}}'
    assert.deepEqual([read.stored, read.last], [stored, stored])
  })

  it('starts a puzzle with no pins of its own from the last saved ones', async () => {
    const page = await openBare()
    assert.deepEqual(await page.evaluate(() => {
      localStorage.setItem('chinstrap.pins-last', '{"pins":[{"mode":"wall","submode":null,"style":null}],"colours":{}}')
      return window.pinList.openPins().snapshot()
    }), [WALL])
  })

  it('gives a puzzle the tools its answer check needs and the pins lack, once', async () => {
    const page = await openBare()
    const opened = await page.evaluate(({ LINE, SURFACE }) => {
      const own = `chinstrap.pins:${engine.getOriginalPuzzleId()}`
      const names = (list) => list.snapshot().map(window.toolGuide.toolKey)
      const open = (checks, last, saved) => {
        localStorage.clear()
        pu.answer_check = new Set(checks)
        if (last) localStorage.setItem('chinstrap.pins-last', JSON.stringify({ pins: last, colours: {} }))
        if (saved) localStorage.setItem(own, JSON.stringify({ pins: saved, colours: {} }))
        return window.pinList.openPins()
      }
      const seen = {
        last: names(open(['sol_loopedge_exact'], [SURFACE])),
        covered: names(open(['sol_or_surface'], [LINE, SURFACE])),
        coveredByAnother: names(open(['sol_loopline', 'sol_surface'], [{ mode: 'combi', submode: 'yajilin', style: null }])),
        tabSet: names(open(['sol_star'])),
        savedBefore: names(open(['sol_or_loopedge'], null, [SURFACE])),
        ignoredGivens: names(open(['sol_ignoreborder'], [SURFACE])),
        oneAnswerWins: names(open(['sol_surface', 'sol_or_star'], [LINE])),
        unchecked: names(open([], [SURFACE]))
      }
      const pins = open(['sol_loopedge'], [SURFACE])
      pins.setStyle({ mode: 'surface', submode: null }, 5)
      const left = () => JSON.parse(localStorage.getItem('chinstrap.pins-last')).pins.map(window.toolGuide.toolKey)
      seen.leftForTheNext = left()
      pins.replace([LINE])
      seen.again = names(window.pinList.openPins())
      pins.reseed()
      seen.defaults = names(pins)
      seen.leftByDefaults = left()
      pins.replace([{ mode: 'lineE', submode: '1', style: null }, SURFACE])
      seen.leftByPreset = left()
      open(['sol_loopedge'], [{ mode: 'combi', submode: 'edgex', style: null }]).reseed()
      seen.leftByDefaultsOnly = left()
      const unchecked = open([], [SURFACE])
      pu.answer_check = new Set(['sol_loopedge'])
      seen.sentAgainWithCheck = [names(unchecked), names(window.pinList.openPins())]
      localStorage.clear()
      engine.isSetterPage = true
      seen.setter = names(window.pinList.openPins())
      return seen
    }, { LINE, SURFACE })
    assert.deepEqual(opened, {
      last: ['lineE/1', 'surface/'],
      covered: ['line/1', 'surface/'],
      coveredByAnother: ['combi/yajilin'],
      tabSet: ['combi/star', 'line/1', 'sudoku/2', 'surface/'],
      savedBefore: ['lineE/1', 'surface/'],
      ignoredGivens: ['lineE/1', 'surface/'],
      oneAnswerWins: ['surface/', 'line/1'],
      unchecked: ['surface/'],
      leftForTheNext: ['surface/'],
      again: ['line/1'],
      defaults: ['lineE/1', 'line/1', 'sudoku/2', 'surface/'],
      leftByDefaults: ['line/1', 'sudoku/2', 'surface/'],
      leftByPreset: ['lineE/1', 'surface/'],
      leftByDefaultsOnly: ['line/1', 'sudoku/2', 'surface/'],
      sentAgainWithCheck: [['surface/'], ['lineE/1', 'surface/']],
      setter: ['line/1', 'sudoku/2', 'surface/']
    })
  })

  it('leaves out a tool the grid lacks', async () => {
    const page = await openBare()
    assert.deepEqual(await page.evaluate((SURFACE) => {
      const tools = engine.listTools()
      engine.listTools = () => tools.filter(({ mode, submode }) => !(mode === 'combi' && submode === 'tents'))
      localStorage.clear()
      localStorage.setItem('chinstrap.pins-last', JSON.stringify({ pins: [SURFACE], colours: {} }))
      pu.answer_check = new Set(['sol_tent'])
      window.pinList.openPins()
      return JSON.parse(localStorage.getItem(`chinstrap.pins:${engine.getOriginalPuzzleId()}`)).pins.map(window.toolGuide.toolKey)
    }, SURFACE), ['surface/'])
  })

  it('has a tool for every layer an answer check can compare', async () => {
    const page = await openBare()
    const given = await page.evaluate(() => Object.fromEntries(Puzzle.ANSWER_CHECK_BOXES.map((id) => {
      localStorage.clear()
      localStorage.setItem('chinstrap.pins-last', '{"pins":[],"colours":{}}')
      pu.answer_check = new Set([id])
      return [Puzzle.answer_box_kind(id), window.pinList.openPins().snapshot().map(window.toolGuide.toolKey).join()]
    })))
    assert.deepEqual(given, {
      surface: 'surface/',
      number: 'sudoku/1',
      loopline: 'line/1',
      ignoreloopline: 'line/1',
      loopedge: 'lineE/1',
      ignoreborder: 'lineE/1',
      wall: 'wall/',
      square: 'symbol/square_LL',
      circle: 'combi/blwh',
      tri: 'combi/shaka',
      arrow: 'combi/arrowS',
      math: 'combi/magnets',
      battleship: 'combi/battleship',
      tent: 'combi/tents',
      star: 'combi/star',
      akari: 'combi/akari',
      mine: 'combi/mines'
    })
  })

  it('loads a built-in preset, the puzzle\'s own pins, and a preset it saved, each with its undo', async () => {
    const page = await openBare()
    const read = await page.evaluate(({ LINE, CORNER }) => {
      const { presetGroups, savePreset, loadPreset } = window.presetList
      const pins = window.pinList.openPins()
      const names = () => pins.snapshot().map(window.toolGuide.toolKey)
      const named = (name) => presetGroups().flatMap((group) => group.presets).find((preset) => preset.name === name)
      const seen = {}
      let undo
      const offerUndo = (back) => { undo = back }
      loadPreset(pins, named('Akari'), offerUndo)
      seen.builtIn = names()
      undo()
      seen.undone = names()
      pins.replace([CORNER, LINE])
      savePreset('Mine', pins.snapshot())
      pins.replace([])
      loadPreset(pins, named('Mine'))
      seen.saved = names()
      loadPreset(pins, named('Puzzle defaults'))
      seen.defaults = names()
      seen.titles = presetGroups().map(({ title, presets }) => [title, presets.length > 0])
      return seen
    }, { LINE, CORNER })
    assert.deepEqual(read, {
      builtIn: ['combi/akari', 'surface/'],
      undone: ['line/1', 'sudoku/2', 'surface/'],
      saved: ['sudoku/2', 'line/1'],
      defaults: ['line/1', 'sudoku/2', 'surface/'],
      titles: [['This puzzle', true], ['Favourites', false], ['Number placement', true], ['Loops and paths', true], ['Shading', true], ['Regions', true], ['Objects and placement', true], ['Your presets', true]]
    })
  })

  it('opens the presets and favourites saved in the stored form, and undoes a replace and a delete, the star with it', async () => {
    const page = await openBare()
    const [first, second] = [{ name: 'First', tools: [LINE] }, { name: 'Second', tools: [CORNER] }]
    const settings = { pinPresets: [first, second], pinPresetStars: ['built-in:Akari', 'saved:Second'] }
    const read = await page.evaluate(({ entry, WALL, key }) => {
      localStorage.setItem(...entry)
      const { presetGroups, savePreset, deletePreset } = window.presetList
      const names = (title) => presetGroups().find((group) => group.title === title).presets.map((preset) => preset.name)
      const stored = () => JSON.parse(localStorage.getItem(key)).settings
      const seen = { favourites: names('Favourites'), yours: names('Your presets') }
      const { putBack } = savePreset('First', [WALL])
      seen.replaced = stored().pinPresets
      putBack()
      seen.unreplaced = stored().pinPresets
      const undoDelete = deletePreset('Second')
      seen.deleted = stored()
      undoDelete()
      seen.restored = stored()
      seen.newName = savePreset('Third', [WALL])
      return seen
    }, { entry: settingsEntry(settings), WALL, key: SETTINGS_KEY })
    assert.deepEqual(read, {
      favourites: ['Akari', 'Second'],
      yours: ['First'],
      replaced: [second, { name: 'First', tools: [WALL] }],
      unreplaced: [first, second],
      deleted: { pinPresets: [first], pinPresetStars: ['built-in:Akari'] },
      restored: settings,
      newName: { putBack: null }
    })
  })

  it('lists the tool groups with every tool in one of them, and each tool\'s options', async () => {
    const page = await openBare()
    const read = await page.evaluate(() => {
      const { toolTree, optionGroups, toolKey, findTool } = window.toolGuide
      const tools = engine.listTools()
      const groups = toolTree(tools)
      const leaves = (node) => (node.tool ? [toolKey(node.tool)] : node.children.flatMap(leaves))
      const options = (mode, submode) => optionGroups(findTool(tools, { mode, submode })).map(({ kind, heading, entries }) => [kind, heading, entries?.length ?? null])
      return {
        titles: groups.map((group) => group.label),
        placed: groups.flatMap(leaves).sort(),
        listed: tools.map(toolKey).sort(),
        options: {
          surface: options('surface', null),
          number: options('number', '1'),
          circle: options('symbol', 'circle_L'),
          parts: options('symbol', 'cross'),
          cage: options('cage', '1')
        }
      }
    })
    assert.deepEqual(read.titles, ['Shading and colour', 'Lines through cells', 'Edges and walls', 'Numbers and letters', 'Symbols and marks', 'Objects and cages', 'Moving things'])
    assert.deepEqual(read.placed, read.listed)
    assert.deepEqual(read.options, {
      surface: [['styles', 'Colour', 12]],
      number: [['styles', 'Style', 12], ['orientation', 'Orientation', 8], ['edges', 'Draw on edges', 2]],
      circle: [['versions', 'Versions', 10], ['styles', 'Style', 2], ['colour', 'Colour', null], ['edges', 'Draw on edges', 2]],
      parts: [['versions', 'Parts', 4], ['styles', 'Style', 2], ['colour', 'Colour', null], ['edges', 'Draw on edges', 2]],
      cage: [['styles', 'Style', 4], ['colour', 'Colour', null]]
    })
  })
})
