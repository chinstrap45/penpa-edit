# Hooks to Chris's own tools in the page

The pages penpa-edit ships (`solve.html`, `edit.html`, `index.html`) call no tool that runs only on Chris's machines:
no `localhost` solver or uniqueness checker, no stream-rig signal.

## Why this is out of scope

The pages are public, and every solver and setter who opens a puzzle loads them. Code that serves one person's setup
ships to all of them, has to be tested on a page none of them can exercise, and couples the fork to tools that live in
other repos. Chris ruled this way for streamer code on 2026-11-18 (#341 took the stream fit out of the desk; the stream
userscript drives `solve.html` from outside) and extended it to the setter's own solvers on 2026-12-15.

A tool that wants the puzzle reads it from outside: a Penpa+ link carries the whole puzzle, so a script or userscript
can decode it without the page changing. A solver check for Penpa puzzles belongs in `caneff/grid-hunts` or a userscript.

## Prior requests

- #824: "Add optional localhost solver and uniqueness-checker hook in edit.html"
- #822: "Add first-class BroadcastChannel OBS pop-out board mirror" (moved to caneff/twitch-rules-scroller#1794)
