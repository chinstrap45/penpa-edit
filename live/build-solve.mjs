// Builds `docs/solve.html` from `live/solve.template.html`, and `docs/edit.html` from that plus the Setter page's parts.
// The template is the solve page as it ships, with a `{{js/<file>}}` mark where each shared script goes inline; to change the
// solve page, edit the template and rerun, and `test/build-solve.test.mjs` fails when a committed page differs from the build.
// edit.html is the Setter page (#724, spec #723): the same engine_bridge.js and docs/ui/, plus
// the setter's own cards and dialogs that only it loads, run it with `window.solvePage.setterPage` set (`engine.isSetterPage`,
// `getLayer`, `setLayer`; GLOSSARY.md's Setter page says what that changes), and `openPenpa`'s `edit: true` opens it.
// Each of its edits' `find` must occur exactly once in solve.html, so a moved line fails the build by name.
// Usage: node live/build-solve.mjs   (from the repo root; writes docs/solve.html and docs/edit.html)
import { readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const DOCS = new URL('../docs/', import.meta.url)
const TEMPLATE = new URL('solve.template.html', import.meta.url)

// Inline, because: dev_storage.js must run before anything reads saved data; the failure message's Penpa+ link needs
// solve_forward.js, and a script file can be what failed to load; the head reads the theme from settings_store.js before the
// first paint.
const SHARED_SCRIPTS = ['js/dev_storage.js', 'js/solve_forward.js', 'js/settings_store.js']
const sharedScript = (file) => readFileSync(new URL(file, DOCS), 'utf8').replaceAll('\r\n', '\n').replace(/^(?=.)/gm, '        ')

export const EDIT_EDITS = [
  {
    name: 'the Setter page flag',
    find: "            systemDark: matchMedia('(prefers-color-scheme: dark)'),\n",
    replace: "            setterPage: true,\n            systemDark: matchMedia('(prefers-color-scheme: dark)'),\n"
  },
  {
    name: 'a Setter page with no link opens the default grid',
    find: '            hasPuzzleData: () => solvePage.hasLink(),\n',
    replace: '            hasPuzzleData: () => true,\n'
  },
  {
    name: 'the Setter page keeps its puzzles (#727)',
    find: '            "./js/progress_autosave.js", // defines saveProgressNow and saves after each edit and tool change\n',
    replace: '            "./js/progress_autosave.js", // defines saveProgressNow and saves after each edit and tool change\n            "./js/saved_puzzles.js",\n'
  },
  {
    name: 'the Setter page\'s own cards and dialogs',
    find: '            "./ui/controls.js",\n',
    replace: `            "./ui/controls.js",
            "./ui/saved-puzzles.js",
            "./ui/share.js",
            "./ui/answer-check-card.js",
            "./ui/load-puzzle.js",
            "./ui/new-grid.js",
            "./ui/transform.js",
            "./ui/background.js",
            "./ui/tab-set.js",
            "./ui/sudoku-text.js",
`
  },
  {
    name: 'the Setter page\'s own title',
    find: '    <title>Penpa (chinstrap45 fork)</title>\n',
    replace: '    <title>Setter - Penpa (chinstrap45 fork)</title>\n'
  },
  {
    name: 'the Setter page\'s own description',
    find: '    <meta name="description" content="Web application to create and solve Sudokus and Puzzles.">\n',
    replace: '    <meta name="description" content="Web application to create Sudokus and Puzzles.">\n'
  },
  {
    name: 'the Setter page\'s own og:url',
    find: '    <meta property="og:url" content="https://chinstrap45.github.io/penpa-edit/solve.html">\n',
    replace: '    <meta property="og:url" content="https://chinstrap45.github.io/penpa-edit/edit.html">\n'
  },
  {
    name: 'the Setter page\'s own og:title',
    find: '    <meta property="og:title" content="Penpa (chinstrap45 fork)">\n',
    replace: '    <meta property="og:title" content="Setter - Penpa (chinstrap45 fork)">\n'
  },
  {
    name: 'the Setter page\'s own og:description',
    find: '    <meta property="og:description" content="Web application to create and solve Sudokus and Puzzles.">\n',
    replace: '    <meta property="og:description" content="Web application to create Sudokus and Puzzles.">\n'
  },
  {
    name: 'the Setter page\'s own twitter:url',
    find: '    <meta property="twitter:url" content="https://chinstrap45.github.io/penpa-edit/solve.html">\n',
    replace: '    <meta property="twitter:url" content="https://chinstrap45.github.io/penpa-edit/edit.html">\n'
  },
  {
    name: 'the Setter page\'s own twitter:title',
    find: '    <meta name="twitter:title" content="Penpa (chinstrap45 fork)">\n',
    replace: '    <meta name="twitter:title" content="Setter - Penpa (chinstrap45 fork)">\n'
  },
  {
    name: 'the Setter page\'s own twitter:description',
    find: '    <meta name="twitter:description" content="Web application to create and solve Sudokus and Puzzles.">\n',
    replace: '    <meta name="twitter:description" content="Web application to create Sudokus and Puzzles.">\n'
  },
  {
    name: 'the Setter page\'s loading screen has the controls over its left column',
    find: '<div class="boot" aria-hidden="true">\n    <div class="boot-corner" data-side="right"></div>\n',
    replace: '<div class="boot" aria-hidden="true">\n    <div class="boot-corner" data-side="left"></div>\n    <div class="boot-corner" data-side="right"></div>\n'
  },
  {
    name: 'a Setter page that cannot finish loading says open, not solve',
    find: 'or solve this puzzle on the Penpa+ page.',
    replace: 'or open this puzzle on the Penpa+ page.'
  }
]

const occurrences = (text, part) => text.split(part).length - 1

const inEolOf = (html, text) => text.replaceAll('\n', html.includes('\r\n') ? '\r\n' : '\n')

function applyEdits (page, edits, source, listName) {
  const own = (text) => inEolOf(page, text)
  let html = page
  for (const { name, find, replace } of edits) {
    const count = occurrences(html, own(find))
    if (count !== 1) {
      throw new Error(`build-solve: the text for the edit "${name}" occurs ${count} times in ${source}, not once: port the change into ${listName} in live/build-solve.mjs`)
    }
    html = html.replace(own(find), () => own(replace))
  }
  return html.endsWith('\n') ? html : html + own('\n')
}

// `template` is the text of `live/solve.template.html`; returns the text of `docs/solve.html`.
export function buildSolve (template) {
  let html = template
  for (const file of SHARED_SCRIPTS) {
    const mark = inEolOf(template, `{{${file}}}\n`)
    const count = occurrences(html, mark)
    if (count !== 1) throw new Error(`build-solve: the mark {{${file}}} occurs ${count} times in solve.template.html, not once`)
    html = html.replace(mark, () => inEolOf(template, sharedScript(file)))
  }
  return html.endsWith('\n') ? html : html + inEolOf(template, '\n')
}

export const buildEdit = (template) => applyEdits(buildSolve(template), EDIT_EDITS, 'solve.html', 'EDIT_EDITS')

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const template = await readFile(TEMPLATE, 'utf8')
  await writeFile(new URL('solve.html', DOCS), buildSolve(template))
  await writeFile(new URL('edit.html', DOCS), buildEdit(template))
}
