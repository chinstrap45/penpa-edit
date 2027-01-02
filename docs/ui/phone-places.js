// Where a finger marks on the phone's Setter page: the place lit under it before it lifts, and the On edges switch over the board.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { findTool } = window.toolGuide
  const { LitElement, html, nothing } = window.lit

  // Wider than a fingertip, which covers an edge or a corner whole.
  const RING_PX = 34
  const CORNER_PX = 7
  const SVG = 'http://www.w3.org/2000/svg'

  const shape = (name, attributes) => {
    const node = document.createElementNS(SVG, name)
    for (const [key, value] of Object.entries(attributes)) {
      node.setAttribute(key, value)
    }
    return node
  }

  const ring = ({ x, y }) => shape('circle', { class: 'ph-lit-ring', cx: x, cy: y, r: RING_PX })

  const SHAPES = {
    cell: ({ points }) => [shape('polygon', { class: 'ph-lit-cell', points: points.map(({ x, y }) => `${x},${y}`).join(' ') })],
    edge: ({ centre, points: [a, b] }) => [shape('line', { class: 'ph-lit-edge', x1: a.x, y1: a.y, x2: b.x, y2: b.y }), ring(centre)],
    corner: ({ centre }) => [shape('circle', { class: 'ph-lit-corner', cx: centre.x, cy: centre.y, r: CORNER_PX }), ring(centre)]
  }

  // `boardTouch.mount`'s `places`, drawn over `page`.
  function light (page) {
    const svg = shape('svg', { class: 'ph-lit', 'aria-hidden': 'true' })
    page.append(svg)
    const hide = () => svg.replaceChildren()
    return {
      show (at, isDragging) {
        const place = engine.placeAt(at, { isDragging })
        if (place) {
          svg.dataset.kind = place.kind
          svg.replaceChildren(...SHAPES[place.kind](place))
        } else {
          hide()
        }
        return place
      },
      hide
    }
  }

  class PhoneEdges extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'change')
    }

    createRenderRoot () { return this }

    toggle () {
      engine.setSetting('draw_edges', !engine.getSettings().draw_edges)
      window.updateNow(this)
    }

    // `tools` is set before it is on the page.
    render () {
      return findTool(this.tools, engine.getTool())?.drawsOnEdges
        ? html`<button type="button" class="ph-edges" aria-pressed=${String(engine.getSettings().draw_edges)} @click=${this.toggle}>On edges</button>`
        : nothing
    }
  }
  customElements.define('ph-edges', PhoneEdges)

  // `host` is the frame's row over the board.
  function mountEdges (host, tools) {
    const edges = el('ph-edges')
    edges.tools = tools
    host.append(edges)
    edges.performUpdate()
  }

  window.phonePlaces = { light, mountEdges }
})()
