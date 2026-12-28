// Ours: wraps puzzlink.js's decode_puzzlink so a failed import keeps the current board.

/* global pu:writable, UserSettings, PenpaText, errorMsg, decode_puzzlink */
// The snake_case names are the ones upstream's scripts call and define, so they stay.
/* eslint-disable camelcase */

// The sizes decode_puzzlink draws a sudoku at.
const SUDOKU_SIDES = ['4', '6', '9']

// Returns what puts the board open now back, once an import has swapped in another and resized the canvas.
function keep_open_board () {
  const previous = pu
  const tab_settings = UserSettings.tab_settings
  return () => {
    pu = previous
    Puzzle.host.handSettings(pu) // a setting changed while the other board was open (#1002)
    UserSettings.tab_settings = tab_settings
    pu.reset_frame()
    pu.mode_qa(pu.mode.qa)
  }
}

// Returns whether the import replaced the board. A failure shows an error and leaves the Load URL dialog open.
// eslint-disable-next-line no-unused-vars -- called from other scripts
function import_puzzlink (url) {
  const previous = pu
  const put_back = keep_open_board()
  const source = previous.share_info.source
  try {
    puzzlink_check_size(url)
    const [genre, columns, rows] = puzzlinkHeader(url)
    // decode_puzzlink says the same of these sizes, but only once it has put a blank board in place of the open one
    if (genre === 'sudoku' && !(columns === rows && SUDOKU_SIDES.includes(columns))) {
      errorMsg(PenpaText.get('sudoku_size_unsupported', `${columns}x${rows}`))
      return false
    }
    decode_puzzlink(url)
    if (pu !== previous) {
      return true
    }
    // decode_puzzlink shows its own error and keeps the board for a grid that is too big and a genre it lacks, but still sets Source
    previous.share_info.source = source
    return false
  } catch (e) {
    put_back()
    console.warn('puzz.link import failed:', e)
    errorMsg(PenpaText.get('puzzlink_import_failed'))
    return false
  }
}

// The one-letter fields decode_puzzlink reads before a size, for the genres that read another than `b`.
const SIZE_FLAGS = { bosanowa: ['h', 't'], kramma: ['c'], kramman: ['c'] }

// The genre, columns and rows of a puzz.link link's data: a `v:` variant field and a flag before the size are dropped.
function puzzlinkHeader (url) {
  const fields = url.split('?')[1].split('/')
  for (const flags of [['v:'], SIZE_FLAGS[fields[0]] || ['b']]) {
    if (flags.includes(fields[1])) {
      fields.splice(1, 1)
    }
  }
  return fields.slice(0, 3)
}

// decode_puzzlink builds the board before it reads a clue, so a size it cannot build must stop before that.
function puzzlink_check_size (url) {
  const [, columns, rows] = puzzlinkHeader(url)
  if (!/^[1-9]\d*$/.test(columns) || !/^[1-9]\d*$/.test(rows)) {
    throw new Error('puzz.link size is not a whole number of at least 1: ' + columns + 'x' + rows)
  }
}

// A clue cut off in the link decodes to NaN or null, and a clue with an arrow or a prefix keeps the NaN inside its text.
// eslint-disable-next-line no-unused-vars -- called from other scripts
function puzzlink_check_clues (puzzle) {
  for (const layer of ['number', 'numberS']) {
    for (const cell in puzzle.pu_q[layer]) {
      const text = puzzle.pu_q[layer][cell][0]
      if (text == null || String(text).includes('NaN')) {
        throw new Error('puzz.link clue ' + cell + ' in ' + layer + ' is ' + text)
      }
    }
  }
}
