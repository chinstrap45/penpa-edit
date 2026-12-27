// The expected-file gate: a PR may change a recording's expected file only when a ticket it closes listed that recording's id before
// the fix started, under a `## Expected changes` heading, one `- \`<id>\`: <the change in words>` bullet per id. The fix started at the
// earliest author date of the PR's commits, which a rebase or an amend keeps. A new expected file passes unlisted.
//
// A spec's integration PR holds one squash commit per slice, whose author date is the slice's merge. So each slice is judged by the
// slice's own PR, which GitHub keeps: the tickets that PR's body closes, and the earliest author date of that PR's commits. A slice PR
// is one merged into this PR's branch whose merge commit this PR holds. Every other commit is judged as the PR's own work.
//
// Run by `.github/workflows/ci.yml` on a pull request:
//   node .github/scripts/expected-gate.mjs <pr> <base-sha> <head-sha> <comment-file>
// with GH_TOKEN, GITHUB_REPOSITORY and GITHUB_OUTPUT set. Writes the comment to <comment-file> and `changed=true` or
// `changed=false` to GITHUB_OUTPUT, and exits 1 when an expected file changed unlisted.
import { execFileSync } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { expectedDiff } from '../../live/expected-diff.mjs'
import { EXPECTED_SUFFIX, STEPS_SUFFIX, changedExpectedFiles } from '../../live/recordings.mjs'

const HEADING = /^## Expected changes\s*$/
// Lines of one recording's diff the comment shows, halved while the comment is too long.
export const DIFF_LINES = 40
// GitHub refuses a comment over 65536 characters.
const COMMENT_CHARS = 65000

export function listedIds (body) {
  const ids = new Set()
  let inSection = false
  for (const line of body.split(/\r?\n/)) {
    if (/^#{1,2} /.test(line)) inSection = HEADING.test(line)
    else if (inSection) {
      const id = line.match(/^\s*[-*] `([^`]+)`/)?.[1]
      if (id) ids.add(id)
    }
  }
  return ids
}

// The tickets a PR body closes with a `#<n>` line, outside code and hidden comments. GitHub's other forms (`owner/repo#<n>`, an issue's
// address) are not read, so a body that uses one closes nothing here.
export function closingKeywords (body) {
  const text = body.replace(/<!--[\s\S]*?(?:-->|$(?![\s\S]))|^[ \t]*(```|~~~)[\s\S]*?(?:^[ \t]*\1|$(?![\s\S]))|(`+)[^\n]*?\2/gm, '')
  return [...text.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \t]+#(\d+)\b/gi)].map(([, number]) => Number(number))
}

// `changes`: { id, status: 'added' | 'modified' | 'deleted', works } per changed expected file. `works`: each piece of
// work that changed it, { slice, fixStartedAt, tickets }, `slice` its PR's number, or none for this PR's own work.
// `tickets`: { number, versions: [{ at, body }] } per ticket its PR closes, the body's versions oldest first. An id is
// listed in advance when, for every work, a ticket's body lists it now and listed it in a version dated no later than
// `fixStartedAt`.
export function gateVerdict (changes) {
  const verdict = { approved: [], added: [], unlisted: [] }
  for (const { id, status, works } of changes) {
    if (status === 'added') {
      verdict.added.push(id)
      continue
    }
    const judged = works.map((work) => judgeWork(id, work))
    const reasons = judged.flatMap(({ reason }) => reason ?? [])
    if (reasons.length) verdict.unlisted.push({ id, reason: reasons.join('; ') })
    else verdict.approved.push({ id, tickets: [...new Set(judged.map(({ ticket }) => ticket))] })
  }
  return verdict
}

function judgeWork (id, { slice, fixStartedAt, tickets }) {
  const listingTickets = tickets.filter(({ versions }) => listedIds(versions.at(-1).body).has(id))
  const inAdvance = listingTickets.find(({ versions }) => versions.some(({ at, body }) => at <= fixStartedAt && listedIds(body).has(id)))
  if (inAdvance) return { ticket: inAdvance.number }
  if (!listingTickets.length) return { reason: `no ticket ${slice ? `slice PR #${slice}` : 'this PR'} closes lists it` }
  const { number, versions } = listingTickets[0]
  const at = versions.find(({ body }) => listedIds(body).has(id)).at
  return { reason: `#${number} listed it at ${at}, after the fix started at ${fixStartedAt}${slice ? ` in slice PR #${slice}` : ''}` }
}

export function commentBody (gate) {
  let shown = DIFF_LINES
  let body = commentWith(gate, shown)
  while (body.length > COMMENT_CHARS && shown > 0) {
    shown = Math.floor(shown / 2)
    body = commentWith(gate, shown)
  }
  return body.slice(0, COMMENT_CHARS)
}

function commentWith ({ head, verdict, sections }, shown) {
  const out = [`## Expected-file gate at ${head}`, '']
  const block = (title, items) => {
    if (!items.length) return
    out.push(`### ${title}`, '')
    for (const { id, note } of items) {
      const lines = sections.get(id)
      out.push(`#### \`${id}\`${note ? ` — ${note}` : ''}`, '', ...lines.slice(0, shown).map((line) => `- ${line}`))
      if (lines.length > shown) out.push(`- … and ${lines.length - shown} more lines: \`git diff\` the file to see them all`)
      out.push('')
    }
  }
  block('Not listed in advance: this check fails', verdict.unlisted.map(({ id, reason }) => ({ id, note: reason })))
  block('Approved', verdict.approved.map(({ id, tickets }) => ({ id, note: `listed in ${tickets.map((n) => `#${n}`).join(', ')}` })))
  block('New recordings', verdict.added.map((id) => ({ id })))
  return out.join('\n')
}

const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 })
const git = (...args) => run('git', ...args)
const gh = (...args) => run('gh', ...args)

function jsonAt (sha, path) {
  if (!git('ls-tree', '--name-only', sha, '--', path).trim()) return null
  return JSON.parse(git('show', `${sha}:${path}`))
}

const earliest = (dates) => dates.map((d) => new Date(d).toISOString()).sort()[0]

// { sha, authoredAt, paths } per commit of the PR. A merge's paths are those where it differs from git's own merge of its parents
// (`--remerge-diff`), so a resolution that keeps one side whole shows too, which a diff against the parents hides.
function commitsOf (base, head) {
  const log = git('-c', 'core.quotePath=false', 'log', '--remerge-diff', '--no-renames', '--name-only', '--format=%x00%H%n%aI', `${base}..${head}`)
  return log.split('\0').slice(1).map((entry) => {
    const [sha, authoredAt, ...paths] = entry.split('\n').filter(Boolean)
    return { sha, authoredAt, paths: new Set(paths) }
  })
}

// The most commits `gh pr view` returns.
const GH_COMMITS = 100
const GH_PRS = 1000

const ISSUE_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { issueOrPullRequest(number: $number) {
    ... on Issue { body createdAt userContentEdits(first: 100) { totalCount nodes { editedAt diff } } }
  } }
}`

// Null for a pull request's number, which closes no ticket. Oldest first: GitHub keeps each edit's whole body, the oldest being the original.
function ticketVersions (repo, number) {
  const [owner, name] = repo.split('/')
  const { data } = JSON.parse(gh('api', 'graphql', '-f', `query=${ISSUE_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`))
  const { body, createdAt, userContentEdits: edits } = data.repository.issueOrPullRequest
  if (body == null) return null
  if (edits.totalCount > edits.nodes.length) throw new Error(`#${number} has ${edits.totalCount} edits; the gate reads 100`)
  if (!edits.nodes.length) return [{ at: new Date(createdAt).toISOString(), body }]
  const versions = edits.nodes.map(({ editedAt, diff }) => {
    if (diff == null) throw new Error(`#${number}: GitHub returned no body for its edit at ${editedAt}`)
    return { at: new Date(editedAt).toISOString(), body: diff }
  })
  return versions.sort((a, b) => a.at.localeCompare(b.at))
}

// GitHub fills `closingIssuesReferences` only for a PR into the default branch.
function closedTickets (repo, pull, defaultBranch) {
  const linked = pull.closingIssuesReferences
    .filter((issue) => `${issue.repository.owner.login}/${issue.repository.name}` === repo)
    .map(({ number }) => number)
  const named = pull.baseRefName === defaultBranch ? [] : closingKeywords(pull.body)
  return [...new Set([...linked, ...named])].map((number) => ({ number, versions: ticketVersions(repo, number) })).filter(({ versions }) => versions)
}

function mergedSlices (repo, branch, commits, defaultBranch) {
  const merged = JSON.parse(gh('pr', 'list', '--repo', repo, '--base', branch, '--state', 'merged', '--limit', String(GH_PRS), '--json', 'number,mergeCommit'))
  if (merged.length >= GH_PRS) throw new Error(`${GH_PRS} PRs or more merged into ${branch}; the gate reads no more than that`)
  return merged.flatMap(({ number, mergeCommit }) => {
    const commit = commits.find(({ sha }) => sha === mergeCommit?.oid)
    if (!commit) return []
    const pull = JSON.parse(gh('pr', 'view', String(number), '--repo', repo, '--json', 'baseRefName,body,closingIssuesReferences,commits'))
    if (pull.commits.length >= GH_COMMITS) throw new Error(`slice PR #${number} has ${GH_COMMITS} commits or more; gh returns no more than that`)
    return [{ slice: number, commit, fixStartedAt: earliest(pull.commits.map(({ authoredDate }) => authoredDate)), tickets: closedTickets(repo, pull, defaultBranch) }]
  })
}

function diffLines (base, head, { path, status }) {
  const before = jsonAt(base, path)
  const after = jsonAt(head, path)
  if (status === 'added') return [`a new expected file of ${after.checkpoints.length} checkpoints`]
  if (status === 'deleted') return [`the expected file is deleted; it had ${before.checkpoints.length} checkpoints`]
  const { steps } = jsonAt(head, path.slice(0, -EXPECTED_SUFFIX.length) + STEPS_SUFFIX)
  const lines = expectedDiff({ steps, before, after })
  return lines.length ? lines : ['no checkpoint changed']
}

async function main ([pr, base, head, commentFile]) {
  const repo = process.env.GITHUB_REPOSITORY
  const output = process.env.GITHUB_OUTPUT
  if (!pr || !base || !head || !commentFile || !repo || !output) {
    throw new Error('usage: GITHUB_REPOSITORY=<owner/name> GITHUB_OUTPUT=<file> node .github/scripts/expected-gate.mjs <pr> <base-sha> <head-sha> <comment-file>')
  }
  const changed = changedExpectedFiles(base, head)
  appendFileSync(output, `changed=${changed.length > 0}\n`)
  if (!changed.length) {
    // Replaces an earlier run's comment, which may say this check fails.
    writeFileSync(commentFile, `## Expected-file gate at ${head}\n\nNo expected file changed.\n`)
    console.log('No expected file changed.')
    return 0
  }
  const defaultBranch = JSON.parse(gh('repo', 'view', repo, '--json', 'defaultBranchRef')).defaultBranchRef.name
  const pull = JSON.parse(gh('pr', 'view', pr, '--repo', repo, '--json', 'baseRefName,headRefName,body,closingIssuesReferences'))
  const commits = commitsOf(base, head)
  const slices = mergedSlices(repo, pull.headRefName, commits, defaultBranch)
  const own = { fixStartedAt: earliest(commits.map(({ authoredAt }) => authoredAt)), tickets: closedTickets(repo, pull, defaultBranch) }
  const ownCommits = commits.filter((commit) => !slices.some((slice) => slice.commit === commit))
  const verdict = gateVerdict(changed.map((change) => {
    const works = slices.filter(({ commit }) => commit.paths.has(change.path))
    if (!works.length || ownCommits.some(({ paths }) => paths.has(change.path))) works.push(own)
    return { ...change, works }
  }))
  const sections = new Map(changed.map((change) => [change.id, diffLines(base, head, change)]))
  writeFileSync(commentFile, commentBody({ head, verdict, sections }) + '\n')
  for (const { id, reason } of verdict.unlisted) console.error(`${id}: expected file changed, not listed in advance: ${reason}`)
  console.log(`${verdict.approved.length} approved, ${verdict.added.length} new, ${verdict.unlisted.length} not listed in advance`)
  return verdict.unlisted.length ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2))
