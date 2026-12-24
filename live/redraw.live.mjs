import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { afterChange, listedTools, newBoardSolveLink, openPenpa, openSolvePage, setTool, useBrowser, waitForTool } from './page.mjs'
import { pinChips } from './pin-card.mjs'
import { cellPixel, clickCell } from './replay.mjs'

const browser = useBrowser()

// `console.error` is swallowed here so `useBrowser` does not fail the test on what redraw logs.
function redrawInPage ({ tags, value, breakCheck }) {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  pu.user_tags = tags
  for (const x of [0, 1]) pu.pu_q.number[pu.conflicts.xy_to_index(x, 0)] = [value, 1, '1']
  pu.solution = '[]' // `check_solution` runs the conflict check only on a puzzle with a stored answer
  pu.conflicts.reset()
  if (breakCheck) pu.check_solution = () => { throw new Error('check failed') }

  let draws = 0
  const draw = pu.draw
  pu.draw = function () { draws++; return draw.apply(this, arguments) }
  const logged = []
  const consoleError = console.error
  console.error = (...args) => logged.push(args.map(String).join(' '))
  try {
    pu.redraw()
  } finally {
    console.error = consoleError
  }
  const { data } = pu.ctx.getImageData(0, 0, pu.canvas.width, pu.canvas.height)
  let inked = 0
  for (let i = 0; i < data.length; i += 4) if (data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255) inked++
  return { draws, logged, inked, conflicts: pu.conflict_cells.map((i) => pu.conflicts.index_to_xy(i)) }
}

describe('redraw', () => {
  let opened
  before(async () => { opened = await openPenpa(browser()) })
  after(async () => { await opened?.context.close() })
  const redraw = (args) => opened.page.evaluate(redrawInPage, args)

  it('keeps the board drawn when a digit is typed in an alphabet sudoku', async () => {
    const { draws, logged, inked, conflicts } = await redraw({ tags: ['alphabet', 'classic'], value: '1' })
    assert.deepEqual(logged, [])
    assert.deepEqual(conflicts, [[0, 0], [1, 0]])
    assert.notEqual(draws, 0, 'pu.draw ran')
    assert.ok(inked > 0, 'the board has non-white pixels')
  })

  it('draws the board once per redraw on a puzzle with a stored answer', async () => {
    const { draws, conflicts } = await redraw({ tags: ['classic'], value: '1' })
    assert.equal(draws, 1)
    assert.deepEqual(conflicts, [[0, 0], [1, 0]])
  })

  it('keeps the board drawn, and logs the error, when the answer check throws', async () => {
    const { draws, logged, inked } = await redraw({ tags: ['classic'], value: '1', breakCheck: true })
    assert.equal(logged.length, 1)
    assert.match(logged[0], /check failed/)
    assert.notEqual(draws, 0, 'pu.draw ran')
    assert.ok(inked > 0, 'the board has non-white pixels')
  })
})

// Runs in the page: counts every `redraw` from here on in `window.redraws`.
function countRedraws () {
  const redraw = pu.redraw
  window.redraws = 0
  pu.redraw = function () { window.redraws++; return redraw.apply(this, arguments) }
}

// Penpa+'s page: the bridge of `solve.html` marks its own releases as long past, so no key there follows a Shift at once.
describe('redraws for a key typed just after Shift is let go', () => {
  let opened
  before(async () => { opened = await openPenpa(browser()) })
  after(async () => { await opened?.context.close() })

  it('draws the digit alone, not the Corner sub-mode the key takes back', async () => {
    const { page } = opened
    await page.evaluate(() => { pu.mode_set('sudoku'); pu.selection = [pu.centerlist[0]] })
    await page.evaluate(() => { const now = Date.now(); Date.now = () => now })
    await page.evaluate(countRedraws)
    await page.keyboard.press('Shift')
    await page.keyboard.press('5')
    assert.equal(await page.evaluate(() => window.redraws), 1)
    assert.equal(await page.evaluate(() => pu.mode[pu.mode.qa].sudoku[0]), '2')
  })
})

describe('redraws per action on the solve page', () => {
  const NAMES = ['Line Normal', 'Sudoku Corner', 'Shape', 'Composite']
  const [A, B, C] = [14, 15, 16]
  let opened, page
  before(async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    page = opened.page
    await page.evaluate(countRedraws)
  })
  after(async () => { await opened?.context.close() })

  // The redraws `act` caused, once the page has drawn what followed it.
  const redrawsOf = async (act) => {
    await afterChange(page)
    await page.evaluate(() => { window.redraws = 0 })
    await act()
    await afterChange(page)
    return page.evaluate(() => window.redraws)
  }
  const to = async (index, offset = 0) => {
    const { x, y } = await cellPixel(page, index)
    await page.mouse.move(x + offset, y + offset)
  }
  const selection = () => page.evaluate(() => [...pu.selection].sort((a, b) => a - b))
  const cells = (...indexes) => page.evaluate((list) => list.map((i) => pu.centerlist[i]).sort((a, b) => a - b), indexes)

  it('draws once on every switch through engine.setTool', async () => {
    const counts = []
    for (const { mode, submode } of await listedTools(page)) {
      await setTool(page, mode === 'surface' ? { mode: 'wall' } : { mode: 'surface' })
      const from = await redrawsOf(() => setTool(page, { mode, submode }))
      const again = await redrawsOf(() => setTool(page, { mode, submode }))
      counts.push({ tool: `${mode}/${submode}`, from, again, expected: submode === null ? 0 : 1 })
    }
    assert.ok(counts.length > 20, 'the link lists the tools')
    assert.deepEqual(counts.filter(({ from, again, expected }) => from !== 1 || again !== expected), [])
  })

  // Penpa+'s own switch, under `engine.setTool`.
  it('draws once on every pu.mode_set', async () => {
    const counts = []
    for (const mode of new Set((await listedTools(page)).map((t) => t.mode))) {
      await setTool(page, mode === 'surface' ? { mode: 'wall' } : { mode: 'surface' })
      counts.push([mode, await redrawsOf(() => page.evaluate((m) => pu.mode_set(m), mode))])
    }
    assert.deepEqual(counts.filter(([, count]) => count !== 1), [])
  })

  it('draws once on a switch by a click and by a pin\'s key', async () => {
    const pinned = await openSolvePage(browser(), await newBoardSolveLink(browser(), NAMES))
    const first = page
    page = pinned.page
    try {
      await page.evaluate(countRedraws)
      await setTool(page, { mode: 'surface' })
      const byKey = []
      for (const key of ['z', 'x', 'c', 'v']) byKey.push(await redrawsOf(() => page.keyboard.press(key)))
      assert.deepEqual(byKey, [1, 1, 1, 1])
      const chips = pinChips(page)
      const byClick = []
      for (const chip of await chips.all()) byClick.push(await redrawsOf(() => chip.click()))
      assert.deepEqual(byClick, [1, 1, 1, 1])
    } finally {
      page = first
      await pinned.context.close()
    }
  })

  for (const mode of ['sudoku', 'number', 'multicolor']) {
    it(`redraws a ${mode} drag only when the selection changes`, async () => {
      await setTool(page, { mode })
      await to(A)
      assert.equal(await redrawsOf(async () => { await to(B); await to(C, 3) }), 0, 'no button held')
      await to(A)
      await page.mouse.down()
      assert.equal(await redrawsOf(() => to(A, 3)), 0, 'inside the first cell')
      assert.equal(await redrawsOf(() => to(B)), 1, 'into the next cell')
      assert.equal(await redrawsOf(() => to(B, 3)), 0, 'inside it')
      assert.equal(await redrawsOf(() => to(C)), 1, 'into the last cell')
      await page.mouse.up()
      assert.deepEqual(await selection(), await cells(A, B, C))
    })

    it(`redraws a ${mode} Ctrl drag only when it takes a cell off`, async () => {
      await setTool(page, { mode })
      await to(A)
      await page.mouse.down()
      await to(B)
      await page.mouse.up()
      await page.keyboard.down('Control')
      await to(A)
      await page.mouse.down()
      assert.equal(await redrawsOf(() => to(A, 3)), 0, 'inside the first cell')
      assert.equal(await redrawsOf(() => to(B)), 1, 'taking the next cell off')
      assert.equal(await redrawsOf(() => to(B, 3)), 0, 'inside it')
      await page.mouse.up()
      await page.keyboard.up('Control')
      assert.deepEqual(await selection(), [])
    })

    it(`redraws a ${mode} Alt drag only when the rectangle's selection changes`, async () => {
      await setTool(page, { mode })
      await page.keyboard.down('Alt')
      await to(A)
      await page.mouse.down()
      assert.equal(await redrawsOf(() => to(A, 3)), 0, 'inside the first cell')
      assert.equal(await redrawsOf(() => to(C)), 1, 'growing')
      assert.equal(await redrawsOf(() => to(C, 3)), 0, 'inside the last cell')
      assert.equal(await redrawsOf(() => to(B)), 1, 'shrinking')
      assert.deepEqual(await selection(), await cells(A, B))
      assert.equal(await redrawsOf(() => to(A - 1)), 1, 'another rectangle of the same size')
      assert.deepEqual(await selection(), await cells(A - 1, A))
      await page.mouse.up()
      await page.keyboard.up('Alt')
    })
  }

  it('redraws a Move drag only when the item moves', async () => {
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await clickCell(page, A)
    await page.keyboard.press('5')
    await setTool(page, { mode: 'move', submode: '1' })
    await to(B)
    assert.equal(await redrawsOf(async () => { await to(C); await to(A, 3) }), 0, 'no button held')
    await to(A)
    await page.mouse.down()
    assert.equal(await redrawsOf(() => to(A, 3)), 0, 'inside the item\'s cell')
    assert.equal(await redrawsOf(() => to(B)), 1, 'into the next cell')
    assert.equal(await redrawsOf(() => to(B, 3)), 0, 'inside it')
    assert.equal(await redrawsOf(() => to(C)), 1, 'into the last cell')
    assert.equal(await redrawsOf(() => page.mouse.up()), 1, 'the release records the move')
    assert.equal(await page.evaluate(() => document.getElementById('tb_undo').disabled), false)
    await to(A)
    await page.mouse.down()
    await to(C)
    await page.mouse.up()
    await to(C)
    await page.mouse.down()
    await to(B)
    assert.equal(await redrawsOf(() => page.evaluate(() => { pu.mouse_mode = 'out'; pu.mouseevent(0, 0, 0) })), 1, 'the pointer leaving records it too')
    await page.mouse.up()
    await to(B)
    await page.mouse.down()
    await to(C)
    await page.mouse.up()
    const at = await page.evaluate(() => Object.keys(pu.pu_a.number).map(Number))
    assert.deepEqual(at, await cells(C))
  })

  it('redraws once for a Ctrl+Z, and not for the held key itself, with the Sudoku tool', async () => {
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await clickCell(page, B)
    await page.keyboard.press('7')
    for (const key of ['Control', 'Shift', 'Meta']) {
      assert.equal(await redrawsOf(() => page.keyboard.down(key)), 0, `${key} down`)
      await waitForTool(page, { mode: 'sudoku', submode: key === 'Shift' ? '2' : '3' })
      assert.equal(await redrawsOf(() => page.keyboard.up(key)), 0, `${key} up`)
      await waitForTool(page, { mode: 'sudoku', submode: '1' })
    }
    assert.equal(await redrawsOf(() => page.keyboard.press('Control+z')), 1)
    assert.equal(await redrawsOf(() => page.keyboard.press('Shift+Digit3')), 1, 'Shift+digit')
    assert.equal(await redrawsOf(() => page.keyboard.press('Control+Digit4')), 1, 'Ctrl+digit')
  })

  it('redraws on a held sub-mode that moves the cursor', async () => {
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, B)
    await page.evaluate(() => { pu.cursolS = 4 * (pu.cursol + 2 * pu.nx0 * pu.ny0) })
    assert.equal(await redrawsOf(() => page.evaluate(() => pu.submode_hold('number', '3'))), 1)
  })

  it('redraws on a held key when it drops a selection the board cannot draw', async () => {
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await page.evaluate(() => { pu.selection = [pu.centerlist[0], 999999] })
    assert.equal(await redrawsOf(() => page.keyboard.down('Control')), 1)
    await page.keyboard.up('Control')
  })
})
