# Making Web Awesome faster on our pages (2026-12-29)

Chris asked how to make Web Awesome faster. This covers the solve and Setter pages; **the Phone page does not load Web Awesome at
all** (`docs/phone.html` names neither file). The timings quoted are the #1281 worker's, one noisy pass each. Nothing here was
timed by this research: the browser part comes from reading Chromium's source.

## Verdict

**The slow part is a pair of rules, one in Web Awesome and one in our own `desk.css`, and fixing either should end it.**

1. `wa-select` has a rule ending in `.start::slotted(*)` after a `:has()`. In Chromium, `::slotted(*)` names nothing to look for, so
   the rule turns *every* "a `:has()` of this kind may have changed" on the page into "restyle everything under that element".
2. `docs/ui/desk.css:798`, `body:has(> .ui-paste-page) .boot`, makes that element **`body`**. It landed on 2026-12-03
   (5c2f85b4, #650), after the fast 11-30 commit and before the slowdown measured on 12-24.

So the 3.16.0 update did not cause it: 3.14.0's rule has the same ending, and the worker timed its wording as just as slow. Point 1 is
read from source and agrees with all six of the worker's trials. That point 2 is the page's half is an **inference to test**:
delete our rule at run time, leave Web Awesome alone, and time the insert again.

Do both fixes. Ours is one line of CSS and needs no vendor change; the library's guards against the next `:has()` we write. After
that, the only sizeable gain left is download size: 92 of the 100 built-in icons are never drawn (14 KB of 81 gzipped).

**Update, the same day:** the #1281 worker reached point 2 on its own by bisecting (the first slow commit is 5c2f85b4) and built option 1
on its branch (8eb7db7b). One node added to a card restyled 561 elements before it, and under 200, the new test's limit, after it, with Web
Awesome untouched. So the inference holds. Its effect on the timings is in `research/solve-page-slowdown-2026-12.md`. Option 1
is therefore done, and `desk.css` no longer holds the rule quoted here; option 2 is not to be done (the controller's ruling on #1281).

## Options, ranked

Sizes are `gzip -9`. "ms" is style work per small insert and remove.

| # | Option | Expected gain | Cost | Risk | Evidence |
|---|---|---|---|---|---|
| 1 | `desk.css:798`: replace `body:has(> .ui-paste-page) .boot` with `.boot:has(~ .ui-paste-page)` | about 4 ms to about 1 ms, if the inference holds | one selector | low: `.boot` is first in `body` and the paste page is appended after it. Check the paste page still hides the loading screen | Source, dates; **not timed** |
| 2 | Vendor build: end the `wa-select` rule in `::slotted([slot=start])`, or drop the rule | 3.0 to 0.9 ms; dropped, 4.9 to 0.9 | one replace step in `VENDOR.md` that fails if the text is not found once | low: the rule can match nothing on our pages (§ 3) | Timed by the worker |
| 3 | Vendor build: keep only the 8 system icons our components name | 81.4 to 67.2 KB gzipped (328 to 265 KB raw) | a build step that swaps one library file | medium: a missing icon shows as a question mark, so a check must list the names used | Measured on the file |
| 4 | Vendor build: strip comments and spaces from the components' CSS | 3.7 KB more gzipped (to 63.5 KB) | a second text step | low to medium: it edits text inside JavaScript strings | Measured on the file |
| 5 | Make the Settings, Share and New grid dialogs when first opened | Startup: unmeasured. Also ends the slow rule, but only until one is opened | our code in three files, and tests that expect the controls at load | medium: every control's refresh and focus order | Code read |
| 6 | Trim the theme's unused variables and colour classes | 1.4 KB of 6.7 gzipped | a prune step | medium: a variable a later component needs vanishes silently | Measured on the file |
| 7 | Replace `wa-select` with the browser's `<select>` | same as 2, and at most a few KB | about 10 selects restyled; the genre list needs a new control | high for the gain | Code read |

**Recommended: 1 and 2 now, 3 if the first visit's download matters. Skip 4 to 7** unless a timing says otherwise.

No Web Awesome setting switches the rule off, and none was found that speeds up styling.

## 1. Where the rule came from

- The present wording is [#2917](https://github.com/shoelace-style/webawesome/pull/2917), commit dd14ac3d7 (2026-10-29), "keep custom
  and lazy tags aligned". It fixed tags from a custom `getTag` ([#2913](https://github.com/shoelace-style/webawesome/issues/2913))
  and options added late in Firefox ([#2909](https://github.com/shoelace-style/webawesome/issues/2909)). A comment in the file says the
  `has-selection` class works around WebKit. It is a layout fix; speed is not mentioned.
- First release with it: **3.15.0** (absent from the file at tag v3.14.0, present at v3.15.0 and v3.16.0). We went from 3.14.0 to 3.16.0.
- Before it the rule was `:host([multiple]) .combobox:has(.tags wa-tag) .start::slotted(*)`, with the same costly ending.
- It is **still on the default branch**, `next`, read 2026-12-29. No unreleased changelog entry touches it.

No issue, PR or changelog line says that `:has()` in a component slows the page. That rests on: `changelog.md` on `next`,
searched for "perf", ":has", "faster", "slow" and "recalc"; the opened pages of #2787, #2788, #2203, #2950, #2917 and #3143; and nine GitHub
searches of the repo's issues and PRs (has selector performance, style recalc, recalculate, slotted performance, select slow, select
performance, bundle size, system icons bundle, invalidation), of which only the first dozen titles each were read. A search for the
text ":has(" itself was refused as invalid.

| Item | State | For us |
|---|---|---|
| [#2787](https://github.com/shoelace-style/webawesome/issues/2787), [#2788](https://github.com/shoelace-style/webawesome/pull/2788): looking for a named slot scans everything inside the component | issue open, PR closed unmerged | Applies to dialog, input and select, but only when that component itself updates. The issue's worst case is 0.5 ms per update with 1,000 table rows. Not our cost |
| [#2203](https://github.com/shoelace-style/webawesome/pull/2203): faster select and option with many options | merged 2026-03-24 | Already in our copy |
| [#2950](https://github.com/shoelace-style/webawesome/pull/2950): tree speed | merged 2026-10-27 | We do not ship the tree |
| [#3143](https://github.com/shoelace-style/webawesome/issues/3143): theme CSS loads through 5 or 6 levels of `@import` | open | Does not apply: our build already joins them into one file |

## 2. Why a rule inside one component costs the whole page

Read in Chromium at tag 156.0.8078.4, the version our Playwright drives, under
[`third_party/blink/renderer/core/css`](https://github.com/chromium/chromium/tree/156.0.8078.4/third_party/blink/renderer/core/css);
a few helper files were read on `main` (f8712943, 2026-12-30).

**In the source or the implementers' own words:**

1. The rules of the page and of every shadow root are merged into one table (`CSSGlobalRuleSet::Update`,
   `ScopedStyleResolver::CollectFeaturesTo`).
2. In it, all rules of the form `A:has(B) C` share **one** entry, "what to restyle when a `:has()` changes". The commit that added it
   gives the example `:has[>] { .subject }`
   ([fe52137](https://github.com/chromium/chromium/commit/fe52137886c0d9081cf52ef32d338b606b90f35c), 2022-02-10).
3. The entry collects the class, id, tag or attribute of each rule's last part. If a last part has none, the entry becomes "whole
   subtree" for all of them (`UpdateInvalidationSetsForComplex`, `HasFeatures`, `InvalidationSet::Combine`).
4. `::slotted()` counts as a part of its own: the parser puts a hidden combinator before it (`kShadowSlot`). So the last part of
   `.start::slotted(*)` is `::slotted(*)` alone, which names nothing. `.start` does not count.
5. An element that such a rule was tested on is flagged. When something is added or removed below it, the browser walks up and
   applies the entry to **every** flagged element it meets, whichever rule flagged it (`InvalidateElementAffectedByHas`; its TODO
   admits the filtering is missing). [`has_invalidation_flags.h`](https://github.com/chromium/chromium/blob/156.0.8078.4/third_party/blink/renderer/core/dom/has_invalidation_flags.h)
   describes the flags, as does Byungwoo Lee of Igalia, who wrote the feature:
   [How Blink invalidates styles when :has() in use?](https://blogs.igalia.com/blee/posts/2023/05/31/how-blink-invalidates-styles-when-has-in-use.html) (2023-05-31).
6. Something inserted under a flagged parent passes the "walk up from here" flag to all its descendants
   (`ScheduleInvalidationsForHasPseudoAffectedByInsertion`).

**Inferred from that, for our page:**

- `.boot` stays in the page after loading, hidden, so `body` is tested against our rule and flagged. The desk is then appended to
  `body`, so by step 6 everything in it leads back up to `body`. One small insert anywhere on the desk then restyles the whole page.
- On 11-30 the only such rule in `desk.css` was `.ui-head:has(.ui-unpin-all) .ui-close`: one card's title bar. The same
  library rule was there, with almost nothing to restyle.
- Today's others are small too: lines 224 and 229 (a card's title bar) and 908 (the board tool).

**It accounts for each trial:**

| Rule's ending | Last part names something? | Predicted | Timed (ms) |
|---|---|---|---|
| `.start::slotted(*)`, old, new, and the `.zz` one that matches nothing | no | slow, no match needed | 3.2 to 3.5, 3.8 to 3.7 |
| `.start:is(.combobox:has(…) *)::slotted(*)` | no | slow | 3.6 to 3.2 |
| `::slotted([slot=start])` | yes, `[slot]` | fast | 3.0 to 0.9 |
| no `:has()` | not in the `:has()` entry | fast | 4.6 to 1.0 |

So the costly thing is the **`*` inside `::slotted()`**, not the `.start` before it. `.start::slotted([slot=start])` should be as
fast, though that spelling has not been timed. The words inside `:has()` do not matter either, as the worker's `.tags > *` trial showed.

**What to write instead**, best first: a class set by script; a `:has()` whose own element is what gets styled (`A:has(B)`); if it must be
`A:has(B) C`, a small `A` and a `C` that names a class, tag or attribute. Never on `body` or `html`.

## 3. The ways out

**Our rule (option 1).** `.boot:has(~ .ui-paste-page)` styles the element it is tested on, so it never uses the shared entry.
`paste-link.js` appends the page to `body`, after `.boot`. It is one point less specific, and no other rule sets `display` on `.boot` itself.
It lives in our own file, so library updates cannot undo it.

**Patching the vendor file (option 2).** `::slotted([slot=start])` styles the same elements. The template has one slot named
`start`, with class `start`, and only a child with `slot="start"` can land in it. The one exception is a select inside another component that
passes its own `<slot>` through; we have none. Keep `.start` in front to stay closest to the original.

Dropping the rule is equally safe today, since it needs a `multiple` select with something in its start slot:

- `wa-select` is made in five places. The solve page has 7 at load, none `multiple`: five setting rows, Theme and Board brightness.
- The Setter page adds the middle mouse button, the Grid type and its choice fields, and Genre (`share.js`), the only `multiple` one.
- No file in `docs/ui/` sets `slot="start"`.

All are built at load, inside closed dialogs, so the rule is active the whole time anyone plays.

Put the replacement in `VENDOR.md`'s build and make it stop unless it finds the text exactly once. The next update then either
still has the rule and gets patched, or fails loudly and someone looks.

**Overriding from `entry.js`.** Each component keeps its CSS in `static css`, and the base class builds `styles` from it
([webawesome-element.ts](https://github.com/shoelace-style/webawesome/blob/next/packages/webawesome/src/internal/webawesome-element.ts)). But `select.js` registers
itself when imported, so our entry would have to change `css` in between, and adding a rule does not help: the old one must go. A
text replacement is simpler.

**Reporting it upstream** would remove the need for the patch. That is Chris's call; nothing was sent.

## 4. Other costs

**Size.** 328,276 bytes, 81.4 KB gzipped.

| Part | Raw | Note |
|---|---|---|
| Built-in icons | 68 KB | 100 icons; the components we ship name 7: check, chevron-down, chevron-right, xmark, circle-xmark, eye, eye-slash. An eighth, circle-question, is the fallback |
| Components' CSS | 59 KB | 15 KB of it comments and spaces: esbuild does not shrink CSS held in strings |
| The rest | about 200 KB | components, Lit, Floating UI |

- The icon file grew from 61 icons to 100 between 3.14.0 and 3.16.0, and accounts for 4.9 KB of the 9.7 KB gzipped the bundle grew.
- Icons cannot be dropped by configuration. The [icon docs](https://github.com/shoelace-style/webawesome/blob/next/packages/webawesome/docs/docs/components/icon.md)
  (§ Customizing the System Library) let a page register its own `system` library, but the built-in one is still imported and shipped.
- What each component adds is in `web-awesome-component-audit-2026-12.md` for the ones we lack. For ours, the minified file has no
  boundaries to measure by; a true figure needs one build per component left out, which was not run.
- We already do what the [installation docs](https://webawesome.com/docs/) advise: import single components ("cherry picked … the smallest possible bundle").

**Unused components: none.** All eleven imports are used on the solve or Setter page. Tag, popup, spinner and icon come along inside them.

**Theme CSS.** 396 variables, of which 90 are reached by neither our code nor the bundle: 11.5 of 52 KB raw, 1.4 KB gzipped. Most of the 67
rules are colour classes such as `.wa-brand-red`.

**Work at load.** Every dialog and its controls are created with the desk, and each tooltip is an element of its own in `body`
(`ui-kit.js`, `addTooltip`). What that costs was not measured, so option 5 has no figure.

## Not verified

- That removing our `body:has()` rule alone brings the time down. This is the first thing to run.
- Whether this accounts for all of #1281's slowdown in `mode_card_pick` and `solve_page_usable`, or only the insert timing.
- Options 1 and 3 to 7 were not built or run in a browser. The size figures come from editing the text of the vendored file, not from a rebuild.
- Firefox and Safari: neither engine's source was read.
