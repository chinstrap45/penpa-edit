import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { browserUnderTest } from '../live/page.mjs'

describe('PENPA_BROWSER', () => {
  it('is Chromium when unset or empty', () => {
    assert.equal(browserUnderTest(undefined).name(), 'chromium')
    assert.equal(browserUnderTest('').name(), 'chromium')
  })
  it('is Firefox when it says firefox', () => {
    assert.equal(browserUnderTest('firefox').name(), 'firefox')
  })
  it('is an error for any other value', () => {
    for (const name of ['Firefox', 'webkit', 'chromium']) {
      assert.throws(() => browserUnderTest(name), { message: new RegExp(`PENPA_BROWSER.*${name}`) })
    }
  })
})
