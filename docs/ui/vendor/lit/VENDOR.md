# Lit bundle for the Phone page

Vendored, not installed: nothing here is in `package.json`. **Lit 3.3.3** (BSD-3-Clause, `LICENSE` here; the licence comments
are kept at the end of the bundle) with `lit-html` 3.3.3, `lit-element` 4.2.2 and `@lit/reactive-element` 2.1.2, and
**esbuild 0.28.2**. Built on 2026-12-29 (#1286).

| File | What | Size (bytes) |
|---|---|---|
| `lit.iife.js` | the exports in `entry.js`, one classic-script IIFE that sets `window.lit` | 18,079 (7,064 gzipped) |
| `entry.js` | the bundle's entry | |

## Rebuild

In a scratch folder outside the repo:

```sh
npm init -y && npm install --before=2026-12-29 lit@3.3.3 esbuild@0.28.2
mkdir src && cp <repo>/docs/ui/vendor/lit/entry.js src/entry.js
npx esbuild src/entry.js --bundle --minify --format=iife --legal-comments=eof --outfile=lit.iife.js
```

`--before` holds Lit's packages at the versions above, so the bytes come out the same; for a new version, set it to the day of the build.

Copy the output over the file here. To add an export, add it to `entry.js` and rebuild.
`phone.html` loads the bundle as a classic `<script>`.
