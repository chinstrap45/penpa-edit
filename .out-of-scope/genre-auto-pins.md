# Pins and answer-check layers chosen from the puzzle's genre

The solve page does not pick or offer a pin preset from the puzzle's genre when a link opens with no pins, and the Setter
page does not suggest answer-check layers from the genre.

One exception (Chris, 2026-12-28): on the Phone page, with no pins, the modes beside the keypad are the tools the puzzle's answer check
calls for. That reads the answer check, not genre tags, and pins nothing.

## Why this is out of scope

The pins are already one step away. The preset list in `docs/ui/preset-list.js` groups its presets by genre, and its
"Puzzle defaults" row restores the pins the puzzle's link opens with, so a setter who sets pins ships them in the link.
Guessing from the genre needs genre tags (`pu.user_tags`), which many links do not carry.

Which layers the answer check should cover is the question #823 (Solution Diff) and #722 (single- and multi-answer
rules) answer. A suggestion made before #722 settles which rule is right would suggest against a rule that may change.
Dropped by Chris, 2026-12-15, in triage.

## Prior requests

- #827: "Add genre-aware auto-pinning and Answer Check layer suggestions"
