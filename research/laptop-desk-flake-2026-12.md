# "makes the buttons smaller" failing in CI (#630, 2026-12-03)

The CI failure of `live/laptop-desk.live.mjs` "makes the buttons smaller only when the title still overlaps them at the left
end" (PR #650, and master 464f948e, run 47234465730) was the test, not a top bar going back and forth.

What showed it:

- A `MutationObserver` on the bar's classes saw one change after the resize to 1920px wide, and none after.
- Seven copies of the test pinned to one core (`taskset -c 0`) all failed with the CI message, each after two reads of the
  bar. The reads differed only in the clock's digits; the heading's box was the same in both. The same load passed seven of
  seven after the fix.

Two causes, both in the tests: the bar read named the clock by its digits, which change every second, and `steady` gave up
after 1 s when no two reads had agreed.
