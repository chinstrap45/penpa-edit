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

// A saved puzzle's history is kept in chunks under keys of their own, so a save writes only what changed since the last one (#978).
// The puzzle's own key holds the head `{ link, chunks: { 'layer.stack': [chunk id] }, stamp }`. A chunk is never rewritten: a changed one
// gets a new id, the head is written after it, and only then is the old one removed, so a save cut short leaves the head before it whole.
const HISTORY_CHUNK = 128
const HistoryStore = (function () {
  // Per key, what this page knows the head of `stamp` holds: each stack's entries and chunk ids. Another head is written afresh.
  const known = new Map()
  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  // Holds the puzzle's key, so what removes a puzzle by its hash (Penpa+'s Clear all) removes its chunks too.
  const chunkKey = (key, id) => `chinstrap-history-v1:${key}:${id}`
  const idsOf = (head) => Object.values(head?.chunks ?? {}).flat()
  // One at a time per key across tabs: a write removes chunks that a read or another write of the head before it would still want.
  const locked = (key, job) => navigator.locks.request(`chinstrap-history-v1:${key}`, job)

  // Best effort: a chunk left behind is named by no head, so nothing reads it.
  async function removeChunks (key, ids) {
    try {
      await Promise.all(ids.map((id) => localforage.removeItem(chunkKey(key, id))))
    } catch (err) {
      console.warn('some stored undo history stays:', err)
    }
  }

  return {
    // Writes the head of `key` with `linkOf()` and the named stacks of the open puzzle. Entries are told apart by identity, so
    // code that changes one in place must put a new one in its stack.
    write: (key, stackNames, linkOf) => locked(key, async () => {
      const head = await localforage.getItem(key)
      const base = head?.stamp && known.get(key)?.stamp === head.stamp ? known.get(key).stacks : {}
      // From here to the first write is one task, so the link and every stack are of one moment.
      const next = { link: linkOf(), chunks: {}, stamp: newId() }
      const changes = []
      const chunks = []
      for (const layer of HISTORY_LAYERS) {
        for (const name of stackNames) {
          const entries = pu[layer][name].__a
          const stack = `${layer}.${name}`
          const was = base[stack] ?? { entries: [], ids: [] }
          let same = 0
          while (same < entries.length && entries[same] === was.entries[same]) {
            same++
          }
          const unchanged = same === entries.length && same === was.entries.length
          const ids = was.ids.slice(0, unchanged ? was.ids.length : Math.floor(same / HISTORY_CHUNK))
          for (let start = ids.length * HISTORY_CHUNK; start < entries.length; start += HISTORY_CHUNK) {
            const id = newId()
            ids.push(id)
            chunks.push([id, entries.slice(start, start + HISTORY_CHUNK)])
          }
          next.chunks[stack] = ids
          changes.push({ stack, was, same, added: entries.slice(same), ids })
        }
      }
      try {
        await Promise.all(chunks.map(([id, value]) => localforage.setItem(chunkKey(key, id), value)))
        await localforage.setItem(key, next)
      } catch (err) {
        await removeChunks(key, chunks.map(([id]) => id))
        throw err
      }
      known.set(key, {
        stamp: next.stamp,
        stacks: Object.fromEntries(changes.map(({ stack, was, same, added, ids }) => {
          was.entries.length = same
          for (const entry of added) {
            was.entries.push(entry)
          }
          return [stack, { entries: was.entries, ids }]
        }))
      })
      const kept = new Set(idsOf(next))
      await removeChunks(key, idsOf(head).filter((id) => !kept.has(id)))
    }),

    // What is stored under `key`, its chunks put back as `{ link, history }`. Anything else comes back as it is: null, a link, or a
    // `{ link, history }` stored whole.
    read: (key) => locked(key, async () => {
      const head = await localforage.getItem(key)
      if (!head?.chunks) {
        return head
      }
      const history = {}
      const stacks = {}
      for (const [stack, ids] of Object.entries(head.chunks)) {
        const parts = await Promise.all(ids.map((id) => localforage.getItem(chunkKey(key, id))))
        const [layer, name] = stack.split('.')
        // A lost chunk leaves the stack no list, which PuzzleHistory.restore refuses.
        const entries = parts.every(Array.isArray) ? parts.flat(1) : null
        history[layer] ??= {}
        history[layer][name] = entries
        if (entries) {
          stacks[stack] = { entries: [...entries], ids }
        }
      }
      // The entries are the ones a restore puts on the stacks, so the first save after it writes only what changed.
      known.set(key, { stamp: head.stamp, stacks })
      return { link: head.link, history }
    }),

    remove: (key) => locked(key, async () => {
      const head = await localforage.getItem(key)
      await localforage.removeItem(key)
      known.delete(key)
      await removeChunks(key, idsOf(head))
    })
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
// eslint-disable-next-line no-unused-vars -- a global saved_puzzles.js calls
async function keepThumbnailAt (key) {
  try {
    await localforage.setItem(key, boardThumbnail())
  } catch (err) {
    console.warn('no thumbnail:', err)
    await removeThumbnailAt(key)
  }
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
    await localforage.setItem(UNSOLVED_INDEX_KEY, (await readIndex()).filter((entry) => entry.hash !== hash))
    await removeThumbnail(hash)
  }

  return {
    // Keeps the open puzzle as the newest entry, with a thumbnail of the board as drawn when the write runs; a puzzle seen solved is left out.
    keep (hash) {
      const { title, author } = engine.getInfo()
      const entry = { hash, data: OPENED_DATA, title: title.trim(), author: author.trim(), changed: Date.now(), puzzleId: engine.getOriginalPuzzleId() }
      return queue(async () => {
        if (isSolved(entry.puzzleId)) {
          return forgetEntry(hash)
        }
        await keepThumbnailAt(UNSOLVED_THUMB_KEY(hash))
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

// Resolves false, writing nothing, when Penpa+ would not save it. index.html and the Setter page keep Penpa+'s entry: PenpaProgress.save
// does not wait for its write, so this repeats its conditions and its stored text and awaits the write.
// MVP gap: a second copy of PenpaProgress.save's conditions, until the engine API owns saving.
async function saveProgressNow () {
  if (!progressWanted() || !(await PenpaProgress.canSaveProgress())) {
    return false
  }
  const hash = PenpaProgress.getHash(pu.url)
  if (window.solvePage && !window.solvePage.setterPage) {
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
  window.addEventListener('beforeunload', saveProgressAndReport)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveProgressAndReport()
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
