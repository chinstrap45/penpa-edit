// The imports a module names, and the chain of them, for the checks that follow them. Not a check itself, so `live/**/*.live.mjs` skips it.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// The specifier of each `import ... from '...'` and `export ... from '...'` (a plain or `export *` re-export too), `import '...'`
// and `import('...')`.
export const importsOf = (source) => [...source.matchAll(
  /^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm
)].map((m) => m[1] ?? m[2] ?? m[3])

// Every module and package `file` imports, itself included, followed through the relative imports. `read` gives a module's source.
export function importChain (file, read = (path) => readFileSync(path, 'utf8'), seen = new Set()) {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const specifier of importsOf(read(file))) {
    if (specifier.startsWith('.')) importChain(join(dirname(file), specifier), read, seen)
    else seen.add(specifier)
  }
  return seen
}
