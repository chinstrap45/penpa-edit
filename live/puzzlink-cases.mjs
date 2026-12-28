import { readFileSync } from 'node:fs'

const EXAMPLES = new URL('../test/public/example_urls.js', import.meta.url)
export const SNAPSHOTS = new URL('../test/snapshots/', import.meta.url)

export const cases = [...readFileSync(EXAMPLES, 'utf8').matchAll(/^\s+\["([^"]+)", "([^"]+)"\],?$/mg)]
  .map(([, name, url]) => ({ name, url }))

// Upstream's filename rule, from the browser test it runs these with.
export const snapshotName = (name) => `puzzlink_${name.toLowerCase().replace(/[^\w]/g, '_')}.json`

export const readSnapshot = (name) => JSON.parse(readFileSync(new URL(snapshotName(name), SNAPSHOTS), 'utf8'))
