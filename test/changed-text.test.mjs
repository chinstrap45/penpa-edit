// The puzzle lists' words for a last change.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadScripts } from './ui-sandbox.mjs'

// English whatever this machine's language is, and the languages asked for are kept.
const asked = []
class RelativeTimeFormat extends Intl.RelativeTimeFormat {
  constructor (locales, options) {
    asked.push(locales)
    super('en', options)
  }
}
const { sandbox } = loadScripts(['ui/ui-kit.js'], { Intl: { RelativeTimeFormat } })
const { changedText } = sandbox.uiKit

// Local time, since days are counted by the calendar.
const NOW = new Date(2026, 11, 26, 8).getTime()
const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const since = (age) => changedText(NOW - age, NOW)

describe('a puzzle\'s last change', () => {
  it('is time since, in the step its age is in, under 7 days', () => {
    assert.deepEqual([0, MINUTE - 1, MINUTE, 59 * MINUTE, HOUR - 1, HOUR, 23 * HOUR, DAY - 1, DAY, 2 * DAY, 7 * DAY - 1].map(since),
      ['just now', 'just now', '1 minute ago', '59 minutes ago', '59 minutes ago', '1 hour ago', '23 hours ago', '23 hours ago', 'yesterday', '2 days ago', '7 days ago'])
  })

  it('counts its days by the calendar, from a day old on', () => {
    assert.deepEqual([[24, 23, 30], [25, 7, 0]].map(([day, hour, minute]) => changedText(new Date(2026, 11, day, hour, minute).getTime(), NOW)),
      ['2 days ago', 'yesterday'])
  })

  it('is the date and time from 7 days on', () => {
    const changed = NOW - 7 * DAY
    assert.equal(changedText(changed, NOW), new Date(changed).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))
  })

  it('reads "just now" for a time in the future', () => {
    assert.deepEqual([-SECOND, -5 * MINUTE, -30 * DAY].map(since), ['just now', 'just now', 'just now'])
  })

  it('is worded in the browser\'s own language', () => {
    since(HOUR)
    assert.deepEqual([...new Set(asked)], [undefined])
  })
})
