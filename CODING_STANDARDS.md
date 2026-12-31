# Coding standards

The rules a reviewer or agent reads off the diff, because no test or tool catches
them. `AGENTS.md` holds the rest: the fork's upstream rules and the
seam. These come from `sudokupad-scripts`, kept where they apply to Penpa+.

## Penpa+

1. **A Penpa+ call that can do nothing in silence is proven on a live page.**
   Penpa+'s globals (`pu`, `UserSettings`) give no error when a call has no
   effect, and the seam cannot see it. Name what was run, and name what stays
   owed.

## Failure

2. **Never turn an exception into a "no" or an empty answer.** A swallowed failure
   reads as a real answer. Catch only to add context and rethrow, or to report a
   distinct failed state; a best-effort cleanup that swallows says so in a comment.

## Tests

3. **A test asserts an observable outcome and goes red when its bug is planted.**
   A test that only proves the code ran reads as coverage. Plant the bug once
   before trusting the test.
4. **No verdict rides on a wall-clock sleep; wait on a promise or a condition.** A
   fixed sleep passes on an idle box and flakes on a loaded one. A sleep is allowed
   only for a "nothing happened in N ms" check, and says so. A live check that asserts
   the value it waited for uses `settleTo(read, want, message)`, which states it once.
5. **Assert equality with `assert.equal` or `assert.deepEqual`, never
   `assert.ok(a === b)`.** `assert.ok` prints only `false`, so a red test does not
   say what it got.

## Comments and docs

6. **A comment states only what the code cannot show: a fact about Penpa+'s
   internals, or the reason for a choice. One line where one line can say it.**
   A comment that restates a function's inputs, outputs or branches goes false
   when the code changes and adds nothing while it is true. Where a comment
   explains a name, give the code a clearer name. Never name its callers or its
   history: "Called by X" goes false when a second caller lands, and "used to"
   belongs in git.
   Upstream's `docs/agents.md` rule 4 (document new code) yields to this rule: a description stays where it adds a fact
   (Chris, 2026-11-24).
7. **A change fixes every comment, test title and doc line it makes false, in the
   same diff.** A stale claim fails no gate, and the next reader acts on it. Search
   for the old wording before calling the diff done.
8. **A comment or test name claims no more than the code delivers.** A test named
   for a case it never builds tells the reviewer the gap is covered.

## Style

9. **Reuse the existing helper; never write a second copy.** Two copies drift when
   a fix lands in one.
10. **Name a magic number or key once.** A bare value copied to a second place
    diverges when the first changes.
11. **No parameter, flag or function that nothing calls.** An unused option is a
    promise nobody tests. In an upstream file rule 14 wins: leave upstream's own uncalled code in place
    (Chris, 2026-11-13). Page code of the retired Penpa+ page may go; upstream's uncalled checker code stays
    (Chris, 2026-12-26).
12. **Name things with `GLOSSARY.md`'s terms.** A synonym splits one concept in two.

## Release

13. **The Redirect script** lives in `chinstrap45/sudokupad-scripts`. A change to how the fork's links work (a new page, the
    `ui=penpa` mark) needs its change in the script there. `userscript/penpa-redirect.user.js` here is a frozen handover that
    moves installed copies to it (Chris, 2026-12-24): `test/userscript.test.mjs` pins its bytes.

## Upstream files

These hold for upstream's files, so that upstream stays mergeable by hand, not for files marked `merge=ours` in
`.gitattributes`, which are ours to rewrite.

14. **Change upstream's lines as little as possible.** Every edited upstream line can
    conflict at a merge of `swaroopg92/penpa-edit`. Prefer a new file or a new
    function called from one line over rewriting an upstream block, and never
    reformat or reorder upstream code (`docs/agents.md` rule 1 says the same).
15. **Mark each change to an upstream file with a `// caneff:` comment** naming why, so a
    merge conflict shows at a glance which side is ours.

## Colour

16. **Choose and write our own colours in OKLCH** (`oklch(L C H)`), never hex, RGB or HSL (Chris, 2026-12-02). Its
    lightness and distances follow the eye, so a palette is spaced and softened by its numbers. WCAG contrast is still
    measured on the rendered colour. A colour that must equal one Penpa+ draws keeps Penpa+'s value, and an old
    colour is converted when its line is changed for another reason.

## Test layers

17. **A check goes in the lowest layer that can see its failure.** A live test must drive the UI through the page. A
    parameter sweep runs on PRs like any live file and counts against their time budget (`test/live-budget.test.mjs`). A ticket that adds a live file says
    why Node cannot see the failure.

## Phone page: Lit

The Phone page's own screens are Lit elements (`adr/0003-lit-on-the-phone-page.md`). The desktop pages load none of it.

18. **A screen is an element in the light DOM** (`createRenderRoot () { return this }`), a classic script with `static properties`
    and no decorators, with no one-letter property name (the minified bundle uses them). `docs/ui/phone.css` styles it by class,
    and the element itself is `display: contents`, but for `ph-note`, which is the note's box so that the crash notice stands after it. A template puts no whitespace between tags unless the page shows it. A node a
    shared module returns goes into the template as it is.
19. **It reads the Engine when it renders, and `window.engineController(this, ...events)` (`docs/ui/engine-controller.js`) asks
    it to update.** It keeps only state that is its own, and no signature of what it drew.
20. **A list whose items can come, go or move is keyed with `repeat`**, so a node that is still wanted stays: a press, a hold,
    focus and scroll survive an update.
21. **Code that measures or focuses what a render drew awaits `updateComplete` first.** A caller that must have the nodes in the
    same turn calls `performUpdate()`, as `phone-sheet.js` does to open its `<dialog>`.

## Files

22. **A file holds one topic.** A new topic gets its own file, not a new section of an old one. The lint holds our scripts and
    style sheets to 1,000 lines (`live/size-limits.json` lists those over it, each at its present size): a file that reaches the limit is split
    by topic, never squeezed to fit. A topic of the Engine is a `docs/js/class_p_*.js`, added to Puzzle with `addToPuzzle`; a topic of the Bridge is a
    `docs/js/engine_bridge_*.js`, added to `engine` with `addToEngine`.

## Naming

23. **The page names itself `Penpa (chinstrap45 fork)`, never `chinstrap45` alone** (Chris, 2026-12-07). The one exception is
    the footer at the bottom left, "chinstrap45 Penpa · built on Penpa+ © 2020-2026" (Chris, 2026-12-26, #1148). It is never
    ChinStrap, Chris's setter name: only the Discord handle in Settings (a contact address) and the handover userscript's `@name`
    (an installed copy is known by it) keep that (Chris, 2026-12-03). The label under the phone app's icon is `Penpa` (`Penpa dev`
    for the dev site), since a phone cuts a long one; the app's full name is the page's (Chris, 2026-12-27). The page's identity
    only stops naming Swaroop or upstream as its owner, with no self-promotion (Chris, 2026-11-22). Penpa+'s MIT copyright lines
    stay.
