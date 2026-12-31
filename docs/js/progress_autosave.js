// caneff: saves a solve's progress after each change, edit or tool, because Penpa+'s own save as the page unloads is not awaited.

// The layers general.js's largest_undo_group reads.
const HISTORY_LAYERS = ['pu_q', 'pu_a', 'pu_q_col', 'pu_a_col']

// Puts back stacks kept as plain data, `{ layer: { stack: entries } }`, apart from the puzzle's link.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js and saved_puzzles.js read
const PuzzleHistory = {
  restore (saved, stackNames) {
    // Every stack is checked before one is put back, so a damaged history leaves all of them as they are.
    const restored = HISTORY_LAYERS.flatMap((layer) => stackNames.map((name) => {
      const entries = saved?.[layer]?.[name]
      if (!Array.isArray(entries) || !entries.every(Array.isArray)) {
        throw new Error(`${layer}.${name} is not a list of entries`)
      }
      const stack = new Stack()
      stack.set(entries)
      return { layer, name, stack }
    }))
    for (const { layer, name, stack } of restored) {
      pu[layer][name] = stack
    }
    // load() numbered the next undo group before these stacks were back, and a new group must not reuse one of their ids.
    pu.undoredo_counter = largest_undo_group() + 1
  }
}

// A saved puzzle's history is kept in full blocks under keys of their own, and the rest in its head, so a save writes only what changed
// since the last one (#978). The puzzle's own key holds the head `{ link, stacks: { 'layer.stack': { chunks, tail } }, writer }`, one
// write that is whole by itself: it names only blocks already stored, and holds every later entry. So a save asks for its write without
// waiting on the storage first, which one made as the page closes has no time for.
const HISTORY_CHUNK = 64
const HISTORY_CHUNK_PREFIX = 'chinstrap-history-v1:'
const HistoryStore = (function () {
  // Per key, what this page's last head (or the one it read) holds: `{ writer, sweep, stacks: { name: { entries, blocks } } }`, a block
  // being `{ id, stored }`. A head's `writer` is the page's id and a count of the histories it saved, and localStorage names the last
  // head asked for. When that is not the one this page knows, another page may have removed blocks it names, so it writes all anew.
  const PAGE = crypto.randomUUID()
  let heads = 0
  const known = new Map()
  // Per key, what localStorage named as the last writer when this page last read or wrote it.
  const lastSeen = new Map()
  // The keys another page has saved or removed since. Told by a message too, since a full localStorage keeps no writer's name.
  const heard = new Set()
  const channel = new BroadcastChannel(HISTORY_CHUNK_PREFIX)
  channel.onmessage = ({ data }) => heard.add(data)
  // Holds the puzzle's key, so what removes a puzzle by its hash (Penpa+'s Clear all) removes its blocks and writer's name too.
  const prefixOf = (key) => `${HISTORY_CHUNK_PREFIX}${key}:`
  const writerKey = (key) => `${prefixOf(key)}writer`

  // Best effort: a block left behind is named by no head, so nothing reads it, and a later sweep takes it.
  async function removeBlocks (names) {
    try {
      await Promise.all((await names()).map((name) => localforage.removeItem(name)))
    } catch (err) {
      console.warn('some stored undo history stays:', err)
    }
  }
  const storedBlocks = async (key) => (await localforage.keys()).filter((name) => name.startsWith(prefixOf(key)))

  return {
    // Writes the head of `key` with `linkOf()` and the named stacks of the open puzzle. Entries are told apart by identity, so
    // code that changes one in place must put a new one in its stack.
    async write (key, stackNames, linkOf) {
      const was = known.get(key)
      const own = was !== undefined && localStorage.getItem(writerKey(key)) === was.writer
      const next = { link: linkOf(), stacks: {} }
      const state = { sweep: false, stacks: {} }
      let changed = false
      const dead = []
      const fresh = []
      for (const layer of HISTORY_LAYERS) {
        for (const name of stackNames) {
          const entries = pu[layer][name].__a
          const stack = `${layer}.${name}`
          const before = (own && was.stacks[stack]) || { entries: [], blocks: [] }
          let same = 0
          while (same < entries.length && entries[same] === before.entries[same]) {
            same++
          }
          changed ||= same < entries.length || same < before.entries.length
          const blocks = before.blocks.slice(0, Math.floor(same / HISTORY_CHUNK))
          dead.push(...before.blocks.slice(blocks.length))
          const unstored = blocks.findIndex((block) => !block?.stored)
          const named = unstored === -1 ? blocks.length : unstored
          next.stacks[stack] = { chunks: blocks.slice(0, named).map((block) => block.id), tail: entries.slice(named * HISTORY_CHUNK) }
          for (let i = 0; (i + 1) * HISTORY_CHUNK <= entries.length; i++) {
            if (!blocks[i] || blocks[i].failed) {
              blocks[i] = { id: crypto.randomUUID(), stored: false }
              fresh.push({ blocks, i, value: entries.slice(i * HISTORY_CHUNK, (i + 1) * HISTORY_CHUNK) })
            }
          }
          state.stacks[stack] = { entries: entries.slice(), blocks }
        }
      }
      // A page that read this head, or lost it to another, has not seen every block the key holds.
      const sweep = !own || was.sweep
      // An unchanged history keeps its writer: a save made as the page leaves may be cut off, and the name must still match the head.
      next.writer = state.writer = sweep || changed ? `${PAGE}/${++heads}` : was.writer
      known.set(key, state)
      // Without the name the next save takes the head for another page's and writes it all anew. An older head's name must not stay.
      try {
        localStorage.setItem(writerKey(key), state.writer)
      } catch (err) {
        localStorage.removeItem(writerKey(key))
        console.warn('the history writer could not be kept:', err)
      }
      lastSeen.set(key, localStorage.getItem(writerKey(key)))
      // The head is asked for in this task, for a page that is closing.
      heard.delete(key)
      if (next.writer !== was?.writer) {
        channel.postMessage(key)
      }
      try {
        await localforage.setItem(key, next)
      } catch (err) {
        known.delete(key)
        throw err
      }
      // After the head, so a refused one leaves no blocks behind, and another page that sees a block also sees whose head it is.
      await Promise.all(fresh.map(async ({ blocks, i, value }) => {
        const block = blocks[i]
        try {
          await localforage.setItem(prefixOf(key) + block.id, value)
          block.stored = true
        } catch (err) {
          block.failed = true
          console.warn('a block of the undo history stays in the head:', err)
        }
      }))
      if (sweep) {
        await removeBlocks(async () => {
          const names = await storedBlocks(key)
          // The head and what this page holds are read after the listing, so a block a later save has stored in between is kept: another
          // page's came after that page's head. The two storages can take two pages' writes in opposite orders, so when either names
          // another page as the last writer, its blocks are left to a later save.
          const head = await localforage.getItem(key)
          const last = localStorage.getItem(writerKey(key))
          const now = known.get(key)
          if ((head && !(now && head.writer?.startsWith(PAGE))) || (last && !last.startsWith(PAGE))) {
            return []
          }
          const held = new Set(Object.values(now?.stacks ?? {})
            .flatMap(({ blocks }) => blocks.filter(Boolean).map((block) => prefixOf(key) + block.id)))
          return names.filter((name) => !held.has(name))
        })
      } else {
        await removeBlocks(async () => dead.filter(Boolean).map((block) => prefixOf(key) + block.id))
      }
    },

    // What is stored under `key`, its blocks put back as `{ link, history }`. Anything else comes back as it is: null, a link, or a
    // `{ link, history }` stored whole.
    async read (key) {
      // Before the head, so a save made in between is taken for a newer one.
      lastSeen.set(key, localStorage.getItem(writerKey(key)))
      heard.delete(key)
      // Another page may sweep a block between the head's read and the block's, so a gap is read once more.
      for (let again = true; ; again = false) {
        const head = await localforage.getItem(key)
        if (!head?.stacks) {
          return head
        }
        const history = {}
        const stacks = {}
        let gap = false
        for (const [stack, { chunks, tail }] of Object.entries(head.stacks)) {
          const parts = await Promise.all(chunks.map((id) => localforage.getItem(prefixOf(key) + id)))
          const [layer, name] = stack.split('.')
          history[layer] ??= {}
          // A lost block leaves the stack no list, which PuzzleHistory.restore refuses.
          if (!parts.every(Array.isArray)) {
            gap = true
            history[layer][name] = null
            continue
          }
          const entries = parts.flat(1).concat(tail)
          history[layer][name] = entries
          stacks[stack] = { entries: entries.slice(), blocks: chunks.map((id) => ({ id, stored: true })) }
        }
        if (!gap || !again) {
          // The entries are the ones a restore puts on the stacks, so the first save after it writes only what changed.
          known.set(key, { writer: head.writer, sweep: true, stacks })
          return { link: head.link, history }
        }
      }
    },

    // Whether another page has saved or removed `key` since this one last read or wrote it.
    superseded: (key) => heard.has(key) || localStorage.getItem(writerKey(key)) !== (lastSeen.get(key) ?? null),

    async remove (key) {
      known.delete(key)
      lastSeen.delete(key)
      channel.postMessage(key)
      await localforage.removeItem(key)
      localStorage.removeItem(writerKey(key))
      await removeBlocks(() => storedBlocks(key))
    }
  }
})()

// The text Penpa+'s own save stores.
const savedSolveLink = () => pu.maketext_duplicate() + '&l=solvedup'

// Whether this page opened its puzzle without reading the progress kept for it.
// eslint-disable-next-line no-unused-vars -- engine_bridge.js reads it
let progressUnread = false

// Storage that refuses writes may still read, so a read is tried whatever the write test found. Where that test failed, a read that
// fails too still opens the puzzle, and the page says its progress was not read.
async function readStoredProgress (read) {
  try {
    return await read()
  } catch (err) {
    if (await PenpaProgress.canSaveProgress()) {
      throw err
    }
    console.warn('the saved progress could not be read:', err)
    progressUnread = true
    return null
  }
}

// The solve page's progress, `{ link, history }` (HistoryStore) under a key of ours: Penpa+'s own entry, the link alone, drops redo, and a link that
// carries the history costs several ms per 1,000 entries to make. `hash` is PenpaProgress.getHash's, whose "penpa" lets Penpa+'s
// Clear all remove ours too.
const SolveProgress = {
  stacks: ['command_undo', 'command_redo', 'command_replay'],
  key: (hash) => `chinstrap-solve-progress-v1:${hash}`,
  async read (hash) {
    return readStoredProgress(() => HistoryStore.read(this.key(hash)))
  },
  async remove (hash) {
    if (await PenpaProgress.canSaveProgress()) {
      await HistoryStore.remove(this.key(hash))
    }
  },
  write (hash) {
    return HistoryStore.write(this.key(hash), this.stacks, () => {
      const stacks = HISTORY_LAYERS.flatMap((layer) => this.stacks.map((name) => pu[layer][name]))
      const entries = stacks.map((stack) => stack.__a)
      try {
        stacks.forEach((stack) => { stack.__a = [] })
        return savedSolveLink()
      } finally {
        stacks.forEach((stack, i) => { stack.__a = entries[i] })
      }
    })
  }
}

// Keyed on the original puzzle id.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge_clock.js reads
const solvedMarkKey = (puzzleId) => `chinstrap-solved-v1-${puzzleId}`

// Twice the 48px box menu-dialogs.css shows it in, at up to 2 device px each, so it stays sharp. Penpa+ fills its canvas white in both
// themes. A browser that cannot encode WebP gives a PNG from `toDataURL`.
const BOARD_THUMB_PX = 96
function boardThumbnail () {
  const board = pu.canvas
  const scale = BOARD_THUMB_PX * Math.min(window.devicePixelRatio, 2) / Math.max(board.width, board.height)
  const small = document.createElement('canvas')
  small.width = Math.round(board.width * scale)
  small.height = Math.round(board.height * scale)
  const context = small.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.drawImage(board, 0, 0, small.width, small.height)
  return small.toDataURL('image/webp')
}

async function readThumbnailAt (key) {
  const stored = await localforage.getItem(key)
  if (stored !== null && !String(stored).startsWith('data:image/')) {
    throw new Error('what is stored is not an image')
  }
  return stored
}

// Best effort: a thumbnail left behind is never shown for another puzzle, since its key holds the puzzle's own id or hash.
// eslint-disable-next-line no-unused-vars -- a global saved_puzzles.js calls
async function removeThumbnailAt (key) {
  try {
    await localforage.removeItem(key)
  } catch (err) {
    console.warn('a thumbnail stays:', err)
  }
}

// Best effort, so the puzzle is still kept. After a failure the old thumbnail is out of date, so its removal is tried too.
async function keepThumbnailAt (key) {
  try {
    await localforage.setItem(key, boardThumbnail())
  } catch (err) {
    console.warn('no thumbnail:', err)
    await removeThumbnailAt(key)
  }
}

// Only the last thumbnail of a run of edits is ever seen, and making one holds the page, so it waits for a pause of this many ms.
const THUMBNAIL_PAUSE_MS = 1000
// The thumbnail waiting to be made, `{ key, stillOpen, timer }`, or null.
let waitingThumbnail = null
let thumbnailWritten = Promise.resolve()

// `stillOpen()` says, when it is made, whether `key` is still to get one of the board drawn.
function keepThumbnailLater (key, stillOpen) {
  clearTimeout(waitingThumbnail?.timer)
  waitingThumbnail = { key, stillOpen, timer: setTimeout(keepThumbnailNow, THUMBNAIL_PAUSE_MS) }
}

function dropWaitingThumbnail (key) {
  if (waitingThumbnail?.key === key) {
    clearTimeout(waitingThumbnail.timer)
    waitingThumbnail = null
  }
}

// Makes the waiting thumbnail, if any, and resolves once the last one begun is stored. The write is asked for in this task, for a page
// that is closing.
function keepThumbnailNow () {
  if (waitingThumbnail) {
    const { key, stillOpen, timer } = waitingThumbnail
    clearTimeout(timer)
    waitingThumbnail = null
    if (stillOpen()) {
      thumbnailWritten = keepThumbnailAt(key)
    }
  }
  return thumbnailWritten
}

// The Paste page's Unsolved puzzles: the index of the puzzles this browser holds solve progress for, newest first. An entry is
// `{ hash, data, title, author, changed, puzzleId, size, seconds }`: `hash` is the progress's, `data` the address data the page opened on
// (query and `#`), `puzzleId` the original puzzle id its solved mark is kept under, `size` the engine's `getBoardSize` and `seconds` the
// clock's. Past KEPT_LIMIT the oldest leaves the list only: its progress stays.
// eslint-disable-next-line no-unused-vars -- the live tests read it
const UNSOLVED_INDEX_KEY = 'chinstrap-unsolved-v1'
// The same for the puzzles seen solved, which only Recent puzzles lists: an index of their own, so that they take no unsolved one's place.
const SOLVED_INDEX_KEY = 'chinstrap-solved-list-v1'
// Holds the hash, so Penpa+'s Clear all (which removes every key with "penpa") removes the thumbnail with the progress.
const UNSOLVED_THUMB_KEY = (hash) => `${UNSOLVED_INDEX_KEY}:${hash}:thumb`
const OPENED_DATA = location.search + location.hash

const UnsolvedPuzzles = (function () {
  const removeThumbnail = (hash) => removeThumbnailAt(UNSOLVED_THUMB_KEY(hash))
  const list = keptList({
    key: UNSOLVED_INDEX_KEY,
    idOf: (entry) => entry.hash,
    onDamaged: (stored) => console.warn('unsolved puzzles: the stored list is not a list, so a new one starts:', stored),
    onDrop: (entry) => removeThumbnail(entry.hash)
  })
  const solvedList = keptList({
    key: SOLVED_INDEX_KEY,
    idOf: (entry) => entry.hash,
    onDamaged: (stored) => console.warn('solved puzzles: the stored list is not a list, so a new one starts:', stored),
    onDrop: () => {}
  })

  const isSolved = (puzzleId) => localStorage.getItem(solvedMarkKey(puzzleId)) !== null

  // What goes with a row as it leaves the list.
  async function eraseThumbnail (hash) {
    dropWaitingThumbnail(UNSOLVED_THUMB_KEY(hash))
    await removeThumbnail(hash)
  }

  async function forgetEntry (hash) {
    await list.drop(hash)
    await eraseThumbnail(hash)
  }

  return {
    // None for a puzzle seen solved by the time it is made: a closing page never gets to the save that would remove it.
    thumbnailLater (hash) {
      const puzzleId = engine.getOriginalPuzzleId()
      keepThumbnailLater(UNSOLVED_THUMB_KEY(hash), () => !isSolved(puzzleId) && !newerSaveStands(hash))
    },

    keep (hash) {
      const { title, author } = engine.getInfo()
      const entry = {
        hash,
        data: OPENED_DATA,
        title: title.trim(),
        author: author.trim(),
        changed: Date.now(),
        puzzleId: engine.getOriginalPuzzleId(),
        size: engine.getBoardSize(),
        seconds: engine.getTimer().seconds
      }
      return list.queue(async () => {
        if (isSolved(entry.puzzleId)) {
          // In this order, so that a page closed between the two leaves the puzzle in a list.
          await solvedList.put(entry)
          return forgetEntry(hash)
        }
        await list.put(entry)
      })
    },

    // Penpa+'s Clear all removes the progress, not our index, so entries without stored progress are left out.
    async list () {
      const keys = new Set(await localforage.keys())
      return (await list.read({ strict: true })).filter((entry) => keys.has(SolveProgress.key(entry.hash)) && !isSolved(entry.puzzleId))
    },

    // Recent puzzles: the solved ones too, each entry with whether it is `solved`. One restarted after its solve is in both lists.
    async recent () {
      const keys = new Set(await localforage.keys())
      const entries = [...await list.read({ strict: true }), ...await solvedList.read({ strict: true })].sort((a, b) => b.changed - a.changed)
      return entries
        .filter(({ hash }, i) => keys.has(SolveProgress.key(hash)) && entries.findIndex((entry) => entry.hash === hash) === i)
        .map((entry) => ({ ...entry, solved: isSolved(entry.puzzleId) }))
    },

    thumbnail: (hash) => readThumbnailAt(UNSOLVED_THUMB_KEY(hash)),

    // Forgets the puzzle's entry, in either list, and its thumbnail; its progress stays.
    forget: (hash) => list.queue(async () => {
      await forgetEntry(hash)
      await solvedList.drop(hash)
    }),

    // Removes the puzzle's entry, thumbnail and solve progress (Penpa+'s own entry for it too), and resolves to the function that puts them back.
    async remove (hash) {
      // The puzzle's entry in the solved list, which `list` does not hold.
      let solved
      const { putBack } = await list.remove(hash, {
        hold: async () => ({
          thumbnail: await localforage.getItem(UNSOLVED_THUMB_KEY(hash)),
          progress: await SolveProgress.read(hash),
          penpa: await localforage.getItem(hash),
          legacy: localStorage.getItem(hash)
        }),
        erase: async () => {
          solved = (await solvedList.read()).find((entry) => entry.hash === hash)
          if (solved) {
            await solvedList.drop(hash)
          }
          await eraseThumbnail(hash)
          await SolveProgress.remove(hash)
          await PenpaProgress.clearPuzzle(hash)
          await localforage.removeItem(hash)
        },
        restore: async (held) => {
          const puts = [[UNSOLVED_THUMB_KEY(hash), held.thumbnail], [SolveProgress.key(hash), held.progress], [hash, held.penpa]]
          for (const [key, value] of puts) {
            if (value !== null) {
              await localforage.setItem(key, value)
            }
          }
          if (held.legacy !== null) {
            localStorage.setItem(hash, held.legacy)
          }
          if (solved) {
            await solvedList.put(solved)
          }
        }
      })
      return putBack
    }
  }
})()

// Whether this page keeps progress at all.
const progressWanted = () => Boolean(pu.url && UserSettings.save_current_puzzle && pu.mmode === 'solve' && !pu.replay)

// The undo and redo stacks and the restarts of the board, as the last save held them: what tells whether it has changed since. A redo
// with nothing to redo is reported as an undo and changes neither.
let restarts = 0
let savedBoard
let savesBegun = 0
// Which save `savedBoard` is from. One that fills a block of the history ends after its head has landed, so a later save can end first.
let savedBoardFrom = 0
const boardNow = () => [restarts, ...HISTORY_LAYERS.flatMap((layer) => ['command_undo', 'command_redo']
  .flatMap((name) => [name, ...pu[layer][name].__a]))]
const boardChanged = () => {
  const now = boardNow()
  return !savedBoard || now.length !== savedBoard.length || now.some((entry, i) => entry !== savedBoard[i])
}

// Whether another page's save of this solve is the newer one: this board has nothing new to write over it.
const newerSaveStands = (hash) => !boardChanged() && HistoryStore.superseded(SolveProgress.key(hash))

// Resolves false, saving no progress, when Penpa+ would not save it, and true with nothing written where a newer save stands. The Setter
// page keeps Penpa+'s entry.
// PenpaProgress.save does not wait for its write, so this is a second copy of its conditions and stored text that
// awaits the write.
async function saveProgressNow () {
  if (!progressWanted()) {
    return false
  }
  const hash = PenpaProgress.getHash(pu.url)
  const solving = window.solvePage && !window.solvePage.setterPage
  if (solving && newerSaveStands(hash)) {
    return true
  }
  // Asked for before the first wait, so a page that is closing has it to make.
  if (solving) {
    UnsolvedPuzzles.thumbnailLater(hash)
  }
  if (!(await PenpaProgress.canSaveProgress())) {
    return false
  }
  if (solving) {
    // Taken as the write takes the stacks, so a change made while it lands is still one to save.
    const written = boardNow()
    const save = ++savesBegun
    await SolveProgress.write(hash)
    if (save > savedBoardFrom) {
      savedBoardFrom = save
      savedBoard = written
    }
    await UnsolvedPuzzles.keep(hash)
  } else {
    await localforage.setItem(hash, savedSolveLink())
  }
  return true
}

// The window event a save that did not happen raises, its error the event's `detail`.
const PROGRESS_SAVE_FAILED = 'progress-save-failed'

async function saveProgressAndReport () {
  try {
    // Storage that was full or refused when the page loaded makes no write to fail.
    if (!(await saveProgressNow()) && progressWanted() && !(await PenpaProgress.canSaveProgress())) {
      throw new Error('this browser allows the page no storage')
    }
  } catch (err) {
    console.warn('progress autosave: could not save to local storage:', err)
    window.dispatchEvent(new CustomEvent(PROGRESS_SAVE_FAILED, { detail: err }))
  }
}

// The clock runs on after the last change, so leaving the page saves too, at the moments Penpa+'s own close-time save runs.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js calls
function saveProgressOnLeave () {
  // The board as it was opened is no change.
  savedBoard = boardNow()
  askToLeaveWhile(() => progressWanted() && boardChanged())
  onLeave(() => {
    saveProgressAndReport()
    keepThumbnailNow()
  })
}

// Set once the visitor has agreed to lose what is not saved, until the page next tries to go, whether or not they then stay.
let losingAgreed = false
// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js and saved_puzzles.js call
const agreeToLoseUnsaved = () => { losingAgreed = true }

// The browser asks "Leave site?" while `isUnsaved()`: a save still running as the page goes is mostly lost, and staying lets it finish.
function askToLeaveWhile (isUnsaved) {
  window.addEventListener('beforeunload', (e) => {
    if (!losingAgreed && isUnsaved()) {
      e.preventDefault()
      // Older browsers ask only for this.
      e.returnValue = ''
    }
    losingAgreed = false
  })
}

function onLeave (act) {
  window.addEventListener('beforeunload', act)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      act()
    }
  })
}

// A restart (`reset_board`) clears the log without calling `record`, so it is its own kind. A tool change saves too: the tool
// and its orientation are part of the saved text. The save waits one task, so the change's own call has finished and several
// changes make one save.
const AUTOSAVE_KINDS = ['edit', 'undo', 'restart', 'tool']
function startProgressAutosave () {
  let saveQueued = false
  const saveSoon = () => {
    if (saveQueued) {
      return
    }
    saveQueued = true
    setTimeout(() => {
      saveQueued = false
      saveProgressAndReport()
    }, 0)
  }
  PuzzleCalls.subscribe({
    after: (call) => {
      if (call.kinds.has('restart')) {
        restarts++
      }
      if (AUTOSAVE_KINDS.some((kind) => call.kinds.has(kind))) {
        saveSoon()
      }
    }
  })
}

startProgressAutosave()
