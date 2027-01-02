// The phone page's Bar. Its buttons are the frame's own, so they are on the first paint; this element, which draws nothing, keeps them up
// to date. Try is phone-try.js's.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { LitElement, nothing } = window.lit

  const BOARD_FACE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11"/></svg>Board'
  const ZOOM_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.3"/><path d="M10 10l3.5 3.5"/></svg>'

  class PhoneBar extends LitElement {
    // While `isOnTools`, the Tools place reads Board.
    static properties = { isOnTools: { type: Boolean } }

    constructor () {
      super()
      window.engineController(this, 'change', 'timer')
      this.isOnTools = false
      this.isBoardHidden = null
      this.toolsFace = ''
    }

    createRenderRoot () { return this }

    place (name) { return this.parentElement.querySelector(`[data-place="${name}"]`) }

    render () { return nothing }

    updated (changed) {
      if (changed.get('isOnTools') !== undefined) {
        this.place('tools').innerHTML = this.isOnTools ? BOARD_FACE : this.toolsFace
      }
      const { canUndo, canRedo } = engine.getState()
      const isHidden = this.isBoardHidden()
      this.showZoom(isHidden)
      const isOff = { undo: !canUndo || isHidden, redo: !canRedo || isHidden }
      // A button that is switched off loses the focus, so the other one gets it.
      for (const [name, other] of [['undo', 'redo'], ['redo', 'undo']]) {
        const hadFocus = this.place(name) === document.activeElement
        this.place(name).disabled = isOff[name]
        if (hadFocus && isOff[name] && !isOff[other]) {
          this.place(other).disabled = false
          this.place(other).focus({ preventScroll: true })
        }
      }
    }

    // Only the Setter page's bar has a Zoom place, which reads Whole while the board is zoomed.
    showZoom (isHidden) {
      const zoom = this.place('zoom')
      if (!zoom) {
        return
      }
      const isZoomed = window.boardView.zoomedCellPx() !== null
      const face = `${ZOOM_ICON}${isZoomed ? 'Whole' : 'Zoom'}`
      if (zoom.dataset.face !== face) {
        zoom.dataset.face = face
        zoom.innerHTML = face
      }
      zoom.disabled = isHidden || (!isZoomed && !window.boardView.canZoom())
    }
  }
  customElements.define('ph-bar', PhoneBar)

  // `nav` holds the frame's buttons. Each of `presses` is what a tap on the place of that name does.
  function mount (nav, isBoardHidden, presses) {
    const bar = document.createElement('ph-bar')
    bar.isBoardHidden = isBoardHidden
    nav.append(bar)
    bar.toolsFace = bar.place('tools').innerHTML
    for (const [name, press] of Object.entries(presses)) {
      bar.place(name).addEventListener('click', press)
    }
    bar.place('tools').disabled = false
    bar.place('menu').disabled = false
    if (bar.place('zoom')) {
      window.boardView.onSized(() => bar.requestUpdate())
    }
    bar.performUpdate()
    return bar
  }

  window.phoneBar = { mount }
})()
