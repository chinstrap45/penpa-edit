import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { inFirefox, LEFT_OUT, TESTS } from '../live/firefox.mjs'
import { inWebKit, LEFT_OUT as WEBKIT_LEFT_OUT, TESTS as WEBKIT_TESTS } from '../live/webkit.mjs'
import { browserUnderTest } from '../live/page.mjs'

describe('PENPA_BROWSER', () => {
  it('is Chromium when unset or empty', () => {
    assert.equal(browserUnderTest(undefined).name(), 'chromium')
    assert.equal(browserUnderTest('').name(), 'chromium')
  })
  it('is Firefox when it says firefox', () => {
    assert.equal(browserUnderTest('firefox').name(), 'firefox')
  })
  it('is WebKit when it says webkit', () => {
    assert.equal(browserUnderTest('webkit').name(), 'webkit')
  })
  it('is an error for any other value', () => {
    for (const name of ['Firefox', 'WebKit', 'chromium']) {
      assert.throws(() => browserUnderTest(name), { message: new RegExp(`PENPA_BROWSER.*${name}`) })
    }
  })
})

const ROOT = fileURLToPath(new URL('..', import.meta.url))

// The files `run-live.mjs` would run, with `PENPA_BROWSER` as given.
function listed (browser) {
  const env = { ...process.env, PENPA_BROWSER: browser }
  return execFileSync(process.execPath, ['live/run-live.mjs', '--list'], { cwd: ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')
}

describe('the Firefox run', () => {
  it('is every live file but those live/firefox.mjs leaves out, each of which exists and has a reason', () => {
    const all = listed('')
    for (const [file, reason] of Object.entries(LEFT_OUT)) {
      assert.ok(all.includes(file), `${file} is a live file`)
      assert.equal(typeof reason, 'string', file)
    }
    assert.deepEqual(listed('firefox'), all.filter((file) => !Object.hasOwn(LEFT_OUT, file)))
  })

  it('marks a test that fails or cannot run there, in Firefox only, each known failure by its ticket', (t) => {
    const was = process.env.PENPA_BROWSER
    t.after(() => { if (was === undefined) delete process.env.PENPA_BROWSER; else process.env.PENPA_BROWSER = was })
    for (const [key, mark] of Object.entries(TESTS)) {
      assert.match(mark.todo ?? mark.skip, mark.todo ? /^#\d+: / : /./, key)
      process.env.PENPA_BROWSER = 'firefox'
      assert.deepEqual(inFirefox(key), mark)
      process.env.PENPA_BROWSER = ''
      assert.deepEqual(inFirefox(key), {})
    }
    assert.throws(() => inFirefox('no-such-test'), /no-such-test/)
  })
})

describe('the WebKit run', () => {
  it('is the phone page\'s live files, but any live/webkit.mjs leaves out, each with a reason', () => {
    const phone = listed('').filter((file) => /^live\/phone[^/]*\.live\.mjs$/.test(file))
    assert.ok(phone.length > 0)
    for (const [file, reason] of Object.entries(WEBKIT_LEFT_OUT)) {
      assert.ok(phone.includes(file), `${file} is a phone live file`)
      assert.equal(typeof reason, 'string', file)
    }
    assert.deepEqual(listed('webkit'), phone.filter((file) => !Object.hasOwn(WEBKIT_LEFT_OUT, file)))
  })

  it('marks a test that cannot run there, in WebKit only, with why', (t) => {
    const was = process.env.PENPA_BROWSER
    t.after(() => { if (was === undefined) delete process.env.PENPA_BROWSER; else process.env.PENPA_BROWSER = was })
    for (const [key, mark] of Object.entries(WEBKIT_TESTS)) {
      assert.match(mark.todo ?? mark.skip, mark.todo ? /^#\d+: / : /./, key)
      process.env.PENPA_BROWSER = 'webkit'
      assert.deepEqual(inWebKit(key), mark)
      process.env.PENPA_BROWSER = ''
      assert.deepEqual(inWebKit(key), {})
    }
    assert.throws(() => inWebKit('no-such-test'), /no-such-test/)
  })
})
