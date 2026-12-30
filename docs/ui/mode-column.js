// The first pins beside the keypad, in one column or two, then the last tools used that are not pinned, in what is left of one column.
// A tap picks one, a tap on the one in use opens or closes its choices in the keypad, and a hold shows its names and Unpin, or Pin.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, undoBar, icon16 } = window.uiKit
  const { findTool, toolKey, toolCall, toolRef } = window.toolGuide
  const { createFollower } = window.pinList
  const { styleSample } = window.stylePictures
  const { toolPicture, toolName, penpaName, wrappingName, shapeSetsOf } = window.toolPictures
  const { LitElement, html, nothing, repeat } = window.lit

  const PLACES = 8
  const PLACES_IN_ONE_COLUMN = 4
  const { HOLD_MS, DRAG_START_PX } = window.boardTouch
  const ARROW = '<svg class="ph-arrow" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>'
  const PLUS = icon16('<path d="M8 2.5v11M2.5 8h11"/>')

  const isAmong = (places, tool) => places.some((place) => toolKey(place) === toolKey(tool))

  const faceOf = (picture, name, more = nothing) => html`<span class="ph-mode-face">${picture}<span class="ph-mode-name">${name}</span>${more}</span>`

  // A name with no room under its picture is drawn smaller, and one that still has none is left out.
  const FITS = ['', 'is-tight', 'is-picture']

  function onHoldStart (hold, e, act) {
    clearTimeout(hold.timer)
    hold.isHeld = false
    if (e.isPrimary && e.button === 0) {
      hold.start = e
      hold.timer = setTimeout(() => {
        hold.isHeld = true
        window.vibration.tick('hold')
        act()
      }, HOLD_MS)
    }
  }

  class PhoneModeColumn extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'change')
      this.removed = null
      // For this visit only. Each keeps its place until it leaves, so picking one moves none.
      this.recent = []
      this.uses = 0
      // toolPicture makes a node, so a tool keeps the one it has.
      this.pictures = new WeakMap()
      // By button: what a press on it has come to.
      this.holds = new WeakMap()
      // What an update has changed, which `updated` measures again. `fitNames` changes classes alone, which it leaves out.
      this.changes = new window.MutationObserver(() => {})
      this.changes.observe(this, { subtree: true, childList: true, characterData: true, attributeFilter: ['aria-expanded', 'data-columns'] })
    }

    createRenderRoot () { return this }

    // `pins`, `tools`, `keypad` and `onAdd` are set before it is on the page.
    connectedCallback () {
      super.connectedCallback()
      if (this.follow) {
        return
      }
      this.follow = createFollower(this.pins)
      // Its Undo stands in the place of the pin just removed until the offer ends, so no other pin moves meanwhile.
      this.offer = undoBar(() => this.requestUpdate())
      this.pins.onChange(() => this.requestUpdate())
    }

    // Of a tool that is a Shape in one of several sizes, or none.
    sizeOf (tool) {
      const set = this.setOf(tool)
      return set?.isSized ? set.variants.filter((variant) => variant.tool === tool).map(({ name }) => name) : []
    }

    nameOf (pin) { return toolName(findTool(this.tools, pin)) }

    bothNamesOf (pin) { return [this.nameOf(pin), penpaName(findTool(this.tools, pin))].filter(Boolean).join(': ') }

    unpin (pin) {
      const at = this.pins.indexOf(pin)
      this.pins.remove(pin, (undo) => {
        this.removed = { pin, at }
        this.offer.show(`Unpinned ${this.nameOf(pin)}.`, `Undo unpin of ${this.nameOf(pin)}`, undo)
      })
    }

    openHeld (pin) {
      const isPinned = this.pins.has(pin)
      const button = el('button', { type: 'button', class: 'ph-row' }, [isPinned ? 'Unpin' : 'Pin'])
      button.addEventListener('click', () => {
        window.phoneSheet.close()
        if (isPinned) {
          this.unpin(pin)
        } else {
          this.pins.toggle(pin)
        }
      })
      window.phoneSheet.open(this.bothNamesOf(pin), [button])
    }

    holdOf (button) {
      let hold = this.holds.get(button)
      if (!hold) {
        hold = { timer: null, start: null, isHeld: false }
        this.holds.set(button, hold)
      }
      return hold
    }

    moveHold ({ currentTarget, clientX, clientY }) {
      const hold = this.holdOf(currentTarget)
      if (hold.start && Math.hypot(clientX - hold.start.clientX, clientY - hold.start.clientY) > DRAG_START_PX) {
        clearTimeout(hold.timer)
      }
    }

    pick (pin) {
      if (toolKey(pin) !== toolKey(engine.getTool())) {
        // A style just chosen for the tool being left may not have been told as a change yet.
        this.take()
        engine.setTool(toolCall(this.pins.has(pin) ? this.pins.at(this.pins.indexOf(pin)) : pin))
      } else if (this.keypad.choicesBehind()) {
        this.keypad.toggleChoices()
      }
    }

    strip (tool, isOpen) {
      const style = tool.styles.find((entry) => entry.style === engine.getTool().style)
      const sample = style && !style.swatch ? styleSample(style.name, null, style.sample, null) : ''
      const colour = style?.swatch ? `<span class="ph-colour" style="background:${style.swatch}"></span>` : ''
      const look = `ph-strip${isOpen ? ' is-open' : ''}${style?.sample ? ' is-on-white' : ''}`
      return html`<span class=${look} aria-hidden="true" .innerHTML=${`${colour}${sample}${ARROW}`}></span>`
    }

    pictureFor (tool) {
      let picture = this.pictures.get(tool)
      if (!picture) {
        picture = toolPicture(tool)
        this.pictures.set(tool, picture)
      }
      return picture
    }

    modeButton (pin, isCurrent) {
      const behind = isCurrent ? this.keypad.choicesBehind() : null
      const isOpen = behind !== null && this.keypad.isChoosing()
      const tool = findTool(this.tools, pin)
      const sizes = this.sizeOf(tool).map((size) => html`<span class="ph-mode-size">${size}</span>`)
      const label = behind ? `${this.nameOf(pin)}, tap for ${isOpen ? 'the keys' : behind}` : this.nameOf(pin)
      const stop = (e) => clearTimeout(this.holdOf(e.currentTarget).timer)
      return html`<button type="button" class="ph-mode" aria-pressed=${String(isCurrent)} aria-label=${label} aria-expanded=${behind ? String(isOpen) : nothing} @click=${() => this.pick(pin)} @pointerdown=${(e) => onHoldStart(this.holdOf(e.currentTarget), e, () => this.openHeld(pin))} @pointermove=${this.moveHold} @pointerup=${stop} @pointercancel=${stop} @touchend=${this.endTouch} @contextmenu=${(e) => e.preventDefault()}>${faceOf(this.pictureFor(tool), wrappingName(tool), sizes)}${behind ? this.strip(tool, isOpen) : nothing}</button>`
    }

    // The click of a lifted finger would land on the sheet that has just opened under it.
    endTouch (e) {
      if (this.holdOf(e.currentTarget).isHeld && e.cancelable) {
        e.preventDefault()
      }
    }

    addButton () {
      const picture = html`<span class="ph-picture" aria-hidden="true" .innerHTML=${PLUS}></span>`
      return html`<button type="button" class="ph-mode ph-add" aria-label="Add tools" @click=${this.onAdd}>${faceOf(picture, 'Add tools')}</button>`
    }

    longestUnused () { return this.recent.reduce((oldest, entry) => (entry.used < oldest.used ? entry : oldest)) }

    // Brings `recent` up to the tool in use, with no more than `room` in it. A tool in `places` has its button already.
    noteUse (current, places, room) {
      const { pins, setOf, tools } = this
      this.recent = this.recent.filter(({ tool }) => !pins.has(tool))
      const { recent } = this
      while (recent.length > room) {
        recent.splice(recent.indexOf(this.longestUnused()), 1)
      }
      // A tool a held Shift or Ctrl lends goes back when the key comes up.
      if (room === 0 || engine.getState().held || !findTool(tools, current) || isAmong(places, current)) {
        return
      }
      const entry = { tool: toolRef(current), used: ++this.uses }
      // Another size of a shape takes the place of the one before it.
      const set = setOf(current)
      const at = recent.findIndex(({ tool }) => toolKey(tool) === toolKey(current) || (set && setOf(tool) === set))
      if (at !== -1) {
        recent[at] = entry
      } else if (recent.length < room) {
        recent.push(entry)
      } else {
        recent[recent.indexOf(this.longestUnused())] = entry
      }
    }

    // The pins, with the one just removed still in its place; and how many tools used fit under them.
    placesNow () {
      const places = this.pins.snapshot()
      if (this.removed) {
        places.splice(this.removed.at, 0, this.removed.pin)
      }
      const hasAdd = places.length === 0
      return { places, hasAdd, room: Math.max(0, PLACES_IN_ONE_COLUMN - places.length - (hasAdd ? 1 : 0)) }
    }

    fitNames () {
      this.querySelectorAll('.ph-mode').forEach((button) => {
        const face = button.querySelector('.ph-mode-face')
        FITS.some((fit) => {
          button.classList.remove(...FITS.filter(Boolean))
          if (fit) {
            button.classList.add(fit)
          }
          return face.scrollWidth <= face.clientWidth && face.scrollHeight <= face.clientHeight
        })
      })
    }

    // Brings the pins and the tools used up to the tool in use.
    take () {
      this.follow()
      if (this.removed && (!this.offer.isShown() || this.pins.has(this.removed.pin))) {
        this.removed = null
      }
      const { places, room } = this.placesNow()
      this.noteUse(engine.getTool(), places, room)
    }

    willUpdate () {
      this.take()
      this.focusedAt = [...this.firstElementChild?.children ?? []].findIndex((place) => place.contains(document.activeElement))
    }

    render () {
      const current = engine.getTool()
      const { places, hasAdd, room } = this.placesNow()
      // By the pins alone: a second column for a tool in use would change the size of the keys.
      const columns = places.length > PLACES_IN_ONE_COLUMN ? 2 : 1
      const shown = [...places.slice(0, PLACES), ...this.recent.map(({ tool }) => tool)]
      if (room === 0 && findTool(this.tools, current) && !isAmong(shown, current)) {
        const last = Math.min(shown.length, columns * PLACES_IN_ONE_COLUMN - 1)
        // An Undo there keeps its place.
        shown[this.removed && this.removed.at === last ? last - 1 : last] = toolRef(current)
      }
      const removedKey = this.removed && toolKey(this.removed.pin)
      const items = shown.map((pin) => toolKey(pin) === removedKey
        ? { key: 'undo', content: this.offer.node }
        : { key: toolKey(pin), content: this.modeButton(pin, toolKey(pin) === toolKey(current)) })
      if (hasAdd) {
        items.push({ key: 'add', content: this.addButton() })
      }
      return html`<div class="ph-modes" role="group" aria-label="Pinned tools" data-columns=${columns}>${repeat(items, ({ key }) => key, ({ content }) => content)}</div>`
    }

    firstUpdated () {
      new ResizeObserver(() => this.fitNames()).observe(this.firstElementChild)
    }

    updated () {
      if (this.changes.takeRecords().length) {
        this.fitNames()
      }
      const { children } = this.firstElementChild
      if (this.focusedAt !== -1) {
        const place = children[Math.min(this.focusedAt, children.length - 1)]
        const button = place.matches('button') ? place : place.querySelector('button')
        if (button !== document.activeElement) {
          button.focus({ preventScroll: true })
        }
      }
    }
  }
  customElements.define('ph-mode-column', PhoneModeColumn)

  function createModeColumn (tools, pins, keypad, onAdd) {
    const column = el('ph-mode-column')
    Object.assign(column, { tools, pins, keypad, onAdd, setOf: shapeSetsOf(tools).setOf })
    return column
  }

  window.modeColumn = { createModeColumn, PLACES }
})()
