// Links that broke boot (audit C3, C4): each loads the puzzle, or opens the editor, or shows an error dialog.
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

async function linkWithSource (source) {
  const { context, page } = await openPenpa(browser(), '')
  const hash = await page.evaluate((s) => {
    document.getElementById('saveinfosource').value = s
    return pu.maketext().split('#')[1]
  }, source)
  await context.close()
  return `#${hash}`
}

const sourceOf = (page) => page.evaluate(() => document.getElementById('saveinfosource').value)

describe('a bad link', () => {
  it('loads the puzzle when a tracking parameter precedes the hash', async () => {
    const source = 'https://example.com/puzzle'
    const link = await linkWithSource(source)
    const { context, page } = await openPenpa(browser(), `?fbclid=x${link}`)
    await settleTo(() => sourceOf(page), source)
    await context.close()
  })

  it('opens the editor when the link is only a tracking parameter', async () => {
    const { context, page } = await openPenpa(browser(), '?utm_source=x')
    const state = () => page.evaluate(() => ({ dialog: Boolean(document.querySelector('.swal2-container')), mode: pu.mmode }))
    await settleTo(state, { dialog: false, mode: '' })
    await context.close()
  })

  it('round-trips a Source field holding a comma', async () => {
    const source = 'https://example.com/a,b'
    const link = await linkWithSource(source)
    const { context, page } = await openPenpa(browser(), link)
    await settleTo(() => sourceOf(page), source)
    await context.close()
  })

  it('shows an error dialog for a truncated link', async () => {
    const link = await linkWithSource('')
    const { context, page } = await openPenpa(browser(), link.slice(0, link.length - 40))
    const shown = () => page.evaluate(() => Boolean(document.querySelector('.swal2-icon-error')))
    await settleTo(shown, true)
    await context.close()
  })
})

async function linkWithHeader (edit) {
  const { context, page } = await openPenpa(browser(), '')
  const hash = await page.evaluate((editSource) => {
    const lines = decrypt_data(pu.maketext().split('p=')[1].split('&')[0]).split('\n')
    const header = lines[0].split(',')
    // eslint-disable-next-line no-new-func -- runs the page's own edit source
    new Function('header', editSource)(header)
    lines[0] = header.join(',')
    return '#m=edit&p=' + encrypt_data(lines.join('\n'))
  }, edit)
  await context.close()
  return hash
}

describe('the solve link of a one-row Firefly', () => {
  it('boots a page holding the one-row board, 11 columns by 2 rows with the Firefly padding', async () => {
    const { context: first, page: blank } = await openPenpa(browser(), '')
    const hash = await blank.evaluate(async () => {
      await import_url('https://puzz.link/p?firefly/10/1/4.h0./')
      return pu.maketext_solve().split('#')[1]
    })
    await first.close()
    const { context, page } = await openPenpa(browser(), `#${hash}`)
    await settleTo(() => page.evaluate(() => [pu.nx, pu.ny]), [11, 2])
    await context.close()
  })
})

describe('a link whose board cannot be built', () => {
  it('shows the size error and opens the editor', async () => {
    const link = await linkWithHeader("header[1] = '101'")
    const { context, page } = await openPenpa(browser(), link)
    const state = () => page.evaluate(() => ({ dialog: Boolean(document.querySelector('.swal2-icon-error')), size: [pu.nx, pu.ny] }))
    await settleTo(state, { dialog: true, size: [10, 10] })
    await context.close()
  })

  it('shows the size error when the spaces fill more than the board', async () => {
    const { context, page } = await openPenpa(browser(), '')
    const hash = await page.evaluate(() => {
      const lines = decrypt_data(pu.maketext().split('p=')[1].split('&')[0]).split('\n')
      lines[1] = '[6,6,0,0]'
      return '#m=edit&p=' + encrypt_data(lines.join('\n'))
    })
    await context.close()
    const { context: second, page: reopened } = await openPenpa(browser(), hash)
    const shown = () => reopened.evaluate(() => Boolean(document.querySelector('.swal2-icon-error')))
    await settleTo(shown, true)
    await second.close()
  })
})
