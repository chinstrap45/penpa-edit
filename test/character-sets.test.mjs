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
})
