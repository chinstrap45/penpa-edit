import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// docs/js/solve_forward.js's `penpaLink`, read from the shipped script so a test reads a link as the page does.
export function readPenpaLink () {
  const window = {}
  vm.runInNewContext(readFileSync(new URL('../docs/js/solve_forward.js', import.meta.url), 'utf8'), { window, URL })
  return window.penpaLink
}
