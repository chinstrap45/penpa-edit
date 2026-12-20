// The pure parts of `live/measure-selection.mjs` (#864): reading a git diff's hunks, carrying a line of an older
// version to a newer one, finding the function a span of text sits in, and the median. Kept apart so `test/` can check
// them without a browser.

// The hunks of a `git diff -U0` as `{ oldStart, oldCount, newStart, newCount }`; a header with no count means 1.
export function parseHunks (diff) {
  return [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({
    oldStart: Number(m[1]),
    oldCount: m[2] === undefined ? 1 : Number(m[2]),
    newStart: Number(m[3]),
    newCount: m[4] === undefined ? 1 : Number(m[4])
  }))
}

// The lines of the new side a diff touched: the added lines, and for a pure deletion the two lines either side of it.
export function changedLines (hunks) {
  const lines = new Set()
  for (const { newStart, newCount } of hunks) {
    if (newCount === 0) {
      if (newStart > 0) lines.add(newStart)
      lines.add(newStart + 1)
    } else {
      for (let i = 0; i < newCount; i++) lines.add(newStart + i)
    }
  }
  return [...lines].sort((a, b) => a - b)
}

// Where line `line` of the old side of a diff is on its new side, or null when a hunk rewrote it.
export function carryLine (line, hunks) {
  let delta = 0
  for (const { oldStart, oldCount, newCount } of hunks) {
    if (oldCount > 0 && line >= oldStart && line < oldStart + oldCount) return null
    const endsBefore = oldCount > 0 ? oldStart + oldCount <= line : oldStart < line
    if (endsBefore) delta += newCount - oldCount
  }
  return line + delta
}

// The functions a changed span `[start, end)` of a script touches: the innermost function holding its first character,
// the innermost holding its last, and every function inside it. `functions` are `{ start, end }` from V8's coverage,
// the script itself among them (a change outside any function is the script's own).
export function functionsTouched (functions, start, end) {
  const innermost = (offset) => functions
    .filter((f) => f.start <= offset && offset < f.end)
    .reduce((best, f) => (best === null || f.end - f.start < best.end - best.start ? f : best), null)
  const touched = new Set([innermost(start), innermost(end - 1), ...functions.filter((f) => f.start >= start && f.end <= end)])
  touched.delete(null)
  return [...touched]
}

export function median (numbers) {
  if (numbers.length === 0) return 0
  const sorted = [...numbers].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// The offsets of line `n` (1-based) of `text`, trimmed of its whitespace; null for a blank or missing line.
export function lineSpan (text, n) {
  let start = 0
  for (let i = 1; i < n; i++) {
    const nl = text.indexOf('\n', start)
    if (nl < 0) return null
    start = nl + 1
  }
  const nl = text.indexOf('\n', start)
  const raw = text.slice(start, nl < 0 ? text.length : nl)
  const lead = raw.length - raw.trimStart().length
  const body = raw.trim()
  return body === '' ? null : [start + lead, start + lead + body.length]
}
