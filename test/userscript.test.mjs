import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { REDIRECT_SCRIPT } from './redirect-urls.mjs'

// The Redirect script's home is chinstrap45/sudokupad-scripts. This copy is the handover: its one job is to move installed copies, which
// update from this address on `main`, to the new one. It never changes again.
const HANDOVER_SHA256 = 'b313a4302dfce40cee66520317eca6ff6a35373183b9968fc1eb3bf0a3917e31'

describe('the Redirect script\'s handover', () => {
  it('keeps its bytes', () => {
    assert.equal(createHash('sha256').update(readFileSync(REDIRECT_SCRIPT)).digest('hex'), HANDOVER_SHA256)
  })
})
