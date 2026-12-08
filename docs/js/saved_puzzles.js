// caneff: the Setter page's Saved puzzles (#727): the open puzzle is kept after each change, so closing the tab loses nothing, and a list of
// up to SAVED_LIMIT puzzles is kept to go back to. Only edit.html loads this file. It stores through localforage under keys of its own, never the
// ones PenpaProgress keeps a solve's progress under. The change hook is PuzzleCalls (tool_calls.js), as progress_autosave.js uses it.
// A tab holds a Web Lock named for the puzzle it has open, so a second tab opens a copy of it rather than write over it.
const SAVED_LIMIT = 100
const SAVED_INDEX_KEY = 'chinstrap-edit-saved-v1'
// A puzzle's entry, `{ link, history }` (an older one is the link data alone), and the name of the lock on it.
const SAVED_PUZZLE_KEY = (id) => `${SAVED_INDEX_KEY}:${id}`
// A thumbnail of the puzzle's board, a data URL. Its longer side is SAVED_THUMB_PX px at up to 2 device px each, twice the 48px box desk.css
// shows it in, so it stays sharp.
const SAVED_THUMB_KEY = (id) => `${SAVED_PUZZLE_KEY(id)}:thumb`
const SAVED_THUMB_PX = 96
// sessionStorage: the id of the puzzle a click on the list asked to open, read once by the reload that follows.
const SAVED_OPEN_KEY = 'chinstrap-edit-open-v1'
const SAVED_KINDS = ['edit', 'undo', 'restart']
// The Puzzle layers and, in each, the stacks an entry's `history` holds: the layers general.js's largest_undo_group reads, without command_replay.
const SAVED_HISTORY_LAYERS = ['pu_q', 'pu_a', 'pu_q_col', 'pu_a_col']
const SAVED_HISTORY_STACKS = ['command_undo', 'command_redo']

// The id, title and change time of each saved puzzle, newest first, are the index; each puzzle's entry and thumbnail are under keys of their own.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js reads
const SavedPuzzles = (function () {
  const changeListeners = new Set()
  const noticeListeners = new Set()
  let index = []
  let currentId = null
  // Whether the open puzzle is in the index. A blank grid is not until its first change; a puzzle from a link is, at once.
  let currentSaved = false
  // The history of the entry being opened, until the puzzle has loaded. Undefined when there is none to put back: a plain link, or no entry.
  let storedHistory
  // Writes run one after another, since each reads and rewrites the index.
  let writing = Promise.resolve()

  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const titleOfPuzzle = () => engine.getInfo().title.trim()
  const nameOf = (entry) => entry.title || 'Untitled'
  const notify = (listeners, ...args) => listeners.forEach((listener) => listener(...args))
  // Kept so the page's list, which mounts after boot, still shows what boot reported.
  const notices = []
  const tell = (text) => {
    notices.push(text)
    notify(noticeListeners, text)
  }
  const hashOfLink = (url) => url.slice(url.indexOf('#') + 1)

  // A list that is not one is told once and started again, so the next save can still keep the open puzzle.
  let damagedIndexTold = false
  async function readIndex () {
    const stored = await localforage.getItem(SAVED_INDEX_KEY)
    if (stored === null || Array.isArray(stored)) {
      return stored ?? []
    }
    if (!damagedIndexTold) {
      damagedIndexTold = true
      tell('The list of Saved puzzles could not be read, so a new list starts with this puzzle.')
    }
    return []
  }

  // Holds the lock on puzzle `id` in place of the one held before; resolves whether no other tab held it.
  let releaseLock = () => {}
  function hold (id) {
    releaseLock()
    const { promise: held, resolve: release } = Promise.withResolvers()
    const { promise: got, resolve, reject } = Promise.withResolvers()
    navigator.locks.request(SAVED_PUZZLE_KEY(id), { ifAvailable: true }, (lock) => {
      resolve(lock !== null)
      return lock && held
    }).catch(reject)
    releaseLock = release
    return got
  }

  function noticeFailure (what, err) {
    console.warn(`saved puzzles: ${what}:`, err)
    tell(`Could not ${what}: ${err?.message ?? err}`)
  }

  // The undo and redo stacks as plain data, since maketext leaves them out of the link. Copied, so a later change cannot reach the write.
  const historyOfPuzzle = () => Object.fromEntries(SAVED_HISTORY_LAYERS.map((layer) =>
    [layer, Object.fromEntries(SAVED_HISTORY_STACKS.map((name) => [name, [...pu[layer][name].__a]]))]))

  function restoreHistory (saved) {
    // Every stack is checked before one is put back, so a damaged history leaves all of them empty.
    const restored = SAVED_HISTORY_LAYERS.flatMap((layer) => SAVED_HISTORY_STACKS.map((name) => {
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

  // Penpa+ fills its canvas white in both themes. A browser that cannot encode WebP gives a PNG from `toDataURL`.
  function boardThumbnail () {
    const board = pu.canvas
    const scale = SAVED_THUMB_PX * Math.min(window.devicePixelRatio, 2) / Math.max(board.width, board.height)
    const small = document.createElement('canvas')
    small.width = Math.round(board.width * scale)
    small.height = Math.round(board.height * scale)
    const context = small.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(board, 0, 0, small.width, small.height)
    return small.toDataURL('image/webp')
  }

  // Best effort: a thumbnail left behind is never shown for another puzzle, since an id is not used twice.
  async function removeThumbnail (id) {
    try {
      await localforage.removeItem(SAVED_THUMB_KEY(id))
    } catch (err) {
      console.warn('saved puzzles: a thumbnail stays:', err)
    }
  }

  // Best effort, so the puzzle is still kept. After a failure the old thumbnail is out of date, so its removal is tried too.
  async function keepThumbnail (id) {
    try {
      await localforage.setItem(SAVED_THUMB_KEY(id), boardThumbnail())
    } catch (err) {
      console.warn('saved puzzles: no thumbnail:', err)
      await removeThumbnail(id)
    }
  }

  // Keeps the open puzzle: its link and history under its own key, in one write so they never differ, then its thumbnail, then the index with it first. Over the limit, the oldest are dropped and named.
  async function saveNow () {
    const link = hashOfLink(pu.maketext())
    const entry = { id: currentId, title: titleOfPuzzle(), changed: Date.now() }
    await localforage.setItem(SAVED_PUZZLE_KEY(entry.id), { link, history: historyOfPuzzle() })
    await keepThumbnail(entry.id)
    const next = [entry, ...(await readIndex()).filter((kept) => kept.id !== entry.id)]
    const dropped = next.splice(SAVED_LIMIT)
    await localforage.setItem(SAVED_INDEX_KEY, next)
    index = next
    currentSaved = true
    notify(changeListeners)
    for (const old of dropped) {
      try {
        await localforage.removeItem(SAVED_PUZZLE_KEY(old.id))
      } catch (err) {
        console.warn('saved puzzles: a dropped puzzle\'s data stays:', err)
      }
      await removeThumbnail(old.id)
      tell(`Saved puzzles keeps ${SAVED_LIMIT} puzzles at most: "${nameOf(old)}" was dropped to make room.`)
    }
  }

  // A failed write is reported and the next change tries again.
  function save () {
    writing = writing.then(saveNow).catch((err) => noticeFailure('save this puzzle', err))
    return writing
  }

  // The save a change has asked for and not yet begun, or null.
  let queuedSave = null
  PuzzleCalls.subscribe({
    after: (call) => {
      if (!SAVED_KINDS.some((kind) => call.kinds.has(kind)) || currentId === null || queuedSave !== null) {
        return
      }
      // One task later, so the change's own call has finished and several changes in it make one save.
      queuedSave = new Promise((resolve) => setTimeout(resolve, 0)).then(() => {
        queuedSave = null
        return save()
      })
    }
  })

  // Resolves once every write begun or asked for so far has finished.
  const whenWritten = () => queuedSave ?? writing

  return {
    // Before the page boots: gives the page its puzzle's id. A link in the address is a new puzzle; with none, the puzzle a click on the list
    // asked for, else the newest saved one, is put in the address for boot() to load, as a copy under a new id when another tab has it open.
    // A failed read, or a puzzle whose data is gone, is reported and leaves the blank grid.
    async beforeBoot () {
      const openId = sessionStorage.getItem(SAVED_OPEN_KEY)
      sessionStorage.removeItem(SAVED_OPEN_KEY)
      try {
        index = await readIndex()
        notify(changeListeners)
        const wanted = window.solvePage.hasLink() ? undefined : index.find((entry) => entry.id === openId) ?? index[0]
        if (openId !== null && wanted?.id !== openId) {
          tell('The puzzle asked for is no longer in Saved puzzles.')
        }
        const stored = wanted && await localforage.getItem(SAVED_PUZZLE_KEY(wanted.id))
        const link = typeof stored === 'string' ? stored : stored?.link
        if (wanted && typeof link !== 'string') {
          tell(`"${nameOf(wanted)}" could not be opened: its saved data is missing.`)
        }
        if (typeof link === 'string') {
          history.replaceState(null, '', `${location.pathname}#${link}`)
          // Only a plain link is an entry from before history was kept: any other with none is damaged, and restoreHistory says so.
          storedHistory = typeof stored === 'string' ? undefined : stored.history ?? null
          if (await hold(wanted.id)) {
            currentId = wanted.id
            currentSaved = true
            return
          }
          tell(`"${nameOf(wanted)}" is open in another tab, so this tab opened a copy of it, kept as a puzzle of its own.`)
        }
      } catch (err) {
        noticeFailure('read the saved puzzles', err)
      }
      currentId = newId()
      try {
        await hold(currentId)
      } catch (err) {
        noticeFailure('keep other tabs off this puzzle', err)
      }
    },

    // Once the puzzle has loaded: its link leaves the address, since the saved copy is what a reload opens, its history is put back, and a puzzle
    // not yet in the list (from a link, or a copy) is saved.
    afterLoad () {
      history.replaceState(null, '', location.pathname)
      if (storedHistory !== undefined) {
        try {
          restoreHistory(storedHistory)
        } catch (err) {
          noticeFailure('restore the undo history', err)
        }
      }
      return currentSaved ? undefined : save()
    },

    // Keeps the open puzzle now, for a change that is not a board change (its title).
    keep: save,

    list: () => index.map((entry) => ({ ...entry })),

    whenWritten,

    // The puzzle's thumbnail, or null when it has none. Rejects when it cannot be read or what is stored is not an image.
    async thumbnail (id) {
      const stored = await localforage.getItem(SAVED_THUMB_KEY(id))
      if (stored !== null && !String(stored).startsWith('data:image/')) {
        throw new Error('what is stored is not an image')
      }
      return stored
    },

    // The open puzzle's id: a puzzle opened again from the list keeps it.
    currentId: () => currentId,

    // Keeps the open puzzle as a new entry, so the puzzle open before stays as its own, and reloads on it. False, with the notice told, when the write failed.
    async openAsNew () {
      currentId = newId()
      currentSaved = false
      await save()
      if (!currentSaved) {
        return false
      }
      await this.open(currentId)
      return true
    },

    // Reloads the page on the puzzle `id`, once the writes under way have finished.
    async open (id) {
      await whenWritten()
      sessionStorage.setItem(SAVED_OPEN_KEY, id)
      location.assign(location.pathname)
    },

    // The open puzzle, deleted, is saved again as a new one by its next change.
    remove (id) {
      writing = writing.then(async () => {
        await localforage.removeItem(SAVED_PUZZLE_KEY(id))
        await removeThumbnail(id)
        index = (await readIndex()).filter((entry) => entry.id !== id)
        await localforage.setItem(SAVED_INDEX_KEY, index)
        if (id === currentId) {
          currentId = newId()
          currentSaved = false
          await hold(currentId)
        }
        notify(changeListeners)
      }).catch((err) => noticeFailure('delete this puzzle', err))
      return writing
    },

    onChange (listener) { changeListeners.add(listener) },
    // `listener(text)` hears every notice, those already given first.
    onNotice (listener) {
      noticeListeners.add(listener)
      notices.forEach(listener)
    }
  }
})()
