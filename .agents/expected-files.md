# Expected-file changes

A recording's expected file may change only as a ticket said it would (#33).

- A ticket whose fix changes a recording's expected file lists each recording before the fix, under a `## Expected changes` heading,
  one bullet per id: a backticked id, a colon, the change in words.
- The controller approves only those ids, with the approve command (`npm run recordings:approve -- <id> ...`, no "update all"),
  which prints each file's change in plain words before it writes; every other change goes to Chris.
- CI's `expected-files` job fails a PR that changes an expected file no ticket it closes listed before the fix started (the earliest
  author date of the PR's commits), passes a new recording, and posts each change in plain words as a PR comment. For a PR into
  another branch than `dev` (a slice), "closes" is a closing line in the PR body; on a spec's integration PR each slice's squash
  commit is judged by that slice's own PR, its tickets and its start (#1109). A ticket edit starts no run: re-run the job after one.
- A new recording is written by `node live/generate-recordings.mjs` or `node live/generate-tier-c.mjs`, never by hand. The first
  names a recording whose steps it would change and leaves it, unless given `--overwrite`.
- Workers in `.claude/worktrees/` are denied writes to `live/recordings/**` and the approve command
  (`.claude/hooks/deny-recording-writes.mjs`).
