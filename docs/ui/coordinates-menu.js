// The top bar's Board coordinates button and its menu: a click on the button toggles the labels, and the corner arrow, a right-click or
// a hold opens the menu: Show; Sides; Colour; Size; Row 1, column 1 (Pick, Reset); Labelled cells (Pick range, Reset); More settings. The menu is a wa-dropdown, as the Cards menu is, but with controls in place of items,
// so every way of opening it is ours. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, iconButton, onDeskReady } = window.uiKit
  const { isWanted, setWanted, startPick, resetPick, startRange, resetRange, pickRefusal, SIZE_CHOICES, SIZE_HINT, getLook, setLook, previewSize, pickerColour, lookStateName, OPTION_EVENT } = window.boardView

  // A whole SVG: its margin keeps the digits and frame from clipping, and its digits take no stroke.
  const ICON = '<svg width="16" height="16" viewBox="-0.5 -0.5 17 17" aria-hidden="true">' +
    '<rect x="5.7" y="5.7" width="9.8" height="9.8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
    '<path d="M10.6 5.7v9.8M5.7 10.6h9.8" stroke="currentColor" stroke-width="1"/>' +
    '<g font-size="5.3" font-weight="700" fill="currentColor" font-family="system-ui" text-anchor="middle">' +
    '<text x="8.15" y="3.85">1</text><text x="13.05" y="3.85">2</text><text x="2.3" y="10.05">1</text><text x="2.3" y="14.95">2</text>' +
    '</g></svg>'
  const CHEVRON = '<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 2.75 4 5.25l2.5-2.5"/></svg>'
  const HOLD_MS = 500
  const SETTINGS_SECTION = 'Page'
  const SETTINGS_SWITCH = 'coordinates'

  const [SIZE_MIN, SIZE_MAX] = [SIZE_CHOICES[0], SIZE_CHOICES.at(-1)]
  const SIZE_STEP = SIZE_CHOICES[1] - SIZE_CHOICES[0]

  onDeskReady(({ bar }) => {
    const toggle = iconButton(ICON, 'Board coordinates', () => {
      if (held) {
        held = false
        return
      }
      setWanted('coordinates', !isWanted('coordinates'))
    })
    toggle.node.classList.add('ui-coordinates-toggle')

    const arrow = el('button', { type: 'button', slot: 'trigger', class: 'ui-coordinates-arrow', title: 'Board coordinates options' }, [el('span', { class: 'ui-sr-only' }, ['Board coordinates options'])])
    arrow.insertAdjacentHTML('afterbegin', CHEVRON)

    const chip = (text) => el('button', { type: 'button', class: 'ui-coordinates-chip' }, [text])
    const name = (text) => el('span', { class: 'ui-coordinates-name' }, [text])
    const showOn = chip('On')
    const showOff = chip('Off')
    const show = el('div', { class: 'ui-coordinates-row', role: 'group', 'aria-label': 'Show' }, [name('Show'), showOn, showOff])
    const twoSides = chip('2 sides')
    const fourSides = chip('4 sides')
    const sides = el('div', { class: 'ui-coordinates-row', role: 'group', 'aria-label': 'Sides' }, [name('Sides'), twoSides, fourSides])

    const swatch = el('input', { type: 'color', class: 'ui-coordinates-swatch', 'aria-label': 'Colour' })
    const slider = el('input', { type: 'range', class: 'ui-coordinates-slider', 'aria-label': 'Size', title: SIZE_HINT, min: SIZE_MIN, max: SIZE_MAX, step: SIZE_STEP })
    const readout = el('span', { class: 'ui-coordinates-readout', 'aria-hidden': 'true' })
    const colourRow = el('div', { class: 'ui-coordinates-row' }, [name('Colour'), swatch])
    const sizeRow = el('div', { class: 'ui-coordinates-row' }, [name('Size'), slider, readout])

    const more = el('button', { type: 'button', class: 'ui-coordinates-more' }, ['More settings…'])
    const action = (text, attrs = {}) => el('button', { type: 'button', class: 'ui-coordinates-action', 'aria-describedby': 'ui-coordinates-why', ...attrs }, [text])
    // Why the picks are off, in words, since a disabled button takes no focus and no hover of its own.
    const why = el('p', { id: 'ui-coordinates-why', class: 'ui-coordinates-why', hidden: '' })
    const pick = action('Pick')
    const reset = action('Reset')
    const origin = el('div', { class: 'ui-coordinates-row ui-coordinates-picks', role: 'group', 'aria-label': 'Row 1, column 1' }, [name('Row 1, column 1'), pick, reset])

    // The range's buttons are named apart (Pick range, Reset range) for assistive tech, since the row above has a Pick and a Reset.
    const pickRange = action('Pick range')
    const resetRangeButton = action('Reset', { 'aria-label': 'Reset range' })
    const labelled = el('div', { class: 'ui-coordinates-row', role: 'group', 'aria-label': 'Labelled cells' }, [name('Labelled cells'), pickRange, resetRangeButton])

    const panel = el('div', { class: 'ui-coordinates-panel', role: 'group', 'aria-label': 'Board coordinates' }, [show, sides, colourRow, sizeRow, origin, labelled, why, more])
    const menu = el('wa-dropdown', { class: 'ui-coordinates-menu', placement: 'bottom-end' }, [arrow, panel])
    const split = el('span', { class: 'ui-coordinates-split' }, [toggle.node, menu])

    const controls = () => [showOn, showOff, twoSides, fourSides, swatch, slider, pick, reset, pickRange, resetRangeButton, more].filter((control) => !control.disabled)

    const focusFirstOnShow = () => menu.addEventListener('wa-after-show', () => controls()[0].focus(), { once: true })

    function showMenu () {
      const on = isWanted('coordinates')
      showOn.setAttribute('aria-pressed', String(on))
      showOff.setAttribute('aria-pressed', String(!on))
      const far = isWanted('farLabels')
      twoSides.setAttribute('aria-pressed', String(!far))
      fourSides.setAttribute('aria-pressed', String(far))
      slider.value = String(getLook('size'))
      readout.textContent = `${slider.value} px`
      swatch.value = pickerColour('ink')
      // The swatch says which value is in effect, as Settings' field does.
      swatch.title = `Colour: ${lookStateName('ink')}. The default colour is set in More settings.`
      // The picks and their Resets say why they are off, under the rows and on each button and its row.
      const refusal = pickRefusal()
      for (const button of [pick, reset, pickRange, resetRangeButton]) {
        button.disabled = refusal !== null
        button.title = refusal ?? ''
      }
      origin.title = refusal ?? ''
      labelled.title = refusal ?? ''
      why.textContent = refusal ?? ''
      why.hidden = refusal === null
    }

    // aria-pressed belongs on the button inside the Web Awesome host, which is the control assistive tech reads.
    async function showPressed () {
      await customElements.whenDefined('wa-button')
      await toggle.node.updateComplete
      const on = isWanted('coordinates')
      toggle.node.shadowRoot.querySelector('button').setAttribute('aria-pressed', String(on))
      toggle.node.classList.toggle('is-on', on)
    }

    // A hold that opened the menu and is released on the button also ends in a click, which is not a press on the button. Released anywhere
    // else it brings no click, so the flag is cleared once the release's own click, if any, has gone by.
    let held = false
    let holdTimer = null
    let lastPressWasOnBoard = false

    function openMenu (focusFirst) {
      // The button's tooltip is open while the pointer is on it, and would take the first Escape, which closes one popup at a time.
      document.querySelector(`wa-tooltip[for="${toggle.node.id}"]`)?.hide()
      showMenu()
      menu.open = true
      if (focusFirst) {
        focusFirstOnShow()
      }
    }

    const endHold = () => clearTimeout(holdTimer)
    toggle.node.addEventListener('pointerdown', (e) => {
      held = false
      if (e.button === 0) {
        holdTimer = setTimeout(() => {
          held = true
          const types = ['pointerup', 'pointercancel']
          const release = () => {
            types.forEach((type) => window.removeEventListener(type, release, true))
            setTimeout(() => { held = false })
          }
          types.forEach((type) => window.addEventListener(type, release, true))
          openMenu(false)
        }, HOLD_MS)
      }
    })
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
      toggle.node.addEventListener(type, endHold)
    }
    toggle.node.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      openMenu(false)
    })
    toggle.node.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
        e.preventDefault()
        openMenu(true)
      }
    })
    // The arrow's own click toggles the menu (Web Awesome's trigger rule); a key press on it, which clicks with no pointer, also takes the focus in.
    arrow.addEventListener('click', (e) => {
      if (!menu.open) {
        showMenu()
        if (e.detail === 0) {
          focusFirstOnShow()
        }
      }
    })

    showOn.addEventListener('click', () => chooseShown(true))
    showOff.addEventListener('click', () => chooseShown(false))
    function chooseShown (wanted) {
      setWanted('coordinates', wanted)
      showMenu()
    }

    twoSides.addEventListener('click', () => chooseSides(false))
    fourSides.addEventListener('click', () => chooseSides(true))
    function chooseSides (far) {
      setWanted('farLabels', far)
      showMenu()
    }

    // Each step draws and refits; the value is saved when the drag ends (a key's step ends at once, so it saves at once).
    slider.addEventListener('input', () => {
      const px = Number(slider.value)
      readout.textContent = `${px} px`
      previewSize(px)
    })
    slider.addEventListener('change', () => setLook('size', Number(slider.value)))
    slider.addEventListener('pointerdown', () => {
      // The release hands the keyboard back to the page, so the digit keys reach the puzzle.
      window.addEventListener('pointerup', () => setTimeout(() => slider.blur()), { once: true, capture: true })
    })

    swatch.addEventListener('input', () => {
      setLook('ink', swatch.value)
      showMenu()
    })

    pick.addEventListener('click', () => {
      menu.open = false
      startPick()
    })
    reset.addEventListener('click', () => {
      resetPick()
      menu.open = false
    })

    pickRange.addEventListener('click', () => {
      menu.open = false
      startRange()
    })
    resetRangeButton.addEventListener('click', () => {
      resetRange()
      menu.open = false
    })

    more.addEventListener('click', () => {
      menu.open = false
      window.uiSettings.open({ section: SETTINGS_SECTION, show: SETTINGS_SWITCH })
    })

    // Up and Down move between the controls, and Left and Right between the two chips; on the slider Left and Right step it.
    panel.addEventListener('keydown', (e) => {
      const all = controls()
      const from = e.composedPath().find((node) => all.includes(node))
      const vertical = { ArrowUp: -1, ArrowDown: 1 }[e.key]
      const pair = [[showOn, showOff], [twoSides, fourSides]].find((chips) => chips.includes(from))
      const sideways = pair && { ArrowLeft: pair[0], ArrowRight: pair[1] }[e.key]
      if (!from || (vertical === undefined && !sideways)) {
        return
      }
      e.preventDefault()
      e.stopPropagation()
      ;(sideways || all[(all.indexOf(from) + vertical + all.length) % all.length]).focus()
    })

    // A lost focus closes it: a focus that moves to something outside, not a blur to the page, which the slider's release is.
    menu.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !menu.contains(e.relatedTarget)) {
        menu.open = false
      }
    })
    document.addEventListener('pointerdown', (e) => {
      lastPressWasOnBoard = e.composedPath().some((node) => node.matches?.('.ui-card-board canvas'))
    }, true)
    menu.addEventListener('wa-after-hide', () => {
      const here = document.activeElement
      const lost = !here || here === document.body || menu.contains(here)
      if (lost && !lastPressWasOnBoard && !document.querySelector('wa-dialog[open]')) {
        toggle.node.focus()
      }
    })

    window.addEventListener(OPTION_EVENT, showPressed)
    bar.append(split)
    showPressed()
  })
})()
