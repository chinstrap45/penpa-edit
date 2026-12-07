// caneff: the Setter page's Saved puzzles (#727): the open puzzle is kept after each change, so closing the tab loses nothing, and a list of
// up to SAVED_LIMIT puzzles is kept to go back to. Only edit.html loads this file. It stores through localforage under keys of its own, never the
// ones PenpaProgress keeps a solve's progress under. The change hook is PuzzleCalls (tool_calls.js), as progress_autosave.js uses it.
const SAVED_LIMIT = 100
const SAVED_INDEX_KEY = 'chinstrap-edit-saved-v1'
const SAVED_PUZZLE_KEY = (id) => `chinstrap-edit-saved-v1:${id}`
// sessionStorage: the id of the puzzle a click on the list asked to open, read once by the reload that follows.
const SAVED_OPEN_KEY = 'chinstrap-edit-open-v1'
const SAVED_KINDS = ['edit', 'undo', 'restart']

// The id, title and change time of each saved puzzle, newest first, are the index; each puzzle's link data is under its own key.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js reads
const SavedPuzzles = (function () {
  const changeListeners = new Set()
  const noticeListeners = new Set()
  let index = []
  let currentId = null
  // Whether the open puzzle is in the index. A blank grid is not until its first change; a puzzle from a link is, at once.
  let currentSaved = false
  // Writes run one after another, since each reads and rewrites the index.
  let writing = Promise.resolve()

  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const linkInAddress = () => /(^|&)p=/.test(location.search.substring(1)) || location.hash.length > 1
  const titleOfPuzzle = () => document.getElementById('saveinfotitle').value.trim()
  const notify = (listeners, ...args) => listeners.forEach((listener) => listener(...args))
  // Kept so the page's list, which mounts after boot, still shows what boot reported.
  const notices = []
  const tell = (text) => {
    notices.push(text)
    notify(noticeListeners, text)
  }
  const hashOfLink = (url) => url.slice(url.indexOf('#') + 1)

  async function readIndex () {
    const stored = await localforage.getItem(SAVED_INDEX_KEY)
    return Array.isArray(stored) ? stored : []
  }

  function noticeFailure (what, err) {
    console.warn(`saved puzzles: ${what}:`, err)
    tell(`Could not ${what}: ${err?.message ?? err}`)
  }

  // Keeps the open puzzle: its link under its own key, then the index with it first. Over the limit, the oldest are dropped and named.
  async function saveNow () {
    const link = hashOfLink(pu.maketext())
    const entry = { id: currentId, title: titleOfPuzzle(), changed: Date.now() }
    await localforage.setItem(SAVED_PUZZLE_KEY(entry.id), link)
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
      tell(`Saved puzzles holds ${SAVED_LIMIT}: "${old.title || 'Untitled'}" was dropped to make room.`)
    }
  }

  // A failed write is reported and the next change tries again.
  function save () {
    writing = writing.then(saveNow).catch((err) => noticeFailure('save this puzzle', err))
    return writing
  }

  let saveQueued = false
  PuzzleCalls.subscribe({
    after: (call) => {
      if (!SAVED_KINDS.some((kind) => call.kinds.has(kind)) || currentId === null || saveQueued) {
        return
      }
      // One task later, so the change's own call has finished and several changes in it make one save.
      saveQueued = true
      setTimeout(() => {
        saveQueued = false
        save()
      }, 0)
    }
  })

  return {
    // Before the page boots: gives the page its puzzle's id. A link in the address is a new puzzle; with none, the puzzle a click on the list
    // asked for, else the newest saved one, is put in the address for boot() to load. A failed read is reported and leaves the blank grid.
    async beforeBoot () {
      const openId = sessionStorage.getItem(SAVED_OPEN_KEY)
      sessionStorage.removeItem(SAVED_OPEN_KEY)
      try {
        index = await readIndex()
        notify(changeListeners)
        if (linkInAddress()) {
          currentId = newId()
          return
        }
        const wanted = index.find((entry) => entry.id === openId) ?? index[0]
        const link = wanted && await localforage.getItem(SAVED_PUZZLE_KEY(wanted.id))
        if (typeof link === 'string') {
          currentId = wanted.id
          currentSaved = true
          history.replaceState(null, '', `${location.pathname}#${link}`)
          return
        }
      } catch (err) {
        noticeFailure('read the saved puzzles', err)
      }
      currentId = newId()
    },

    // Once the puzzle has loaded: its link leaves the address, since the saved copy is what a reload opens, and a puzzle that came from a link is saved.
    afterLoad () {
      history.replaceState(null, '', location.pathname)
      return currentSaved ? undefined : save()
    },

    // Keeps the open puzzle now, for a change that is not a board change (its title).
    keep: save,

    list: () => index.map((entry) => ({ ...entry })),

    // Resolves once every write begun so far has finished.
    whenWritten: () => writing,

    // Keeps the open puzzle as a new entry, so the puzzle open before stays as its own, and reloads on it. False, with the notice told, when the write failed.
    async openAsNew () {
      currentId = newId()
      currentSaved = false
      await save()
      if (!currentSaved) {
        return false
      }
      this.open(currentId)
      return true
    },

    // Reloads the page on the puzzle `id`.
    open (id) {
      sessionStorage.setItem(SAVED_OPEN_KEY, id)
      location.assign(location.pathname)
    },

    // The open puzzle, deleted, is saved again as a new one by its next change.
    remove (id) {
      writing = writing.then(async () => {
        await localforage.removeItem(SAVED_PUZZLE_KEY(id))
        index = (await readIndex()).filter((entry) => entry.id !== id)
        await localforage.setItem(SAVED_INDEX_KEY, index)
        if (id === currentId) {
          currentId = newId()
          currentSaved = false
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
