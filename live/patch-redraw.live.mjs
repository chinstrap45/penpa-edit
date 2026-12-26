// A board over PatchRedraw's size repaints patches, and they look as a whole redraw does (#987). Canvas pixels and the
// draw's clip need a browser. The sweeps over board set-ups and shapes are the nightly tier's (`patch-redraw-sweep.live.mjs`).
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { assertLooksWhole, changed, openBoard, randomRun, STEPS, useBoardBrowser } from './patch-redraw.mjs'

const browser = useBoardBrowser()

// Each a change of one thing, by Penpa+'s own calls, `solve` on the solver's layer.
const CHANGES = {
  digit: () => { pu.set_value('number', window.cell(5, 5), ['7', 2, '1']); pu.redraw() },
  shading: () => { pu.set_value('surface', window.cell(9, 4), 1); pu.redraw() },
  symbol: () => { pu.set_value('symbol', window.cell(12, 7), [2, 'square_LL', 2]); pu.redraw() },
  line: () => { pu.set_value('line', `${window.cell(3, 9)},${window.cell(4, 9)}`, 3); pu.redraw() },
  cage: () => {
    const corners = pu.point[window.cell(15, 15)].surround.length && pu.point.map((p, id) => [p, id])
      .filter(([p]) => p?.type === 4 && p.neighbor[0] === window.cell(15, 15)).map(([, id]) => id)
    pu.set_value('cage', `${corners[0]},${corners[1]}`, 10)
    pu.redraw()
  },
  thermo: () => {
    pu.record('thermo', -1)
    pu[pu.mode.qa].thermo.push([window.cell(2, 18), window.cell(3, 18), window.cell(4, 17)])
    pu.redraw()
  },
  'selection move': () => { pu.selection = [window.cell(8, 8)]; pu.redraw() },
  'conflict mark': () => {
    pu.user_tags = ['latin']
    pu.solution = '[]'
    pu.set_value('number', window.cell(7, 2), ['5', 1, '1'])
    pu.set_value('number', window.cell(20, 2), ['5', 1, '1'])
    pu.redraw()
  },
  delete: () => { pu.remove_value('number', window.cell(5, 5)); pu.redraw() },
  'edge line': () => { pu.set_value('lineE', pu.point[window.cell(4, 12)].surround.slice(0, 2).join(), 3); pu.redraw() },
  'grid line removed': () => { pu.set_value('deletelineE', pu.point[window.cell(10, 12)].surround.slice(0, 2).join(), 1); pu.redraw() },
  'thermo with no bulb': () => { pu.pu_q.nobulbthermo.push([window.cell(8, 18), window.cell(9, 18)]); pu.redraw() },
  'sudoku arrow': () => { pu.pu_q.arrows.push([window.cell(14, 18), window.cell(15, 18), window.cell(16, 19)]); pu.redraw() },
  arrow: () => { pu.pu_q.direction.push([window.cell(19, 18), window.cell(20, 18)]); pu.redraw() },
  'square frame': () => { pu.pu_q.squareframe.push([window.cell(2, 21), window.cell(3, 21)]); pu.redraw() },
  polygon: () => { pu.pu_q.polygon.push([window.cell(7, 21), window.cell(9, 21), window.cell(8, 22)]); pu.redraw() },
  undo: () => { pu.undo() },
  redo: () => { pu.redo() }
}

// Changes that need the board set up first, which itself draws the whole board.
const PREPARED = {
  // The setter's digit is far from the solver's small mark, which only the answer check's colouring changes.
  'pencil mark conflict': {
    prepare: () => {
      UserSettings.check_pencil_marks = true
      pu.user_tags = ['latin']
      pu.solution = '[]'
      pu.pu_a.numberS[Object.values(pu.corner_table[window.cell(1, 7)])[0]] = ['5', 2]
      pu.redraw()
    },
    change: () => { pu.pu_q.number[window.cell(19, 7)] = ['5', 1, '1']; pu.redraw() }
  },
  'free line preview': {
    prepare: () => { pu.mode_set('line'); pu.submode_check('line', '3'); pu.redraw() },
    change: () => { pu.freelinecircle_g = [window.cell(6, 16), window.cell(9, 16)]; pu.redraw() }
  }
}

describe('a change on a board over the size limit', () => {
  let opened
  before(async () => {
    opened = await openBoard(browser())
    await opened.page.evaluate(() => { pu.mode_set('sudoku'); pu.redraw() })
  })
  after(async () => { await opened?.context.close() })

  for (const [name, change] of Object.entries(CHANGES)) {
    it(`repaints patches only: ${name}`, async () => {
      const { paints, difference } = await changed(opened.page, change)
      assert.ok(paints.length > 0, 'the change redrew')
      assert.deepEqual(paints.filter((how) => how === 'whole'), [], `paints: ${paints}`)
      assert.ok(paints.includes('patch'), `paints: ${paints}`)
      assertLooksWhole(difference, name)
    })
  }

  for (const [name, { prepare, change }] of Object.entries(PREPARED)) {
    it(`repaints patches only: ${name}`, async () => {
      await opened.page.evaluate(prepare)
      const { paints, difference } = await changed(opened.page, change)
      assert.deepEqual(paints, ['patch'])
      assertLooksWhole(difference, name)
    })
  }
})

describe('random changes and undoes on a board over the size limit', () => {
  let opened
  before(async () => { opened = await openBoard(browser()) })
  after(async () => { await opened?.context.close() })

  for (const [layer, seed] of [['pu_q', 987], ['pu_a', 52]]) {
    it(`look as a whole redraw does, on ${layer}`, async () => {
      await opened.page.evaluate((qa) => { pu.mode_qa(qa); pu.mode_set('sudoku') }, layer)
      const patched = await randomRun(opened.page, { seed, steps: STEPS })
      assert.ok(patched > STEPS / 2, `${patched} of ${STEPS} changes were repainted in patches`)
    })
  }
})

describe('when the board is drawn', () => {
  let opened
  before(async () => { opened = await openBoard(browser()) })
  after(async () => { await opened?.context.close() })
  const paintsOf = async (change) => {
    await opened.page.evaluate(() => { window.paints = [] })
    await opened.page.evaluate(change)
    return opened.page.evaluate(() => window.paints)
  }

  it('paints nothing with nothing changed, and still sets the Undo and Redo buttons', async () => {
    const enabled = () => opened.page.evaluate(() => [document.getElementById('tb_undo').disabled, document.getElementById('tb_redo').disabled])
    await opened.page.evaluate(() => { pu.set_value('surface', window.cell(1, 1), 1); pu.redraw() })
    await opened.page.evaluate(() => { for (const id of ['tb_undo', 'tb_redo']) document.getElementById(id).disabled = true })
    const before = await opened.page.evaluate(() => pu.canvas.toDataURL())
    assert.deepEqual(await paintsOf(() => pu.redraw()), ['none'])
    assert.equal(await opened.page.evaluate(() => pu.canvas.toDataURL()), before)
    assert.deepEqual(await enabled(), [false, true])
  })

  for (const [name, change] of Object.entries({
    'the tool changes': () => { pu.mode_set('line') },
    'a long text changes': () => { pu.set_value('number', window.cell(2, 2), ['a long note that runs on', 1, '8']); pu.redraw() },
    'changes are scattered': () => { for (let i = 1; i < 20; i += 2) pu.set_value('surface', window.cell(i, (7 * i) % 23), 1); pu.redraw() },
    // Setting it redraws.
    'a setting changes': () => { UserSettings.draw_edges = !UserSettings.draw_edges },
    'a custom colour changes': () => { pu.custom_colors.st_surface1 = 'rgba(200, 30, 120, 0.6)'; pu.redraw() },
    'a background image arrives, then another of its size': () => {
      for (let i = 0; i < 2; i++) {
        const image = document.createElement('canvas')
        image.width = image.height = 40
        pu.bg_image = pu.bg_image_canvas = image
        pu.redraw()
      }
    },
    'the canvas is sized again': () => { pu.canvas_size_setting(); pu.redraw() },
    'the board is new': () => { create_newboard() }
  })) {
    it(`draws the whole board when ${name}`, async () => {
      const paints = await paintsOf(change)
      assert.ok(paints.length > 0 && paints.every((how) => how === 'whole'), `paints: ${paints}`)
    })
  }

  it('puts the whole layers back when a patch draw throws, and draws the board whole next', async () => {
    const [swapped, paints] = await opened.page.evaluate(() => {
      pu.redraw()
      const names = ['pu_q', 'pu_q_col', 'pu_a', 'pu_a_col', 'frame']
      const layers = () => names.map((name) => pu[name])
      const before = layers()
      const { draw } = pu
      const consoleError = console.error
      pu.draw = () => { throw new Error('draw failed') }
      console.error = () => {}
      pu.set_value('surface', window.cell(3, 3), 1)
      pu.redraw()
      pu.draw = draw
      console.error = consoleError
      const swapped = names.filter((_, i) => layers()[i] !== before[i])
      window.paints = []
      pu.redraw()
      return [swapped, window.paints]
    })
    assert.deepEqual(swapped, [], 'the layers are the ones from before the patch')
    assert.deepEqual(paints, ['whole'])
  })

  it('draws a board at the size limit whole', async () => {
    const paints = await paintsOf(() => {
      document.getElementById('nb_size1').value = 20
      document.getElementById('nb_size2').value = 20
      create_newboard()
      window.paints = []
      pu.set_value('surface', pu.centerlist[0], 1)
      pu.redraw()
    })
    assert.equal(await opened.page.evaluate(() => pu.centerlist.length), await opened.page.evaluate(() => PatchRedraw.MAX_WHOLE_CELLS))
    assert.deepEqual(paints, ['whole'])
  })
})

describe('what is made from the board', () => {
  let opened
  before(async () => { opened = await openBoard(browser()) })
  after(async () => { await opened?.context.close() })

  for (const [name, type] of [['saved image', 'nb_type1'], ['saved SVG', 'nb_type3']]) {
    it(`draws the whole board for the ${name}`, async () => {
      const [made, fresh] = await opened.page.evaluate((type) => {
        document.getElementById(type).checked = true
        // Surface mode, the mode a saved image is drawn in, so the save itself changes nothing the patches would be cut for.
        pu.mode_set('surface')
        pu.redraw()
        pu.set_value('line', `${window.cell(2, 20)},${window.cell(3, 21)}`, 3)
        pu.redraw()
        const made = pu.resizecanvas()
        PatchRedraw.forget(pu.canvas)
        return [made, pu.resizecanvas()]
      }, type)
      // An SVG names its clip paths afresh each time.
      const steady = (saved) => saved.replace(/\b(id="|#)[A-Za-z]{8,}/g, '$1')
      assert.equal(steady(made), steady(fresh))
    })
  }

  it('draws every frame of a replay GIF whole, and patches again after it', async () => {
    const { page } = opened
    await page.evaluate(() => {
      pu.mode_qa('pu_a')
      pu.mode_set('surface')
      for (let i = 0; i < 3; i++) {
        pu.undoredo_counter++
        pu.set_value('surface', window.cell(i, 0), 1)
      }
      pu.redraw()
      // The GIF's encoder runs in a worker a `file://` page cannot start; the frames are drawn either way.
      window.GIF = class {
        addFrame () {}
        on () {}
        render () { window.rendered = true }
      }
      // The replay controls the handler reads, which only a replay link's page has.
      const add = (tag, id, props) => document.body.appendChild(Object.assign(document.createElement(tag), { id, ...props }))
      add('button', 'replay_download_btn', { textContent: 'GIF' })
      add('input', 'replay_speed', { value: '1' })
      add('div', 'replay_message')
      window.paints = []
    })
    await page.locator('#replay_download_btn').dispatchEvent('mousedown')
    await page.waitForFunction(() => window.rendered && !pu.whole_draws_only)
    const paints = await page.evaluate(() => window.paints)
    assert.ok(paints.length >= 6, `paints: ${paints}`)
    assert.deepEqual(paints.filter((how) => how !== 'whole'), [])
    // The GIF's whole draws keep nothing to compare with, so one more comes first.
    await page.evaluate(() => pu.redraw())
    const after = await page.evaluate(() => { window.paints = []; pu.set_value('surface', window.cell(9, 9), 1); pu.redraw(); return window.paints })
    assert.deepEqual(after, ['patch'])
  })
})
