import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const JS = new URL('../docs/js/', import.meta.url)
const read = (name) => readFileSync(new URL(name, JS), 'utf8')
const dictionary = vm.runInNewContext(`${read('translate.js')}; PenpaText.dictionary`, { Identity: {} })
const named = [...new Set(readdirSync(JS).filter((name) => name.endsWith('.js'))
  .flatMap((name) => [...read(name).matchAll(/PenpaText\.get\(\s*['"](\w+)['"]/g)].map((m) => m[1])))]

describe('a message a script asks for by name', () => {
  it('has its words', () => {
    assert.ok(named.length > 10, 'the search finds the calls')
    const without = named.filter((key) => !dictionary[key])
    assert.deepEqual(without, [])
  })
})
