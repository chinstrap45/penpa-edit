// Tests of the two drivers (`live/replay.mjs`) themselves; every checked-in recording replays in `live/engine-replay-<k>.live.mjs` and
// `live/ui-replay-<k>.live.mjs`.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { readFile } from 'node:fs/promises'
import { before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { canonicalState, readEngineState } from './canonical-state.mjs'
import { GRID_TYPES } from './edit-new-grid.mjs'
import { jsRequest, shareOf, useBrowser } from './page.mjs'
import { REPLAY_CALL, REPLAY_PARTS, assertPartFiles } from './engine-replay-part.mjs'
import { isSetterRecording, listRecordings, readExpected, readRecording } from './recordings.mjs'
import { ANSWER_CELLS, CELL_ONLY_TOOLS, cellPixel, clickCell, compareDrivers, downloadRecording, EDGE_DRAG, makeSurfaceSolveLink, openRecordingPage, pickModeInPage, replay, uiDriver } from './replay.mjs'
import { FLOOR_MS } from './settle.mjs'
import { UI_REPLAY_CALL, UI_REPLAY_PARTS, uiReplayPartIds } from './ui-replay-part.mjs'

const browser = useBrowser()

// Longer than `settle` reads a board that does not change.
const HELD_MS = FLOOR_MS * 1.5

// Penpa+'s `load` reads a solve link's saved progress after the board exists: holds that read, then answers it with a cell shaded.
function holdSavedProgressInPage () {
  // An init script's `load` listener runs before main.js's `onload`, which boots, and after the scripts have defined `PenpaProgress`.
  window.addEventListener('load', () => {
    const tryLoad = PenpaProgress.tryLoad
    PenpaProgress.tryLoad = async function (hash) {
      // The first read is boot's, before there is a board.
      if (typeof pu === 'undefined') return tryLoad.call(this, hash)
      await window.heldByTest()
      const saved = { pu_q: pu.pu_q, pu_a: { ...pu.pu_a, surface: { [pu.centerlist[0]]: 1 } }, pu_q_col: pu.pu_q_col, pu_a_col: pu.pu_a_col }
      return encrypt_data(JSON.stringify(saved))
    }
  })
}

const engineFile = (topic) => fileURLToPath(new URL(`../docs/js/class_p_${topic}.js`, import.meta.url))
const MAIN_POINTER = fileURLToPath(new URL('../docs/js/main_pointer.js', import.meta.url))
const SURFACE_ID = 'paint/surface-shade-undo-redo'
const KEEP_UNDO = /(maketext_duplicate \(\) \{[\s\S]*?)\/\/ Retain undo in solve mode/
// The colour argument of the `set_surface` call in `re_surface_twobutton` that a left click on an empty cell runs.
const SHADE_COLOR = /(re_surface_twobutton \(num\) \{[^}]*\} else \{\s*(?:let|const) cc = this\.get_surface_color\(color\);?\s*this\.set_surface\(num, )color(, cc\))/
const RIGHT_CELL = 6
const CTRL_CELL = 10
const DRAG_FROM = 0
const DRAG_TO = 2
const COORD_X = /(function coord_point\(e, fittype = 'none', eventmode = 'none'\) \{\s*var x = e\.pageX - canvas\.offsetLeft)(;)/
// The planted offset: one cell of the 4x4 board, so a click lands on the next cell to the right.
const PIXEL_OFFSET = 38
// Longer than main_keys.js's 300 ms window for a two-digit Surface colour.
const KEY_PAUSE_MS = 1000
const ids = await listRecordings()

describe('the setter recordings', () => {
  it('hold, for each of Penpa+\'s grid types, a setting session on both layers with Box', async () => {
    const recordings = await Promise.all(ids.map((id) => readRecording(id)))
    const covered = recordings.filter(isSetterRecording).filter(({ steps }) => {
      const modes = steps.filter((s) => s.kind === 'mode')
      return ['pu_q', 'pu_a'].every((layer) => modes.some((s) => s.layer === layer)) && modes.some((s) => s.mode === 'board')
    }).map(({ header }) => header.gridtype)
    assert.deepEqual(GRID_TYPES.filter((type) => !covered.includes(type)), [])
  })
})

async function record (query, act) {
  const { context, page } = await openRecordingPage(browser(), query)
  try {
    await act(page)
    const state = await page.evaluate(readEngineState).then(canonicalState)
    return { state, recording: (await downloadRecording(page)).recording }
  } finally {
    await context.close()
  }
}

describe('the engine driver', () => {
  let query
  before(async () => { query = await makeSurfaceSolveLink(browser()) })

  it('replays a recorded solve to the state the recording page reached', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'surface' })
      await clickCell(page, ANSWER_CELLS[0])
      await clickCell(page, RIGHT_CELL, { button: 'right' })
      await page.keyboard.down('Control')
      await clickCell(page, CTRL_CELL)
      await page.keyboard.up('Control')
      const from = await cellPixel(page, DRAG_FROM)
      const to = await cellPixel(page, DRAG_TO)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 4 })
      await page.mouse.up()
      await page.keyboard.press('Control+z')
      await page.keyboard.press('Control+z')
      await page.keyboard.press('Control+y')
    })
    assert.match(state, /^pu_a\.surface\.\d+ = 1$/m, 'the recording page shaded a cell (the premise)')
    const { checkpoints, report } = await replay(browser(), recording)
    assert.equal(report, null)
    assert.equal(checkpoints.at(-1).state, state)
  })

  it('checks the board the link loads before the first step', async (t) => {
    const { context, page } = await openRecordingPage(browser(), query)
    t.after(() => context.close())
    const loaded = await page.evaluate(readEngineState).then(canonicalState)
    const { checkpoints } = await replay(browser(), { header: { source: query }, steps: [{ kind: 'undo' }] })
    assert.deepEqual(checkpoints[0], { step: 0, state: loaded })
  })

  it('reads checkpoint 0 once the link has finished loading, however late its saved progress arrives', async () => {
    const setup = async (context) => {
      await context.exposeFunction('heldByTest', () => sleep(HELD_MS))
      await context.addInitScript(holdSavedProgressInPage)
    }
    const { checkpoints } = await replay(browser(), { header: { source: query }, steps: [] }, { setup })
    assert.match(checkpoints[0].state, /^pu_a\.surface\.\d+ = 1$/m, 'the saved progress is on the board')
  })

  it('replays a Shape and a Composite tool choice and a number orientation', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'symbol' })
      await page.evaluate(pickModeInPage, { mode: 'symbol', tool: 'star' })
      await clickCell(page, ANSWER_CELLS[0])
      await page.keyboard.press('2')
      await page.evaluate(pickModeInPage, { mode: 'combi' })
      await page.evaluate(pickModeInPage, { mode: 'combi', tool: 'akari' })
      await clickCell(page, RIGHT_CELL)
      await page.evaluate(pickModeInPage, { mode: 'number' })
      await page.evaluate(() => pu.set_orientation('D'))
      await clickCell(page, CTRL_CELL)
      await page.keyboard.press('3')
    })
    assert.match(state, /^pu_a\.symbol\.\d+ = \[\d+,"star",\d+\]$/m, 'the recording page placed a star (the premise)')
    assert.match(state, /^pu_a\.number\.\d+ = \["3",\d+,"1","D"\]$/m, 'the digit is turned down (the premise)')
    const { checkpoints, report } = await replay(browser(), recording)
    assert.equal(report, null)
    assert.equal(checkpoints.at(-1).state, state)
  })

  // `re_combi_akari_up_reduced` runs only once `main_pointer.js` has copied the mouse's `ondown_key` onto `pu` on a mousedown.
  it('replays a Composite click that behaves one way for a mouse and another for touch', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'combi' })
      await page.evaluate(pickModeInPage, { mode: 'combi', tool: 'akari' })
      await clickCell(page, RIGHT_CELL)
      await clickCell(page, RIGHT_CELL)
    })
    assert.doesNotMatch(state, /^pu_a\.symbol\.\d+ = /m, 'the second click took the bulb away and left no dot (the premise)')
    const { checkpoints, report } = await replay(browser(), recording)
    assert.equal(report, null)
    assert.equal(checkpoints.at(-1).state, state)
  })

  it('replays Escape and Ctrl+A', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'number' })
      await clickCell(page, CTRL_CELL)
      await page.keyboard.press('Escape')
      await page.keyboard.press('3')
      await page.keyboard.press('Control+a')
      await page.keyboard.press('4')
    })
    assert.doesNotMatch(state, /^pu_a\.number\.\d+ = \["3"/m, 'the 3 went nowhere on the recording page (the premise)')
    assert.match(state, /^selection = \[(\d+,){15}\d+\]$/m, 'Ctrl+A selected all 16 cells (the premise)')
    const { checkpoints, report } = await replay(browser(), recording)
    assert.equal(report, null)
    assert.equal(checkpoints.at(-1).state, state)
  })

  // A script's write to `pu` stands in for an input the recorder does not see.
  it('refuses a recording whose replay ends on a board the recording page did not reach', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'number' })
      await clickCell(page, CTRL_CELL)
      await page.evaluate(() => { pu.selection = [] })
      await page.keyboard.press('3')
    })
    assert.doesNotMatch(state, /^pu_a\.number\.\d+ = /m, 'the digit went nowhere on the recording page (the premise)')
    const { report } = await replay(browser(), recording, { id: 'unseen' })
    assert.notEqual(report, null, 'the replay is refused')
    assert.match(report, /^unseen: the replay ends on a board the recording page did not reach/)
    assert.match(report, /^ {2}pu_a\.number\.\d+: absent → \["3",2,"1"/m)
  })

  it('has a replay file for every part of the recordings, each making the replay call, and every recording is in one part', async () => {
    await assertPartFiles('engine-replay', REPLAY_PARTS, REPLAY_CALL, (k) => shareOf(ids, k, REPLAY_PARTS), ids)
  })

  describe('against a recording or expected file that does not fit', () => {
    let recording, expected
    before(async () => {
      recording = await readRecording(SURFACE_ID)
      expected = await readExpected(SURFACE_ID)
    })

    it('reports a checkpoint the expected file has at another step', async () => {
      const shifted = expected.map((c, i) => i === 0 ? { ...c, step: c.step + 1 } : c)
      const { report } = await replay(browser(), recording, { id: SURFACE_ID, expected: shifted })
      assert.equal(report, `${SURFACE_ID}: step ${expected[0].step} is a checkpoint, where the expected file has step ${expected[0].step + 1}`)
    })

    it('reports a replay that ends before the expected file does', async () => {
      const longer = [...expected, { step: Infinity, state: '' }]
      const { report } = await replay(browser(), recording, { id: SURFACE_ID, expected: longer })
      assert.equal(report, `${SURFACE_ID}: the replay ended after ${expected.length} checkpoints, where the expected file has ${longer.length}`)
    })

    for (const [what, step, message] of [
      ['an unsupported step', { kind: 'unsupported', what: 'alt-drag rectangle selection' },
        'no engine call for a step of kind unsupported (alt-drag rectangle selection)'],
      ['a key step naming a call that is not a key call', { kind: 'key', call: 'mode_set', args: ['line'] }, 'no key call mode_set'],
      ['a mode with no such style', { kind: 'mode', mode: 'surface', submode: '', style: 99 },
        'mode surface has no sub-mode  and style 99 to switch to']
    ]) {
      it(`refuses ${what}`, async () => {
        const broken = { ...recording, steps: [step, ...recording.steps] }
        await assert.rejects(replay(browser(), broken, { id: SURFACE_ID }), (e) => {
          assert.equal(e.message.replace(/^.*could not be replayed: /, ''), message)
          assert.match(e.message, new RegExp(`^${SURFACE_ID}: step 1 `))
          return true
        })
      })
    }
  })

  // `main.js`'s `onload` boots the page; the duplicate's page never runs it, so `pu` never exists there.
  // The test's own timeout is under the 30 s default wait, so a `loadTimeout` that does not reach the load fails it.
  it('reports a duplicate link whose page never loads', { timeout: 20000 }, async () => {
    const { report } = await replay(browser(), { header: { source: query }, steps: [] }, {
      id: 'noload',
      loadTimeout: 3000,
      setup: (context) => context.addInitScript(() => {
        if (location.hash.includes('l=solvedup')) Object.defineProperty(window, 'onload', { set () {}, get () { return null } })
      })
    })
    assert.match(report ?? '', /^noload: step 0 \(the board the link loads\): its duplicate link did not load: /)
  })

  describe('with a duplicate link that drops the undo stack', () => {
    let planted
    before(async () => {
      const source = await readFile(engineFile('links'), 'utf8')
      planted = source.replace(KEEP_UNDO, '$1this.pu_a.command_undo.__a = [];')
      assert.notEqual(planted, source, 'the line to plant in is in class_p_links.js')
    })

    it('reports the first checkpoint whose duplicate link loads a different board', async () => {
      const { report } = await replay(browser(), await readRecording(SURFACE_ID), {
        id: SURFACE_ID,
        expected: await readExpected(SURFACE_ID),
        served: true,
        fullRoundTrips: true,
        setup: (context) => context.route(jsRequest('class_p_links.js'), (route) => route.fulfill({
          contentType: 'text/javascript', body: planted
        }))
      })
      assert.notEqual(report, null, 'the planted loss fails the replay')
      const lines = report.split('\n')
      assert.match(lines[0], new RegExp(`^${SURFACE_ID}: step \\d+ \\(up at point \\d+\\): its duplicate link loads a different board$`))
      assert.ok(lines.includes('  pu_a.command_undo.length: 1 → 0'), report)
    })
  })

  describe('with a planted change in the Surface handler', () => {
    let planted
    before(async () => {
      const source = await readFile(engineFile('mouse'), 'utf8')
      planted = source.replace(SHADE_COLOR, '$1color + 1$2')
      assert.notEqual(planted, source, 'the line to plant in is in class_p_mouse.js')
    })

    it('stops at the first step it breaks and reports it in words, with the state diff and the first replay write', async () => {
      const { report } = await replay(browser(), await readRecording(SURFACE_ID), {
        id: SURFACE_ID,
        expected: await readExpected(SURFACE_ID),
        served: true,
        setup: (context) => context.route(jsRequest('class_p_mouse.js'), (route) => route.fulfill({
          contentType: 'text/javascript', body: planted
        }))
      })
      assert.notEqual(report, null, 'the planted change fails the replay')
      const lines = report.split('\n')
      assert.match(lines[0], new RegExp(`^${SURFACE_ID}: step \\d+ \\(up at point \\d+\\) differs from the recording$`))
      assert.match(lines[1], /^ {2}since the last checkpoint: (step \d+ move at point \d+; )*step \d+ left down at point \d+; step \d+ up at point \d+$/)
      assert.ok(lines.some((l) => /^ {2}pu_a\.surface\.\d+: 1 → 2$/.test(l)), `a semantic diff line:\n${report}`)
      assert.ok(lines.some((l) => /^First differing command_replay write: pu_a #0: expected .*"surface".* got .*"surface"/.test(l)),
        `the first differing replay write:\n${report}`)
      assert.ok(lines.includes('Page errors: none'), report)
    })
  })
})

describe('the UI driver', () => {
  let query
  before(async () => { query = await makeSurfaceSolveLink(browser()) })

  it('has a comparison file for every part of the recordings, each making the comparison call, and every recording is in one part', async () => {
    await assertPartFiles('ui-replay', UI_REPLAY_PARTS, UI_REPLAY_CALL, (k) => uiReplayPartIds(k, true), ids)
  })

  it('lists the Composite tools whose left press main_pointer.js resolves among cells alone, as main_pointer.js does', async () => {
    const list = /var improve_modes = (\[[^\]]*\]);/.exec(await readFile(MAIN_POINTER, 'utf8'))
    assert.ok(list, 'main_pointer.js names its improve_modes')
    assert.deepEqual(JSON.parse(list[1]), CELL_ONLY_TOOLS)
  })

  it('lists the Composite tools whose drag picks with coord_p_edgex, and a left drag\'s hit box, as mouse_combi does', async () => {
    const cases = /\n {2}mouse_combi \(x, y, num\) \{([\s\S]*?)if \(this\.mouse_mode ===/.exec(await readFile(engineFile('composite'), 'utf8'))
    assert.ok(cases, 'class_p_composite.js has mouse_combi')
    assert.deepEqual([...cases[1].matchAll(/case '(\w+)':/g)].map(([, tool]) => tool), EDGE_DRAG.tools)
    // Each block passes the wider box of a right press or a touch first, then a left press's.
    const hits = [...cases[1].matchAll(/else \{\s*num = this\.coord_p_edgex\(x, y, ([\d.]+)\)/g)].map(([, hit]) => Number(hit))
    assert.deepEqual(hits, [EDGE_DRAG.hit, EDGE_DRAG.hit])
  })

  it('knows the drags main_pointer.js ignores in a cell\'s corner, and how deep, as main_pointer.js does', async () => {
    const pointer = await readFile(MAIN_POINTER, 'utf8')
    assert.match(pointer, /\(edit_mode === "sudoku" \|\| \(edit_mode === "number" && pu\.number_multi_enabled\(\)\)\)\) \{[^\n]*\n[^\n]*\n\s*var obj = coord_point\(event, 'flex', 'move'\)/)
    assert.match(pointer, /obj\.corner = eventmode === 'move' && pu\.is_in_corner\(x, y, num\);/)
    assert.match(await readFile(engineFile('finger'), 'utf8'), /return this\.grid_is_square\(\) && Math\.abs\(x - at_x\) \+ Math\.abs\(y - at_y\) > DRAG_CORNER_LIMIT \* this\.size\n/)
  })

  it('replays a recorded number entry through the keyboard to the engine driver\'s states', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'number' })
      await clickCell(page, DRAG_FROM)
      await page.keyboard.press('3')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('4')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('5')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('6')
      await page.keyboard.press('Space')
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('Shift+Space')
      await page.keyboard.press('7')
      await page.keyboard.press('Delete')
      await page.keyboard.press('8')
      await page.keyboard.press('Control+Space')
      await page.keyboard.press('Control+ArrowDown')
      await page.keyboard.press('9')
    })
    assert.match(state, /^pu_a\.number\.\d+ = \["3",/m, 'the recording page entered a digit (the premise)')
    const has = (call, args) => recording.steps.some((s) => s.call === call && (!args || args(s.args)))
    for (const [what, call, args] of [
      ['a digit', 'key_number', ([k]) => k === '3'],
      ['Shift+Space', 'key_number', ([k]) => k === ' '],
      ['an arrow', 'key_arrow', ([, ctrl]) => !ctrl],
      ['a Ctrl arrow', 'key_arrow', ([, ctrl]) => ctrl],
      ['Backspace', 'key_backspace'],
      ['Space', 'key_space', ([code]) => code === 32],
      ['Delete', 'key_space', ([code]) => code === 46],
      ['Ctrl+Space', 'key_shiftspace']
    ]) {
      assert.ok(has(call, args), `the recording holds ${what} as ${call} (the premise)`)
    }
    assert.equal(await compareDrivers(browser(), recording, { id: 'number-keys' }), null)
  })

  // In Sudoku's normal sub-mode Delete clears a cell's corner marks and Space does not (`key_space` in class_p_keys.js), so
  // the two keys' codes are told apart.
  it('replays a recorded Sudoku entry with Delete through the keyboard to the engine driver\'s states', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'sudoku' })
      await page.evaluate(pickModeInPage, { mode: 'sudoku', sub: '2' })
      await clickCell(page, DRAG_FROM)
      await page.keyboard.press('5')
      await page.evaluate(pickModeInPage, { mode: 'sudoku', sub: '1' })
      await page.keyboard.press('Delete')
    })
    assert.ok(recording.steps.some((s) => s.call === 'key_space' && s.args[0] === 46), 'the recording holds Delete (the premise)')
    assert.doesNotMatch(state, /^pu_a\.numberS\.\d+ = /m, 'Delete cleared the corner mark (the premise)')
    assert.ok(recording.steps.some((s) => s.call === 'key_number' && s.args[0] === '5'), 'the recording holds the mark (the premise)')
    assert.equal(await compareDrivers(browser(), recording, { id: 'sudoku-delete' }), null)
  })

  it('replays a drag that leaves the canvas to the engine driver\'s states', async () => {
    const { state, recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'surface' })
      const from = await cellPixel(page, DRAG_FROM)
      const to = await cellPixel(page, DRAG_TO)
      const box = await page.locator('#canvas').boundingBox()
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x, box.y - 1)
      await page.mouse.move(to.x, to.y)
      await page.mouse.up()
    })
    assert.ok(recording.steps.some((s) => s.action === 'out'), 'the recording holds the drag leaving the canvas (the premise)')
    assert.equal(state.match(/^pu_a\.surface\.\d+ = /gm)?.length, 1, 'only the first cell is shaded (the premise)')
    assert.equal(await compareDrivers(browser(), recording, { id: 'drag-out' }), null)
  })

  // The press after the mode changes is made without a move.
  it('presses where the mouse last was after a mode change that made no input', async () => {
    const { recording } = await record(query, async (page) => {
      await page.evaluate(pickModeInPage, { mode: 'surface' })
      await clickCell(page, DRAG_FROM)
      await page.evaluate(pickModeInPage, { mode: 'sudoku' })
      await page.evaluate(pickModeInPage, { mode: 'surface' })
      await page.mouse.down()
      await page.mouse.up()
    })
    const down = recording.steps.findLastIndex((s) => s.action === 'down')
    assert.equal(recording.steps[down - 1].kind, 'mode', 'the last press has no move before it (the premise)')
    assert.equal(await compareDrivers(browser(), recording, { id: 'press-after-panel' }), null)
  })

  // main_keys.js reads `1` then a digit within 300 ms as a two-digit Surface colour; the recording page's clock passes the
  // window between them. Two 1s keep colour 1, so no mode step follows to set the colour either way.
  it('replays keys pressed further apart than main_keys.js\'s key windows as separate keys', async () => {
    const { recording } = await record(query, async (page) => {
      await page.clock.install()
      await page.evaluate(pickModeInPage, { mode: 'surface' })
      await page.keyboard.press('1')
      await page.clock.fastForward(KEY_PAUSE_MS)
      await page.keyboard.press('1')
    })
    assert.deepEqual(recording.steps.slice(-2), [1, 2].map(() => ({ kind: 'key', call: 'key_number', args: ['1'] })),
      'the two 1s were two keys, and the solve ends on them (the premise)')
    assert.equal(await compareDrivers(browser(), recording, { id: 'keys-apart' }), null)
  })

  describe('against a step it has no input for', () => {
    let recording
    before(async () => { recording = await readRecording(SURFACE_ID) })

    for (const [what, steps, message] of [
      ['a double-click', [{ kind: 'pointer', action: 'double', button: 'left', ctrl: false, x: 76, y: 76, num: 27 }],
        'no mouse input for a pointer step of action double'],
      ['a two-digit Surface colour with no 1 pressed before it', [{ kind: 'key', call: 'key_number', args: ['12'] }], 'no key makes key_number("12")'],
      ['Sudoku\'s Backspace', [{ kind: 'key', call: 'key_space', args: [8, false, false] }], 'no key makes key_space(8, false, false)'],
      ['a Multicolor colour key outside Multicolor', [{ kind: 'key', call: 'key_number', args: [3] }], 'no key makes key_number(3)'],
      ['a Multicolor style', [{ kind: 'mode', mode: 'multicolor', submode: '', style: 3 }],
        'no input for a Multicolor style alone: a colour key makes it'],
      ['a mode with no such style', [{ kind: 'mode', mode: 'surface', submode: '', style: 99 }],
        'mode surface has no sub-mode  and style 99 to switch to'],
      ['an unsupported step', [{ kind: 'unsupported', what: 'alt-drag rectangle selection' }],
        'no mouse or keyboard input for a step of kind unsupported (alt-drag rectangle selection)']
    ]) {
      it(`refuses ${what}`, async () => {
        const broken = { ...recording, steps: [...steps, ...recording.steps] }
        await assert.rejects(replay(browser(), broken, { id: SURFACE_ID, driver: uiDriver }), (e) => {
          assert.equal(e.message.replace(/^.*could not be replayed: /, ''), message)
          assert.match(e.message, new RegExp(`^${SURFACE_ID}: step ${steps.length} `))
          return true
        })
      })
    }
  })

  describe('with a planted pixel offset in main_pointer.js', () => {
    let planted
    before(async () => {
      const source = await readFile(MAIN_POINTER, 'utf8')
      planted = source.replace(COORD_X, `$1 + ${PIXEL_OFFSET}$2`)
      assert.notEqual(planted, source, 'the line to plant in is in main_pointer.js')
    })

    it('disagrees with the engine driver at the first gesture it moves, and says so', async () => {
      const report = await compareDrivers(browser(), await readRecording(SURFACE_ID), {
        id: SURFACE_ID,
        served: true,
        setup: (context) => context.route(jsRequest('main_pointer.js'), (route) => route.fulfill({
          contentType: 'text/javascript', body: planted
        }))
      })
      assert.notEqual(report, null, 'the planted offset fails the comparison')
      const lines = report.split('\n')
      assert.match(lines[0], new RegExp(`^${SURFACE_ID}: step \\d+ \\(up at point \\d+\\) differs from the engine driver$`))
      assert.ok(lines.includes('State, engine driver → UI driver:'), report)
      assert.ok(lines.some((l) => /^ {2}pu_a\.surface\.\d+: /.test(l)), `a semantic diff line:\n${report}`)
    })
  })
})
