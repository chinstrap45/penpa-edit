// A list this browser keeps under one localforage key, newest first. The list is its
// rows alone; what a row stands for is its user's.
const KEPT_LIMIT = 100

// `idOf(entry)` tells entries apart. `onDamaged(stored)` hears of a stored list that is no list, `onStored(entries)` of each list
// written, and `onDrop(entry)` of an entry pushed past KEPT_LIMIT, to remove what is stored for it.
// eslint-disable-next-line no-unused-vars -- a global progress_autosave.js and saved_puzzles.js call
function keptList ({ key, idOf, onDamaged, onDrop, onStored = () => {} }) {
  // Writes run one after another, since each reads and rewrites the list.
  let writing = Promise.resolve()
  const queue = (job) => {
    const done = writing.then(job)
    writing = done.catch(() => {})
    return done
  }

  // `strict` is for showing the list, which reports a damaged one; a write starts a new list over it.
  async function read ({ strict = false } = {}) {
    const stored = await localforage.getItem(key)
    if (stored === null || Array.isArray(stored)) {
      return stored ?? []
    }
    if (strict) {
      throw new Error('the stored list is damaged')
    }
    onDamaged(stored)
    return []
  }

  // Resolves the entries pushed past KEPT_LIMIT, whose data `forget` removes outside the lock.
  async function store (next) {
    const dropped = next.splice(KEPT_LIMIT)
    await localforage.setItem(key, next)
    onStored(next)
    return dropped
  }

  async function forget (dropped) {
    for (const entry of dropped) {
      await onDrop(entry)
    }
  }

  const others = async (id) => (await read()).filter((entry) => idOf(entry) !== id)

  // Around each read of the list that is written back, so no other tab's write comes between and loses its entry. It covers that
  // alone: a save made as a page closes has its own data to write first.
  const locked = (job) => navigator.locks.request(key, job)

  // `put`, `drop` and `read` take no turn of their own: a job calls them.
  const put = async (entry) => forget(await locked(async () => store([entry, ...await others(idOf(entry))])))
  const drop = async (id) => forget(await locked(async () => store(await others(id))))

  return {
    queue,
    read,
    put,
    drop,

    // Resolves once every job asked for so far has finished.
    settled: () => writing,

    // Deletes entry `id` in a turn of its own: `hold(id)` resolves what an Undo needs, the row goes, then `erase(id)` removes the
    // data, so a delete that stops half way leaves no row that cannot open. Resolves `{ entry, putBack }`, `entry` undefined when
    // none was listed; `putBack()` has `restore(held)` store the data and then places the row by its change time.
    remove: (id, { hold, erase, restore }) => queue(async () => {
      const entry = (await read()).find((kept) => idOf(kept) === id)
      const held = await hold(id)
      await drop(id)
      await erase(id)
      const putBack = () => queue(async () => {
        await restore(held)
        if (entry) {
          await forget(await locked(async () => store([entry, ...await others(id)].sort((a, b) => b.changed - a.changed))))
        }
      })
      return { entry, putBack }
    })
  }
}
