# LMD sample puzzles with Penpa+ solve links

The solve links themselves were removed (#1323): each LMD page holds its own.

Date: 2026-11-13. Sample puzzles for the solve-UI prototypes, chosen so that the prototypes are judged on genres other than sudoku.

Method: for each genre, the LMD tag listing `https://logic-masters.de/Raetselportal/Suche/erweitert.php?tag_id=<tag>&chlang=en` (newest first, 20 per page). The same search narrowed to text mentioning Penpa (`&skname=x&sktext=x&suchtext=penpa`, the form a short link on an LMD page used) found the puzzles with Penpa+ links far more cheaply. Then each puzzle page (`/Raetselportal/Raetsel/zeigen.php?id=<id>&chlang=en`) was opened, newest first, preferring no Sudoku tag (1001), low or medium difficulty and small size. Tag ids and URL shapes come from `grid-hunts` `docs/research/2026-09-14-lmd-hybrid-scan.md` and `archive/finders/lmd-hybrid-scan/`. Short links (tinyurl.com) were followed by one `curl` each.

Politeness: 60 requests to logic-masters.de in total, one at a time, at least 10.5 s apart, no retries (none failed), User-Agent `penpa-fork-sample-collector/1.0`.

Answer check: each Penpa+ link was opened in headless Chromium (Playwright from `~/src/sudokupad-scripts/node_modules`) against this fork's `docs/` served by `python3 -m http.server`, at `http://127.0.0.1:<port>/` plus the link's part after `penpa-edit/`, unchanged. Most links carry their data as a query (`?m=solve&p=...`), not after `#`; two (000Q8D, 000PGF) use `#m=solve&p=...`. "Answer check yes" means `pu.solution` is non-empty. Every link booted in solve mode (`pu.mmode === "solve"`) with no page error and no `console.error`. "Modes" lists the mode buttons visible in solve mode (`#mo_<mode>_lb` shown); "all 12" is surface, multicolor, line, lineE, wall, cage, move, number, sudoku, symbol, special, combi. Size is the one the LMD page states, or Penpa's `pu.nx` x `pu.ny` when it states none. Difficulty is LMD's 1 to 5 rating.

Few LMD puzzles in these tags are the plain genre: most new ones are sudoku hybrids with SudokuPad links, and most Penpa+ ones are variants. The picks below are the plainest found with a Penpa+ link.

## Slitherlink (2061)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000JAQ](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000JAQ) | Moore Slitherlink | Nell Gwyn | Penpa 12x12 | 2 easy | yes | lineE, combi (combi starts on edgex); only these two | Variant: clue counts edges plus vertices the loop visits. |

## Masyu (2003)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000THT](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000THT) | Masyu on Ice | AllesUgo | Penpa 9x9 | 1 very easy | yes | all 12, starts on line | Variant: ice cells where the loop goes straight and may cross. |

## Yajilin (2042)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000MOL](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000MOL) | Najilin | the_cogito | Penpa 16x13 (with outside clues) | 3 medium | yes | all 12, starts on number | Yajilin plus Nonogram clues outside the grid. Also has a SudokuPad link. |
| [000KCF](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000KCF) | Zodiac Project: Kyklos | sfushidahardy | 11x11 | 3 medium | yes | all 12, starts on surface | Yajilin with Disjoint Groups. Also has SudokuPad links. |

## Nurikabe (4001)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000MRB](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000MRB) | Nurikabe | wooferzfg (with Jakhob) | 20x20 | 4 hard | yes | all 12, starts on surface | Plain Nurikabe, tagged Standard puzzle. Also on puzz.link. |
| [000Q8D](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000Q8D) | Wet Assignment of Cells Puzzle | ChinStrap | 11x11 (Penpa 18x13) | 3 medium | yes | all 12, starts on surface | Chris's own puzzle (ChinStrap). Nurikabe plus a Mad Fold-In rule. Page says the Penpa link checks the shading (grey). Link uses #, not ?. |

## YinYang (4031)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000MYT](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000MYT) | Yin-Yawake | webato | Penpa 5x5 | 1 very easy | yes | all 12 (combi starts on blwh) | Yin Yang combined with Heyawake. |
| [000PGF](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000PGF) | Outside Yin Yang | Schachus | Penpa 11x10 (with outside clues) | 2 easy | yes (2 accepted solutions) | surface only | Two-part division with outside clues (WPC 2019 rules). Page says to mark one part for the check. Link uses #, not ?. |

## StarBattle (3001)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000T39](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000T39) | Star Battle: Beyond the Triple Limit | Jacoba | Penpa 18x20 | 2 easy | yes | all 12 (combi starts on star) | Plain 4-star Star Battle. |

## Galaxies (5011)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000EUI](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000EUI) | The Aqua Galaxy | mathpesto | Penpa 12x12 | 2 easy | yes | surface, line, lineE, sudoku; starts on sudoku | Spiral Galaxies plus Aquarium. Also has a SudokuPad link. |
| [000CC4](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000CC4) | Color Galaxies (12x12) | Ambrose | 12x12 | 2 easy | NO | surface, lineE, number, symbol, combi | Galaxies plus four colours. No answer check; its colour-blind link has none either. |

## Fillomino (5101)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000U1O](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000U1O) | Ice Fillomino (example) | Agent | 5x5 | 2 easy | yes | surface, lineE, number, sudoku, combi (combi edgexoi); starts on lineE | Fillomino whose borders form one loop with icy vertices. Page has a 5x5 example and the 8x8 main puzzle. |
| [000U1O](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000U1O) | Ice Fillomino (main) | Agent | 8x8 | 2 easy | yes | same as the example | The main puzzle of the same page. |
| [000TM7](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000TM7) | Valor Comun [Fillomino 10x10] | Justalilguy | 10x10 | 4 hard (author estimate) | yes | all 12, starts on lineE | Fillomino with a common-factor rule for neighbours. |

## Akari (3041)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000JQM](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000JQM) | Statue Gallery Akari | blotwell | Penpa 13x15 | 3 medium (author estimate) | yes | all 12 (combi starts on akari) | Akari plus Statue Park. |

## Battleships (3101)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000IFY](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000IFY) | Sail the Seven Seas [Battleships] | wisty | Penpa 11x12 (with outside clues) | 3 medium | yes (2 accepted solutions) | all 12, starts on symbol | Battleships, tagged Standard puzzle; one twist: X stands for the same count each time. |

## Hex grid (bonus)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000G7N](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000G7N) | Gemstone [Hexagonal Akari RGB] | wisty | Penpa hex, size 9 | 3 medium | yes (2 accepted solutions) | all 12, starts on number | Hexagonal grid (pu.gridtype "hex"). Akari with coloured lights. |

## Multi-grid (bonus)

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000FJM](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000FJM) | Seven Seven By Seven | KusaneHexaku | seven 7x7 grids (Penpa 25x25) | 2 easy | yes | all 12, starts on number | Seven 7x7 puzzles of seven genres in one link (Akari, Slitherlink, Nurikabe, Fillomino, Minesweeper, Shikaku, Choco Banana). |

## Masyu (2003), passed over

| LMD | Title | Author | Size | Difficulty | Answer check | Modes in solve | Note |
|---|---|---|---|---|---|---|---|
| [000SX3](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000SX3) | Ghost | AllesUgo | Penpa 12x11 | 2 easy | yes | all 12 (combi starts on yajilin) | Masyu plus LITS. Works; kept as a spare. |

## Skipped candidates

- 000VFN Wave-Particle Duality (Slitherlink): Sudoku tag, SudokuPad only.
- 000VOT Dutch Masyu: Sudoku tag, SudokuPad only.
- 000UUI Umgehungsstraße (Yajilin): Sudoku tag; has a Penpa+ short link but is a sudoku hybrid.
- 000ULY Dotted Islands (Nurikabe): Sudoku tag, SudokuPad only.
- 000VMX Darkness and Light (Yin-Yang): Sudoku tag, SudokuPad only.
- 000U0Y Wormhole in my Pocket (Yin Yang): Sudoku tag, SudokuPad only.
- 000QLX Consecutive Yin-Yang: Sudoku tag (Penpa+ and SudokuPad links).
- 000TE0 4'33" (Star Battle): Sudoku tag, SudokuPad only.
- 000VN5 Parity Galaxy: Sudoku tag, SudokuPad only.
- 000VCL Battleship (berdy): Sudoku tag, SudokuPad only.
- 000GGL Broken Necklace (Masyu): Sudoku tag.
- 000VCC Not Juzter Fillomino: SudokuPad only.
- 000OGA Spaceship (Akari): puzz.link only.
- 0007K7 9x9 Slitherlink (SudokuExplorer, plain, difficulty 2): its Penpa+ short link is dead (HTTP 404); only a pzv.jp link remains.
- 0005TH Slitherlink - Around the W0rld and 0005ZT Masyu - Windmill (athin, plain): image only, no online link.
- 000HKW Matrix of Loopy Fireworks Jr. (Slitherlink): a four-genre loop combination, too far from Slitherlink to stand for it; Penpa+ links not loaded.
- 000CC4 Color Galaxies: kept in the table but has no answer check.

Not filled with a plain-genre puzzle: Slitherlink (only variants or dead or image-only plain ones were found; Moore Slitherlink stands in) and Akari (Statue Gallery Akari is a combination; the plain Akari found was puzz.link only).
