# Pin colours from the seventh on (#612)

The tool-name flash this note and `pin-flash-612.png` show was removed under #631.

Colour numbers 0 to 5 are Chris's six. `research/pin-colours-612.png` shows numbers 0 to 11 in both themes.

## The order of 6 to 11 (Chris, 2026-12-03)

Chris chose the order from the picture: 6 teal, 7 khaki, 8 periwinkle, 9 emerald, 10 tan, 11 orchid. These are the first
six generated colours with the orchid moved from first to last, so it no longer sits beside the dusty rose (4), which also
reads as pink. The code lists numbers 0 to 11; from 12 on they are generated as below.

## How the generated colours were chosen (worker's choice, 2026-12-03)

- Hue: golden-ratio steps round the arc from 45° (terracotta) up to 360° (rose), so nothing falls where red is.
- Softness, in turn: L 0.65 C 0.13, L 0.54 C 0.13, L 0.65 C 0.07. Chroma is lowered where sRGB cannot hold it.
- Start turn: 0.911. Each of 1000 starts (0.000 to 0.999) was scored `min(d12, 1.4 * d24)`, where `dn` is the least
  OKLab distance between any two of the first n colours; 0.911 scored highest, with d12 = 0.055 and d24 = 0.046.
  Of five softness lists tried, this one had by far the widest d24 (the others reached about 0.02).
- Past 24 the colours keep differing but draw closer: d36 = 0.008.

## Limits

- Letter: dark above L 0.6, else white. White holds 4.5:1 up to L 0.55 and #14171c from L 0.64, at every hue of the arc.
- Light-theme ring: at most L 0.6, which a sweep of all 360 hues puts at 3.01:1 or more against the Board header
  (#ece8de) and a chip's 10% tint, so it holds past the 24 pins the live checks measure.
- Rose (4) and orchid (11) share a lightness and are 28° of hue apart: both read as pink.

`research/pin-flash-612.png`: the flashed name on gold, dusty rose and blue, light theme above dark.
