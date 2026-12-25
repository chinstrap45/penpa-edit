// A board over PatchRedraw's size repaints patches, and they look as a whole redraw does (#987). Canvas pixels and the
// draw's clip need a browser. CI has no Firefox: run the same file in it by hand, after a change to the patch drawing, with
// `PENPA_BROWSER=firefox node --test live/patch-redraw.live.mjs`.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { firefox } from 'playwright'
import { openPenpa, useBrowser } from './page.mjs'

const SIDE = 24
const STEPS = 60
// The smoothing of a curve or line that crosses a patch's edge may differ (Chris, 2026-12-23): at most this many pixels, by
// this many steps of 255 in any channel. A missing or left-behind digit, line or shade is thousands of pixels or a black one.
const NOTICEABLE_STEPS = 8
const SMOOTH_PIXELS = 1000
const SMOOTH_STEPS = 110

// Runs in the page: a new SIDE x SIDE board, its digits, shades, symbols and lines made up, and every paint recorded.
function setUpInPage (side) {
  document.getElementById('nb_size1').value = side
  document.getElementById('nb_size2').value = side
  create_newboard()
  window.cell = (x, y) => pu.centerlist[y * side + x]
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const id = window.cell(x, y)
      if ((x + y) % 3 === 0) pu.pu_q.number[id] = [String(((x + y) % side) + 1), 1, '1'] // no digit twice in a row or column
      if ((x * y) % 7 === 0) pu.pu_q.surface[id] = 8
      if ((x + 2 * y) % 11 === 0) pu.pu_q.symbol[id] = [1, 'circle_L', 2]
    }
  }
  for (let x = 1; x < side - 2; x += 3) pu.pu_q.line[`${window.cell(x, x)},${window.cell(x + 1, x)}`] = 3
  window.paints = []
  const paint = PatchRedraw.paint
  PatchRedraw.paint = (...args) => {
    const how = paint(...args)
    window.paints.push(how)
    return how
  }
  pu.redraw()
}

// Runs in the page: how the canvas differs from a whole redraw of the same puzzle, which it is left holding.
function compareInPage (noticeable) {
  const read = () => pu.ctx.getImageData(0, 0, pu.canvas.width, pu.canvas.height).data
  const patched = read()
  PatchRedraw.forget(pu.canvas)
  pu.redraw()
  window.paints.pop()
  const whole = read()
  let pixels = 0
  let steps = 0
  for (let i = 0; i < whole.length; i += 4) {
    const d = Math.max(Math.abs(whole[i] - patched[i]), Math.abs(whole[i + 1] - patched[i + 1]), Math.abs(whole[i + 2] - patched[i + 2]))
    if (d > noticeable) pixels++
    if (d > steps) steps = d
  }
  return { pixels, steps }
}

// The paints `change` caused, and how what it left differs from a whole redraw.
async function changed (page, change, arg) {
  const before = await page.evaluate(() => { window.paints = []; return pu.canvas.toDataURL() })
  await page.evaluate(change, arg)
  const paints = await page.evaluate(() => window.paints)
  assert.notEqual(await page.evaluate(() => pu.canvas.toDataURL()), before, 'the change shows')
  return { paints, difference: await page.evaluate(compareInPage, NOTICEABLE_STEPS) }
}

function assertLooksWhole ({ pixels, steps }, what) {
  assert.ok(pixels <= SMOOTH_PIXELS && steps <= SMOOTH_STEPS, `${what}: ${pixels} pixels differ, by up to ${steps} steps`)
}

async function openBoard (browser) {
  const opened = await openPenpa(browser)
  await opened.page.evaluate(setUpInPage, SIDE)
  return opened
}

const chromiumBrowser = useBrowser()
let firefoxBrowser
if (process.env.PENPA_BROWSER === 'firefox') {
  before(async () => { firefoxBrowser = await firefox.launch() })
  after(async () => { await firefoxBrowser?.close() })
}
const browser = () => firefoxBrowser ?? chromiumBrowser()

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
  undo: () => { pu.undo() },
  redo: () => { pu.redo() }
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
})

// Runs in the page: a seeded run of random changes and undoes, one `step()` each, on the layer in use.
function randomStepsInPage ({ seed, side }) {
  let state = seed
  const random = (n) => {
    state = (Math.imul(state, 48271) >>> 0) % 2147483647
    return state % n
  }
  const pick = (list) => list[random(list.length)]
  const cell = () => window.cell(random(side), random(side))
  // A line's two ends: a neighbour as a rule, and now and then far off, as a free line's are.
  const ends = () => {
    const [x, y] = [random(side - 6), random(side - 6)]
    const [dx, dy] = random(8) === 0 ? [5, 3] : pick([[1, 0], [0, 1], [1, 1]])
    return `${window.cell(x, y)},${window.cell(x + dx, y + dy)}`
  }
  const corners = () => {
    const id = cell()
    const own = pu.point.flatMap((p, i) => p?.type === 4 && p.neighbor[0] === id ? [i] : [])
    return `${own[0]},${own[1]}`
  }
  const set = (layer, key, value) => () => { pu.set_value(layer, key, value) }
  const remove = (layer) => () => {
    const keys = Object.keys(pu[pu.mode.qa][layer])
    if (keys.length) pu.remove_value(layer, pick(keys))
  }
  const list = (layer, length) => () => {
    const [x, y] = [random(side - 4), random(side - 4)]
    pu.record(layer, -1)
    pu[pu.mode.qa][layer].push(Array.from({ length }, (_, i) => window.cell(x + i, y + (i >> 1))))
  }
  const changes = [
    () => set('number', cell(), [pick(['1', '8', '23']), pick([1, 2, 5]), pick(['1', '5', '6', '10'])])(),
    () => set('number', cell(), [`${1 + random(8)}_${random(8)}`, 1, '2'])(),
    () => set('number', cell(), [Array.from({ length: 9 }, () => random(2)), 2, '7'])(),
    () => set('surface', cell(), pick([1, 3, 4, 8, 10]))(),
    () => set('symbol', cell(), pick([[2, 'circle_L', 2], [1, 'square_LL', 1], [3, 'star', 2], [1, 'sudokumore', 2], [3, 'sudokumore', 1], [5, 'arrow_S', 2]]))(),
    () => set('numberS', pu.point.findIndex((p, i) => i > random(2000) && p?.type === 4), [String(random(9)), 1])(),
    () => set('line', ends(), pick([2, 3, 30, 40]))(),
    () => set('wall', `${pu.point[cell()].surround[0]},${pu.point[cell()].surround[1]}`, 3)(),
    () => set('cage', corners(), 10)(),
    remove('number'), remove('surface'), remove('symbol'), remove('line'),
    list('thermo', 3), list('arrows', 4),
    () => pu.undo(), () => pu.undo(), () => pu.redo(),
    () => { pu.selection = [cell()] },
    () => { pu.cursol = cell() }
  ]
  window.step = () => {
    pu.undoredo_counter++
    pick(changes)()
    pu.redraw()
  }
}

// `steps` random changes, each compared with a whole redraw; how many were repainted in patches.
async function randomRun (page, { seed, steps }) {
  await page.evaluate(randomStepsInPage, { seed, side: SIDE })
  let patched = 0
  for (let i = 0; i < steps; i++) {
    await page.evaluate(() => { window.paints = []; window.step() })
    if (await page.evaluate(() => window.paints.every((how) => how === 'patch'))) patched++
    assertLooksWhole(await page.evaluate(compareInPage, NOTICEABLE_STEPS), `seed ${seed}, step ${i}`)
  }
  return patched
}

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

// Each sets the board up in a way the whole draw must follow too, and the random changes then run on it.
const BOARDS = {
  'rotated and flipped': () => { pu.rotate_theta(90); pu.rotate_LR() },
  'background image behind': () => { window.setImage(false) },
  'background image in front': () => { window.setImage(true) },
  'custom colours': () => {
    UserSettings.custom_colors_on = 2
    for (let i = 0; i < 40; i++) {
      const id = window.cell(i % 20, (3 * i) % 20)
      pu.pu_q.surface[id] = 1
      pu.pu_q_col.surface[id] = 'rgba(200, 30, 120, 0.6)'
      pu.pu_q.thermo.push([id, id + 1])
      pu.pu_q_col.thermo[i] = 'rgba(30, 140, 60, 1)'
    }
  }
}

describe('a board set up another way', () => {
  for (const [name, setUp] of Object.entries(BOARDS)) {
    it(`looks as a whole redraw does: ${name}`, async () => {
      const { context, page } = await openBoard(browser())
      await page.evaluate(() => {
        window.setImage = (foreground) => {
          const image = document.createElement('canvas')
          image.width = image.height = 400
          const draw = image.getContext('2d')
          draw.fillStyle = 'rgba(40, 90, 200, 0.3)'
          for (let i = 0; i < 400; i += 40) draw.fillRect(i, i, 120, 30)
          pu.bg_image = pu.bg_image_canvas = image
          Object.assign(pu.bg_image_data, { x: 100, y: 100, width: 600, height: 600, foreground })
        }
      })
      await page.evaluate(setUp)
      await page.evaluate(() => { pu.redraw(); pu.mode_set('sudoku') })
      const patched = await randomRun(page, { seed: 7, steps: STEPS / 2 })
      assert.ok(patched > STEPS / 4, `${patched} of ${STEPS / 2} changes were repainted in patches`)
      await context.close()
    })
  }
})

// Runs in the page: every shape the draw knows, with each value it draws, that inks farther from its point than the
// patches are cut for, as [value, shape, cells reached].
function shapesPastReachInPage () {
  const names = [...new Set([...pu.draw_symbol_select_ccolor.toString().matchAll(/case "([\w+]+)":/g)].map((m) => m[1]))]
  const side = Math.ceil(pu.size * 9)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.arrow = pu.ctx.arrow
  context.text = pu.ctx.text
  const values = [...Array(13).keys(), Array(9).fill(1)]
  let drawn = 0
  const past = []
  for (const name of names) {
    for (const value of values) {
      context.clearRect(0, 0, side, side)
      try {
        pu.draw_symbol_select_ccolor(context, side / 2, side / 2, value, name, 'panel')
      } catch {
        continue // a value the shape has no drawing for
      }
      const { data } = context.getImageData(0, 0, side, side)
      let far = 0
      for (let i = 3; i < data.length; i += 4) {
        if (data[i]) far = Math.max(far, Math.abs((i >> 2) % side - side / 2), Math.abs(Math.floor((i >> 2) / side) - side / 2))
      }
      if (far) drawn++
      if (far > PatchRedraw.reachOf(name) * pu.size) past.push([value, name, far / pu.size])
    }
  }
  return { drawn, past }
}

describe('a shape that reaches past its cell', () => {
  let opened
  before(async () => { opened = await openBoard(browser()) })
  after(async () => { await opened?.context.close() })

  it('reaches no farther than its patch, for every shape and value', async () => {
    const { drawn, past } = await opened.page.evaluate(shapesPastReachInPage)
    assert.ok(drawn > 300, `${drawn} drawings`)
    assert.deepEqual(past, [])
  })

  it('looks as a whole redraw does, as a shape over several cells is put on the board and taken off', async () => {
    for (const shape of [[4, 'sudokuetc', 2], [3, 'sudokumore', 2], [4, 'sudokumore', 2], [4, 'darts', 2]]) {
      for (const [what, change] of [
        ['put', (shape) => { pu.pu_q.symbol[window.cell(8, 8)] = shape; pu.redraw() }],
        ['taken off', () => { delete pu.pu_q.symbol[window.cell(8, 8)]; pu.redraw() }]
      ]) {
        const { paints, difference } = await changed(opened.page, change, shape)
        assert.deepEqual(paints, ['patch'], `${shape} ${what}`)
        assertLooksWhole(difference, `${shape} ${what}`)
      }
    }
  })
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

  it('paints nothing with nothing changed, and still enables Undo and Redo', async () => {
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
    'the canvas is sized again': () => { pu.canvas_size_setting(); pu.redraw() },
    'the board is new': () => { create_newboard() }
  })) {
    it(`draws the whole board when ${name}`, async () => {
      const paints = await paintsOf(change)
      assert.ok(paints.length > 0 && paints.every((how) => how === 'whole'), `paints: ${paints}`)
    })
  }

  it('puts the whole layers back when a patch draw throws, and draws the board whole next', async () => {
    const [same, paints] = await opened.page.evaluate(() => {
      pu.redraw()
      const layers = () => [pu.pu_q, pu.pu_q_col, pu.pu_a, pu.pu_a_col, pu.frame]
      const before = layers()
      const { draw } = pu
      const consoleError = console.error
      pu.draw = () => { throw new Error('draw failed') }
      console.error = () => {}
      pu.set_value('surface', window.cell(3, 3), 1)
      pu.redraw()
      pu.draw = draw
      console.error = consoleError
      const same = layers().every((layer, i) => layer === before[i])
      window.paints = []
      pu.redraw()
      return [same, window.paints]
    })
    assert.ok(same, 'the layers are the ones from before the patch')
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
    assert.equal(await opened.page.evaluate(() => pu.centerlist.length), await opened.page.evaluate(() => PatchRedraw.MIN_CELLS))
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
        window.paints = []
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
