import { openSolvePage, shadeInPage, typeDigitInPage, UPSTREAM_PAGE, chooseAction } from './page.mjs'

// The `#` part of the address the Penpa+ button goes to after the entries; the network is stubbed, so upstream's page is not loaded.
export async function linkOfPenpaButton (browser, link, { digitCell, digit, shadedCell }) {
  const { context, page } = await openSolvePage(browser, link, { served: true })
  try {
    await page.evaluate(typeDigitInPage, { index: digitCell, digit })
    await page.evaluate(shadeInPage, shadedCell)
    await chooseAction(page, 'Open in Penpa+')
    await page.waitForURL(UPSTREAM_PAGE, { waitUntil: 'commit' })
    return new URL(page.url()).hash
  } finally {
    await context.close()
  }
}
