// Where each part of the saved picture goes. It needs no page. All lengths in CSS px.
const PICTURE_STYLE = Object.freeze({ cropPadding: 4, margin: 12, minTextWidth: 360, titlePx: 20, textPx: 14, lineHeight: 1.35 })
const PICTURE_FONT_FAMILY = 'sans-serif'

// eslint-disable-next-line no-unused-vars -- a global engine_bridge_picture.js calls too
const canvasFont = ({ size, bold }) => `${bold ? 'bold ' : ''}${size}px ${PICTURE_FONT_FAMILY}`

// The lines `text` takes where `fits` says a line does: its own line breaks kept, a word longer than a line broken.
function wrapText (text, fits) {
  return text.split('\n').flatMap((paragraph) => {
    const lines = []
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word
      if (fits(longer)) {
        line = longer
        continue
      }
      if (line) {
        lines.push(line)
      }
      line = ''
      for (const char of word) {
        if (line && !fits(line + char)) {
          lines.push(line)
          line = ''
        }
        line += char
      }
    }
    lines.push(line)
    return lines
  })
}

// Where each part of the picture goes: `board` is `region` (of the drawn board) placed, `lines` the text round it.
// `info` is the puzzle's `{ title, author, rules }` and `measure(text, font)` the width `text` takes in a canvas's `font`.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge_picture.js calls
function pictureLayout (region, { heading, rules, info, measure }) {
  const { margin, minTextWidth, titlePx, textPx, lineHeight } = PICTURE_STYLE
  const hasText = (heading && Boolean(info.title || info.author)) || (rules && Boolean(info.rules))
  const width = hasText ? Math.max(region.width, minTextWidth) : region.width
  const lines = []
  let height = 0
  const addText = (text, size, { bold = false, centred = false } = {}) => {
    const font = { size, bold, centred }
    for (const line of wrapText(text, (line) => measure(line, font) <= width - 2 * margin)) {
      height += size * lineHeight
      // The baseline, with the line's spare space split over and under the text.
      lines.push({ ...font, text: line, x: centred ? width / 2 : margin, y: height - size * (lineHeight - 1) })
    }
  }
  if (heading && (info.title || info.author)) {
    height += margin
    if (info.title) {
      addText(info.title, titlePx, { bold: true, centred: true })
    }
    if (info.author) {
      addText(`by ${info.author}`, textPx, { centred: true })
    }
    height += margin
  }
  const board = { x: (width - region.width) / 2, y: height }
  height += region.height
  if (rules && info.rules) {
    height += margin
    addText(info.rules.trim(), textPx)
    height += margin
  }
  return { width, height, board, lines }
}
