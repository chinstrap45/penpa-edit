### Running Tests

- Install Node.js at https://nodejs.org/en/download/
- Install Node dependencies with `npm install` in the terminal.
<!-- caneff: upstream's in-browser test page and its server are gone (#1015). -->
- Run `npm test` (root AGENTS.md § End-to-end seam).

`npm test` compares upstream's puzz.link imports, listed in `test/public/example_urls.js`, with `test/snapshots/`.
That list comes from upstream as it is. Its header names a generator, `sync_testing_urls.js`, which we leave out (#1209).
