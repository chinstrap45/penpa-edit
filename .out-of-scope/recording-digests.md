# Checksums in place of the recordings' expected states

The recordings in `live/recordings/` keep the full expected state after every step. They are not cut down to a final state
and checksums.

## Why this is out of scope

The full states are what lets the `expected-files` job say in plain words which step changed and how. A checksum says only
that something differs.

The cost they were to save is small (measured 2026-12-28): 21 MB of the 31 MB tracked, touched by 4 of the last 185 commits,
and about 155 of the live files' 4,700 recorded seconds for the engine replays. Replaying in Node, which the engine split now
allows, needs no checksums and could be asked for by itself. Dropped by Chris, 2026-12-28, in triage.

## Prior requests

- #818: "Evaluate tiering .expected.json snapshots to digests and prepping Node engine runner"
