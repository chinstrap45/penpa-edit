import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

const SELECTION = 'oklch(0.55 0.13 255)'
const HAIRLINE = 'oklch(1 0 0)'

// Runs `setUp` on a new board, then `draw`, and returns every stroke and fill it made with the paint it used.
const paints = (setUp, draw) => inEngine(loadEngine(), ([setUp, draw]) => {
  eval(setUp) // eslint-disable-line no-eval -- the engine context has no other way to take a function
  const seen = []
  for (const kind of ['stroke', 'fill']) {
    pu.ctx[kind] = function () {
      seen.push({ kind, style: this[`${kind}Style`], lineWidth: this.lineWidth })
    }
  }
  eval(draw) // eslint-disable-line no-eval
  return seen
}, [setUp, draw])

const assertOutlinedStrokes = (seen) => {
  const strokes = seen.filter((paint) => paint.kind === 'stroke')
  assert.equal(strokes.length, 2)
  const [hairline, outline] = strokes
  assert.deepEqual([hairline.style, outline.style], [HAIRLINE, SELECTION])
  assert.equal(hairline.lineWidth, outline.lineWidth * 1.37)
}

describe('the selection and cursor outlines', () => {
  it('strokes a selected cell twice, over a grey fill', () => {
    const seen = paints('pu.mode_set("sudoku"); pu.selection = [pu.centerlist[0]]', 'pu.draw_selection()')
    assertOutlinedStrokes(seen)
    assert.deepEqual(seen.filter((p) => p.kind === 'fill').map((p) => p.style),
      ['rgba(110, 110, 110, 0.05)'])
  })

  it('strokes the cursor the same way', () => {
    assertOutlinedStrokes(paints('pu.mode_set("number"); pu.submode_check("number", "1"); pu.mode.pu_q.number[0] = "2"; pu.cursol = pu.centerlist[0]', 'pu.draw_cursol()'))
  })
})

describe('the cell size a link states', () => {
  const header = (size, linkSize) => inEngine(loadEngine(), ([size, linkSize]) => {
    pu.size = size
    pu.link_size = linkSize
    pu.canvasx = size * 12
    pu.canvasy = size * 7
    const fields = pu.__export_text_shared(false).split('\n')[0].split(',')
    return { size: fields[3], canvas: fields.slice(7, 9), after: [pu.size, pu.canvasx] }
  }, [size, linkSize])

  it('is the one the puzzle came with, not the fitted one', () => {
    assert.deepEqual(header(175, 38), { size: '38', canvas: ['456', '266'], after: [175, 2100] })
  })

  it('is at most the largest Penpa+ takes', () => {
    assert.deepEqual(header(180, 180), { size: '90', canvas: ['1080', '630'], after: [180, 2160] })
  })
})

describe('Draw on Edges in a saved solve', () => {
  const written = (linkValue) => inEngine(loadEngine(), (linkValue) => {
    pu.draw_edges = true
    if (linkValue !== null) pu.link_draw_edges = linkValue
    const inflate = (link) => {
      let text = decrypt_data(link.split('&p=')[1].split('&')[0])
      for (const [full, short] of [...COMPRESS_SUB].reverse()) text = text.split(short).join(full)
      return text.split('\n')[0].split(',')
    }
    pu.mmode = 'solve'
    return inflate(pu.maketext_duplicate()).filter((field) => field === 'ON' || field === 'OFF')
  }, linkValue)

  it('keeps the link\'s own value over a flip', () => {
    assert.deepEqual(written(false), ['OFF'])
  })

  it('writes the board\'s value where no link set one', () => {
    assert.deepEqual(written(null), ['ON'])
  })
})

describe('the outer frame and grid', () => {
  for (const method of ['draw_frame', 'draw_frameBold']) {
    it(`${method} says it is drawing the frame while it strokes`, () => {
      const seen = inEngine(loadEngine(), (method) => {
        const flags = []
        pu.frame = { '0,1': 2 }
        pu.ctx.stroke = () => flags.push(pu.drawing_frame)
        pu[method]()
        return [flags, pu.drawing_frame]
      }, method)
      assert.deepEqual(seen, [[true], false])
    })
  }
})

describe('the point the last press landed on', () => {
  it('moves with the puzzle when a resize translates its points', () => {
    const moved = inEngine(loadEngine(), () => {
      pu.last_press = 5
      pu.translate_puzzle_elements((id) => id + 10)
      return pu.last_press
    })
    assert.equal(moved, 15)
  })

  it('stays null with no press', () => {
    const moved = inEngine(loadEngine(), () => {
      pu.translate_puzzle_elements((id) => id + 10)
      return pu.last_press
    })
    assert.equal(moved, null)
  })
})

// The functions handed to the engine context reach its globals.
/* eslint-disable no-undef, camelcase */
describe('a link that fails to load', () => {
  const failed = (solveUi) => inEngine(loadEngine(), (solveUi) => {
    const seen = []
    if (solveUi) window.solvePage = {}
    const popup = { style: {} }
    window.Swal = { getPopup: () => popup, close: () => seen.push(`closed with animation ${popup.style.animation}`) }
    errorMsg = () => seen.push('popup')
    boot_parameters = () => {}
    create = () => seen.push('blank board')
    document.body = { classList: { add: (name) => seen.push(name) } }
    console.warn = () => {}
    bootFailed(new Error('bad'))
    return seen
  }, solveUi)

  it('leaves the solve UI no popup, ahead of its paste page', () => {
    assert.deepEqual(failed(true), ['popup', 'blank board', 'closed with animation none', 'engine-no-puzzle'])
  })

  it('keeps the popup on a page with no solve UI', () => {
    assert.deepEqual(failed(false), ['popup', 'blank board'])
  })
})

describe('the cell size a link states on a page that draws at its own size', () => {
  it('is the drawn one', () => {
    const size = inEngine(loadEngine(), () => {
      pu.writes_drawn_size = true
      pu.size = 60
      return pu.__export_text_shared(false).split('\n')[0].split(',')[3]
    })
    assert.equal(size, '60')
  })
})
