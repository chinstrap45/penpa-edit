// A `node:vm` sandbox for `docs/ui/` scripts, run with no page: `window` is the global, as in a browser.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = (path) => readFileSync(new URL(`../docs/${path}`, import.meta.url), 'utf8')

// An in-memory `localStorage`, holding `stored` as its raw strings.
export function memoryStorage (stored = {}) {
  const items = new Map(Object.entries(stored))
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => { items.set(key, String(value)) },
    removeItem: (key) => { items.delete(key) },
    keys: () => [...items.keys()]
  }
}

// Runs `scripts` (paths under `docs/`) in a fresh global holding `globals`, and returns it with the console's warnings.
export function loadScripts (scripts, globals = {}) {
  const warnings = []
  // `ui-kit.js` makes a canvas and listens for closing dialogs as it loads, and `settings_store.js` reads the cookies (#914).
  const document = { cookie: '', createElement: () => ({ getContext: () => null }), addEventListener: () => {} }
  // `ui-kit.js` reads what a reload left for the next page (#724) as it loads.
  const sandbox = { console: { warn: (message) => warnings.push(message) }, document, sessionStorage: memoryStorage(), ...globals }
  sandbox.window = sandbox
  vm.createContext(sandbox)
  for (const script of scripts) vm.runInContext(read(script), sandbox)
  return { sandbox, warnings }
}

// Objects made inside the vm have another realm's prototype, which deepStrictEqual tells apart.
export const plain = (value) => JSON.parse(JSON.stringify(value))
