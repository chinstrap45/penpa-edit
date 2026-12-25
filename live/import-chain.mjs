// The imports a module names, for the checks that follow them. Not a check itself, so `live/**/*.live.mjs` skips it.

// The specifier of each `import ... from '...'` and `export ... from '...'` (a plain or `export *` re-export too), `import '...'`
// and `import('...')`.
export const importsOf = (source) => [...source.matchAll(
  /^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm
)].map((m) => m[1] ?? m[2] ?? m[3])
