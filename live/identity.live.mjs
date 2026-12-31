import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, openPenpa, PENPA_ORIGIN, retitleInPage, SITE_NAME, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const FORK_ADDRESS = 'https://chinstrap45.github.io/penpa-edit/'
const PAGES = [['the engine page', { solve: false }], ['solve.html', { solve: true }]]
const SELF = { 'index.html': [FORK_ADDRESS, SITE_NAME], 'solve.html': [`${FORK_ADDRESS}solve.html`, SITE_NAME], 'edit.html': [`${FORK_ADDRESS}edit.html`, `Setter - ${SITE_NAME}`], 'phone.html': [`${FORK_ADDRESS}phone.html`, SITE_NAME] }

function headIdentity () {
  const metas = [...document.head.querySelectorAll('meta')]
    .map((m) => [m.getAttribute('property') ?? m.getAttribute('name'), m.content])
    .filter(([name]) => /^(og|twitter):/.test(name))
  return { title: document.title, metas }
}

// The file's own title is what a tab shows before any script runs.
describe('the title in the file as served', () => {
  for (const [name, title] of [['index.html', SITE_NAME], ['solve.html', SITE_NAME], ['edit.html', `Setter - ${SITE_NAME}`], ['phone.html', SITE_NAME], ['gallery.html', `${SITE_NAME} review`], ['finger-test.html', `${SITE_NAME} finger test`]]) {
    it(`${name} is titled "${title}"`, () => {
      const source = readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8')
      assert.equal(source.match(/<title>(.*)<\/title>/)[1], title)
    })
  }
})

describe('the page head', () => {
  for (const [name, options] of [['index.html', { url: `${PENPA_ORIGIN}/index.html`, ready: () => true }], PAGES[1], ['edit.html', { edit: true }], ['phone.html', { phone: true }]]) {
    it(`${name} ends its title with "${SITE_NAME}" and previews a link as it, gives its own address, and has nothing of swaroopg92 or Penpa+`, async (t) => {
      const { context, page } = await openPenpa(browser(), name === 'solve.html' ? AKARI_SOLVE : '', { served: true, ...options })
      t.after(() => context.close())
      const head = await page.evaluate(headIdentity)
      // A puzzle with a title or an author puts it before the name.
      assert.equal(head.title.endsWith(SITE_NAME), true, `title: ${head.title}`)
      const byName = Object.fromEntries(head.metas)
      const [address, title] = SELF[name]
      assert.equal(byName['og:title'], title)
      assert.equal(byName['twitter:title'], title)
      assert.equal(byName['og:url'], address)
      assert.equal(byName['twitter:url'], address)
      assert.equal(byName['twitter:domain'], 'chinstrap45.github.io')
      assert.doesNotMatch(JSON.stringify(head), /swaroop|Penpa\+/i)
      assert.doesNotMatch(JSON.stringify(head), /ChinStrap/)
    })
  }
})

describe('a popup', () => {
  for (const [name, options] of PAGES) {
    for (const [kind, want] of [['errorMsg', "That didn't work"], ['infoMsg', 'Good to know']]) {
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
  it('ends the tab title with the site name, not Penpa+', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    t.after(() => context.close())
    const title = await page.evaluate(retitleInPage, 'Mine')
    assert.equal(title, `Mine - ${SITE_NAME}`)
  })
})
