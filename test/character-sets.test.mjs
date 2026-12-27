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

describe('the Character picker\'s sets', () => {
  it('repeat no character within a set', () => {
    for (const [name, characters] of offeredSets()) {
      assert.equal(new Set(characters).size, [...characters].length, name)
    }
  })

  // The counts of the sets Penpa+'s key panel offered, so a character lost from one shows.
  it('keep every character', () => {
    assert.deepEqual(Array.from(offeredSets(), ([name, characters]) => [name, [...characters].length]),
      [['Signs', 29], ['Roman', 24], ['Greek', 48], ['Cyrillic', 32], ['Accented', 37], ['Chess', 43], ['Cards', 8], ['Hiragana', 85], ['Katakana', 85], ['Kanji', 87]])
  })
})
