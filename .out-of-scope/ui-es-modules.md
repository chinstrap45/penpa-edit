# ES modules for the UI scripts

The scripts in `docs/ui/` stay classic scripts that share a few `window` objects. They are not moved to
`<script type="module">` or given a shared state store.

## Why this is out of scope

The reason to move was the loading order, which each page's script list sets by hand. One real bug came from it, #652 (a
reload could hang on the loading screen), fixed in PR #653. `test/ui-boundary.test.mjs` now fails when `ui-kit.js` is not
loaded before the files that read it.

The move would rewrite 60 files, about 490 KB, for no change a solver or setter sees. More loading-order bugs that the test
misses would be a reason to look again. Dropped by Chris, 2026-12-28, in triage.

## Prior requests

- #819: "Evaluate migrating docs/ui/ from classic IIFEs and window globals to native ES modules"
