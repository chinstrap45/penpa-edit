// The Setter page's Saved puzzles: the open puzzle is kept after each change, and up to SAVED_LIMIT are listed to go back to.
// Only edit.html loads this file. Its localforage keys are its own, never the ones PenpaProgress keeps a solve's progress under.
// A tab holds a Web Lock named for the puzzle it has open, so a second tab opens a copy of it rather than write over it.
const SAVED_LIMIT = KEPT_LIMIT
const SAVED_INDEX_KEY = 'chinstrap-edit-saved-v1'
// A puzzle's entry, `{ link, history }` as HistoryStore keeps it (an older one is the link data alone), and the name of the lock on it.
const SAVED_PUZZLE_KEY = (id) => `${SAVED_INDEX_KEY}:${id}`
const SAVED_THUMB_KEY = (id) => `${SAVED_PUZZLE_KEY(id)}:thumb`
const SAVED_OPEN_KEY = 'chinstrap-edit-open-v1'
const SAVED_KINDS = ['edit', 'undo', 'restart']
const SAVED_HISTORY_STACKS = ['command_undo', 'command_redo']

// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js reads
const SavedPuzzles = (function () {
  const changeListeners = new Set()
  const noticeListeners = new Set()
  let index = []
  let currentId = null
  // A blank grid is not saved until its first change; a puzzle from a link is, at once.
  let currentSaved = false
  // Undefined when there is none to put back: a plain link, or no entry.
  let storedHistory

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

  // Resolves whether this tab got the lock; the one held before is released.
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

  // A damaged list is told once and started again, so the next save can still keep the open puzzle.
  let damagedListTold = false
  const list = keptList({
    key: SAVED_INDEX_KEY,
    idOf: (entry) => entry.id,
    onDamaged: () => {
      if (!damagedListTold) {
        damagedListTold = true
        tell('The list of Saved puzzles could not be read, so a new list starts with this puzzle.')
      }
    },
    onStored: (entries) => {
      index = entries
      // A delete redraws once it has finished, so the row does not go before there is an Undo to show for it.
      if (removingId === null) {
        notify(changeListeners)
      }
    },
    onDrop: async (old) => {
      try {
        await HistoryStore.remove(SAVED_PUZZLE_KEY(old.id))
      } catch (err) {
        console.warn('saved puzzles: a dropped puzzle\'s data stays:', err)
      }
      await removeThumbnail(old.id)
      tell(`Saved puzzles keeps ${SAVED_LIMIT} puzzles at most: “${nameOf(old)}” was dropped to make room.`)
    }
  })

  function thumbnailLater () {
    const id = currentId
    keepThumbnailLater(SAVED_THUMB_KEY(id), () => currentId === id && removingId !== id)
  }
  onLeave(keepThumbnailNow)

  // The error of the open puzzle's last save, or null once one succeeds.
  let saveFailure = null

  // The link and history go under one head, so they never differ.
  async function saveNow () {
    thumbnailLater()
    const entry = { id: currentId, title: titleOfPuzzle(), changed: Date.now() }
    await HistoryStore.write(SAVED_PUZZLE_KEY(entry.id), SAVED_HISTORY_STACKS, () => hashOfLink(pu.maketext()))
    await list.put(entry)
    currentSaved = true
    saveFailure = null
  }

  let unfinishedSaves = 0

  // A failed write is reported and the next change tries again.
  function save () {
    unfinishedSaves++
    return list.queue(async () => {
      try {
        await saveNow()
      } catch (err) {
        saveFailure = err
        noticeFailure('save this puzzle', err)
      } finally {
        unfinishedSaves--
      }
    })
  }

  // How many times the page has begun to go since a click on the list asked for a puzzle, or null for no such request. The
  // first is the request's own; a later one means the visitor stayed at "Leave site?", so the request is forgotten.
  let leavesSinceAsked = null
  window.addEventListener('beforeunload', () => {
    if (leavesSinceAsked !== null && ++leavesSinceAsked > 1) {
      leavesSinceAsked = null
      if (currentSaved) {
        sessionStorage.setItem(SAVED_OPEN_KEY, currentId)
      } else {
        sessionStorage.removeItem(SAVED_OPEN_KEY)
      }
    }
  })

  let queuedSave = null
  askToLeaveWhile(() => queuedSave !== null || unfinishedSaves > 0 || saveFailure !== null)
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

  // Resolves once every write begun or asked for so far has finished, the waiting thumbnail made now.
  async function whenWritten () {
    await (queuedSave ?? list.settled())
    await keepThumbnailNow()
  }

  // Waits out the writes, then: why the open puzzle has a change that is not kept, after one more try to keep it, or null. `discard`
  // gives that change up.
  async function unsavedReason (discard) {
    await whenWritten()
    if (discard) {
      return null
    }
    if (saveFailure !== null) {
      await save()
    }
    // Never empty, since the reason is what stops the page.
    return saveFailure === null ? null : saveFailure.message || saveFailure.name || 'the storage gave no reason'
  }

  return {
    // Before the page boots. A link in the address is a new puzzle; with none, the puzzle a click on the list asked for, else the
    // newest saved one, is put in the address for boot() to load, as a copy under a new id when another tab has it open. A failed
    // read, or a puzzle whose data is gone, is reported and leaves the blank grid.
    async beforeBoot () {
      const openId = sessionStorage.getItem(SAVED_OPEN_KEY)
      sessionStorage.removeItem(SAVED_OPEN_KEY)
      try {
        index = await list.read()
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

    // Once the puzzle has loaded. Its link leaves the address, since the saved copy is what a reload opens; a puzzle not yet in
    // the list (from a link, or a copy) is saved, and a blank grid is not.
    afterLoad () {
      const hasLink = window.solvePage.hasLink()
      history.replaceState(null, '', location.pathname)
      if (storedHistory !== undefined) {
        try {
          PuzzleHistory.restore(storedHistory, SAVED_HISTORY_STACKS)
        } catch (err) {
          noticeFailure('restore the undo history', err)
        }
      }
      return currentSaved || !hasLink ? undefined : save()
    },

    // Keeps the open puzzle now, for a change that is not a board change (its title).
    keep: save,

    list: () => index.map((entry) => ({ ...entry })),

    whenWritten,

    async thumbnail (id) {
      await keepThumbnailNow()
      return readThumbnailAt(SAVED_THUMB_KEY(id))
    },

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

    unsavedReason,

    // Reloads the page on puzzle `id`. Resolves null, or why it did not: the open puzzle has an unsaved change, which `discard` gives up.
    async open (id, { discard = false } = {}) {
      const reason = await unsavedReason(discard)
      if (reason !== null) {
        return reason
      }
      if (discard) {
        agreeToLoseUnsaved()
      }
      sessionStorage.setItem(SAVED_OPEN_KEY, id)
      leavesSinceAsked = 0
      location.assign(location.pathname)
      return null
    },

    // Removes the puzzle and resolves to the function that puts it back, or to null when it was not listed or the delete failed (told). Data that
    // cannot be removed is told too, and the Undo still resolved. The open puzzle, deleted, is saved again as a new one by its next change; put back before that, it is the open one again.
    async remove (id) {
      // The id the open puzzle takes when it is the one removed.
      let freshId = null
      try {
        const { entry, putBack } = await list.remove(id, {
          hold: async () => {
            // So an Undo puts back a current one.
            await keepThumbnailNow()
            removingId = id
            return {
              data: await HistoryStore.read(SAVED_PUZZLE_KEY(id)),
              thumbnail: await localforage.getItem(SAVED_THUMB_KEY(id))
            }
          },
          erase: async () => {
            // The row is gone by now, so a failure here is told and the Undo still offered.
            try {
              await HistoryStore.remove(SAVED_PUZZLE_KEY(id))
            } catch (err) {
              noticeFailure('remove all of this puzzle\'s data', err)
            }
            await removeThumbnail(id)
            if (id === currentId) {
              freshId = newId()
              currentId = freshId
              currentSaved = false
              saveFailure = null
              await hold(currentId)
            }
          },
          restore: async ({ data, thumbnail }) => {
            for (const [key, value] of [[SAVED_PUZZLE_KEY(id), data], [SAVED_THUMB_KEY(id), thumbnail]]) {
              if (value !== null) {
                await localforage.setItem(key, value)
              }
            }
            if (currentId === freshId && !currentSaved) {
              currentId = id
              currentSaved = true
              await hold(currentId)
            }
          }
        })
        return entry ? () => putBack().catch((err) => noticeFailure('put the puzzle back', err)) : null
      } catch (err) {
        noticeFailure('delete this puzzle', err)
        return null
      } finally {
        removingId = null
        notify(changeListeners)
      }
    },

    onChange (listener) { changeListeners.add(listener) },
    onNotice (listener) {
      noticeListeners.add(listener)
      notices.forEach(listener)
    }
  }
})()
