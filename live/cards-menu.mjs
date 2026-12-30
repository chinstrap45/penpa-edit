// Reaching the solve page's Cards menu. Not a check itself, so `live/**/*.live.mjs` skips it.
import { pointerAway } from './page.mjs'
import { settleTo } from './settle.mjs'

// In the Cards menu's order.
export const CLOSEABLE_CARDS = ['Mouse', 'Pinned', 'Mode', 'Recent']

export const cardsMenuItem = (page, name) => page.getByRole('menuitemcheckbox', { name, exact: true })

export async function openCardsMenu (page) {
  // The tooltip of the right column's top × can reach over Cards.
  await pointerAway(page)
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await cardsMenuItem(page, CLOSEABLE_CARDS[0]).waitFor()
}

export async function readCardsMenu (page) {
  await openCardsMenu(page)
  const items = await page.locator('wa-dropdown[open] wa-dropdown-item').evaluateAll((nodes) =>
    nodes.map((node) => ({ name: node.textContent.trim(), type: node.type, disabled: node.disabled, checked: node.checked })))
  await closeCardsMenu(page)
  return items
}

export async function closeCardsMenu (page) {
  const item = cardsMenuItem(page, CLOSEABLE_CARDS[0])
  // Escape again while the menu is still there: one pressed as it opens can be lost, seen in Firefox on a slow runner.
  await settleTo(async () => {
    if (await item.isVisible()) await page.keyboard.press('Escape')
    return item.isVisible()
  }, false, 'the Cards menu closes', { patient: true })
}

export async function toggleInCardsMenu (page, name) {
  await openCardsMenu(page)
  await cardsMenuItem(page, name).click()
  await closeCardsMenu(page)
}
