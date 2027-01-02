// New grid on the phone's Setter page: a shape and its size by touch, with no typing, and room outside a Sudoku or a Square grid.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, unsavedQuestion } = window.uiKit
  const { phoneSheet } = window
  const { LitElement, html, nothing, repeat } = window.lit

  const TITLE = 'New grid'
  // The shapes with buttons of their own, in the order shown; the rest are in a list.
  const COMMON = ['sudoku', 'square', 'hex', 'tri']
  // The sizes with a button each; a Sudoku's are the engine's own choices.
  const SIZES = { square: [5, 6, 7, 8, 9, 10, 12, 15], hex: [3, 4, 5, 6, 7], tri: [4, 5, 6, 7, 8] }
  const ROOMS = [['none', 'None'], ['topLeft', 'Top, left'], ['all', 'All round']]

  const chips = (label, entries, chosen, onPick) =>
    html`<div class="ph-chips" role="group" aria-label=${label}>${entries.map(([value, name]) =>
      html`<button type="button" class="ph-chip" aria-pressed=${String(value === chosen)} @click=${() => onPick(value)}>${name}</button>`)}</div>`

  // `field` is one of `listGridTypes()`'s number fields.
  function stepper ({ label, min, max, step = 1 }, value, onStep) {
    // A step under one leaves float dust behind.
    const by = (delta) => () => onStep(Number((value + delta).toFixed(3)))
    return html`<div class="ph-stepper" role="group" aria-label=${label}><span class="ph-stepper-name">${label}</span><button type="button" class="ph-step" aria-label=${`${label} less`} ?disabled=${value - step < min} @click=${by(-step)}>−</button><output>${value}</output><button type="button" class="ph-step" aria-label=${`${label} more`} ?disabled=${value + step > max} @click=${by(step)}>+</button></div>`
  }

  const defaultsOf = ({ fields }) => Object.fromEntries(fields.map(({ key, value }) => [key, value]))

  class PhoneNewGrid extends LitElement {
    static properties = { type: { state: true }, values: { state: true }, room: { state: true }, problem: { state: true } }

    constructor () {
      super()
      this.types = engine.listGridTypes()
      this.problem = ''
      this.room = 'none'
      this.pickType('sudoku')
    }

    createRenderRoot () { return this }

    get entry () { return this.types.find(({ type }) => type === this.type) }

    pickType (type) {
      this.type = type
      // A Square grid's white space is set by the room asked for, not by a stepper.
      this.values = defaultsOf(this.entry)
      this.problem = ''
    }

    set (values) {
      this.values = { ...this.values, ...values }
      this.problem = ''
    }

    // What `newGrid` takes: a Sudoku says its room, and a Square grid is as much larger as the room round it.
    newGridValues () {
      const { type, values, room } = this
      if (type === 'sudoku') {
        return { ...values, outsideClues: room }
      }
      if (type !== 'square') {
        return values
      }
      const before = room === 'none' ? 0 : 1
      const after = room === 'all' ? 1 : 0
      return { ...values, columns: values.columns + before + after, rows: values.rows + before + after, spaceOver: before, spaceLeft: before, spaceUnder: after, spaceRight: after }
    }

    async make (discard = false) {
      const result = await window.makeGrid(this.type, this.newGridValues(), { discard })
      if (result.unsaved) {
        phoneSheet.ask({ ...unsavedQuestion(result.unsaved), confirm: 'Make it anyway', onConfirm: () => this.make(true) })
      } else if (!result.created) {
        this.problem = result.message
      }
    }

    sizes () {
      const { type, values, entry } = this
      const numbers = entry.fields.filter(({ kind }) => kind === 'number')
      const steps = (fields) => html`<div class="ph-steppers">${repeat(fields, ({ key }) => `${type} ${key}`, (field) => stepper(field, values[field.key], (value) => this.set({ [field.key]: value })))}</div>`
      if (type === 'sudoku') {
        const { options } = entry.fields.find(({ key }) => key === 'size')
        return chips('Size', [...options].reverse(), values.size, (size) => this.set({ size }))
      }
      if (type === 'square') {
        const chosen = values.columns === values.rows ? values.columns : null
        return [chips('Size', SIZES.square.map((n) => [n, String(n)]), chosen, (n) => this.set({ columns: n, rows: n })), steps(numbers.filter(({ key }) => key === 'columns' || key === 'rows'))]
      }
      if (SIZES[type]) {
        return [chips('Size', SIZES[type].map((n) => [n, String(n)]), values.side, (side) => this.set({ side })), steps(numbers.filter(({ key }) => key === 'side'))]
      }
      return steps(numbers)
    }

    render () {
      const shapes = COMMON.map((type) => this.types.find((entry) => entry.type === type)).map(({ type, label }) => [type, label])
      const others = this.types.filter(({ type }) => !COMMON.includes(type))
      const isCommon = COMMON.includes(this.type)
      const hasRoom = this.type === 'sudoku' || this.type === 'square'
      return [
        chips('Shape', shapes, this.type, (type) => this.pickType(type)),
        html`<label class="ph-row"><span class="ph-row-name">Other shapes</span><select class="ph-select" aria-label="Other shapes" .value=${isCommon ? '' : this.type} @change=${(e) => e.target.value && this.pickType(e.target.value)}><option value="">${isCommon ? 'Choose' : ''}</option>${others.map(({ type, label }) => html`<option value=${type} ?selected=${type === this.type}>${label}</option>`)}</select></label>`,
        html`<h3 class="ph-sheet-heading">Size</h3>`,
        this.sizes(),
        hasRoom ? [html`<h3 class="ph-sheet-heading">Room for clues outside</h3>`, chips('Room for clues outside', ROOMS, this.room, (room) => { this.room = room })] : nothing,
        html`<p class="ph-link-problem" role="alert">${this.problem}</p>`,
        html`<button type="button" class="ph-make" @click=${() => this.make()}>Make grid</button>`
      ]
    }
  }
  customElements.define('ph-new-grid', PhoneNewGrid)

  const open = () => phoneSheet.open(TITLE, [el('ph-new-grid')])

  window.phoneNewGrid = { TITLE, open }
})()
