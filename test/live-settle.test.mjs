// `settle` returns its last value and never throws, so a statement that is only `await settle(...)` waits for the page and
// checks nothing: the test passes whether or not the page got there. Every live file wraps the value in an assertion. A Node
// check, since only a read of the source can see an assertion that is not there.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const LIVE_DIR = fileURLToPath(new URL('../live', import.meta.url))

// The 1-based lines of `text` where a statement begins with `await settle(`, its result thrown away.
function bareSettles (text) {
  return text.split('\n').flatMap((line, i) => (/^\s*await settle\(/.test(line) ? [i + 1] : []))
}

describe('a live file asserts what settle returns', () => {
  it('finds a bare settle and passes an asserted one', () => {
    assert.deepEqual(bareSettles("it('x', async () => {\n  await settle(() => read(), true)\n})"), [2])
    assert.deepEqual(bareSettles('it(\'x\', async () => {\n  await settle(() => read(), true)\n})'), [2])
  })

  for (const name of readdirSync(LIVE_DIR).filter((file) => file.endsWith('.live.mjs'))) {
    it(name, () => {
      const lines = bareSettles(readFileSync(join(LIVE_DIR, name), 'utf8'))
      assert.deepEqual(lines, [], `${name} holds a bare await settle( at line ${lines.join(', ')}: wrap it in an assert`)
    })
  }
})
