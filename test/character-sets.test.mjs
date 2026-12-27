import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

function offeredSets () {
  const window = {}
  vm.runInNewContext(read('docs/ui/character-picker.js'), { window })
  return window.characterPicker.SETS
}

// Each `this.str = "..."` of the Panel is one of its character sets.
const panelSets = () => [...read('docs/js/class_panel.js').matchAll(/this\.str = ((?:"[^"]+"(?:\s*\+\s*)?)+)/g)]
  .map(([, literals]) => [...literals.matchAll(/"([^"]*)"/g)].map(([, text]) => text).join('').replace(/\\u\{(\w+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16))))

describe('the Character picker\'s sets', () => {
  it('offer every character of the Panel\'s sets, apart from plain letters, digits and blanks', () => {
    const panel = panelSets()
    assert.equal(panel.length, 10, 'the Panel\'s sets are read')
    const offered = new Set(offeredSets().flatMap(([, characters]) => [...characters]))
    const missing = panel.flatMap((set) => [...set]).filter((character) => !/[A-Za-z0-9\s]/.test(character) && !offered.has(character))
    assert.deepEqual(missing, [])
  })

  it('repeat no character within a set', () => {
    for (const [name, characters] of offeredSets()) {
      assert.equal(new Set(characters).size, [...characters].length, name)
    }
  })
})
