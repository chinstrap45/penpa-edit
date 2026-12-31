// The pictures of a tool's styles and orientations, of the marks no version pictures, and of the mouse that marks a click's colour. Draws in no card and needs no desk.
(function () {
  'use strict'

  const { luminance } = window.uiKit

  // No one ink holds a mid tone at 4.5:1; the better of white and black never falls under it.
  function inkOn (colour) {
    const lum = luminance(colour)
    return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? '#ffffff' : '#000000'
  }

  const STYLE_ICON_PX = 20

  const svg = (inner) => `<svg width="${STYLE_ICON_PX}" height="${STYLE_ICON_PX}" viewBox="0 0 20 20" aria-hidden="true">${inner}</svg>`

  function styleSample (name, swatch, sample, digit) {
    const line = (attrs) => `<line x1="3" y1="10" x2="17" y2="10" stroke-linecap="round" ${attrs}/>`
    const ink = 'stroke="currentColor"'
    if (swatch) {
      return svg(`<rect class="ui-swatch" x="1" y="1" width="18" height="18" rx="3" fill="${swatch}" stroke="rgba(0,0,0,.3)"/>` +
                (digit === null ? '' : `<text x="10" y="14" text-anchor="middle" font-size="10" font-weight="700" font-family="system-ui,sans-serif" fill="${inkOn(swatch)}">${digit}</text>`))
    }
    const text = (label, extra = '', fill = 'currentColor') => svg(`${extra}<text x="10" y="14" text-anchor="middle" font-size="10" ` +
            `font-weight="700" font-family="system-ui,sans-serif" fill="${fill}">${label}</text>`)
    if (sample) {
      const { fontSize, text: digit, disc } = sample
      const drawnPx = 14
      // Penpa+ strokes the digit first and fills it on top, so the outline only shows outside the glyph.
      return svg(`${disc ? `<circle cx="10" cy="10" r="9" fill="${disc.fill}" stroke="${disc.stroke}" stroke-width="${disc.lineWidth}"/>` : ''}` +
                `<text x="10" y="14.5" text-anchor="middle" font-size="${drawnPx}" font-family="Helvetica,Arial,sans-serif" paint-order="stroke" ` +
                `stroke-linejoin="round" fill="${digit.fill}" stroke="${digit.stroke}" stroke-width="${digit.lineWidth * drawnPx / fontSize}">1</text>`)
    }
    switch (name) {
      case 'thin': return svg(line(`${ink} stroke-width="1"`))
      case 'thicker': return svg(line(`${ink} stroke-width="4.5"`))
      case 'dotted': return svg(line(`${ink} stroke-width="2.2" stroke-dasharray="0.1 3.6"`))
      case 'fat dots': return svg(line(`${ink} stroke-width="4.5" stroke-dasharray="0.1 6.5"`))
      case 'short': return svg(`<line x1="7" y1="10" x2="13" y2="10" ${ink} stroke-width="3" stroke-linecap="round"/>`)
      case 'double': return svg(`<line x1="3" y1="7" x2="17" y2="7" ${ink} stroke-width="1.5"/><line x1="3" y1="13" x2="17" y2="13" ${ink} stroke-width="1.5"/>`)
      case 'grey dot': return svg('<circle cx="10" cy="10" r="3.5" fill="#999"/>')
      case 'dotted line': return svg(line(`${ink} stroke-width="1.5" stroke-dasharray="2 2.5"`))
      case 'grey line': return svg(line('stroke="#999" stroke-width="2"'))
      case 'grey dots': return svg(line('stroke="#999" stroke-width="3" stroke-dasharray="0.1 4"'))
      case 'solid line': return svg(line(`${ink} stroke-width="2"`))
      case 'white': return text('1', '<rect x="2" y="2" width="16" height="16" rx="3" fill="#555"/>', '#fff')
      case 'white background': return text('1', '<rect x="2" y="2" width="16" height="16" rx="2" fill="#fff" stroke="#999"/>', '#222')
      case 'behind lines': return svg(`<circle cx="10" cy="10" r="5" fill="#bbb"/>${line(`${ink} stroke-width="2"`)}`)
      case 'in front of lines': return svg(`${line(`${ink} stroke-width="2"`)}<circle cx="10" cy="10" r="5" fill="#bbb"/>`)
    }
    return text(String(name).replace(/^style /, '#'))
  }

  const MOUSE_BUTTONS = {
    left: 'M7 2.5C4.5 2.7 3 4.3 3 6.8V8H7Z',
    right: 'M8 2.5C10.5 2.7 12 4.3 12 6.8V8H8Z'
  }

  const mouseMark = (buttons) => '<svg class="ui-mousemark" viewBox="0 0 15 18" aria-hidden="true">' +
    '<rect class="ui-mouse-edge" x="2" y="2" width="11" height="14" rx="5.5"/><rect class="ui-mouse-body" x="2" y="2" width="11" height="14" rx="5.5"/>' +
    `${buttons.map((button) => `<path class="is-filled" d="${MOUSE_BUTTONS[button]}"/>`).join('')}</svg>`

  const ORIENTATION_TURN = { R: 0, UR: -45, U: -90, UL: -135, L: 180, DL: 135, D: 90, DR: 45 }

  const orientationPicture = (direction) => svg('<text x="10" y="10" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="700" ' +
    `font-family="system-ui,sans-serif" fill="currentColor" transform="rotate(${ORIENTATION_TURN[direction]} 10 10)">A</text>`)

  // Penpa+'s green.
  const MARK_GREEN = '#208020'

  // The marks that lie on a cell's edge or corner, each on the grid lines it lies on.
  const GRID_EDGE = '<path d="M10 0v20" stroke="oklch(0.62 0 0)"/>'
  const EDGE_MARKS = {
    'edge-cross': `${GRID_EDGE}<path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="${MARK_GREEN}" stroke-width="1.8" stroke-linecap="round"/>`,
    arrowhead: `${GRID_EDGE}<path d="M7 4.5l7 5.5-7 5.5" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
    dot: `${GRID_EDGE}<path d="M0 10h20" stroke="oklch(0.62 0 0)"/><circle cx="10" cy="10" r="3" fill="${MARK_GREEN}"/>`
  }

  // What a finger's drag draws with Draw and Draw dashed, on two cells: a line through their centres, along the grid lines, or either.
  const CELL_PAIR = '<path d="M1 4.5h18v11H1zM10 4.5v11" fill="none" stroke="oklch(0.62 0 0)"/>'
  const drawnStroke = (path) => `<path d="${path}" stroke="${MARK_GREEN}" stroke-width="2.4" stroke-linecap="round"/>`
  const [DRAWN_LINE, DRAWN_EDGE] = ['M5.5 10h9', 'M1.5 15.5h17'].map(drawnStroke)
  const DRAG_KIND_PICTURES = { both: DRAWN_LINE + DRAWN_EDGE, lines: DRAWN_LINE, edges: DRAWN_EDGE }

  const dragKindPicture = (kind) => svg(CELL_PAIR + DRAG_KIND_PICTURES[kind])

  const edgeMarkPicture = (mark) => svg(EDGE_MARKS[mark])

  window.stylePictures = { inkOn, styleSample, mouseMark, orientationPicture, edgeMarkPicture, dragKindPicture }
})()
