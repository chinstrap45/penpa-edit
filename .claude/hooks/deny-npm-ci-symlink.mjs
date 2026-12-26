// PreToolUse hook: `npm ci` is allowed without a prompt, so the wipe REASON describes is denied here. A script that runs npm itself
// is not seen.
import { lstatSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseCall, someSegment, writeDeny } from './command-parser.mjs'

const REASON = '`npm ci` through a symlinked node_modules empties the primary checkout\'s node_modules, which every ' +
  'worktree shares. Use that shared install. Only when this branch changes package-lock.json: run `rm node_modules` first ' +
  '(the link only, never rm -r), then npm ci.'
const CI = new Set(['ci', 'clean-install', 'ic', 'install-clean', 'isntall-clean'])

function mayBeSymlink (path) {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    return true // unreadable (permissions, I/O): it may be one
  }
}

function wipesLink (startCwd, command) {
  return someSegment(startCwd, command, (segment, [name, sub, ...args], cwd) => {
    if (name !== 'npm' || !CI.has(sub)) return false
    const at = args.indexOf('--prefix')
    const prefix = at >= 0 ? args[at + 1] : args.find((a) => a.startsWith('--prefix='))?.slice('--prefix='.length)
    return mayBeSymlink(resolve(cwd, prefix ?? '.', 'node_modules'))
  })
}

function denied (raw) {
  const call = parseCall(raw)
  if (!call) return true
  return call.tool === 'Bash' && wipesLink(call.cwd, call.args.command ?? '')
}

if (denied(readFileSync(0, 'utf8'))) writeDeny(REASON)
