// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, iconButton, onDeskReady } = window.uiKit

  const CARDS_ICON = '<rect x="1.8" y="2.2" width="5.2" height="11.6" rx="1.2"/><rect x="9" y="2.2" width="5.2" height="5" rx="1.2"/>' +
        '<rect x="9" y="9.2" width="5.2" height="4.6" rx="1.2"/>'
  const RESET_VALUE = 'reset-layout'

  onDeskReady(({ corners, closeButtons, closeableCards, isCardClosed, isCardEmpty, setCardClosed, resetLayout, onCardAdded }) => {
    const trigger = iconButton(CARDS_ICON, 'Cards', () => {})
    trigger.node.setAttribute('slot', 'trigger')
    const newItem = ([id, title]) => el('wa-dropdown-item', { type: 'checkbox', value: id }, [title])
    const items = closeableCards.map(newItem)
    const divider = el('wa-divider')
    const menu = el('wa-dropdown', {}, [trigger.node, ...items, divider,
      el('wa-dropdown-item', { value: RESET_VALUE }, ['Reset layout'])])
    // Read as the menu opens, since Recent gains and loses its chips while it is shut.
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
      // Web Awesome has already flipped the box. preventDefault keeps the menu open, for several cards in one visit.
      e.preventDefault()
      setCardClosed(item.value, !item.checked)
    })

    const watchClose = (id, button) => button.addEventListener('click', (e) => {
      setCardClosed(id, true)
      // detail 0 is a key press: the keyboard user lands on the control that brings the card back.
      if (e.detail === 0) {
        trigger.node.focus()
      }
    })
    Object.entries(closeButtons).forEach(([id, button]) => watchClose(id, button))
    onCardAdded(([id, title], button) => {
      const item = newItem([id, title])
      items.push(item)
      divider.before(item)
      watchClose(id, button)
    })

    corners.right.append(menu)
  })
})()
