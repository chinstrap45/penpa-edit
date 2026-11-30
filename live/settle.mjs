// Waits for the page to show an expected value, so no check rides on a sleep (CODING_STANDARDS.md rule 4). Not a check
// itself, so `live/**/*.live.mjs` skips it.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

// How often `settle` reads, and the backstop for a page that never settles.
const POLL_MS = 50
const SETTLE_MS = 10000
// The value must hold this long after its last change before `settle` gives up on it.
const STABLE_MS = 300
// A value that never changes at all is read this long first, since the page may only start moving late.
const FLOOR_MS = 1000

// Reads until the value equals `expected` (compared as JSON) and returns it. Otherwise it returns the last value
// as soon as that value has stayed the same for STABLE_MS after its last change, or for FLOOR_MS from the start
// when it never changed, so the caller's assert fails on a page that has stopped, not after SETTLE_MS.
// SETTLE_MS still ends the wait for a page that keeps moving. With `patient`, a value that has stopped is still read
// until SETTLE_MS, for one that only arrives late, such as a cookie the page has written but the browser has not yet stored.
export async function settle (read, expected, { patient = false } = {}) {
  const want = JSON.stringify(expected)
  const start = Date.now()
  const deadline = start + SETTLE_MS
  let value = await read()
  let seen = JSON.stringify(value)
  let changedAt = start
  let changed = false
  while (seen !== want && Date.now() < deadline) {
    await sleep(POLL_MS)
    value = await read()
    const now = Date.now()
    if (JSON.stringify(value) !== seen) {
      seen = JSON.stringify(value)
      changedAt = now
      changed = true
    } else if (!patient && seen !== want && now - changedAt >= STABLE_MS && (changed || now - start >= FLOOR_MS)) {
      break
    }
  }
  return value
}

// Waits for the page to show `want` and asserts it did, so a check writes the expected value once. `options` are settle's.
// A `message` that is a function is called after the wait, when the check failed, so it can describe the page as it ended.
export async function settleTo (read, want, message, options) {
  const value = await settle(read, want, options)
  const failed = JSON.stringify(value) !== JSON.stringify(want)
  assert.deepEqual(value, want, failed && typeof message === 'function' ? await message() : message)
}

// Reads until the value stops changing and returns it: a wait for the page to finish, with no value to check.
export const stable = (read) => settle(read)
