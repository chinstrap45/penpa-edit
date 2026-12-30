// Writes the folder GitHub Pages deploys: the `main` checkout's `docs/` at the root, the `dev` checkout's `docs/` under `dev/` with every
// page marked noindex and the phone app's name marked dev. A checkout whose package.json lists esbuild has its scripts and style sheets
// stripped of comments and spaces, by the esbuild installed in it: so prod's bytes change only with a promotion.
// Usage: node live/build-site.mjs <main checkout> <dev checkout> <out>   (`out` must not exist)
import { cp, mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, join } from 'node:path'

const NOINDEX = '<meta name="robots" content="noindex">'

const [main, devCheckout, out] = process.argv.slice(2)
if (!out) throw new Error('usage: node live/build-site.mjs <main checkout> <dev checkout> <out>')

// The live tests' engine page is no page of either site.
const isDeployed = (path) => basename(path) !== 'engine-test.html'

// Other people's code, deployed as they publish it.
const LIBRARIES = /^(js\/libs|ui\/vendor)\//

async function esbuildOf (checkout) {
  // Node looks for a package upwards from the path it is given, which a symlink to a checkout would change.
  const manifest = await realpath(join(checkout, 'package.json'))
  const wanted = JSON.parse(await readFile(manifest, 'utf8')).devDependencies?.esbuild
  if (!wanted) return null
  const esbuild = createRequire(manifest)('esbuild')
  // Another version can write other bytes than the deploy's.
  if (esbuild.version !== wanted) throw new Error(`${manifest} asks for esbuild ${wanted}, and ${esbuild.version} is installed`)
  return esbuild
}

// esbuild keeps a comment that opens with /*! or holds @license, and drops any other one.
const licences = (text) => text.match(/copyright|licen[cs]e/gi)?.length ?? 0

async function strip (esbuild, docs) {
  const files = (await readdir(docs, { recursive: true })).filter((file) => /\.(js|css)$/.test(file) && !LIBRARIES.test(file))
  await Promise.all(files.map(async (file) => {
    const path = join(docs, file)
    const source = await readFile(path, 'utf8')
    // `minifyWhitespace` alone, which keeps every top-level name: the pages' classic scripts share them. It can still rename a local that
    // shadows another name. esbuild escapes all but ASCII unless told `utf8`.
    const { code } = await esbuild.transform(source, { loader: file.endsWith('.js') ? 'js' : 'css', minifyWhitespace: true, legalComments: 'inline', charset: 'utf8', sourcefile: file })
    if (licences(code) !== licences(source)) throw new Error(`${path}: a comment that says copyright or licence would be stripped; open it with /*! to keep it`)
    await writeFile(path, code)
  }))
}

async function copyDocs (checkout, to) {
  const esbuild = await esbuildOf(checkout)
  await cp(join(checkout, 'docs'), to, { recursive: true, filter: isDeployed })
  if (esbuild) await strip(esbuild, to)
}

await mkdir(out)
await copyDocs(main, out)
const devDocs = join(out, 'dev')
await copyDocs(devCheckout, devDocs)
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
