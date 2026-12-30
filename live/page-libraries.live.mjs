// The libraries each page loads (#1313): TinyColor alone, neither jQuery nor the Spectrum picker, and a clock that needs neither.
// Live, since only a real page asks for scripts and shows the clock. The clock is driven by `sw_timer`: the engine page has no button for it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, openPenpa, openPhonePage, openSolvePage, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const ZERO = '00:00:00:00:0'

describe('the scripts and the clock on every page (#1313)', () => {
  // Every script the page asks for, from its first request on.
  const watched = async (open) => {
    const asked = []
    const opened = await open((context) => context.on('request', (request) => asked.push(request.url())))
    return { ...opened, asked }
  }
  const PAGES = {
    'the solve page': (setup) => openSolvePage(browser(), AKARI_SOLVE, { served: true, setup }),
    'the Setter page': (setup) => openPenpa(browser(), '', { edit: true, served: true, setup }),
    'the phone page': (setup) => openPhonePage(browser(), AKARI_SOLVE, { setup }),
    'the engine page': (setup) => openPenpa(browser(), '', { served: true, setup })
  }
  for (const [name, open] of Object.entries(PAGES)) {
    it(`${name} asks for TinyColor and neither jQuery nor Spectrum, and its clock runs, pauses and resets`, async (t) => {
      const { context, page, asked } = await watched(open)
      t.after(() => context.close())
      assert.ok(asked.some((url) => /\/js\/libs\/tinycolor\.js/.test(url)), 'TinyColor is asked for')
      assert.deepEqual(asked.filter((url) => /jquery|spectrum/i.test(url)), [])
      const text = () => page.evaluate(() => document.getElementById('timer').textContent)
      await page.evaluate(() => {
        sw_timer.stop()
        sw_timer.start({ precision: 'secondTenths' })
      })
      // The text is written once a second, so the wait outlasts settle's one second for a value that has not moved.
      await settleTo(async () => (await text()) !== ZERO, true, 'the clock runs', { patient: true })
      await page.evaluate(() => sw_timer.pause())
      const held = await text()
      assert.notEqual(held, ZERO)
      assert.equal(await page.evaluate(() => sw_timer.isPaused()), true)
      assert.equal(await text(), held, 'the paused clock shows its time')
      await page.evaluate(() => sw_timer.reset())
      await settleTo(text, ZERO, 'the clock is back at zero')
    })
  }
})
