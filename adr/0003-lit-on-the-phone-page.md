# Lit on the Phone page

The Phone page's own screens are **Lit** elements. The desktop pages keep plain scripts and Web Awesome.

Status: accepted (ruled by Chris 2026-12-29, #1285).

The Phone page's screens were hand-written: each built its nodes, kept its own signature of what it last drew, and put focus and scroll back after replacing them. The page was hardly used yet, so this was the cheap moment to change it.

## As built

- Lit 3.3.3 is vendored as one classic script, `docs/ui/vendor/lit/`, which sets `window.lit`. There is no build step for our own files. Only `docs/phone.html` loads it.
- Elements render into the light DOM. Lit's docs advise against it in general; here it keeps the page's CSS, roles, labels and live tests as they were.
- The static frame stays in the page's HTML, so the first paint waits for no script.
- How an element is written: `CODING_STANDARDS.md` § Phone page: Lit.

## Why the desktop stays as it is

- Its controls are Web Awesome's, which carries its own copy of Lit inside its bundle; its own UI is plain scripts.
- Nobody has asked for its rewrite, and the modules both pages use (`ui-kit`, `setting-rows`, `size-board` and the rest) stay plain, so neither page depends on the other's choice.

## Considered options

- **Waiting for the phone's Setter page** (#1146) and building that on Lit: the recommendation, which Chris overruled.
- **Lit's prebuilt `lit-core.min.js`**: an ES module, which a `file://` page cannot load (`research/solve-ui-technology-options.md`).
- **Web Awesome's Lit**: inside its bundle and not exported, and the Phone page does not load that bundle.
