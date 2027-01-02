// Changing or deleting a cage, arrow or thermometer on the phone's Setter page: what a tap or a hold picks, the Bar's Edit place, the
// panel that stands in the keys' place, and what is marked over the board.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { LitElement, html, nothing } = window.lit
  const { boardTouch } = window

  const NAMES = { cage: 'Cage', arrows: 'Arrow', thermo: 'Thermo', nobulbthermo: 'Thermo' }
  const icon = (paths) => `<svg viewBox="0 0 16 16" aria-hidden="true">${paths}</svg>Edit`
  const THERMO_ICON = icon('<circle cx="4.5" cy="11.5" r="2.8"/><path d="M6.5 9.5l7-7"/>')
  const ICONS = {
    cage: icon('<path stroke-dasharray="2.4 1.6" d="M2.5 2.5h11v11h-11z"/>'),
    arrows: icon('<circle cx="4.5" cy="11.5" r="2.5"/><path d="M6.3 9.7l7-7M8.5 2.5h5v5"/>'),
    thermo: THERMO_ICON,
    nobulbthermo: THERMO_ICON
  }
  const SUM_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
  const SUM_LENGTH = 3
  // The least a handle reaches from its middle, in px, and how far between the places of a drag, in cells.
  const HANDLE_REACH_PX = 24
  const STEP_CELLS = 0.25

  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  // The tools whose tap on a cage, arrow or thermometer opens it at once.
  const ownKinds = () => {
    const { mode, submode } = engine.getTool()
    if (mode === 'cage') {
      return ['cage']
    }
    return mode === 'special' && submode in NAMES ? [submode === 'nobulbthermo' ? 'thermo' : submode, 'nobulbthermo'] : []
  }
  // The tool's own kind first.
  const objectsAt = (cell) => {
    const own = ownKinds()
    return engine.listObjects(cell).sort((a, b) => own.includes(b.kind) - own.includes(a.kind))
  }
  const isSame = (a, b) => a.kind === b.kind && a.index === b.index

  // Cells that are all in the cage are taken out of it; with one that is not, the ones passed are added.
  const withCells = (cells, passed) => passed.every((cell) => cells.includes(cell))
    ? cells.filter((cell) => !passed.includes(cell))
    : [...new Set([...cells, ...passed])]

  const SVG = 'http://www.w3.org/2000/svg'
  const shape = (name, attributes) => {
    const node = document.createElementNS(SVG, name)
    for (const [key, value] of Object.entries(attributes)) {
      node.setAttribute(key, value)
    }
    return node
  }
  const pointsOf = (points) => points.map(({ x, y }) => `${x},${y}`).join(' ')

  class PhoneObjects extends LitElement {
    static properties = { picked: { state: true }, isChanging: { state: true }, why: { state: true } }

    constructor () {
      super()
      window.engineController(this, 'change')
      this.picked = null
      this.isChanging = false
      this.why = ''
      // The cell touched last, and the layer it was picked on.
      this.touchedCell = null
      this.layer = null
      this.isOnTools = false
      this.release = null
      this.preview = null
    }

    createRenderRoot () { return this }

    pick (object, cell) {
      engine.stopPicking()
      this.release ??= window.phoneBack.watch(() => this.close())
      this.picked = object
      this.touchedCell = cell
      this.layer = engine.getLayer()
      this.isChanging = false
      this.why = ''
      window.updateNow(this)
    }

    close () {
      if (!this.picked) {
        return
      }
      this.release?.()
      this.release = null
      this.picked = null
      this.isChanging = false
      this.why = ''
      window.updateNow(this)
    }

    // The picked one as it is now, after a change or an Undo; null once it is gone.
    now () {
      if (this.layer !== engine.getLayer()) {
        return null
      }
      for (const cell of this.picked.cells) {
        const found = engine.listObjects(cell).find((object) => isSame(object, this.picked))
        if (found) {
          return found
        }
      }
      return null
    }

    willUpdate () {
      if (this.picked) {
        const now = this.now()
        if (now) {
          this.picked = now
        } else {
          this.release?.()
          this.release = null
          this.picked = null
          this.isChanging = false
        }
      }
    }

    say (why) {
      this.why = why ?? ''
    }

    changeCage (change) {
      this.say(engine.changeCage(this.picked, change))
      // Found again by the new cells, which may hold none of the old first one.
      if (!this.why && change.cells) {
        this.picked = { ...this.picked, cells: change.cells }
      }
      window.updateNow(this)
    }

    sumKey (digit) {
      const sum = this.picked.sum + digit
      if (sum.length <= SUM_LENGTH) {
        this.changeCage({ sum })
      }
    }

    remove () {
      engine.deleteObject(this.picked)
      this.close()
    }

    render () {
      const { picked } = this
      if (!picked) {
        return nothing
      }
      const name = NAMES[picked.kind]
      const button = (label, press, { text = label, isPressed } = {}) => html`<button type="button" aria-label=${label} aria-pressed=${isPressed ?? nothing} @click=${press}>${text}</button>`
      const isCage = picked.kind === 'cage'
      const sums = () => picked.sum === null
        ? html`<p class="ph-object-why">A cage on this grid has no sum.</p>`
        : html`<div class="ph-object-sums" role="group" aria-label="Sum">${SUM_KEYS.map((digit) => button(digit, () => this.sumKey(digit)))}${button('Erase sum', () => this.changeCage({ sum: '' }), { text: 'Erase' })}</div>`
      return html`<div class="ph-object" role="group" aria-label=${`Change ${name.toLowerCase()}`}><div class="ph-object-head"><h2>${picked.sum ? `${name} ${picked.sum}` : name}</h2>${button('Done', () => this.close())}</div>${isCage ? sums() : nothing}<div class="ph-object-acts">${isCage
        ? button('Change cells', () => { this.isChanging = !this.isChanging; this.why = '' }, { isPressed: String(this.isChanging) })
        : nothing}${button(`Delete ${name.toLowerCase()}`, () => this.remove(), { text: 'Delete' })}</div><p class="ph-object-why" role="status">${this.why}</p></div>`
    }

    updated () {
      this.page.classList.toggle('is-changing', Boolean(this.picked))
      this.showEdit()
      this.mark()
    }

    showEdit () {
      const edit = this.bar.querySelector('[data-place="edit"]')
      const [object] = this.touchedCell === null ? [] : objectsAt(this.touchedCell)
      const kind = this.picked?.kind ?? object?.kind
      if (kind && edit.dataset.kind !== kind) {
        edit.dataset.kind = kind
        edit.innerHTML = ICONS[kind]
      }
      edit.disabled = this.isOnTools || !(this.picked || object)
    }

    // What is picked, or what a drag is about to make of it.
    mark () {
      const { svg, picked } = this
      if (!picked) {
        svg.replaceChildren()
        return
      }
      const { top, right, bottom, left } = this.board.getBoundingClientRect()
      svg.style.clipPath = `inset(${top}px ${innerWidth - right}px ${innerHeight - bottom}px ${left}px)`
      const shapes = engine.getCellShapes(this.preview ?? picked.cells)
      if (picked.kind === 'cage') {
        svg.replaceChildren(...shapes.map(({ points }) => shape('polygon', { class: 'ph-held-cell', points: pointsOf(points) })))
        return
      }
      const centres = shapes.map(({ centre }) => centre)
      svg.replaceChildren(shape('polyline', { class: 'ph-held-path', points: pointsOf(centres) }),
        ...[centres[0], centres.at(-1)].map(({ x, y }) => shape('circle', { class: 'ph-held-handle', cx: x, cy: y, r: engine.getState().cellSize * 0.3 })))
    }

    // `boardTouch.mount`'s `changes` that take a whole finger: Change cells, and a drag of an end.
    grab (start) {
      const { picked } = this
      if (!picked) {
        return null
      }
      if (this.isChanging) {
        return this.grabCells(start)
      }
      if (picked.kind === 'cage') {
        return null
      }
      const [first, last] = engine.getCellShapes([picked.cells[0], picked.cells.at(-1)]).map(({ centre }) => distance(start, centre))
      if (Math.min(first, last) > Math.max(HANDLE_REACH_PX, engine.getState().cellSize * 0.6)) {
        return null
      }
      return this.grabEnd(start, last <= first ? 'last' : 'first')
    }

    // `move(passed)` of each place between the last and this one, once the finger has left where it landed.
    follow (start, move) {
      let last = start
      let isDragging = false
      return {
        isDragging: () => isDragging,
        move: (place) => {
          isDragging ||= distance(start, place) >= boardTouch.DRAG_START_PX
          if (!isDragging) {
            return
          }
          const steps = Math.max(1, Math.ceil(distance(last, place) / (engine.getState().cellSize * STEP_CELLS)))
          for (let i = 1; i <= steps; i++) {
            move({ x: last.x + (place.x - last.x) * i / steps, y: last.y + (place.y - last.y) * i / steps })
          }
          last = place
          this.mark()
        },
        cancel: () => {
          this.preview = null
          this.mark()
        }
      }
    }

    grabCells (start) {
      const first = engine.cellAt(start)
      const passed = new Set(first ? [first.cell] : [])
      let isOutside = !first
      const finger = this.follow(start, (place) => {
        const at = engine.cellAt(place)
        isOutside ||= !at
        if (at?.isMiddle) {
          passed.add(at.cell)
        }
        this.preview = withCells(this.picked.cells, [...passed])
      })
      return {
        ...finger,
        lift: () => {
          this.preview = null
          if (isOutside) {
            this.say('A cage stays inside the grid.')
            window.updateNow(this)
          } else {
            this.changeCage({ cells: withCells(this.picked.cells, [...passed]) })
          }
          this.mark()
        }
      }
    }

    grabEnd (start, end) {
      let cells = this.picked.cells
      const finger = this.follow(start, (place) => {
        cells = engine.stretchPath(cells, end, place)
        this.preview = cells
      })
      return {
        ...finger,
        lift: () => {
          this.preview = null
          if (finger.isDragging()) {
            this.say(engine.changePath(this.picked, cells))
            if (!this.why) {
              this.picked = { ...this.picked, cells }
            }
            window.updateNow(this)
          } else {
            this.tap(start)
          }
        }
      }
    }

    // A tap on a cell with one of the three opens it at once with its own tool, or while one is open; a second tap picks the next.
    tap (place) {
      if (engine.isPicking()) {
        return false
      }
      const cell = engine.cellAt(place)?.cell ?? null
      const found = cell === null ? [] : objectsAt(cell)
      if (found.length && (this.picked || ownKinds().length)) {
        const at = this.picked && cell === this.touchedCell ? found.findIndex((object) => isSame(object, this.picked)) : -1
        this.pick(found[(at + 1) % found.length], cell)
        return true
      }
      this.touch(cell)
      return false
    }

    rest (place) {
      const cell = engine.cellAt(place)?.cell ?? null
      const [object] = cell === null ? [] : objectsAt(cell)
      if (!object) {
        return false
      }
      window.vibration.tick('hold')
      this.pick(object, cell)
      return true
    }

    touch (cell) {
      this.close()
      this.touchedCell = cell
      this.requestUpdate()
    }

    toggle () {
      if (this.picked) {
        this.close()
        return
      }
      const [object] = objectsAt(this.touchedCell)
      this.pick(object, this.touchedCell)
    }
  }
  customElements.define('ph-objects', PhoneObjects)

  // `fingers` is `boardTouch.mount`'s `changes`; `mount(host)` puts the panel in the frame's row of the keys.
  function create (page, board, bar) {
    const objects = el('ph-objects')
    const svg = shape('svg', { class: 'ph-held', 'aria-hidden': 'true' })
    page.append(svg)
    Object.assign(objects, { page, board, bar, svg })
    board.addEventListener('scroll', () => objects.mark())
    return {
      fingers: {
        grab: (start) => objects.grab(start),
        tap: (place) => objects.tap(place),
        rest: (place) => objects.rest(place),
        touched: (place) => objects.touch(engine.cellAt(place)?.cell ?? null)
      },
      toggle: () => objects.toggle(),
      isOpen: () => Boolean(objects.picked),
      forget: () => objects.touch(null),
      setOnTools (isOnTools) {
        objects.isOnTools = isOnTools
        objects.close()
        window.updateNow(objects)
      },
      mount (host) {
        host.append(objects)
        objects.performUpdate()
      }
    }
  }

  window.phoneObjects = { create }
})()
