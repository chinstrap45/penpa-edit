// `settleTo` waits for a value and asserts it arrived.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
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
