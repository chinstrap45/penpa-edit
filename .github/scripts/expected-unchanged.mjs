// The nightly merge's check that no expected file changed (#33): every expected-file change an upstream merge brings
// goes to Chris, so the nightly pushes no merge that has one. It asks the same `changedExpectedFiles` the PR gate asks
// (`live/recordings.mjs`), so moving the files cannot switch it off.
//
//   node .github/scripts/expected-unchanged.mjs <base> <head> <report-file>
//
// Appends the changed files to <report-file> and exits 1 when there are any.
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { changedExpectedFiles } from '../../live/recordings.mjs'

function main ([base, head, report]) {
  if (!base || !head || !report) throw new Error('usage: node .github/scripts/expected-unchanged.mjs <base> <head> <report-file>')
  const changed = changedExpectedFiles(base, head)
  if (!changed.length) return 0
  appendFileSync(report, `## The merge changes expected files\n\nChris rules whether each is a fix or a regression.\n\n${changed.map(({ path }) => `- \`${path}\``).join('\n')}\n\n`)
  return 1
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2))
