### Running Tests

- Install Node.js at https://nodejs.org/en/download/
- Install Node dependencies with `npm install` in the terminal.
<!-- caneff: upstream's in-browser test page and its server are gone (#1015). -->
- Run `npm test` (root AGENTS.md § End-to-end seam).

`npm test` compares upstream's puzz.link imports, listed in `test/public/puzz_link_parser.js`, with `test/snapshots/`.
