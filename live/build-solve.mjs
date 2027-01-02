// Builds `docs/solve.html` from `live/solve.template.html`, and from that `docs/edit.html`, `docs/phone.html` and `docs/phone-edit.html`.
// The template is the solve page as it ships, with a `{{js/<file>}}` mark where each shared script goes inline; to change the
// solve page, edit the template and rerun, and `test/build-solve.test.mjs` fails when a committed page differs from the build.
// edit.html is the Setter page (#724, spec #723): the same Bridge and docs/ui/, plus
// the setter's own cards and dialogs that only it loads, run it with `window.solvePage.setterPage` set (`engine.isSetterPage`,
// `getLayer`, `setLayer`; docs/js/engine_bridge*.js say what that changes), and `openPenpa`'s `edit: true` opens it.
// Each edit's `find` must occur exactly once in solve.html, so a moved line fails the build by name.
// phone.html is the phone page (spec #1131): solve.html with the UI scripts, style sheet and body of its own (`PHONE_EDITS`), its first
// frame being live/phone-frame.html.
// phone-edit.html is the phone's Setter page (spec #1386): the phone page's edits with the Setter page's own (`PHONE_EDIT_EDITS`), its
// first frame being live/phone-edit-frame.html.
// Usage: node live/build-solve.mjs   (from the repo root; writes docs/solve.html, docs/edit.html, docs/phone.html and docs/phone-edit.html)
import { readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const DOCS = new URL('../docs/', import.meta.url)
const TEMPLATE = new URL('solve.template.html', import.meta.url)
const PHONE_FRAME = new URL('phone-frame.html', import.meta.url)
const PHONE_EDIT_FRAME = new URL('phone-edit-frame.html', import.meta.url)

// Inline, because: dev_storage.js must run before anything reads saved data; the failure message's Penpa+ link needs
// solve_forward.js, and a script file can be what failed to load; the head reads the theme from settings_store.js before the
// first paint.
const SHARED_SCRIPTS = ['js/dev_storage.js', 'js/solve_forward.js', 'js/settings_store.js']
const readLf = (url) => readFileSync(url, 'utf8').replaceAll('\r\n', '\n')
const sharedScript = (file) => readLf(new URL(file, DOCS)).replace(/^(?=.)/gm, '        ')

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
            "./ui/make-grid.js",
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
    find: 'or solve this puzzle on the Penpa+ page',
    replace: 'or open this puzzle on the Penpa+ page'
  }
]

// The parts of docs/ui/ that hold no desktop layout, then the phone page's own.
const PHONE_UI_SCRIPTS = [
  'ui-kit', 'error-notice', 'tool-guide', 'style-pictures', 'pin-list', 'preset-list', 'board-coordinates', 'board-view', 'board-touch', 'rules-card', 'puzzle-actions', 'setting-rows', 'size-board', 'vendor/lit/lit.iife', 'engine-controller', 'phone-back', 'phone-sheet',
  'phone-rows', 'phone-link', 'phone-recent-puzzles', 'phone-numbers', 'vibration', 'cell-picking', 'tool-pictures', 'keypad', 'mode-column', 'preset-sheet', 'tools-page', 'trial', 'phone-try', 'phone-solved', 'phone-howto', 'phone-settings',
  'phone-menu', 'phone-bar', 'phone-notes', 'phone-screens', 'phone-board', 'phone'
]

// The phone's Setter page: the board, keys and tools of the phone page, then its own.
const PHONE_EDIT_UI_SCRIPTS = [
  'ui-kit', 'error-notice', 'tool-guide', 'style-pictures', 'pin-list', 'preset-list', 'board-coordinates', 'board-view', 'board-touch', 'rules-card', 'puzzle-actions', 'vendor/lit/lit.iife', 'engine-controller', 'phone-back', 'phone-sheet',
  'phone-rows', 'phone-link', 'phone-numbers', 'vibration', 'cell-picking', 'tool-pictures', 'keypad', 'mode-column', 'preset-sheet', 'tools-page', 'phone-bar', 'phone-notes', 'phone-screens', 'phone-board',
  'make-grid', 'phone-new-grid', 'phone-puzzle', 'phone-layers', 'phone-places', 'phone-objects', 'phone-outside', 'phone-edit'
]

// The solve page's style sheets after desk.css, in the order the template links them.
const DESK_SHEETS = ['cards', 'board', 'card-bodies', 'solving', 'dark', 'dialogs', 'boot', 'menu-dialogs']

export const PHONE_EDITS = [
  {
    name: 'the phone page opens on a phone: it forwards nobody',
    find: '    <script>forwardPhone();</script>\n',
    replace: ''
  },
  {
    name: 'the phone page fills the screen, under a notch too',
    find: '<meta name="viewport" content="width=device-width"/>',
    replace: '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>'
  },
  {
    name: 'the phone page\'s own description',
    find: '    <meta name="description" content="Web application to create and solve Sudokus and Puzzles.">\n',
    replace: '    <meta name="description" content="Web application to solve Sudokus and Puzzles.">\n'
  },
  {
    name: 'the phone page\'s own og:description',
    find: '    <meta property="og:description" content="Web application to create and solve Sudokus and Puzzles.">\n',
    replace: '    <meta property="og:description" content="Web application to solve Sudokus and Puzzles.">\n'
  },
  {
    name: 'the phone page\'s own twitter:description',
    find: '    <meta name="twitter:description" content="Web application to create and solve Sudokus and Puzzles.">\n',
    replace: '    <meta name="twitter:description" content="Web application to solve Sudokus and Puzzles.">\n'
  },
  {
    name: 'the phone page\'s own og:url',
    find: '    <meta property="og:url" content="https://chinstrap45.github.io/penpa-edit/solve.html">\n',
    replace: '    <meta property="og:url" content="https://chinstrap45.github.io/penpa-edit/phone.html">\n'
  },
  {
    name: 'the phone page\'s own twitter:url',
    find: '    <meta property="twitter:url" content="https://chinstrap45.github.io/penpa-edit/solve.html">\n',
    replace: '    <meta property="twitter:url" content="https://chinstrap45.github.io/penpa-edit/phone.html">\n'
  },
  {
    name: 'the phone page goes on the home screen',
    find: '    <link rel="apple-touch-icon" href="./css/images/logo.png"/>\n',
    replace: `    <link rel="apple-touch-icon" href="./phone-icons/icon-192.png"/>
    <link rel="manifest" href="./phone-manifest.json"/>
    <meta name="theme-color"/>
`
  },
  {
    name: 'the phone\'s own bar over the page takes the theme\'s ground',
    find: `        const paintBoot = () => document.documentElement.classList.toggle('boot-dark', solvePage.shownTheme() === 'dark');
`,
    replace: `        const paintBoot = () => {
            document.documentElement.classList.toggle('boot-dark', solvePage.shownTheme() === 'dark');
            document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--ph-ground');
        };
        solvePage.paintTheme = paintBoot;
`
  },
  {
    name: 'the phone page with no link opens the last puzzle, but for the phone front page',
    find: `        document.documentElement.classList.toggle('boot-link', solvePage.hasPuzzleData());
`,
    replace: `        // The query and \`#\` data of the puzzle opened last, put in the address for boot() to load.
        solvePage.LAST_PUZZLE_KEY = 'chinstrap-phone-last-puzzle-v1';
        const lastPuzzle = localStorage.getItem(solvePage.LAST_PUZZLE_KEY);
        if (lastPuzzle !== null && !solvePage.hasLink() && location.search !== penpaLink.PHONE_HOME) {
            history.replaceState(null, '', location.pathname + lastPuzzle);
        }
        document.documentElement.classList.toggle('boot-link', solvePage.hasPuzzleData());
`
  },
  {
    name: 'the phone page\'s own style sheet',
    find: '    <link rel="stylesheet" href="./ui/vendor/webawesome/webawesome-default-theme.css">\n' +
      ['desk', ...DESK_SHEETS].map((name) => `    <link rel="stylesheet" href="./ui/${name}.css">\n`).join(''),
    replace: '    <link rel="stylesheet" href="./ui/phone.css">\n'
  },
  {
    name: 'the phone page has its message where the solve page has its paste page',
    find: 'document.querySelector(\'.ui-paste-page\')',
    replace: 'document.querySelector(\'.ph-message\')'
  },
  {
    name: 'the phone page is up when phoneReady resolves, not deskReady',
    find: 'failWithout(window.deskReady)',
    replace: 'failWithout(window.phoneReady)'
  },
  {
    name: 'the phone page\'s own first frame',
    find: `<div class="boot" aria-hidden="true">
    <div class="boot-corner" data-side="right"></div>
    <div class="boot-card" data-card="rules"></div>
    <div class="boot-card" data-card="mouse"></div>
    <div class="boot-card" data-card="board"></div>
    <div class="boot-card" data-card="pins"></div>
    <div class="boot-card" data-card="mode"></div>
</div>
`,
    replace: readLf(PHONE_FRAME)
  }
]

const editNamed = (edits, name) => {
  const found = edits.find((edit) => edit.name === name)
  if (found === undefined) throw new Error(`build-solve: no edit is named "${name}"`)
  return found
}

// The phone page's edits that hold for the phone's Setter page as they are.
const SHARED_PHONE_EDITS = [
  'the phone page opens on a phone: it forwards nobody',
  'the phone page fills the screen, under a notch too',
  'the phone\'s own bar over the page takes the theme\'s ground',
  'the phone page has its message where the solve page has its paste page',
  'the phone page is up when phoneReady resolves, not deskReady'
]
// And the Setter page's.
const SHARED_SETTER_EDITS = [
  'the Setter page flag',
  'a Setter page with no link opens the default grid',
  'the Setter page keeps its puzzles (#727)',
  'the Setter page\'s own title',
  'the Setter page\'s own description',
  'the Setter page\'s own og:title',
  'the Setter page\'s own og:description',
  'the Setter page\'s own twitter:title',
  'the Setter page\'s own twitter:description',
  'a Setter page that cannot finish loading says open, not solve'
]
const addressOfPhoneEdit = (name) => {
  const { find, replace } = editNamed(EDIT_EDITS, name)
  return { name: `the phone Setter page's own address: ${name}`, find, replace: replace.replace('/edit.html', '/phone-edit.html') }
}

export const PHONE_EDIT_EDITS = [
  ...SHARED_PHONE_EDITS.map((name) => editNamed(PHONE_EDITS, name)),
  ...SHARED_SETTER_EDITS.map((name) => editNamed(EDIT_EDITS, name)),
  addressOfPhoneEdit('the Setter page\'s own og:url'),
  addressOfPhoneEdit('the Setter page\'s own twitter:url'),
  {
    name: 'the phone Setter page\'s bar over the page takes a colour',
    find: editNamed(PHONE_EDITS, 'the phone page goes on the home screen').find,
    replace: editNamed(PHONE_EDITS, 'the phone page goes on the home screen').find + '    <meta name="theme-color"/>\n'
  },
  {
    ...editNamed(PHONE_EDITS, 'the phone page\'s own style sheet'),
    replace: '    <link rel="stylesheet" href="./ui/phone.css">\n    <link rel="stylesheet" href="./ui/phone-edit.css">\n'
  },
  { ...editNamed(PHONE_EDITS, 'the phone page\'s own first frame'), replace: readLf(PHONE_EDIT_FRAME) }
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

// Every `./ui/` script of the solve page is one line of a single run, which a phone page's own list takes the place of.
function withScripts (page, scripts) {
  const runs = [...page.matchAll(/(?:^ +"\.\/ui\/[^"]+",?\r?\n)+/gm)]
  if (runs.length !== 1) throw new Error(`build-solve: the ./ui/ scripts are ${runs.length} runs of lines in solve.html, not one`)
  const lines = scripts.map((name) => `            "./ui/${name}.js"`).join(',\n') + '\n'
  return page.replace(runs[0][0], () => inEolOf(page, lines))
}

export const buildPhone = (template) => applyEdits(withScripts(buildSolve(template), PHONE_UI_SCRIPTS), PHONE_EDITS, 'solve.html', 'PHONE_EDITS')

export const buildPhoneEdit = (template) => applyEdits(withScripts(buildSolve(template), PHONE_EDIT_UI_SCRIPTS), PHONE_EDIT_EDITS, 'solve.html', 'PHONE_EDIT_EDITS')

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const template = await readFile(TEMPLATE, 'utf8')
  await writeFile(new URL('solve.html', DOCS), buildSolve(template))
  await writeFile(new URL('edit.html', DOCS), buildEdit(template))
  await writeFile(new URL('phone.html', DOCS), buildPhone(template))
  await writeFile(new URL('phone-edit.html', DOCS), buildPhoneEdit(template))
}
