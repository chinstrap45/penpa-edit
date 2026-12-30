// The desk's reading of a stored layout (docs/ui/desk.js), run in Node with no page: a value it did not write is none.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadScripts, memoryStorage, plain } from './ui-sandbox.mjs'

function readLayout (layout, { isSetterPage = false } = {}) {
  const { sandbox, warnings } = loadScripts(['js/settings_store.js', 'ui/ui-kit.js', 'ui/desk.js'], {
    localStorage: memoryStorage(), engine: { isSetterPage, ready: new Promise(() => {}) }
  })
  sandbox.settingsStore.set('layout', layout)
  return { read: plain(sandbox.deskLayout.readLayout()), warnings }
}

const DEFAULT_ORDER = { left: ['rules', 'mouse'], right: ['pins', 'mode', 'recent'] }

describe('no stored layout', () => {
  it('puts the Answer check card at the bottom of the left column on the Setter page only', () => {
    assert.deepEqual(readLayout(undefined).read.order, DEFAULT_ORDER)
    assert.deepEqual(readLayout(undefined, { isSetterPage: true }).read.order, { left: ['rules', 'mouse', 'answer'], right: DEFAULT_ORDER.right })
  })
})

describe('a stored layout whose widths were measured another way', () => {
  it('gives only the widths a bar set', () => {
    assert.deepEqual(readLayout({ left: 300, right: 370, byHand: ['left'] }).read.widths, { left: 300 })
    assert.deepEqual(readLayout({ left: 300, right: 370, byHand: [] }).read.widths, {})
  })

  it('takes the side whose bar moved last as set by hand where none is named', () => {
    assert.deepEqual(readLayout({ left: 300, right: 370, lastBar: 'right' }).read.widths, { right: 370 })
  })
})

describe('a stored layout the desk did not write', () => {
  it('gives a squeezed right column only for a width above zero that a bar set', () => {
    const squeezed = (layout) => readLayout({ right: 200, byHand: ['right'], ...layout }).read.squeezedRight
    assert.equal(squeezed({ squeezedRight: 200 }), 200)
    assert.equal(squeezed({ squeezedRight: 'narrow' }), undefined)
    assert.equal(squeezed({ squeezedRight: 200, byHand: ['left'] }), undefined)
  })

  it('gives no width that is not a number above zero', () => {
    assert.deepEqual(readLayout({ left: 'wide', right: -5, byHand: ['left', 'right'] }).read.widths, {})
    assert.deepEqual(readLayout({ left: 500, right: 0, byHand: ['left', 'right'] }).read.widths, { left: 500 })
  })

  for (const [what, cards] of [
    ['a built-in card twice', { left: ['rules', 'mouse', 'rules'], right: ['pins', 'mode', 'recent'] }],
    ['no place for a built-in card', { left: ['rules'], right: ['pins', 'mode', 'recent'] }],
    ['an added card twice', { left: ['rules', 'mouse', 'extra'], right: ['pins', 'mode', 'recent', 'extra'] }]
  ]) {
    it(`is read as none, with a warning, when its card order holds ${what}`, () => {
      const { read, warnings } = readLayout({ left: 500, byHand: ['left'], cards })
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
