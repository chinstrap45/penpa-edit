// Where the saved picture's text and board go (docs/js/picture_layout.js), on odd input. The live test checks the drawn result.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../docs/js/picture_layout.js', import.meta.url), 'utf8')
const { pictureLayout, canvasFont, PICTURE_STYLE } = vm.runInThisContext(`${source}; ({ pictureLayout, canvasFont, PICTURE_STYLE })`)
const { margin, minTextWidth, titlePx, textPx, lineHeight } = PICTURE_STYLE

// Every character is half its font's size wide.
const measure = (text, font) => text.length * font.size / 2
const SMALL = { width: 100, height: 100 }
const lay = (info, { heading = true, rules = true, region = SMALL } = {}) =>
  pictureLayout(region, { heading, rules, info: { title: '', author: '', rules: '', ...info }, measure })
const texts = (layout) => layout.lines.map((line) => line.text)

describe('the picture layout', () => {
  const bare = { width: 100, height: 100, board: { x: 0, y: 0 }, lines: [] }

  it('is the board alone with no text to add, however narrow', () => {
    assert.deepEqual(lay({}), bare)
    assert.deepEqual(lay({ title: 'T', author: 'A', rules: 'R' }, { heading: false, rules: false }), bare)
  })

  it('widens a narrow board for text and centres it', () => {
    const layout = lay({ rules: 'R' })
    assert.equal(layout.width, minTextWidth)
    assert.deepEqual(layout.board, { x: (minTextWidth - SMALL.width) / 2, y: 0 })
    assert.equal(layout.height, SMALL.height + 2 * margin + textPx * lineHeight)
  })

  it('keeps a wide board\'s width', () => {
    assert.equal(lay({ title: 'T' }, { region: { width: 900, height: 10 } }).width, 900)
  })

  it('puts an author with no title over the board, centred', () => {
    const layout = lay({ author: 'A' })
    assert.deepEqual(texts(layout), ['by A'])
    assert.equal(layout.lines[0].x, layout.width / 2)
    assert.equal(layout.board.y, 2 * margin + textPx * lineHeight)
  })

  it('puts the title, then the author, over the board and the rules under it', () => {
    const layout = lay({ title: 'T', author: 'A', rules: '  R  ' })
    assert.deepEqual(texts(layout), ['T', 'by A', 'R'])
    assert.deepEqual(layout.lines.map(({ size, bold, centred }) => [size, bold, centred]),
      [[titlePx, true, true], [textPx, false, true], [textPx, false, false]])
    assert.equal(layout.lines[0].y < layout.lines[1].y, true)
    assert.equal(layout.lines[1].y < layout.board.y, true)
    assert.equal(layout.lines[2].y > layout.board.y + SMALL.height, true)
  })

  it('keeps the line breaks of the rules, a blank line among them', () => {
    assert.deepEqual(texts(lay({ rules: 'one\n\ntwo' })), ['one', '', 'two'])
  })

  it('wraps at the word and breaks a word longer than a line', () => {
    // The text's room holds this many characters.
    const fit = Math.floor((minTextWidth - 2 * margin) / (textPx / 2))
    const long = 'x'.repeat(fit + 3)
    assert.deepEqual(texts(lay({ rules: `a ${long} b` })), ['a', 'x'.repeat(fit), 'xxx b'])
  })

  it('writes a font as a canvas reads it', () => {
    assert.equal(canvasFont({ size: 20, bold: true }), 'bold 20px sans-serif')
    assert.equal(canvasFont({ size: 14, bold: false }), '14px sans-serif')
  })
})
