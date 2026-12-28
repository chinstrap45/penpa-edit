import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const UPSTREAM_REF = 'upstream/master'
// A tar of `docs/` is tens of megabytes (fonts, images).
const ARCHIVE_MAX_BYTES = 1 << 29

// Penpa+ 3.2.5 throws on every page opened from a link: `onload` reads the texts of the language before `load` has found the browser's (#1209).
// The unpacked copy starts in English, so a test still fails on any other error of its page. Gone from a later Penpa+, this throws: drop it.
const NO_LANGUAGE = '_language: null,'
function startInEnglish (docs) {
  const settings = join(docs, 'js', 'settings.js')
  const code = readFileSync(settings, 'utf8')
  if (!code.includes(NO_LANGUAGE)) throw new Error(`upstream's settings.js has no \`${NO_LANGUAGE}\`: drop startInEnglish`)
  writeFileSync(settings, code.replace(NO_LANGUAGE, "_language: 'EN',"))
}

export function unpackUpstreamDocs () {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `${UPSTREAM_REF}^{commit}`])
  } catch (e) {
    // `--verify --quiet` exits 1 for a ref that is not there; anything else (no git, not a repository) is its own failure.
    if (e.status !== 1) throw e
    throw new Error(`${UPSTREAM_REF} is missing: run \`bash .github/scripts/fetch-upstream.sh\``, { cause: e })
  }
  const archive = execFileSync('git', ['archive', '--format=tar', UPSTREAM_REF, 'docs'], { maxBuffer: ARCHIVE_MAX_BYTES })
  const dir = mkdtempSync(join(tmpdir(), 'upstream-docs-'))
  try {
    execFileSync('tar', ['-x', '-C', dir], { input: archive })
    startInEnglish(join(dir, 'docs'))
  } catch (e) {
    rmSync(dir, { recursive: true, force: true })
    throw e
  }
  return {
    pageUrl: pathToFileURL(join(dir, 'docs', 'index.html')).href,
    remove: () => rmSync(dir, { recursive: true, force: true })
  }
}
