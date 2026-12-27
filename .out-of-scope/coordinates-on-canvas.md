# Board coordinates drawn on the canvas

The solve page's cell coordinates stay DOM overlays beside the board (`docs/ui/board-coordinates.js`), not marks drawn in the
same pass as Penpa+'s canvas, and their look settings stay as they are rather than becoming two or three presets.

## Why this is out of scope

Drawing them on the canvas pays off only when something captures the canvas and needs the coordinates in the picture.
Neither case that would do that stays in penpa-edit: a pop-out board for OBS moved to the stream rig
(caneff/twitch-rules-scroller#1794), and a solve timelapse already exists as Penpa+'s replay player with its GIF
download, which draws Penpa+'s canvas alone; #825 only adds a way for a solver to copy the replay link.

The overlays' alignment work has settled. `board-view.js` has 19 commits in all, the last behaviour change on
2026-12-07, and no coordinate bug is open. It has 8 look settings, not the 10+ the request counted. Moving the
coordinates onto the canvas would reopen code that works. Dropped by Chris, 2026-12-15, in triage.

If the stream rig's pop-out ends up needing coordinates in a canvas capture, that is the case to reopen this on.

## Prior requests

- #821: "Evaluate moving board coordinates off DOM overlays onto a canvas/SVG pass with presets"
