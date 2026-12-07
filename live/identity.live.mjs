import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, openPenpa, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const FORK_ADDRESS = 'https://chinstrap45.github.io/penpa-edit/'
const PAGES = [['index.html', { solve: false }], ['solve.html', { solve: true }]]

function headIdentity () {
  const metas = [...document.head.querySelectorAll('meta')]
    .map((m) => [m.getAttribute('property') ?? m.getAttribute('name'), m.content])
    .filter(([name]) => /^(og|twitter):/.test(name))
  return { title: document.title, metas }
}

// The file's own title is what a tab shows before any script runs.
describe('the title in the file as served', () => {
  for (const [name, title] of [['index.html', 'chinstrap45'], ['solve.html', 'chinstrap45'], ['gallery.html', 'chinstrap45 review']]) {
    it(`${name} is titled "${title}"`, () => {
      const source = readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8')
      assert.equal(source.match(/<title>(.*)<\/title>/)[1], title)
    })
  }
})

describe('the page head', () => {
  for (const [name, options] of PAGES) {
    it(`${name} names chinstrap45 and the fork's address, and nothing of swaroopg92 or Penpa+, in its title and share meta; the embed title reads "Penpa (chinstrap45)"`, async (t) => {
      const { context, page } = await openPenpa(browser(), name === 'solve.html' ? AKARI_SOLVE : '', { served: true, ...options })
      t.after(() => context.close())
      const head = await page.evaluate(headIdentity)
      assert.equal(head.title.includes('chinstrap45'), true, `title: ${head.title}`)
      const byName = Object.fromEntries(head.metas)
      assert.equal(byName['og:title'], 'Penpa (chinstrap45)')
      assert.equal(byName['twitter:title'], 'Penpa (chinstrap45)')
      assert.equal(byName['og:url'], FORK_ADDRESS)
      assert.equal(byName['twitter:url'], FORK_ADDRESS)
      assert.equal(byName['twitter:domain'], 'chinstrap45.github.io')
      assert.doesNotMatch(JSON.stringify(head), /swaroop|Penpa\+/i)
      assert.doesNotMatch(JSON.stringify(head), /ChinStrap/)
    })
  }
})

describe('a popup', () => {
  for (const [name, options] of PAGES) {
    for (const [kind, want] of [['errorMsg', 'That didn’t work'], ['infoMsg', 'Good to know']]) {
      it(`${kind} on ${name} is titled "${want}", with nothing of Swaroop's`, async (t) => {
        const { context, page } = await openPenpa(browser(), name === 'solve.html' ? AKARI_SOLVE : '', { served: true, ...options })
        t.after(() => context.close())
        await page.evaluate((fn) => window[fn]('A message'), kind)
        const title = () => page.locator('.swal2-title').textContent()
        await settleTo(title, want)
        assert.doesNotMatch(await page.locator('.swal2-popup').textContent(), /swaroop/i)
      })
    }
  }
})

describe('the puzzle title', () => {
  it('ends the tab title with chinstrap45, not Penpa+', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    t.after(() => context.close())
    const title = await page.evaluate(() => { document.getElementById('saveinfotitle').value = 'Mine'; update_title(); return document.title })
    assert.equal(title, 'Mine - chinstrap45')
  })
})
