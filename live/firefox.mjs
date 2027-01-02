// What the nightly's Firefox run (`PENPA_BROWSER=firefox`) leaves out of the live files, and the tests that are left out or
// fail there. Every other live file runs in it, a new one too.

export function inFirefoxRun (name = process.env.PENPA_BROWSER) {
  if (name && !['firefox', 'webkit'].includes(name)) throw new Error(`PENPA_BROWSER is firefox, webkit or unset, not ${name}`)
  return name === 'firefox'
}

const ENGINE_PAGE_ONLY = 'opens no solve, Setter or Paste page'
const REPLAYS = 'replays recordings or the corpus, which hold what Chromium did'
const CHROMIUM_TOOLS = "drives Chromium's own tools (newCDPSession)"
const CHROMIUM_PIXELS = "its expected values are measured on Chromium's pixels: Firefox smooths ink into the next one"

export const LEFT_OUT = {
  'live/bad-links.live.mjs': ENGINE_PAGE_ONLY,
  'live/bad-puzzlink.live.mjs': ENGINE_PAGE_ONLY,
  'live/cage-key.live.mjs': ENGINE_PAGE_ONLY,
  'live/canonical-state.live.mjs': ENGINE_PAGE_ONLY,
  'live/coordinates-button-icon.live.mjs': CHROMIUM_PIXELS,
  'live/engine-replay-0.live.mjs': REPLAYS,
  'live/engine-replay-1.live.mjs': REPLAYS,
  'live/engine-replay-2.live.mjs': REPLAYS,
  'live/fuzz.live.mjs': ENGINE_PAGE_ONLY,
  'live/handed-settings.live.mjs': ENGINE_PAGE_ONLY,
  'live/header-text.live.mjs': ENGINE_PAGE_ONLY,
  'live/linedir-drag-engine.live.mjs': CHROMIUM_TOOLS,
  'live/link-script.live.mjs': ENGINE_PAGE_ONLY,
  'live/link-write.live.mjs': ENGINE_PAGE_ONLY,
  'live/mode-values.live.mjs': ENGINE_PAGE_ONLY,
  'live/new-grid-state.live.mjs': ENGINE_PAGE_ONLY,
  'live/page-reach.live.mjs': ENGINE_PAGE_ONLY,
  'live/patch-redraw.live.mjs': ENGINE_PAGE_ONLY,
  'live/patch-redraw-sweep.live.mjs': ENGINE_PAGE_ONLY,
  'live/phone-finger-test.live.mjs': CHROMIUM_TOOLS,
  'live/phone-home.live.mjs': CHROMIUM_TOOLS,
  'live/phone-ios.live.mjs': CHROMIUM_TOOLS,
  'live/phone-journey.live.mjs': CHROMIUM_TOOLS,
  'live/phone-keys.live.mjs': CHROMIUM_TOOLS,
  'live/phone-menu.live.mjs': CHROMIUM_TOOLS,
  'live/phone-numbers.live.mjs': CHROMIUM_TOOLS,
  'live/phone-picking.live.mjs': CHROMIUM_TOOLS,
  'live/phone-touch.live.mjs': CHROMIUM_TOOLS,
  'live/phone-try.live.mjs': CHROMIUM_TOOLS,
  'live/recorder.live.mjs': ENGINE_PAGE_ONLY,
  'live/replay.live.mjs': REPLAYS,
  'live/round-trip.live.mjs': REPLAYS,
  'live/safety-net.live.mjs': REPLAYS,
  'live/share-base-url.live.mjs': ENGINE_PAGE_ONLY,
  'live/solve-replay.live.mjs': REPLAYS,
  'live/stale-selection.live.mjs': ENGINE_PAGE_ONLY,
  'live/sudoku-corner-marks.live.mjs': ENGINE_PAGE_ONLY,
  'live/tier-c.live.mjs': REPLAYS,
  'live/ui-replay-0.live.mjs': REPLAYS,
  'live/ui-replay-1.live.mjs': REPLAYS,
  'live/ui-replay-2.live.mjs': REPLAYS,
  'live/ui-replay-3.live.mjs': REPLAYS,
  'live/undo-number.live.mjs': ENGINE_PAGE_ONLY,
  'live/undo-reload.live.mjs': ENGINE_PAGE_ONLY,
  'live/upstream-links.live.mjs': ENGINE_PAGE_ONLY,
  'live/upstream-prs.live.mjs': ENGINE_PAGE_ONLY
}

// Each one or more tests, by the key they pass to `inFirefox`: `skip` for what cannot run there, `todo` for a known failure,
// which runs and does not fail the run.
export const TESTS = {
  'cell-paste': { todo: "#1097: the paste event carries no Penpa+ cell data in Playwright's Firefox" },
  'finger-drag': { skip: "drags a finger through Chromium's newCDPSession (`touchOf`)" },
  'image-clipboard': { skip: 'headless Firefox reads back an empty clipboard after any image is copied; with a display it reads the PNG (#1165)' },
  'spoken-keycaps': { skip: "reads the accessibility tree through Chromium's newCDPSession" },
  'style-passes': { skip: 'counts restyled elements in a trace, which only Chromium records' }
}

export function inFirefox (key) {
  if (!Object.hasOwn(TESTS, key)) throw new Error(`inFirefox: no test ${key} in live/firefox.mjs`)
  return inFirefoxRun() ? TESTS[key] : {}
}
