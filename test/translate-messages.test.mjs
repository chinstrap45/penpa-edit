import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const JS = new URL('../docs/js/', import.meta.url)
const read = (name) => readFileSync(new URL(name, JS), 'utf8')
const dictionary = vm.runInNewContext(`${read('translate.js')}; PenpaText.dictionary`, { Identity: { incorrectMessage: 'no' } })
const named = [...new Set(readdirSync(JS).filter((name) => name.endsWith('.js'))
  .flatMap((name) => [...read(name).matchAll(/PenpaText\.get\(\s*['"](\w+)['"]/g)].map((m) => m[1])))]
// get() falls back to EN for these, which have no other words.
const EN_ONLY = ['link_load_failed', 'puzzlink_import_failed']

describe('a message a script asks for by name', () => {
  it('has its words in all three languages', () => {
    assert.ok(named.length > 20, 'the search finds the calls')
    const without = named.filter((key) => (EN_ONLY.includes(key) ? ['EN'] : ['EN', 'JP', 'ZH']).some((language) => !dictionary[key]?.[language]))
    assert.deepEqual(without, [])
  })
})
