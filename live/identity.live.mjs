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

describe('the page head', () => {
  for (const [name, options] of PAGES) {
    // The file's own title is what a tab shows before the scripts run, which then set it again.
    it(`${name} is titled chinstrap45 in the file as served`, () => {
      const source = readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8')
      assert.equal(source.match(/<title>(.*)<\/title>/)[1], 'chinstrap45')
    })

    it(`${name} names chinstrap45 and the fork's address, and nothing of swaroopg92 or Penpa+, in its title and share meta`, async (t) => {
      const { context, page } = await openPenpa(browser(), name === 'solve.html' ? AKARI_SOLVE : '', { served: true, ...options })
      t.after(() => context.close())
      const head = await page.evaluate(headIdentity)
      assert.equal(head.title.includes('chinstrap45'), true, `title: ${head.title}`)
      const byName = Object.fromEntries(head.metas)
      assert.equal(byName['og:title'], 'chinstrap45')
      assert.equal(byName['twitter:title'], 'chinstrap45')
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

describe('the review page head', () => {
  it('names chinstrap45 in the tab title', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    t.after(() => context.close())
    await page.goto(new URL('gallery.html', page.url()).href)
    assert.equal(await page.title(), 'chinstrap45 review')
  })
})
