# Does dimming the board slow a drag? (#629)

The dark theme dims the board with a CSS `filter: brightness()` on its container (`docs/ui/desk.css`).

Measured on 2026-12-04, headless Chromium (Playwright) on the shared 32-core box, load average about 6: a 30x30 board in
the dark theme, a 120-step Surface drag, each step timed from the mouse move to the second animation frame after it, five
runs per setting, the median step of each run in milliseconds.

| Brightness | Median step per run |
|---|---|
| 100% (no filter) | 50.03, 50.02, 50.00, 49.99, 50.01 |
| 76% | 50.02, 50.00, 49.98, 49.99, 50.02 |

No step cost shows at the frame's resolution. Not covered: a headed browser with a real GPU, and judging by eye.
