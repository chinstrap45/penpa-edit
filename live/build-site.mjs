// Writes the folder GitHub Pages deploys: the `main` checkout's `docs/` at the root, the `dev` checkout's `docs/` under `dev/` with every
// page marked noindex and the phone app's name marked dev, and at `dev/penpa-redirect.user.js` a copy of `dev`'s Redirect script that sends links to the dev site and updates
// from it. Each line the copy changes must occur exactly once in the script, so the copy can never update from prod or send links there.
// Usage: node live/build-site.mjs <main checkout> <dev checkout> <out>   (`out` must not exist)
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

const USERSCRIPT = 'userscript/penpa-redirect.user.js'
const NOINDEX = '<meta name="robots" content="noindex">'

function rewrite (text, name, line, to) {
  const found = [...text.matchAll(new RegExp(line, 'gm'))].length
  if (found !== 1) throw new Error(`${USERSCRIPT}: the ${name} line occurs ${found} times, not once`)
  return text.replace(new RegExp(line, 'm'), to)
}

function devScript (text) {
  let prod
  text = rewrite(text, 'const FORK_URL', /^( *const FORK_URL = ')([^'\r\n]*)'/.source, (all, start, url) => {
    prod = url
    return `${start}${url}dev/'`
  })
  const dev = `${prod}dev/`
  text = rewrite(text, '@name', /^(\/\/ @name +[^\r\n]*)/.source, '$1 (dev)')
  text = rewrite(text, '@updateURL', /^(\/\/ @updateURL +)[^\r\n]*/.source,
    (all, start) => `// @match        ${prod}*\n// @exclude      ${dev}*\n${start}${dev}penpa-redirect.user.js`)
  text = rewrite(text, '@downloadURL', /^(\/\/ @downloadURL +)[^\r\n]*/.source, `$1${dev}penpa-redirect.user.js`)
  text = rewrite(text, 'const PENPA_URLS', /^( *const PENPA_URLS = \[[^\]\r\n]*)\]/.source, `$1, '${prod}']`)
  // A dev address starts with the prod one, so the copy would catch its own pages. The added `/` takes in `.../dev`.
  return rewrite(text, 'const penpa', /^( *const penpa = )(PENPA_URLS\.find[^\r\n]*)/.source,
    "$1!(location.href.split(/[?#]/)[0] + '/').startsWith(FORK_URL) && $2")
}

const [main, devCheckout, out] = process.argv.slice(2)
if (!out) throw new Error('usage: node live/build-site.mjs <main checkout> <dev checkout> <out>')

// Made before anything is written, so a refusal leaves no folder to deploy.
const script = devScript(await readFile(join(devCheckout, USERSCRIPT), 'utf8'))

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
await writeFile(join(devDocs, 'penpa-redirect.user.js'), script)
