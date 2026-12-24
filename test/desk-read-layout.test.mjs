// The desk's reading of a stored layout (docs/ui/desk.js), run in Node with no page: a value it did not write is none.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadScripts, memoryStorage, plain } from './ui-sandbox.mjs'

function readLayout (layout) {
  const { sandbox, warnings } = loadScripts(['js/settings_store.js', 'ui/ui-kit.js', 'ui/desk.js'], {
    localStorage: memoryStorage(), engine: { isSetterPage: false, ready: new Promise(() => {}) }
  })
  sandbox.settingsStore.set('layout', layout)
  return { read: plain(sandbox.deskLayout.readLayout()), warnings }
}

const DEFAULT_ORDER = { left: ['rules', 'mouse'], right: ['pins', 'mode', 'recent'] }

describe('a stored layout the desk did not write', () => {
  it('gives no width that is not a number above zero', () => {
    assert.deepEqual(readLayout({ left: 'wide', right: -5 }).read.widths, {})
    assert.deepEqual(readLayout({ left: 500, right: 0 }).read.widths, { left: 500 })
  })

  for (const [what, cards] of [
    ['a built-in card twice', { left: ['rules', 'mouse', 'rules'], right: ['pins', 'mode', 'recent'] }],
    ['no place for a built-in card', { left: ['rules'], right: ['pins', 'mode', 'recent'] }],
    ['an added card twice', { left: ['rules', 'mouse', 'extra'], right: ['pins', 'mode', 'recent', 'extra'] }]
  ]) {
    it(`is read as none, with a warning, when its card order holds ${what}`, () => {
      const { read, warnings } = readLayout({ left: 500, cards })
      assert.deepEqual(read.widths, {})
      assert.deepEqual(read.order, DEFAULT_ORDER)
      assert.equal(read.savedOrder, undefined)
      assert.ok(warnings.some((w) => w.includes('setting layout')), `${warnings}`)
    })
  }

  it('is read as none, with a warning, when it is no object', () => {
    const { read, warnings } = readLayout('left')
    assert.deepEqual(read.widths, {})
    assert.deepEqual(read.order, DEFAULT_ORDER)
    assert.ok(warnings.some((w) => w.includes('setting layout')), `${warnings}`)
  })
})
