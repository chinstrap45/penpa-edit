// PreToolUse hook: an implement-lane worker cannot write the recordings directory, so a worker whose replay goes red can
// only change code or stop and report; the controller, or Chris, runs `npm run recordings:approve` after reading the
// diff. A worker is a session whose project is a workspace under `.claude/worktrees/`, or a call whose `cwd` is under one: a
// subagent's call carries its worktree as `cwd` and the primary checkout as the project (#1012). Bash is read for the common
// write forms aimed at it (a redirection, `tee`, `cp`, `rm`, `sed -i`, a `git checkout` or `git restore`
// of it or a directory above it), following `cd`, and for a run of the approve command; anything subtler, such as a
// script that writes the files itself, is not seen, and CI's expected-file gate still fails the change. The generator
// and the test runs, which write recordings as their job, are allowed. A call the hook cannot read is denied.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { RECORDINGS_DIR } from '../../live/recordings.mjs'
import { parseCall, someSegment, unquote, writeDeny } from './command-parser.mjs'

const REASON = `Implement-lane workers cannot write ${RECORDINGS_DIR}** (#33). Change code, or stop and report the red ` +
  'replay to your controller; the controller or Chris runs npm run recordings:approve for the ids the ticket lists. A controller ' +
  'whose shell sits in a worktree: cd back to the primary checkout and run it as cd <worktree> && npm run ...'
const WRITERS = new Set(['cp', 'mv', 'rm', 'touch', 'truncate', 'ln', 'install', 'rsync', 'tee'])
const GIT_WRITERS = new Set(['checkout', 'restore', 'rm', 'mv'])
// The workspace a directory is in, if it is in one.
const workspaceOf = (dir) => dir?.match(/^.*?\/\.claude\/worktrees\/[^/]+/)?.[0]
// Whether `path` is under the recordings directory, or, when `above` is set, a directory that holds it.
function touches (cwd, recordings, path, above = false) {
  const at = resolve(cwd, path)
  return `${at}/`.includes(`/${RECORDINGS_DIR}`) || (above && `${recordings}/`.startsWith(`${at}/`))
}

function runsApprove ([name, ...args]) {
  if (name === 'npm') return ['run', 'run-script'].includes(args[0]) && args[1] === 'recordings:approve'
  return name === 'node' && args.some((a) => a.endsWith('approve-recordings.mjs'))
}

function bashWrites (startCwd, recordings, command) {
  return someSegment(startCwd, command, (segment, words, cwd) => {
    if (runsApprove(words)) return true
    for (const [, target] of segment.matchAll(/(?:^|[^0-9&>])>>?\s*("[^"]*"|'[^']*'|[^\s;&|]+)/g)) {
      if (touches(cwd, recordings, unquote(target))) return true
    }
    const [name, ...args] = words
    const git = name === 'git' && GIT_WRITERS.has(args[0])
    const writes = WRITERS.has(name) || git || (['sed', 'perl'].includes(name) && args.some((a) => /^-[a-zA-Z]*i/.test(a)))
    const paths = args.filter((a) => !a.startsWith('-'))
    return writes && paths.some((a) => touches(cwd, recordings, a, git || name === 'rm'))
  })
}

function denied (raw) {
  const project = process.env.CLAUDE_PROJECT_DIR
  const call = parseCall(raw)
  if (!call) return true // a call this hook cannot read is denied: it may be a worker's
  const workspace = workspaceOf(call.cwd) ?? workspaceOf(project)
  if (!workspace) return false
  const recordings = resolve(workspace, RECORDINGS_DIR)
  if (call.tool === 'Bash') return bashWrites(call.cwd, recordings, call.args.command ?? '')
  const path = call.args.file_path ?? call.args.notebook_path
  return path !== undefined && touches(call.cwd, recordings, path)
}

if (denied(readFileSync(0, 'utf8'))) writeDeny(REASON)
