// The Redirect script's frozen handover (`userscript/`), not the script sudokupad-scripts holds. Tampermonkey cannot run headless, so
// it is injected at document start; `test/userscript.test.mjs` holds its bytes.
import { readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import { FORK_URL, REDIRECT_SCRIPT, UPSTREAM_URL } from '../test/redirect-urls.mjs'
import { AKARI_SOLVE, openPenpa, serveDocs, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

describe('an upstream solve link with the Redirect script\'s handover', () => {
  let opened
  before(async () => {
    opened = await openPenpa(browser(), '', {
      url: UPSTREAM_URL + AKARI_SOLVE,
      setup: async (context) => {
        await serveDocs(context, FORK_URL)
        await context.addInitScript(readFileSync(REDIRECT_SCRIPT, 'utf8'))
      }
    })
  })
  after(async () => { await opened?.context.close() })

  it('lands on solve.html with the same puzzle loaded', async () => {
    const { page } = opened
    const expected = { url: FORK_URL + 'solve.html' + AKARI_SOLVE, mode: 'solve', clues: 13 }
    const read = () => page.evaluate(() => ({ url: location.href, mode: pu.mmode, clues: Object.keys(pu.pu_q.number).length }))
    await settleTo(read, expected)
  })
})
