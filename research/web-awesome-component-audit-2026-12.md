# Web Awesome: which other components would help (2026-12-26)

Chris asked for every Web Awesome component to be checked against the solve and Setter pages. Checked: all 81 free
components in the 3.16.0 package, and the paid (Pro) list, against `docs/ui/*.js` as of fb8735c2.

**Verdict: one is worth adding, `wa-popover`, for the Board coordinates menu.** The audit also found a bug that needs no
component: the two notices under the top bar cover each other. The other hand-made pieces do something the component does not, or
are too small to gain from one. The update to 3.16.0 is #1055.

No add-ons made by others were found: a web search turned up only wrappers for other frameworks (Blazor).

## Worth doing

### 1. Two notices cover each other (a bug; no component needed)

"Your progress is not being saved" (`.ui-saved-notice`) and the copy-replay-link notice (`.ui-copy-notice`) are both placed at the
same spot under the top bar (`docs/ui/desk.css`). Measured at 1366x768 with both showing: the first is at 342,60 and 683x77, the
second at 382,64 and 602x76, on top of it. The save warning, which is shown once per kind of failure, cannot be read until the
other goes.

Fix: put both in one container that stacks them. That is a few lines of CSS and one element.

Runner-up: `wa-toast`, 4.5 KB gzipped. It stacked both messages correctly in a trial. It costs the download, a restyle and new test
helpers, and it **cannot replace the Undo lines inside dialogs**: with Settings open, the toasts showed but could not be pressed,
because an open dialog blocks everything outside it. So we would keep our own notice code as well.

### 2. `wa-popover` for the Board coordinates menu

The menu is a `wa-dropdown`, which is a list of actions. Ours holds chips, a colour, a slider and buttons. Two results:

- Tab closed it (#1054, fixed there with a key listener).
- Its panel has the role `menu` (read from the page), so a screen reader is told to expect menu items and there are none.

Tried in a real solve page: in a `wa-popover` Tab moves through the controls, Escape closes it and puts the focus back on its
button, a press on the board closes it, and its panel is a dialog, which is the right role. Cost: 1.5 KB gzipped.

What a switch must also do, from the same trial:

- **`docs/ui/keys.js` must learn about `wa-popover`.** Keys pressed inside the trial popover reached the board, because only open
  dropdowns and dialogs are known there.
- Keep our own rule that a focus leaving the panel closes it: Tab past the last control left the popover open.
- Give the first control `autofocus`: the focus went to the panel itself.

It can drop the Tab listener of #1054 and the code that puts the focus back after a close. Do it after #1054 and #1055, which touch
the same file.

## Looked good, but no

**`wa-radio-group` for the hand-made switches.** There are five: Problem / Solution (`top-bar.js`), Draw on edges
(`tool-cards.js`), One / Several answers (`answer-check-card.js`), and Show and Sides in the coordinates menu. They have four
different looks. But a pressed `wa-radio` keeps the keyboard: in the trial, a pin key pressed after it did nothing. Each switch
would need code to hand the keys back to the board, for 2.6 KB gzipped. If the looks should match, one shared helper of ours is
smaller.

**`wa-combobox` (Pro)** for the Mode and preset pickers. Ours have grouped rows with star, pin and delete buttons, and chords for
them. It is paid; the price was not shown on the page read, and whether a Pro file may sit in this public repo was not checked.

## Every free component

Cost is what adding that one component to today's ten adds to the bundle, in thousands of bytes gzipped (`gzip -9`), with 3.16.0 and
esbuild 0.28.2. The ten alone are 79,667 bytes gzipped; 3.14.0's were 71,743.

| Component (`wa-` left off) | Cost, KB gzipped | Verdict | Why |
|---|---|---|---|
| `popover` | 1.5 | **use** | the Board coordinates menu (§ Worth doing 2) |
| `toast`, `toast-item` | 4.5 / 2.8 | runner-up | the notices under the top bar (§ Worth doing 1) |
| `relative-time` | 0.6 | taste | "3 hours ago" in the Unsolved and Saved lists, which show date and time now; `Intl.RelativeTimeFormat` does it with no component |
| `radio-group`, `radio` | 2.6 / 1.3 | no | the five hand-made switches (§ Looked good, but no) |
| `textarea` | 2.8 | no | Share's Rules and Message boxes are native and styled to match; it replaces three CSS rules |
| `color-picker` | 13.7 | no | three native colour inputs work; this adds swatches and typed values for the largest cost of any control here |
| `tab-group`, `tab`, `tab-panel` | 3.4 / 0.5 / 0.3 | no | Settings' sections already have the roles and arrow keys |
| `split-panel` | 2.1 | no | splits two panels; the desk has three columns, card bars and its own size rules |
| `tree`, `tree-item` | 7.3 / 4.7 | no | the Mode tree adds search, pins, shortcuts and marks on its rows; none of that is in the component |
| `checkbox`, `checkbox-group` | 1.0 / 1.6 | no | Answer check, Tab set and Show Solution use native boxes, part-ticked state included |
| `number-input` | 2.3 | no | `wa-input type="number"` is in use and does the same job; this adds only step buttons |
| `slider` | 5.9 | no | one native range input, in the coordinates menu |
| `details`, `accordion`, `accordion-item` | 1.9 / 2.7 / 1.8 | no | the one folding list (Answer check) is a native `<details>` |
| `copy-button` | 2.5 | no | our copy says what was copied and offers the link by hand when the browser refuses; this shows a tick |
| `button-group` | 0.8 | no | joins the zoom and text-size buttons, which two CSS rules do |
| `callout` | 0.4 | no | `.ui-form-problem` is one CSS rule |
| `drawer` | 2.4 | no | the cards are the desk; nothing slides in |
| `scroller` | 1.3 | no | the pick lists mark what is below the fold themselves (`has-more`) |
| `qr-code` | 7.3 | no | a phone that opens a fork link is sent to Penpa+ (an Android phone to the Phone page since #1143), and a big puzzle's link (13,454 characters at 60x60) is past what a QR code holds |
| `badge`, `tag` | 0.8 / 0.0 | no | `.ui-tag` and the chips are plain CSS |
| `progress-bar`, `progress-ring`, `skeleton` | 0.7 / 1.3 / 0.4 | no | nothing here waits long enough to need one |
| `format-date`, `format-number`, `format-bytes` | 0.4 / 0.4 / 0.3 | no | the browser's own `Intl` calls do this |
| `resize-observer`, `mutation-observer`, `intersection-observer` | 0.4 / 0.5 / 0.9 | no | the browser's own observers are used where needed |
| `animation` | 4.8 | no | the few transitions are CSS |
| `tag-input` | 5.5 | no | genres are a fixed list, in a `wa-select`; experimental |
| `stepper`, `step` | 4.6 / 2.6 | no | the welcome is one screen |
| `card`, `page` | 1.1 / 6.6 | no | the desk lays itself out |
| `ambiance`, `animated-image`, `avatar`, `breadcrumb`, `breadcrumb-item`, `carousel`, `carousel-item`, `code-highlighter`, `comparison`, `counter`, `include`, `known-date`, `lightbox`, `lightbox-item`, `markdown`, `number-ticker`, `otp-input`, `pagination`, `random-content`, `rating`, `time-input`, `timeline`, `timeline-item`, `zoomable-frame` | 0.2 to 24.0 each | no use | nothing on these pages does this |
| `popup`, `icon`, `spinner` | in the bundle | already inside | comes with the ten; not used by name |
| `button`, `dialog`, `divider`, `dropdown`, `dropdown-item`, `input`, `option`, `select`, `switch`, `tooltip` | in the bundle | in use | bundled now |

## Pro (paid)

| Component | Verdict |
|---|---|
| `combobox` | no, above |
| `file-input` | no: one Import settings button |
| `data-grid`, `date-input`, `date-picker`, `rich-text-editor`, `sparkline`, the charts, `video`, `video-playlist` | nothing on these pages does this |

## How it was checked

- The component list and changelog on webawesome.com, and each candidate's own page in the package, read on 2026-12-26.
- Sizes: `docs/ui/vendor/webawesome/entry.js` plus one import, built once per component.
- `wa-popover`, `wa-toast`, `wa-radio-group` and `wa-relative-time` were put into the served solve page in headless Chromium, with
  the 3.16.0 bundle in place of ours. The other verdicts come from reading the code, not from trials.
- Not checked: Firefox, Safari, a real screen reader.
