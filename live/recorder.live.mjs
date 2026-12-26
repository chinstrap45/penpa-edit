import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { linkFromNewBoard, openPenpa, useBrowser } from './page.mjs'
import { clickCell, downloadRecording, makeSurfaceSolveLink, openRecordingPage, pickModeInPage } from './replay.mjs'

const browser = useBrowser()

const LEFT_CELL = 5
const RIGHT_CELL = 6
const NUMBER_CELL = 10

function editLinkInPage () {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

describe('the recorder', () => {
  let query
  before(async () => { query = await makeSurfaceSolveLink(browser()) })

  it('writes the solver\'s clicks, keys, mode changes, undo and redo as steps and downloads them', async (t) => {
    const { context, page } = await openRecordingPage(browser(), query)
    t.after(() => context.close())
    const cells = await page.evaluate((list) => list.map((i) => pu.centerlist[i]), [LEFT_CELL, RIGHT_CELL, NUMBER_CELL])
    await page.evaluate(pickModeInPage, { mode: 'surface' })
    await clickCell(page, LEFT_CELL)
    await clickCell(page, RIGHT_CELL, { button: 'right' })
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+y')
    await page.evaluate(pickModeInPage, { mode: 'number' })
    await clickCell(page, NUMBER_CELL)
    await page.keyboard.press('3')
    const { name, recording } = await downloadRecording(page)

    assert.equal(name, 'recording.steps.json')
    assert.deepEqual(recording.header, { source: query, gridtype: 'square', genre: [], recorder: 2 })
    assert.deepEqual(recording.final, await page.evaluate(() => readEngineState()), 'the final board is the page\'s state')
    const steps = recording.steps
    const moves = steps.filter((s) => s.kind === 'pointer' && s.action === 'move')
    assert.ok(moves.length > 0, 'hover moves are recorded')
    const pointer = (s) => ({ kind: s.kind, action: s.action, button: s.button, ctrl: s.ctrl, num: s.num })
    assert.deepEqual(steps.filter((s) => !(s.kind === 'pointer' && ['move', 'out'].includes(s.action)))
      .map((s) => s.kind === 'pointer' ? pointer(s) : s), [
      { kind: 'mode', mode: 'surface', submode: '', style: 1 },
      { kind: 'pointer', action: 'down', button: 'left', ctrl: false, num: cells[0] },
      { kind: 'pointer', action: 'up', button: null, ctrl: false, num: cells[0] },
      { kind: 'pointer', action: 'down', button: 'right', ctrl: false, num: cells[1] },
      { kind: 'pointer', action: 'up', button: null, ctrl: false, num: cells[1] },
      { kind: 'undo' },
      { kind: 'redo' },
      { kind: 'mode', mode: 'number', submode: '1', style: 2, orientation: 'R' },
      { kind: 'pointer', action: 'down', button: 'left', ctrl: false, num: cells[2] },
      { kind: 'pointer', action: 'up', button: null, ctrl: false, num: cells[2] },
      { kind: 'key', call: 'key_number', args: ['3'] }
    ])
    const down = steps.find((s) => s.kind === 'pointer' && s.action === 'down')
    const point = await page.evaluate((n) => [pu.point[n].x, pu.point[n].y], down.num)
    // The click lands on a whole page pixel, so its board position is within one unit of the cell's centre.
    assert.deepEqual([down.x, down.y].map((v, i) => Math.abs(v - point[i]) <= 1), [true, true],
      `a pointer step is in board units: ${[down.x, down.y]} near ${point}`)
  })

  // The tool lists are hidden until their dialog opens; `window_click` in `main.js` reads only the mousedown's target.
  it('writes a Shape or Composite tool choice and a number orientation as mode changes', async (t) => {
    const { context, page } = await openRecordingPage(browser(), query)
    t.after(() => context.close())
    await page.evaluate(pickModeInPage, { mode: 'symbol' })
    await page.evaluate(pickModeInPage, { mode: 'symbol', tool: 'star' })
    await page.evaluate(pickModeInPage, { mode: 'combi' })
    await page.evaluate(pickModeInPage, { mode: 'combi', tool: 'akari' })
    await page.evaluate(pickModeInPage, { mode: 'number' })
    await page.evaluate(() => pu.set_orientation('D'))
    const steps = (await downloadRecording(page)).recording.steps
    assert.deepEqual(steps.filter((s) => s.kind === 'mode').map(({ mode, submode, orientation }) => [mode, submode, orientation]), [
      ['symbol', 'circle_L', undefined],
      ['symbol', 'star', undefined],
      ['combi', 'battleship', undefined],
      ['combi', 'akari', undefined],
      ['number', '1', 'R'],
      ['number', '1', 'D']
    ])
  })

  // `main.js` clears and fills the selection itself on these keys, with no engine call.
  it('writes Escape and Ctrl+A as selection steps', async (t) => {
    const { context, page } = await openRecordingPage(browser(), query)
    t.after(() => context.close())
    await page.evaluate(pickModeInPage, { mode: 'number' })
    await clickCell(page, NUMBER_CELL)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Escape')
    const steps = (await downloadRecording(page)).recording.steps
    assert.deepEqual(steps.filter((s) => s.kind === 'select'), [
      { kind: 'select', cells: 'none' },
      { kind: 'select', cells: 'all' },
      { kind: 'select', cells: 'none' }
    ])
  })

  // A page script stands in for a key `main.js` might one day give a selection to with no engine call.
  it('refuses a key that leaves a selection neither empty nor whole', async (t) => {
    const { context, page } = await openRecordingPage(browser(), query)
    t.after(() => context.close())
    await page.evaluate(() => document.addEventListener('keydown', (e) => { if (e.key === 'F2') pu.selection = [pu.centerlist[0]] }))
    await page.evaluate(pickModeInPage, { mode: 'number' })
    await page.keyboard.press('F2')
    const steps = (await downloadRecording(page)).recording.steps
    assert.deepEqual(steps.filter((s) => s.kind === 'unsupported'), [{ kind: 'unsupported', what: 'a selection change by key' }])
  })

  // `handle_rect_mousedown` starts a rectangle selection on Alt only in Sudoku, Number, Surface and Multicolor.
  it('refuses an Alt-click where it starts a rectangle selection and records it as a click elsewhere', async (t) => {
    const { context, page } = await openRecordingPage(browser(), query)
    t.after(() => context.close())
    await page.evaluate(pickModeInPage, { mode: 'surface' })
    await page.keyboard.down('Alt')
    await clickCell(page, LEFT_CELL)
    await page.keyboard.up('Alt')
    await page.evaluate(pickModeInPage, { mode: 'line' })
    await page.keyboard.down('Alt')
    await clickCell(page, RIGHT_CELL)
    await page.keyboard.up('Alt')
    const steps = (await downloadRecording(page)).recording.steps
    const downs = steps.filter((s) => s.kind === 'unsupported' || (s.kind === 'pointer' && s.action === 'down'))
    assert.deepEqual(downs.map((s) => s.kind === 'unsupported' ? s.kind : `${s.kind} ${s.action}`),
      ['unsupported', 'pointer down'])
  })

  it('records nothing while Penpa+ plays back its own replay', async (t) => {
    const { context, page } = await openRecordingPage(browser(), query)
    t.after(() => context.close())
    await page.evaluate(() => { pu.replay = true })
    await clickCell(page, LEFT_CELL)
    await page.evaluate(() => { pu.replay = false })
    // Moving off the board to the download button is an `out`, made after the replay ended.
    const steps = (await downloadRecording(page)).recording.steps
    assert.deepEqual(steps.filter((s) => s.action !== 'out'), [])
  })

  it('writes a setter\'s layer switch as a mode change, and the Problem layer and the grid\'s cells into the final board', async (t) => {
    const { context, page } = await openPenpa(browser(), '?record=1' + await linkFromNewBoard(browser(), editLinkInPage))
    t.after(() => context.close())
    const cells = await page.evaluate(() => pu.centerlist.slice())
    await page.evaluate(pickModeInPage, { mode: 'number' })
    await clickCell(page, LEFT_CELL)
    await page.keyboard.press('5')
    await page.evaluate(() => pu.mode_qa('pu_a'))
    await page.evaluate(pickModeInPage, { mode: 'surface' })
    await clickCell(page, RIGHT_CELL)
    await page.evaluate(() => pu.mode_qa('pu_q'))
    await page.evaluate(pickModeInPage, { mode: 'board' })
    await clickCell(page, NUMBER_CELL)
    const { recording } = await downloadRecording(page)

    const modes = recording.steps.filter((s) => s.kind === 'mode').map(({ layer, mode }) => `${layer} ${mode}`)
    assert.deepEqual(modes.filter((m, i) => m !== modes[i - 1]), ['pu_q number', 'pu_a surface', 'pu_q number', 'pu_q board'])
    assert.deepEqual(recording.final.pu_q.number, { [cells[LEFT_CELL]]: ['5', 1, '1'] })
    assert.deepEqual(recording.final.centerlist, cells.filter((c) => c !== cells[NUMBER_CELL]))
  })

  it('does nothing without the flag', async (t) => {
    const { context, page } = await openPenpa(browser(), query)
    t.after(() => context.close())
    await clickCell(page, LEFT_CELL)
    await page.keyboard.press('Control+z')
    assert.equal(await page.locator('#recorder_download').count(), 0, 'no download button')
    const hooked = await page.evaluate(() => ['mouseevent', 'undo', 'mode_set'].filter((m) => Object.hasOwn(pu, m)))
    assert.deepEqual(hooked, [], 'no engine method is wrapped')
  })
})
