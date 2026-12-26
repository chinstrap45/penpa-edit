// The Board card's View menu: how the board is shown. A popover, since a menu holds only items and this one has a row of zoom buttons.
(function () {
  'use strict'

  const { el, isReopened, stepFocus } = window.uiKit

  const KEY_STEPS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }

  function create (zoom) {
    const trigger = el('wa-button', { id: 'ui-view-button', appearance: 'filled', variant: 'neutral', size: 's', 'with-caret': '' }, ['View'])
    const zoomRow = el('div', { class: 'ui-zoom', role: 'group', 'aria-label': 'Zoom' },
      [el('span', { class: 'ui-zoom-name', 'aria-hidden': 'true' }, ['Zoom']), zoom.out, zoom.in, zoom.fit])
    const panel = el('div', { class: 'ui-view-panel' }, [zoomRow])
    const menu = el('wa-popover', { class: 'ui-view-menu', for: trigger.id, placement: 'bottom-end', distance: 4, 'without-arrow': '' }, [panel])
    const node = el('div', { class: 'ui-view' }, [trigger, menu])

    menu.addEventListener('wa-show', (e) => {
      if (e.target === menu) {
        // The popover has no way to name its dialog.
        menu.dialog.ariaLabel = 'View'
        // Set any earlier, the browser would focus it as the page loads, which a framed page logs as an error.
        zoom.out.autofocus = true
      }
    })
    // Web Awesome closes every open popover as one opens, the one that holds it included.
    let isHeld = false
    menu.addEventListener('wa-hide', (e) => {
      if (e.target === menu && isHeld) {
        isHeld = false
        e.preventDefault()
      }
    })
    menu.addEventListener('wa-after-hide', (e) => {
      if (e.target === menu) {
        isReopened(menu)
      }
    })
    panel.addEventListener('keydown', (e) => {
      const controls = [...panel.querySelectorAll('wa-button, button, input')].filter((control) => control.closest('wa-popover') === menu && !control.disabled)
      stepFocus(e, controls, KEY_STEPS[e.key])
    })
    // A focus moved outside closes it, not a blur to the page, which a zoom button's release is.
    node.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !node.contains(e.relatedTarget)) {
        menu.open = false
      }
    })
    // Web Awesome waits for a click, which a right press or a drag never makes.
    document.addEventListener('pointerdown', (e) => {
      if (!node.contains(e.target)) {
        menu.open = false
      }
    }, true)

    return {
      node,
      trigger,
      add: (row) => panel.append(row),
      close: () => { menu.open = false },
      isOpen: () => menu.open,
      // Called as a popover inside it opens.
      stayOpen: () => { isHeld = true }
    }
  }

  window.viewMenu = { create }
})()
