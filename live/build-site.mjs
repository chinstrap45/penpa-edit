// Writes the folder GitHub Pages deploys: the `main` checkout's `docs/` at the root, the `dev` checkout's `docs/` under `dev/` with every
// page marked noindex and the phone app's name marked dev.
// Usage: node live/build-site.mjs <main checkout> <dev checkout> <out>   (`out` must not exist)
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

const NOINDEX = '<meta name="robots" content="noindex">'

const [main, devCheckout, out] = process.argv.slice(2)
if (!out) throw new Error('usage: node live/build-site.mjs <main checkout> <dev checkout> <out>')

// The live tests' engine page is no page of either site.
const isDeployed = (path) => basename(path) !== 'engine-test.html'

await mkdir(out)
await cp(join(main, 'docs'), out, { recursive: true, filter: isDeployed })
const devDocs = join(out, 'dev')
await cp(join(devCheckout, 'docs'), devDocs, { recursive: true, filter: isDeployed })
for (const name of await readdir(devDocs, { recursive: true })) {
  if (!name.endsWith('.html')) continue
  const path = join(devDocs, name)
  const html = await readFile(path, 'utf8')
  if (!/<head[\s>]/i.test(html)) throw new Error(`${path}: no <head> to mark noindex`)
  await writeFile(path, html.replace(/<head(\s[^>]*)?>/i, `$&${NOINDEX}`))
}
const manifestPath = join(devDocs, 'phone-manifest.json')
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
await writeFile(manifestPath, JSON.stringify({ ...manifest, name: `${manifest.name} (dev)`, short_name: `${manifest.short_name} dev` }))
