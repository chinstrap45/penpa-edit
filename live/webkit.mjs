// The nightly's WebKit run (`PENPA_BROWSER=webkit`): the phone page's live files, in the engine Safari uses, and the
// tests of them that are left out or fail there. A new phone file runs in it too.
// It runs them as an iPhone, and their touches are events made in the page (`touchOf`, `live/phone-page.mjs`).
import { inFirefoxRun } from './firefox.mjs'

export function inWebKitRun (name = process.env.PENPA_BROWSER) {
  return !inFirefoxRun(name) && name === 'webkit'
}

const PHONE_FILE = /^live\/phone[^/]*\.live\.mjs$/

export const webKitFiles = (files) => files.filter((file) => PHONE_FILE.test(file))

// Each a test, by the key its file passes to `inWebKit`: `skip` for one that cannot run there, `todo` for a known failure.
export const TESTS = {
  installability: { skip: 'asks Chromium whether the page can be installed, through newCDPSession' },
  vibration: { skip: 'WebKit has no navigator.vibrate, so Settings offers no choice: the other tests see it gone' },
  'clipboard-read': { skip: 'headless WebKit reads back an empty clipboard after a copy that succeeded' }
}

export function inWebKit (key) {
  if (!Object.hasOwn(TESTS, key)) throw new Error(`inWebKit: no test ${key} in live/webkit.mjs`)
  return inWebKitRun() ? TESTS[key] : {}
}
