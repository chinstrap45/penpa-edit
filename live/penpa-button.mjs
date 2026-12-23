// The link the solve page's Penpa+ button sends to upstream's site.
import { openSolvePage, shadeInPage, typeDigitInPage, UPSTREAM_PAGE } from './page.mjs'

// Opens `link` on the solve page, enters `digit` in cell `digitCell` and shades `shadedCell`, presses the Penpa+ button, and returns the
// `#` part of the address it went to (the network is stubbed, so upstream's page is not loaded).
export async function linkOfPenpaButton (browser, link, { digitCell, digit, shadedCell }) {
  const { context, page } = await openSolvePage(browser, link, { served: true })
  try {
    await page.evaluate(typeDigitInPage, { index: digitCell, digit })
    await page.evaluate(shadeInPage, shadedCell)
    await page.getByRole('button', { name: 'Penpa+', exact: true }).click()
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    return new URL(page.url()).hash
  } finally {
    await context.close()
  }
}
