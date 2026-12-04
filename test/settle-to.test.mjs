// `settleTo` waits for a value and asserts it arrived, and `steady` for two reads of a page to agree.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { steady } from '../live/desk-layout.mjs'
import { settleTo } from '../live/settle.mjs'

describe('settleTo', () => {
  it('passes once the read reaches the expected value', async () => {
    let n = 0
    await settleTo(async () => ++n, 3)
  })

  it('fails with the message and the last value when the read never gets there', async () => {
    await assert.rejects(settleTo(async () => [1], [2], 'the pins'), { message: /^the pins/, actual: [1] })
  })

  it('calls a function message after the wait, only when the check failed', async () => {
    let n = 0
    await assert.rejects(settleTo(async () => [1], [2], async () => `read ${++n}`), { message: /^read 1/ })
    await settleTo(async () => [2], [2], () => { throw new Error('called on a pass') })
  })

  it('passes its options to settle: a patient wait outlasts a value that stopped changing', async () => {
    const start = Date.now()
    await settleTo(async () => (Date.now() - start > 1600 ? 'late' : 'early'), 'late', undefined, { patient: true })
  })
})

describe('steady', () => {
  // Longer than half the second `settle` gives a value that never changes, so two unequal reads use it up.
  const SLOW_READ_MS = 600

  it('reads on while a slow page is still moving', async () => {
    const reads = ['centred', 'left', 'settled', 'settled']
    const read = () => {}
    // Only `read` is answered: `steady` also evaluates its wait for two frames.
    const page = {
      evaluate: async (inPage) => {
        if (inPage !== read) return
        await sleep(SLOW_READ_MS)
        return reads.shift()
      }
    }
    assert.equal(await steady(page, read), 'settled')
  })
})
