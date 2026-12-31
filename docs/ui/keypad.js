// The keypad: twelve squares, three across. A tool that types has the digits or the letters in them, a Shape its versions and a tool with
// more than one mark its marks, after which Draw and Draw dashed have a key for what a drag draws. The tool's colours, sizes and styles are
// then behind `toggleChoices`; any other tool has its colours and styles there at once, and one with none of them says how it is used.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, readSetting } = window.uiKit
  const { findTool, optionGroups, placeTool, mouseRows, MARK_NAMES, NOTHING, AS_A_CLICK } = window.toolGuide
  const { pictureKeeper, toolName, wrapping, shapeSetsOf } = window.toolPictures
  const { styleSample, orientationPicture, edgeMarkPicture, dragKindPicture } = window.stylePictures
  const { LitElement, html, nothing, repeat } = window.lit

  const PHONE_ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']]
  const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
  // The key after a tool's marks, as `engine.listMarks` names it.
  const ERASE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5h8v9h-8L1.5 8z"/><path d="M7.8 6.2l3.6 3.6M11.4 6.2L7.8 9.8"/></svg>'

  // Past four, Darts draws the lines out to that ring and not the rings, and 0 is the cross inside the innermost.
  const VERSION_NAMES = { darts: { 5: 'ring 5', 6: 'ring 6', 7: 'ring 7', 8: 'ring 8', 9: 'ring 9', 0: 'centre' } }

  // What a finger's drag draws with Draw and Draw dashed, in the order the key steps through.
  const DRAG_KINDS = [['both', 'Both'], ['lines', 'Lines'], ['edges', 'Edges']]
  const [[ANY_DRAG_KIND]] = DRAG_KINDS
  const DRAG_KIND_SETTING = 'dragKind'
  const keptDragKind = () => readSetting(DRAG_KIND_SETTING, (value) => DRAG_KINDS.some(([kind]) => kind === value), ANY_DRAG_KIND, 'what a drag draws')

  // The desktop pages' words, said of a finger.
  const ofAFinger = (text) => text.replaceAll('Click', 'Tap').replaceAll('click', 'tap')

  function howToUse (tool) {
    const { left, drag } = mouseRows(tool)
    const lines = [['Tap', left], ['Drag', drag]].filter(([, text]) => ![NOTHING, AS_A_CLICK].includes(text))
    return html`<div class="ph-use"><p>${ofAFinger(placeTool(tool).description)}</p>${lines.map(([act, text]) => html`<p><b>${`${act}: `}</b>${ofAFinger(text)}</p>`)}</div>`
  }

  // Each key is `{ name, template }`. Its name keeps its node across an update, and is what finds it again for the focus.
  // Keys of one template share a node under a name, so a picture or text changes inside the key that is pressed.
  function squareKey (name, content, onPress, { label, isPressed, look } = {}) {
    const template = html`<button type="button" class=${look ? `ph-key ${look}` : 'ph-key'} aria-label=${label ?? nothing} aria-pressed=${isPressed ?? nothing} @click=${onPress}>${content}</button>`
    return { name, template }
  }

  // A key whose face is a shared module's markup.
  function drawnKey (name, markup, onPress, { label, isPressed, look, ground } = {}) {
    const template = html`<button type="button" class=${look ? `ph-key ${look}` : 'ph-key'} style=${ground ? `background: ${ground}` : nothing} aria-label=${label ?? nothing} aria-pressed=${isPressed ?? nothing} .innerHTML=${markup} @click=${onPress}></button>`
    return { name, template }
  }

  const keyList = (keys) => repeat(keys, ({ name }) => name, ({ template }) => template)

  const pictureOf = ({ picture, faint }) => html`<img src=${picture} alt="" class=${faint ? 'is-faint' : nothing}>`

  // A key's picture with its name under it, for `squareKey` with the look NAMED.
  const NAMED = 'is-on-white has-name'
  function namedFace (picture, name) {
    // Several words break between them first, which a soft hyphen in one would not.
    const words = name.includes(' ') ? name : wrapping(name)
    return html`<span class="ph-key-picture">${picture}</span><span class="ph-key-name">${words}</span>`
  }

  const isColours = ({ kind, entries }) => kind === 'colour' || (kind === 'styles' && entries.every(({ swatch }) => swatch))
  const wordOf = (group) => (isColours(group) ? 'colour' : group.heading.toLowerCase())

  // These say something else at each press.
  const STEPPING_KEYS = ['swap', 'drag-kind']
  const nameOfKey = (node) => STEPPING_KEYS.find((name) => node.matches(`.is-${name}`)) ?? node.getAttribute('aria-label') ?? node.textContent

  class PhoneKeypad extends LitElement {
    static properties = { letters: { state: true }, choosing: { state: true } }

    constructor () {
      super()
      window.engineController(this, 'change')
      this.letters = false
      this.choosing = false
      this.tool = null
      this.pictureFor = pictureKeeper()
    }

    createRenderRoot () { return this }

    // Brings the tool and what is the keypad's own up to the tool in use, for a caller that asks before the next update.
    sync () {
      const now = findTool(this.tools, engine.getTool()) ?? null
      if (now !== this.tool) {
        this.tool = now
        this.choosing = false
      }
      this.letters &&= now !== null && engine.toolTakesText(now)
    }

    marksOf () { return this.tool ? engine.listMarks(this.tool) : null }

    versionsOf (groups) { return groups.find(({ kind }) => kind === 'versions') ?? null }

    ownGroups () { return this.tool ? [...this.variantGroups(), ...optionGroups(this.tool)] : [] }

    choicesOf (groups) { return groups.filter(({ kind }) => kind !== 'versions' && (kind !== 'colour' || engine.getToolColour() !== null)) }

    // Whether the tool puts something in the keys other than its choices.
    hasKeys (groups) { return engine.toolTakesText(this.tool) || this.versionsOf(groups) !== null || this.marksOf().length > 0 }

    // Draw on edges is a switch: one more key beside the choices, not a kind of choice.
    kindsOf (choices) { return choices.filter(({ kind }) => kind !== 'edges') }

    // The Shape set of the tool in use, each size or colour a tool of its own.
    variantGroups () {
      const set = this.setOf(this.tool)
      return set ? [{ kind: 'variants', heading: set.isSized ? 'Size' : 'Colour', entries: set.variants }] : []
    }

    // Keeps the version chosen, so a black circle stays black in another size.
    pickVariant (variant) {
      const version = engine.getVersion()
      // Set first, so the choices stay open as they do for a choice that changes no tool.
      this.tool = variant
      engine.setTool({ mode: variant.mode, submode: variant.submode })
      if (version !== null && engine.listVersions(variant.submode).some(({ digit }) => digit === version)) {
        engine.pickVersion(version)
      }
    }

    turn (toChoices) {
      this.choosing = toChoices
      this.performUpdate()
      this.onTurn()
    }

    choose (kinds, act) {
      act()
      if (this.choosing && kinds.length === 1) {
        this.turn(false)
      } else {
        this.requestUpdate()
      }
    }

    isChoosing () {
      this.sync()
      return this.choosing
    }

    toggleChoices () { this.turn(!this.isChoosing()) }

    // What a tap on the tool in use opens, in words; null where there is nothing more than the keypad shows.
    choicesBehind () {
      this.sync()
      const groups = this.ownGroups()
      if (this.tool === null || !this.hasKeys(groups)) {
        return null
      }
      return [...new Set(this.kindsOf(this.choicesOf(groups)).map(wordOf))].join(' and ') || null
    }

    eraseKey () { return drawnKey('Erase', ERASE_ICON, () => engine.clearCells(), { label: 'Erase', look: 'is-soft' }) }

    textKey (text) {
      return squareKey(text, text, () => {
        if (engine.enterText(text)) {
          this.onText(text)
        }
      })
    }

    swapKey (text, label) {
      return squareKey('swap', text, () => { this.letters = !this.letters }, { label, look: 'is-soft is-swap' })
    }

    phoneKeys (keyOf, corner) { return [...PHONE_ROWS.flat().map(keyOf), corner, keyOf('0'), this.eraseKey()] }

    textKeys () {
      return this.letters
        ? [...LETTERS.map((letter) => this.textKey(letter)), this.swapKey('123', '123, number keys'), this.eraseKey()]
        : this.phoneKeys((text) => this.textKey(text), this.swapKey('abc', 'abc, letters'))
    }

    versionKeys ({ noun, entries }) {
      const chosen = engine.getVersion()
      const gap = (at) => ({ name: `gap ${at}`, template: html`<span></span>` })
      return this.phoneKeys((text) => {
        const version = entries.find(({ digit }) => digit === Number(text))
        if (version === undefined) {
          return gap(text)
        }
        const name = VERSION_NAMES[this.tool.submode]?.[text]
        const label = name ? `${noun} ${text}, ${name}` : `${noun} ${text}`
        return squareKey(label, name ? namedFace(pictureOf(version), name) : pictureOf(version), () => {
          engine.pickVersion(version.digit)
          this.requestUpdate()
        }, {
          label,
          look: name ? NAMED : 'is-on-white',
          // A part's key acts on the cell at the cursor, so it has no pressed state.
          isPressed: this.tool.onOff ? undefined : String(version.digit === chosen)
        })
      }, gap('corner'))
    }

    markFace ({ mark, picture, faint, swatch }) {
      if (picture) {
        return pictureOf({ picture, faint })
      }
      return html`<span class="ph-mark" style=${swatch ? `background: ${swatch}` : nothing} .innerHTML=${swatch ? '' : edgeMarkPicture(mark)}></span>`
    }

    markKeys (marks) {
      const chosen = engine.getMark()
      const single = marks.filter(({ isCombo }) => !isCombo)
      return marks.map((entry) => {
        const { mark } = entry
        const picture = entry.isCombo ? html`<span class="ph-combo">${single.map((each) => this.markFace(each))}</span>` : this.markFace(entry)
        return squareKey(MARK_NAMES[mark], namedFace(picture, MARK_NAMES[mark]), () => {
          engine.pickMark(mark)
          this.requestUpdate()
        }, { label: MARK_NAMES[mark], look: NAMED, isPressed: String(mark === chosen) })
      })
    }

    dragKindKeys () {
      const at = DRAG_KINDS.findIndex(([kind]) => kind === engine.getDragKind())
      if (at === -1) {
        return []
      }
      const [kind, name] = DRAG_KINDS[at]
      const [next] = DRAG_KINDS[(at + 1) % DRAG_KINDS.length]
      const picture = html`<span class="ph-mark" .innerHTML=${dragKindPicture(kind)}></span>`
      return [squareKey('drag-kind', namedFace(picture, name), () => {
        settingsStore.set(DRAG_KIND_SETTING, next === ANY_DRAG_KIND ? undefined : next)
        engine.setDragKind(next)
        this.requestUpdate()
      }, { label: `Drag draws: ${name}`, look: `${NAMED} is-drag-kind` })]
    }

    choiceKeys ({ kind, entries }, kinds) {
      const { mode, submode, style: styleNow } = engine.getTool()
      switch (kind) {
        case 'variants':
          return entries.map((variant) => squareKey(toolName(variant.tool), namedFace(this.pictureFor(variant.tool), variant.name),
            () => this.choose(kinds, () => this.pickVariant(variant.tool)),
            { label: toolName(variant.tool), isPressed: String(variant.tool === this.tool), look: NAMED }))
        case 'styles':
          return entries.map(({ style, name, swatch, sample }) => {
            const pick = () => mode === 'multicolor' ? engine.colourSelection(style) : engine.setTool({ mode, submode, style })
            const look = swatch ? 'is-swatch' : sample ? 'is-on-white' : undefined
            return drawnKey(name, swatch ? '' : styleSample(name, null, sample, null), () => this.choose(kinds, pick),
              { label: name, isPressed: String(style === styleNow), look, ground: swatch })
          })
        case 'orientation':
          return entries.map(({ direction, name }) => drawnKey(name, orientationPicture(direction), () => this.choose(kinds, () => engine.setOrientation(direction)),
            { label: name, isPressed: String(direction === engine.getOrientation()) }))
        case 'edges': {
          const isOn = engine.getSettings().draw_edges
          return [squareKey('Draw on edges', 'On edges', () => this.choose([], () => engine.setSetting('draw_edges', !isOn)),
            { label: 'Draw on edges', isPressed: String(isOn), look: 'is-soft' })]
        }
        case 'colour': {
          const template = html`<input type="color" class="ph-key is-swatch" aria-label="Colour" .value=${engine.getToolColour()} @input=${(e) => engine.setToolColour(e.target.value)} @change=${() => this.choose(kinds, () => {})}>`
          return [{ name: 'Colour', template }]
        }
      }
      throw new RangeError(`keypad: no keys for the option group ${kind}`)
    }

    // On edges stands after the last kind's keys, where a row of its own would have to be scrolled to.
    choiceGroups (choices) {
      const kinds = this.kindsOf(choices)
      const edges = choices.filter((group) => !kinds.includes(group))
      return repeat(kinds.length ? kinds : edges, ({ kind }) => `group ${kind}`, (group) => {
        const own = group === kinds.at(-1) ? [group, ...edges] : [group]
        const heading = kinds.length > 1 ? html`<p class="ph-choice-heading">${group.heading}</p>` : nothing
        return html`<div>${heading}<div class="ph-choice-keys" role="group" aria-label=${group.heading}>${keyList(own.flatMap((each) => this.choiceKeys(each, kinds)))}</div></div>`
      })
    }

    // What has the focus, which an update that changes the keys would lose.
    willUpdate () {
      this.sync()
      const pad = this.firstElementChild
      this.focused = pad?.contains(document.activeElement) ? nameOfKey(document.activeElement) : null
    }

    updated () {
      const pad = this.firstElementChild
      // It takes the focus of a key that goes away.
      if (this.focused !== null && !(pad.contains(document.activeElement) && nameOfKey(document.activeElement) === this.focused)) {
        const same = [...pad.querySelectorAll('button, input')].find((key) => nameOfKey(key) === this.focused)
        ;(same ?? pad).focus({ preventScroll: true })
      }
    }

    render () {
      const tool = this.tool
      const groups = this.ownGroups()
      const isAtKeys = !this.choosing && tool !== null && this.hasKeys(groups)
      const choices = this.choicesOf(groups)
      const versions = this.versionsOf(groups)
      let body
      if (isAtKeys) {
        body = keyList(engine.toolTakesText(tool) ? this.textKeys() : versions ? this.versionKeys(versions) : [...this.markKeys(this.marksOf()), ...this.dragKindKeys()])
      } else {
        body = tool && choices.length === 0 ? howToUse(tool) : this.choiceGroups(choices)
      }
      const look = `ph-pad${isAtKeys && this.letters ? ' is-letters' : ''}${isAtKeys ? '' : ' is-choices'}`
      return html`<div class=${look} role="group" aria-label="Keypad" tabindex="-1">${body}</div>`
    }
  }
  customElements.define('ph-keypad', PhoneKeypad)

  // `onTurn` is called when the choices open or close, and `onText` with what a key has entered.
  function createKeypad (tools, onTurn, onText) {
    const keypad = el('ph-keypad')
    engine.setDragKind(keptDragKind())
    Object.assign(keypad, { tools, onTurn, onText, setOf: shapeSetsOf(tools).setOf })
    return keypad
  }

  window.keypad = { createKeypad }
})()
