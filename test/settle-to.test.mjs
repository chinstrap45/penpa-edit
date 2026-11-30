// `settleTo` is the one place a live check states its expected value: it waits for it and asserts it arrived.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { settleTo } from '../live/settle.mjs'

describe('settleTo', () => {
  it('passes once the read reaches the expected value', async () => {
    let n = 0
    await settleTo(async () => ++n, 3)
  })

  it('fails with the message and the last value when the read never gets there', async () => {
    await assert.rejects(settleTo(async () => [1], [2], 'the pins'), (error) => error.message === 'the pins' && error.actual[0] === 1)
  })
})
