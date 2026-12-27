// How the board is shown: controls at the end of the Board card's header, or in its View menu where the header has no room for them.
// The menu is a popover, since a menu holds only items and this one has a row of zoom buttons. The same nodes move between the two,
// so each control behaves alike in both.
(function () {
  'use strict'

  const { BOX_SLACK_PX, el, isCut, managePopover, stepFocus } = window.uiKit

  const KEY_STEPS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }

  function create (zoom) {
    const trigger = el('wa-button', { id: 'ui-view-button', appearance: 'filled', variant: 'neutral', size: 's', 'with-caret': '' }, ['View'])
    const zoomRow = el('div', { class: 'ui-zoom', role: 'group', 'aria-label': 'Zoom' },
      [el('span', { class: 'ui-zoom-name', 'aria-hidden': 'true' }, ['Zoom']), zoom.out, zoom.in, zoom.fit])
    const panel = el('div', { class: 'ui-view-panel' }, [zoomRow])
    const menu = el('wa-popover', { class: 'ui-view-menu', for: trigger.id, placement: 'bottom-end', distance: 4, 'without-arrow': '' }, [panel])
    const inline = el('div', { class: 'ui-view-inline' }, [el('span', { class: 'ui-head-divider', 'aria-hidden': 'true' })])
    const node = el('div', { class: 'ui-view' }, [inline, trigger, menu])
    // In the order the menu lists them. One that `stays` never goes to the header.
    const rows = [{ row: zoomRow }]
    let isInline = false

    managePopover(menu, { name: 'View', holder: node, trigger, first: zoom.out })
    // Web Awesome closes every open popover as one opens, the one that holds it included.
    let isHeld = false
    menu.addEventListener('wa-hide', (e) => {
      if (e.target === menu && isHeld) {
        isHeld = false
        e.preventDefault()
      }
    })
    // The controls of the menu or the header's end that take the focus, not those of a menu inside.
    const controlsIn = (holder) => [...holder.querySelectorAll('wa-button, button, input')]
      .filter((control) => !control.closest('wa-popover:not(.ui-view-menu)') && !control.disabled)
    panel.addEventListener('keydown', (e) => stepFocus(e, controlsIn(panel), KEY_STEPS[e.key]))

    // A moved node loses the focus, so it is given back: to the same control where that is on show, else to View.
    function place (toInline) {
      const moved = rows.filter(({ stays }) => !stays)
      const focused = document.activeElement
      const row = moved.find(({ row }) => row.contains(focused))?.row
      const popover = row && focused.closest('wa-popover:not(.ui-view-menu)')
      // A popover moved while open is left half drawn.
      moved.forEach(({ row }) => row.querySelectorAll('wa-popover').forEach((open) => { open.open = false }))
      isInline = toInline
      if (toInline) {
        inline.append(...moved.map(({ row }) => row))
      } else {
        // Back in the order they were added, around the rows that stayed.
        rows.reduceRight((next, { row }) => {
          if (row.parentElement !== panel) panel.insertBefore(row, next)
          return row
        }, null)
      }
      const isEmpty = toInline && moved.length === rows.length
      inline.hidden = !toInline
      trigger.hidden = isEmpty
      if (isEmpty) menu.open = false
      if (row) {
        menu.open = false
        const same = popover ? row.querySelector('#' + popover.getAttribute('for')) : focused
        ;(toInline ? same : trigger).focus()
        if (toInline && popover) {
          // Once it has finished hiding, its own close moves the focus to another control of the row.
          popover.addEventListener('wa-after-hide', () => {
            if (!popover.open && row.contains(document.activeElement)) {
              same.focus()
            }
          }, { once: true })
        }
      } else if (isEmpty && focused === trigger) {
        controlsIn(inline)[0].focus()
      }
    }

    // What the tool's place holds is cut, or pushed out of it, or the place is gone.
    const isToolCut = (tool) => tool.offsetParent === null || [...tool.children].some((child) => child.offsetParent !== null &&
      (child.getBoundingClientRect().left < tool.getBoundingClientRect().left - BOX_SLACK_PX ||
        [child, ...child.querySelectorAll('.ui-tool-text')].some(isCut)))

    // `head` is the Board card's header, `left` its left part and `tool` the place of the tool's name.
    function watch ({ head, left, tool }) {
      const scale = () => parseFloat(getComputedStyle(head).getPropertyValue('--ui-text-scale'))
      // The header's width the controls take, per text scale, as last measured there: in the menu they are drawn otherwise.
      let widthPerScale = 0
      // View gives up its place only if nothing stays in it.
      const hasRoom = () => tool.clientWidth + (rows.some(({ stays }) => stays) ? 0 : trigger.offsetWidth) -
        [...tool.children].reduce((sum, child) => sum + child.offsetWidth, 0) >= widthPerScale * scale()
      function fit () {
        if (!isInline) {
          // A pick's prompt is short-lived: the controls do not come out for it.
          if (tool.offsetParent === null || tool.querySelector('.ui-pick-line:not([hidden])') || !hasRoom()) {
            return
          }
          place(true)
        }
        widthPerScale = inline.offsetWidth / scale()
        if (isToolCut(tool)) {
          place(false)
        }
      }
      // In the next frame: a size changed inside a ResizeObserver's own callback is reported as a page error.
      const sizes = new ResizeObserver(() => requestAnimationFrame(fit))
      ;[head, left, inline].forEach((part) => sizes.observe(part))
      new MutationObserver(fit).observe(tool, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] })
      place(true)
      fit()
    }

    return {
      node,
      trigger,
      // `stays`: the header has no room for this row, so it is in the menu alone.
      add: (row, { stays = false } = {}) => {
        rows.push({ row, stays })
        ;(isInline && !stays ? inline : panel).append(row)
        trigger.hidden = isInline && !rows.some((other) => other.stays)
      },
      watch,
      close: () => { menu.open = false },
      isOpen: () => menu.open,
      isInline: () => isInline,
      // Called as a popover inside it opens.
      stayOpen: () => { isHeld = menu.open }
    }
  }

  window.viewMenu = { create }
})()
