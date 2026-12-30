# Page opening before and after the big files were split (spec #1299)

Measured 2026-12-30: `origin/dev` against `spec-1299`, both built by `live/build-site.mjs`, served over local HTTP/2 with
gzip, headless Chromium, 1.6 Mbit/s down and 150 ms, median time to `load` of 7 fresh contexts, the two sides taking turns.
The solve and phone pages open a made-up Akari link.

| Page | Requests | Before | After | Change |
| --- | --- | --- | --- | --- |
| Solve | 75 → 107 | 3.24 s | 3.43 s | +6.0% |
| Setter | 85 → 117 | 3.34 s | 3.54 s | +5.8% |
| Phone | 78 → 102 | 2.72 s | 2.89 s | +6.1% |

The added time is the added requests: 32 more files on the desktop pages. Each slice measured itself under the 5% its ticket
allowed; the spec as a whole sets no limit, and this is the sum.
