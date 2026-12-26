// caneff: saves a solve's progress after each change, edit or tool, because Penpa+'s own save as the page unloads is not awaited.

// The Puzzle layers a history holds the stacks of: the ones general.js's largest_undo_group reads.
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
      // The head is asked for in this task, for a page that is closing.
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

    async remove (key) {
      known.delete(key)
      await localforage.removeItem(key)
      localStorage.removeItem(writerKey(key))
      await removeBlocks(() => storedBlocks(key))
    }
  }
})()

// A solve's saved link, the text Penpa+'s own save stores.
const savedSolveLink = () => pu.maketext_duplicate() + '&l=solvedup'

// The solve page's progress, `{ link, history }` (HistoryStore) under a key of ours: Penpa+'s own entry, the link alone, drops redo, and a link that
// carries the history costs several ms per 1,000 entries to make. `hash` is PenpaProgress.getHash's, whose "penpa" lets Penpa+'s
// Clear all remove ours too.
const SolveProgress = {
  stacks: ['command_undo', 'command_redo', 'command_replay'],
  key: (hash) => `chinstrap-solve-progress-v1:${hash}`,
  // Null when there is none.
  async read (hash) {
    return (await PenpaProgress.canSaveProgress()) ? HistoryStore.read(this.key(hash)) : null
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

// The key a puzzle seen solved is marked under in localStorage, per original puzzle id.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js reads
const solvedMarkKey = (puzzleId) => `chinstrap-solved-v1-${puzzleId}`

// A thumbnail of the open puzzle's board, a data URL. Its longer side is BOARD_THUMB_PX px at up to 2 device px each, twice the 48px box
// desk.css shows it in, so it stays sharp. Penpa+ fills its canvas white in both themes. A browser that cannot encode WebP gives a PNG from `toDataURL`.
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

// The thumbnail under `key`, or null when there is none. Rejects when it cannot be read or what is stored is not an image.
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

// The Paste page's Unsolved puzzles (#611): the index of the puzzles this browser holds solve progress for, newest first, under keys of the
// fork's own. Each save of a solve's progress keeps `{ hash, data, title, author, changed, puzzleId }`: `hash` is the progress's, `data` the
// address data the page opened on (query and `#`), and `puzzleId` the original puzzle id its solved mark is kept under. A thumbnail is kept
// under a key of its own. The index lists at most UNSOLVED_LIMIT; the 101st drops the oldest from the list only.
const UNSOLVED_LIMIT = 100
const UNSOLVED_INDEX_KEY = 'chinstrap-unsolved-v1'
// Holds the hash, so Penpa+'s Clear all (which removes every key with "penpa") removes the thumbnail with the progress.
const UNSOLVED_THUMB_KEY = (hash) => `${UNSOLVED_INDEX_KEY}:${hash}:thumb`
const OPENED_DATA = location.search + location.hash

const UnsolvedPuzzles = (function () {
  // Writes run one after another, since each reads and rewrites the index.
  let writing = Promise.resolve()
  const queue = (job) => {
    const done = writing.then(job)
    writing = done.catch(() => {})
    return done
  }

  // A stored value that is not a list is damaged: saving starts a new list over it, and showing the list reports it (`strict`).
  async function readIndex ({ strict = false } = {}) {
    const stored = await localforage.getItem(UNSOLVED_INDEX_KEY)
    if (stored !== null && !Array.isArray(stored)) {
      if (strict) {
        throw new Error('the stored list is damaged')
      }
      console.warn('unsolved puzzles: the stored list is not a list, so a new one starts:', stored)
    }
    return Array.isArray(stored) ? stored : []
  }
  const removeThumbnail = (hash) => removeThumbnailAt(UNSOLVED_THUMB_KEY(hash))

  const isSolved = (puzzleId) => localStorage.getItem(solvedMarkKey(puzzleId)) !== null

  async function forgetEntry (hash) {
    dropWaitingThumbnail(UNSOLVED_THUMB_KEY(hash))
    await localforage.setItem(UNSOLVED_INDEX_KEY, (await readIndex()).filter((entry) => entry.hash !== hash))
    await removeThumbnail(hash)
  }

  return {
    // None for a puzzle seen solved by the time it is made: a closing page never gets to the save that would remove it.
    thumbnailLater (hash) {
      const puzzleId = engine.getOriginalPuzzleId()
      keepThumbnailLater(UNSOLVED_THUMB_KEY(hash), () => !isSolved(puzzleId))
    },

    // Keeps the open puzzle as the newest entry; a puzzle seen solved is left out.
    keep (hash) {
      const { title, author } = engine.getInfo()
      const entry = { hash, data: OPENED_DATA, title: title.trim(), author: author.trim(), changed: Date.now(), puzzleId: engine.getOriginalPuzzleId() }
      return queue(async () => {
        if (isSolved(entry.puzzleId)) {
          return forgetEntry(hash)
        }
        const next = [entry, ...(await readIndex()).filter((kept) => kept.hash !== hash)]
        const dropped = next.splice(UNSOLVED_LIMIT)
        await localforage.setItem(UNSOLVED_INDEX_KEY, next)
        for (const old of dropped) {
          await removeThumbnail(old.hash)
        }
      })
    },

    // The entries to show, newest first: those whose progress is still stored (Penpa+'s Clear all removes the progress, not our index) and
    // whose puzzle was not seen solved.
    async list () {
      if (!(await PenpaProgress.canSaveProgress())) {
        return []
      }
      const keys = new Set(await localforage.keys())
      return (await readIndex({ strict: true })).filter((entry) => keys.has(SolveProgress.key(entry.hash)) && !isSolved(entry.puzzleId))
    },

    thumbnail: (hash) => readThumbnailAt(UNSOLVED_THUMB_KEY(hash)),

    // Forgets the puzzle's entry and thumbnail; its progress stays.
    forget: (hash) => queue(() => forgetEntry(hash)),

    // Removes the puzzle's entry, thumbnail and solve progress (Penpa+'s own entry for it too), and resolves to the function that puts them back.
    remove: (hash) => queue(async () => {
      const entry = (await readIndex()).find((kept) => kept.hash === hash)
      const held = {
        thumbnail: await localforage.getItem(UNSOLVED_THUMB_KEY(hash)),
        progress: await SolveProgress.read(hash),
        penpa: await localforage.getItem(hash),
        legacy: localStorage.getItem(hash)
      }
      await forgetEntry(hash)
      await SolveProgress.remove(hash)
      await PenpaProgress.clearPuzzle(hash)
      await localforage.removeItem(hash)
      return () => queue(async () => {
        const puts = [[UNSOLVED_THUMB_KEY(hash), held.thumbnail], [SolveProgress.key(hash), held.progress], [hash, held.penpa]]
        for (const [key, value] of puts) {
          if (value !== null) {
            await localforage.setItem(key, value)
          }
        }
        if (held.legacy !== null) {
          localStorage.setItem(hash, held.legacy)
        }
        if (entry) {
          const restored = [entry, ...(await readIndex()).filter((kept) => kept.hash !== hash)]
          await localforage.setItem(UNSOLVED_INDEX_KEY, restored.sort((a, b) => b.changed - a.changed).slice(0, UNSOLVED_LIMIT))
        }
      })
    })
  }
})()

// Whether this page keeps progress at all.
const progressWanted = () => Boolean(pu.url && UserSettings.save_current_puzzle && pu.mmode === 'solve' && !pu.replay)

// Resolves false, saving no progress, when Penpa+ would not save it. index.html and the Setter page keep Penpa+'s entry: PenpaProgress.save
// does not wait for its write, so this repeats its conditions and its stored text and awaits the write.
// MVP gap: a second copy of PenpaProgress.save's conditions, until the engine API owns saving.
async function saveProgressNow () {
  if (!progressWanted()) {
    return false
  }
  const hash = PenpaProgress.getHash(pu.url)
  const solving = window.solvePage && !window.solvePage.setterPage
  // Asked for before the first wait, so a page that is closing has it to make.
  if (solving) {
    UnsolvedPuzzles.thumbnailLater(hash)
  }
  if (!(await PenpaProgress.canSaveProgress())) {
    return false
  }
  if (solving) {
    await SolveProgress.write(hash)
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
  onLeave(() => {
    saveProgressAndReport()
    keepThumbnailNow()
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

// A save follows each call kind the PuzzleCalls hook reports (tool_calls.js): an edit (`record`), an undo or redo, a restart (`reset_board`, which
// clears the log without calling `record`) and a tool change, alone or inside a press. The tool and its orientation are part of the saved text,
// and a reload restores them only from a save made after they changed. The save waits one task so the change's own call has finished, and
// several changes in that task make one save.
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
      if (AUTOSAVE_KINDS.some((kind) => call.kinds.has(kind))) {
        saveSoon()
      }
    }
  })
}

startProgressAutosave()
