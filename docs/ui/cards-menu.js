// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, iconButton, onDeskReady } = window.uiKit

  const CARDS_ICON = '<rect x="1.8" y="2.2" width="5.2" height="11.6" rx="1.2"/><rect x="9" y="2.2" width="5.2" height="5" rx="1.2"/>' +
        '<rect x="9" y="9.2" width="5.2" height="4.6" rx="1.2"/>'
  const RESET_VALUE = 'reset-layout'

  onDeskReady(({ bar, closeButtons, closeableCards, isCardClosed, isCardEmpty, setCardClosed, resetLayout, onCardAdded }) => {
    const trigger = iconButton(CARDS_ICON, 'Cards', () => {})
    trigger.node.setAttribute('slot', 'trigger')
    const newItem = ([id, title]) => el('wa-dropdown-item', { type: 'checkbox', value: id }, [title])
    const items = closeableCards.map(newItem)
    const divider = el('wa-divider')
    const menu = el('wa-dropdown', {}, [trigger.node, ...items, divider,
      el('wa-dropdown-item', { value: RESET_VALUE }, ['Reset layout'])])
    // A card with nothing to show is greyed out and unticked, whether or not the solver has closed it; read as the menu
    // opens, since Recent gains and loses its chips while it is shut.
    menu.addEventListener('wa-show', () => items.forEach((item) => {
      item.disabled = isCardEmpty(item.value)
      item.checked = !item.disabled && !isCardClosed(item.value)
    }))
    menu.addEventListener('wa-select', (e) => {
      const { item } = e.detail
      if (item.value === RESET_VALUE) {
        resetLayout()
        return
      }
      // Web Awesome has already flipped the box. The menu stays open, so several cards are shown or hidden in one visit.
      e.preventDefault()
      setCardClosed(item.value, !item.checked)
    })

    const watchClose = (id, button) => button.addEventListener('click', (e) => {
      setCardClosed(id, true)
      // A key press closed it, so the keyboard user stands on the control that brings it back; a mouse click hands the
      // keyboard back to the board (keys.js).
      if (e.detail === 0) {
        trigger.node.focus()
      }
    })
    Object.entries(closeButtons).forEach(([id, button]) => watchClose(id, button))
    // A card another script adds goes last of the cards, above Reset layout.
    onCardAdded(([id, title], button) => {
      const item = newItem([id, title])
      items.push(item)
      divider.before(item)
      watchClose(id, button)
    })

    bar.append(menu)
  })
})()
