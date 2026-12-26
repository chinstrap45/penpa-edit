// The patch redraw over every board set-up and every shape (#987); the nightly tier's.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { assertLooksWhole, changed, openBoard, randomRun, STEPS } from './patch-redraw.mjs'
import { useBrowser } from './page.mjs'

const browser = useBrowser()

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
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.arrow = pu.ctx.arrow
  context.text = pu.ctx.text
  const values = [...Array(13).keys(), Array(9).fill(1)]
  let drawn = 0
  const past = []
  for (const name of names) {
    for (const value of values) {
      // Room for ink well past the reach; setting the size also clears the canvas and resets the context.
      const reach = PatchRedraw.reachOf([value, name])
      const side = Math.ceil(pu.size * (2 * reach + 3))
      canvas.width = canvas.height = side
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
      if (far > reach * pu.size) past.push([value, name, far / pu.size])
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
    for (const shape of [[4, 'sudokuetc', 2], [3, 'sudokumore', 2], [4, 'sudokumore', 2], [5, 'darts', 2]]) {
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
