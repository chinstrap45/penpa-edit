// Clues outside the grid on the phone's Setter page: the Outside button, the panel that stands in the keys' place, the room round the
// grid, and the digits and arrows that fill a place beside it.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { LitElement, html, nothing } = window.lit

  const SIDES = [['top', 'Top'], ['left', 'Left'], ['right', 'Right'], ['bottom', 'Bottom']]
  const OFFERS = [['Top and left', ['top', 'left']], ['All round', SIDES.map(([side]) => side)]]
  const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
  const ARROWS = { up: '↑', 'up-right': '↗', right: '→', 'down-right': '↘', down: '↓', 'down-left': '↙', left: '←', 'up-left': '↖' }

  class PhoneOutside extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'change')
      this.isOpen = false
      this.release = null
      this.why = ''
      this.forget()
    }

    createRenderRoot () { return this }

    // Nothing picked: the next digit starts a clue, and the next edit an undo step.
    forget () {
      this.cell = null
      this.isTyping = false
      this.step = null
      this.layer = null
    }

    toggle () {
      if (this.isOpen) {
        this.close()
        return
      }
      engine.stopPicking()
      this.onOpen()
      this.release = window.phoneBack.watch(() => this.close())
      this.isOpen = true
      window.updateNow(this)
    }

    close () {
      if (!this.isOpen) {
        return
      }
      this.release?.()
      this.release = null
      this.isOpen = false
      this.why = ''
      this.forget()
      window.updateNow(this)
    }

    pick (place) {
      const cell = engine.outsidePlaceAt(place)
      this.forget()
      this.cell = cell
      this.layer = engine.getLayer()
      this.why = ''
      window.updateNow(this)
    }

    // `boardTouch.mount`'s `grab`: the finger picks the place it lifts nearest, and draws nothing.
    grab (start) {
      if (!this.isOpen) {
        return null
      }
      let last = start
      return {
        move: (place) => { last = place },
        lift: () => this.pick(last),
        cancel: () => {}
      }
    }

    write (clue) {
      // The Problem's clue and the Solution's are two.
      if (this.layer !== engine.getLayer()) {
        this.isTyping = false
        this.step = null
        this.layer = engine.getLayer()
      }
      this.step = engine.setOutsideClue(this.cell, clue, this.step)
      window.updateNow(this)
    }

    digit (digit) {
      const { text, direction } = engine.getOutsideClue(this.cell)
      // The first digit after a pick replaces what was there; a second joins it, as in Number mode.
      const before = this.isTyping && this.layer === engine.getLayer() && /^[1-9]$/.test(text) ? text : ''
      this.write({ text: before + digit, direction })
      this.isTyping = true
    }

    arrow (direction) {
      const clue = engine.getOutsideClue(this.cell)
      this.write({ text: clue.text, direction: clue.direction === direction ? null : direction })
    }

    erase () {
      this.step = null
      this.write({ text: '' })
      this.step = null
      this.isTyping = false
    }

    // Adds room to the sides that have none, or takes a side's room away.
    changeRoom (sides, change) {
      this.why = ''
      for (const side of sides) {
        const refusal = engine.getSizeChanges().sides[side][change > 0 ? 'add' : 'remove']
        if (refusal) {
          this.why = refusal
          break
        }
        engine.changeSize(side, change)
      }
      // The cells have moved, and their ids with them.
      this.forget()
      // The zoom is the setter's alone to change.
      if (window.boardView.zoomedCellPx() === null) {
        window.boardView.fitBoard()
      }
      window.updateNow(this)
    }

    button (label, press, { text = label, isPressed, isOff = false } = {}) {
      return html`<button type="button" aria-label=${label} aria-pressed=${isPressed ?? nothing} ?disabled=${isOff} @click=${press}>${text}</button>`
    }

    clueKeys () {
      const isOff = this.cell === null
      const chosen = isOff ? null : engine.getOutsideClue(this.cell).direction
      return [
        html`<div class="ph-object-sums" role="group" aria-label="Clue">${DIGITS.map((digit) => this.button(digit, () => this.digit(digit), { isOff }))}${this.button('Erase clue', () => this.erase(), { text: 'Erase', isOff })}</div>`,
        html`<div class="ph-outside-arrows" role="group" aria-label="Arrow">${engine.listArrowDirections().map((direction) => this.button(`Arrow ${direction}`, () => this.arrow(direction), { text: ARROWS[direction], isPressed: String(direction === chosen), isOff }))}</div>`
      ]
    }

    panel () {
      const done = this.button('Done', () => this.close())
      const { unavailable } = engine.getSizeChanges()
      if (unavailable) {
        return [html`<div class="ph-object-acts">${done}</div>`, html`<p class="ph-object-why" role="status">This grid cannot have room outside. ${unavailable}</p>`]
      }
      const room = engine.getRoom()
      const hasRoom = SIDES.some(([side]) => room[side] > 0)
      const sides = html`<div class="ph-outside-sides" role="group" aria-label="Room outside">${SIDES.map(([side, name]) => this.button(`Room at the ${side}`, () => this.changeRoom([side], room[side] > 0 ? -1 : 1), { text: name, isPressed: String(room[side] > 0) }))}${done}</div>`
      const offers = html`<div class="ph-object-acts">${OFFERS.map(([label, list]) => this.button(label, () => this.changeRoom(list, 1)))}</div>`
      const hint = !hasRoom ? 'Make room for clues round the grid.' : this.cell === null ? 'Tap beside the grid to pick a place.' : ''
      return [sides, hasRoom ? this.clueKeys() : offers, html`<p class="ph-object-why" role="status">${this.why || hint}</p>`]
    }

    render () {
      return this.isOpen ? html`<div class="ph-object is-outside" role="group" aria-label="Outside clues">${this.panel()}</div>` : nothing
    }

    updated () {
      this.page.classList.toggle('is-outside', this.isOpen)
      this.opener.setAttribute('aria-pressed', String(this.isOpen))
      this.mark()
    }

    // The place picked, over the board.
    mark () {
      if (!this.isOpen || this.cell === null) {
        this.svg.replaceChildren()
        return
      }
      const { top, right, bottom, left } = this.board.getBoundingClientRect()
      this.svg.style.clipPath = `inset(${top}px ${innerWidth - right}px ${innerHeight - bottom}px ${left}px)`
      const [{ points }] = engine.getCellShapes([this.cell])
      const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
      polygon.setAttribute('class', 'ph-held-cell')
      polygon.setAttribute('points', points.map(({ x, y }) => `${x},${y}`).join(' '))
      this.svg.replaceChildren(polygon)
    }
  }
  customElements.define('ph-outside', PhoneOutside)

  // `onOpen` is called before the panel opens. `mount(row, keys)` puts the button in the row over the board and the panel in the
  // keys' place.
  function create (page, board, onOpen) {
    const outside = el('ph-outside')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('class', 'ph-held')
    svg.setAttribute('aria-hidden', 'true')
    page.append(svg)
    const opener = el('button', { type: 'button', class: 'ph-outside-open', 'aria-pressed': 'false' }, ['Outside'])
    opener.addEventListener('click', () => outside.toggle())
    Object.assign(outside, { page, board, svg, opener, onOpen })
    board.addEventListener('scroll', () => outside.mark())
    return {
      grab: (start) => outside.grab(start),
      close: () => outside.close(),
      isOpen: () => outside.isOpen,
      mount (row, keys) {
        row.append(opener)
        keys.append(outside)
        outside.performUpdate()
      }
    }
  }

  window.phoneOutside = { create }
})()
