// caneff: the Setter page's Saved puzzles (#727): the open puzzle is kept after each change, so closing the tab loses nothing, and a list of
// up to SAVED_LIMIT puzzles is kept to go back to. Only edit.html loads this file. It stores through localforage under keys of its own, never the
// ones PenpaProgress keeps a solve's progress under. The change hook is PuzzleCalls (tool_calls.js), as progress_autosave.js uses it.
// A tab holds a Web Lock named for the puzzle it has open, so a second tab opens a copy of it rather than write over it.
const SAVED_LIMIT = 100
const SAVED_INDEX_KEY = 'chinstrap-edit-saved-v1'
// A puzzle's entry, `{ link, history }` as HistoryStore keeps it (an older one is the link data alone), and the name of the lock on it.
const SAVED_PUZZLE_KEY = (id) => `${SAVED_INDEX_KEY}:${id}`
// A thumbnail of the puzzle's board, a data URL (boardThumbnail, progress_autosave.js).
const SAVED_THUMB_KEY = (id) => `${SAVED_PUZZLE_KEY(id)}:thumb`
// sessionStorage: the id of the puzzle a click on the list asked to open, read once by the reload that follows.
const SAVED_OPEN_KEY = 'chinstrap-edit-open-v1'
const SAVED_KINDS = ['edit', 'undo', 'restart']
// The stacks of each layer an entry's `history` holds.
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
  const nameOf = (entry) => entry.title || Identity.untitled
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

  const removeThumbnail = (id) => removeThumbnailAt(SAVED_THUMB_KEY(id))

  // The id of the puzzle being deleted. The open one keeps its id until the delete is stored, and an edit made meanwhile must not give it a
  // thumbnail again.
  let removingId = null
  function thumbnailLater () {
    const id = currentId
    keepThumbnailLater(SAVED_THUMB_KEY(id), () => currentId === id && removingId !== id)
  }
  onLeave(keepThumbnailNow)

  // Keeps the open puzzle: its link and history under its own key, under one head so they never differ, then the index with it first.
  async function saveNow () {
    thumbnailLater()
    const entry = { id: currentId, title: titleOfPuzzle(), changed: Date.now() }
    await HistoryStore.write(SAVED_PUZZLE_KEY(entry.id), SAVED_HISTORY_STACKS, () => hashOfLink(pu.maketext()))
    await storeIndex([entry, ...(await readIndex()).filter((kept) => kept.id !== entry.id)])
    currentSaved = true
  }

  // Writes `next`, the list newest first, as the index. Over the limit, the oldest are dropped and named.
  async function storeIndex (next) {
    const dropped = next.splice(SAVED_LIMIT)
    await localforage.setItem(SAVED_INDEX_KEY, next)
    index = next
    notify(changeListeners)
    for (const old of dropped) {
      try {
        await HistoryStore.remove(SAVED_PUZZLE_KEY(old.id))
      } catch (err) {
        console.warn('saved puzzles: a dropped puzzle\'s data stays:', err)
      }
      await removeThumbnail(old.id)
      tell(`Saved puzzles keeps ${SAVED_LIMIT} puzzles at most: “${nameOf(old)}” was dropped to make room.`)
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
      if (!SAVED_KINDS.some((kind) => call.kinds.has(kind)) || currentId === null) {
        return
      }
      // Asked for now, so a page left before the save runs has it to make.
      thumbnailLater()
      if (queuedSave !== null) {
        return
      }
      // One task later, so the change's own call has finished and several changes in it make one save.
      queuedSave = new Promise((resolve) => setTimeout(resolve, 0)).then(() => {
        queuedSave = null
        return save()
      })
    }
  })

  // Puts a removed puzzle back where its change time places it. `freshId` is the id the open puzzle took when it was the one removed.
  function restore (entry, data, thumbnail, freshId) {
    writing = writing.then(async () => {
      for (const [key, value] of [[SAVED_PUZZLE_KEY(entry.id), data], [SAVED_THUMB_KEY(entry.id), thumbnail]]) {
        if (value !== null) {
          await localforage.setItem(key, value)
        }
      }
      if (currentId === freshId && !currentSaved) {
        currentId = entry.id
        currentSaved = true
        await hold(currentId)
      }
      const others = (await readIndex()).filter((kept) => kept.id !== entry.id)
      await storeIndex([entry, ...others].sort((a, b) => b.changed - a.changed))
    }).catch((err) => noticeFailure('put the puzzle back', err))
    return writing
  }

  // Resolves once every write begun or asked for so far has finished, the waiting thumbnail made now.
  async function whenWritten () {
    await (queuedSave ?? writing)
    await keepThumbnailNow()
  }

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
        const stored = wanted && await HistoryStore.read(SAVED_PUZZLE_KEY(wanted.id))
        const link = typeof stored === 'string' ? stored : stored?.link
        if (wanted && typeof link !== 'string') {
          tell(`“${nameOf(wanted)}” could not be opened: its saved data is missing.`)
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
          tell(`“${nameOf(wanted)}” is open in another tab, so this tab opened a copy of it, kept as a puzzle of its own.`)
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
          PuzzleHistory.restore(storedHistory, SAVED_HISTORY_STACKS)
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

    async thumbnail (id) {
      await keepThumbnailNow()
      return readThumbnailAt(SAVED_THUMB_KEY(id))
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

    // Removes the puzzle and resolves to the function that puts it back, or to null when it was not listed or the delete failed (told, and perhaps part
    // done). The open puzzle, deleted, is
    // saved again as a new one by its next change; put back before that, it is the open one again.
    remove (id) {
      let putBack = null
      writing = writing.then(async () => {
        // So an Undo puts back a current one.
        await keepThumbnailNow()
        removingId = id
        const entry = (await readIndex()).find((kept) => kept.id === id)
        const data = await HistoryStore.read(SAVED_PUZZLE_KEY(id))
        const thumbnail = await localforage.getItem(SAVED_THUMB_KEY(id))
        await HistoryStore.remove(SAVED_PUZZLE_KEY(id))
        await removeThumbnail(id)
        index = (await readIndex()).filter((kept) => kept.id !== id)
        await localforage.setItem(SAVED_INDEX_KEY, index)
        const freshId = id === currentId ? newId() : null
        if (freshId !== null) {
          currentId = freshId
          currentSaved = false
          await hold(currentId)
        }
        notify(changeListeners)
        if (entry) {
          putBack = () => restore(entry, data, thumbnail, freshId)
        }
      }).catch((err) => noticeFailure('delete this puzzle', err)).finally(() => { removingId = null })
      return writing.then(() => putBack)
    },

    onChange (listener) { changeListeners.add(listener) },
    // `listener(text)` hears every notice, those already given first.
    onNotice (listener) {
      noticeListeners.add(listener)
      notices.forEach(listener)
    }
  }
})()
