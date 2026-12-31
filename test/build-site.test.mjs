import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { tree } from './live-scratch.mjs'

const BUILDER = fileURLToPath(new URL('../live/build-site.mjs', import.meta.url))
const REPO = fileURLToPath(new URL('..', import.meta.url))
const NOINDEX = '<meta name="robots" content="noindex">'

const scratch = mkdtempSync(join(tmpdir(), 'build-site-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

function build (main, dev) {
  const out = join(mkdtempSync(join(scratch, 'out-')), 'site')
  const run = spawnSync(process.execPath, [BUILDER, main, dev, out], { encoding: 'utf8' })
  return { ...run, read: (path) => readFileSync(join(out, path), 'utf8'), has: (path) => existsSync(join(out, path)) }
}

const page = (name) => `<!DOCTYPE html>\n<html>\n  <head>\n    <title>${name}</title>\n  </head>\n  <body><header>${name}</header></body>\n</html>\n`
const sample = (name, files) => tree({
  'package.json': '{}',
  'docs/index.html': page(name),
  'docs/ui/inner.html': page(name),
  'docs/js/a.js': `// ${name}\n`,
  'docs/engine-test.html': page(name),
  'docs/phone-manifest.json': JSON.stringify({ name: 'An app', short_name: 'App', start_url: 'phone.html' }),
  ...files
})
const ESBUILD = dirname(createRequire(import.meta.url).resolve('esbuild/package.json'))
const pinned = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).devDependencies.esbuild
function checkoutWithEsbuild (name, files, version = pinned) {
  const checkout = sample(name, { 'package.json': JSON.stringify({ devDependencies: { esbuild: version } }), ...files })
  mkdirSync(join(checkout, 'node_modules'))
  symlinkSync(ESBUILD, join(checkout, 'node_modules/esbuild'))
  return checkout
}

describe('the site builder', () => {
  const built = build(sample('prod'), sample('dev'))

  it('puts main\'s docs at the root and dev\'s under /dev/', () => {
    assert.equal(built.status, 0, built.stderr)
    assert.equal(built.read('index.html'), page('prod'))
    assert.equal(built.read('ui/inner.html'), page('prod'))
    assert.equal(built.read('js/a.js'), '// prod\n')
    assert.equal(built.read('dev/js/a.js'), '// dev\n')
  })

  it('leaves the live tests\' engine page out of both sites', () => {
    assert.deepEqual(['engine-test.html', 'dev/engine-test.html'].filter(built.has), [])
  })

  it('marks every dev page noindex, and no prod page', () => {
    for (const path of ['dev/index.html', 'dev/ui/inner.html']) {
      assert.equal(built.read(path), page('dev').replace('<head>', `<head>${NOINDEX}`), path)
    }
    assert.doesNotMatch(built.read('index.html') + built.read('ui/inner.html'), /noindex/)
  })

  it('marks the dev phone app in both its names, and leaves the rest of its manifest and prod\'s alone', () => {
    const names = (path) => JSON.parse(built.read(path))
    assert.deepEqual(names('dev/phone-manifest.json'), { name: 'An app (dev)', short_name: 'App dev', start_url: 'phone.html' })
    assert.deepEqual(names('phone-manifest.json'), { name: 'An app', short_name: 'App', start_url: 'phone.html' })
  })

  it('refuses a dev page with no <head> to mark noindex, naming it', () => {
    const dev = tree({ 'package.json': '{}', 'docs/bare.html': '<p>bare</p>\n' })
    const run = build(sample('prod'), dev)
    assert.notEqual(run.status, 0)
    assert.match(run.stderr, /bare\.html: no <head>/)
  })

  it('builds from the repo\'s own tree, with no dev copy of the Redirect script', () => {
    const run = build(REPO, REPO)
    assert.equal(run.status, 0, run.stderr)
    assert.equal(run.read('solve.html'), readFileSync(join(REPO, 'docs/solve.html'), 'utf8'))
    for (const name of ['index.html', 'solve.html', 'edit.html', 'phone.html', 'gallery.html', 'finger-test.html']) {
      assert.match(run.read(`dev/${name}`), /<meta name="robots" content="noindex">/, name)
    }
    assert.equal(run.has('dev/penpa-redirect.user.js'), false)
  })

  it('has the finger test page, which search engines leave out on prod too and no other page names', () => {
    const docs = join(REPO, 'docs')
    assert.match(readFileSync(join(docs, 'finger-test.html'), 'utf8'), /<meta name="robots" content="noindex/)
    const naming = readdirSync(docs, { recursive: true })
      .filter((file) => /\.(html|js|css|json)$/.test(file) && readFileSync(join(docs, file), 'utf8').includes('finger-test'))
    assert.deepEqual(naming.sort(), ['finger-test.html', 'ui/finger-test.css', 'ui/finger-test.js'])
  })
})

const SCRIPT = `// A note.
const unusedName = 1 /* another */
function neverCalled (firstArgument) {
  return firstArgument + '→  // kept'
}
`
const STRIPPED_SCRIPT = 'const unusedName=1;function neverCalled(firstArgument){return firstArgument+"→  // kept"}\n'
const SHEET = '/* A note. */\n.ui-a {\n  color: oklch(0.5 0.1 200);\n}\n'
const STRIPPED_SHEET = '.ui-a{color:oklch(0.5 0.1 200)}\n'

describe('a checkout whose package.json lists esbuild', () => {
  const files = { 'docs/js/a.js': SCRIPT, 'docs/ui/a.css': SHEET }

  it('has its scripts and style sheets stripped, top-level names kept, and the other checkout\'s bytes left alone', () => {
    const run = build(sample('prod', files), checkoutWithEsbuild('dev', files))
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(['js/a.js', 'ui/a.css', 'dev/js/a.js', 'dev/ui/a.css'].map(run.read), [SCRIPT, SHEET, STRIPPED_SCRIPT, STRIPPED_SHEET])
  })

  it('is stripped at the root too', () => {
    const run = build(checkoutWithEsbuild('prod', files), sample('dev', files))
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(['js/a.js', 'dev/js/a.js'].map(run.read), [STRIPPED_SCRIPT, SCRIPT])
  })

  it('keeps its libraries byte for byte, and a comment marked as a licence in any other file', () => {
    const run = build(sample('prod'), checkoutWithEsbuild('dev', {
      'docs/js/libs/lib.js': SCRIPT,
      'docs/ui/vendor/kit/kit.css': SHEET,
      'docs/js/a.js': `/*! Copyright (c) A */\n/** @license B */\n${SCRIPT}`
    }))
    assert.equal(run.status, 0, run.stderr)
    assert.equal(run.read('dev/js/libs/lib.js'), SCRIPT)
    assert.equal(run.read('dev/ui/vendor/kit/kit.css'), SHEET)
    assert.match(run.read('dev/js/a.js'), /\/\*! Copyright \(c\) A \*\/[^]*\/\*\* @license B \*\//)
  })

  for (const line of ['Copyright (c) A', 'MIT License, (c) A', 'Under the MIT licence']) {
    it(`is refused where "${line}" would be stripped, naming the file`, () => {
      const run = build(sample('prod'), checkoutWithEsbuild('dev', { 'docs/js/a.js': `// ${line}\n${SCRIPT}` }))
      assert.notEqual(run.status, 0)
      assert.match(run.stderr, /js\/a\.js: .*would be stripped/)
    })
  }

  it('is refused where the esbuild installed is not the one it lists', () => {
    const run = build(sample('prod'), checkoutWithEsbuild('dev', {}, '0.0.1'))
    assert.notEqual(run.status, 0)
    assert.match(run.stderr, /asks for esbuild 0\.0\.1/)
  })
})

describe('the Pages workflow', () => {
  const workflow = () => readFileSync(join(REPO, '.github/workflows/pages.yml'), 'utf8')

  it('runs on a push to main or dev and by hand, and deploys with Actions', () => {
    assert.match(workflow(), /^on:\n {2}push:\n {4}branches: \[main, dev\]\n {2}workflow_dispatch:\n/m)
    assert.match(workflow(), /uses: actions\/upload-pages-artifact@v\d+\n {8}with:\n {10}path: _site\n/)
    assert.match(workflow(), /uses: actions\/deploy-pages@v\d+\n/)
    assert.match(workflow(), /^ {2}pages: write\n {2}id-token: write\n/m)
  })

  it('installs each checkout\'s own packages before the build, and runs no install script', () => {
    const steps = [...workflow().matchAll(/^ {6}- run: (.*)(?:\n {8}working-directory: (\S+))?$/gm)].map(([, command, dir]) => [command, dir])
    assert.deepEqual(steps, [['npm ci --ignore-scripts', 'prod'], ['npm ci --ignore-scripts', 'dev'], ['node dev/live/build-site.mjs prod dev _site', undefined]])
  })

  it('checks out both branches and builds them with dev\'s live/build-site.mjs', () => {
    const checkouts = [...workflow().matchAll(/uses: actions\/checkout@v\d+\n {8}with:\n {10}ref: (\S+)\n {10}path: (\S+)\n/g)]
    assert.deepEqual(checkouts.map(([, ref, path]) => [ref, path]), [['main', 'prod'], ['dev', 'dev']])
    const command = workflow().match(/^ +- run: (node .*)$/m)[1]
    const cwd = mkdtempSync(join(scratch, 'run-'))
    for (const name of ['prod', 'dev']) symlinkSync(REPO, join(cwd, name))
    const run = spawnSync('bash', ['-c', command], { cwd, encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    assert.match(readFileSync(join(cwd, '_site/dev/index.html'), 'utf8'), /noindex/)
  })
})
