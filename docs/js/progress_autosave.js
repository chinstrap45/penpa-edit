// caneff: saves a solve's progress after each change, edit or tool, because Penpa+'s own save as the page unloads is not awaited.

// The Puzzle layers a history holds the stacks of: the ones general.js's largest_undo_group reads.
const HISTORY_LAYERS = ['pu_q', 'pu_a', 'pu_q_col', 'pu_a_col']

// A puzzle's stacks as plain data, `{ layer: { stack: entries } }`, for a link made without them.
const PuzzleHistory = {
  // Copied, so a later change cannot reach a write under way.
  of: (stackNames) => Object.fromEntries(HISTORY_LAYERS.map((layer) =>
    [layer, Object.fromEntries(stackNames.map((name) => [name, [...pu[layer][name].__a]]))])),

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

// A solve's saved link, the text Penpa+'s own save stores.
const savedSolveLink = () => pu.maketext_duplicate() + '&l=solvedup'

// The solve page's progress, `{ link, history }` under a key of ours: Penpa+'s own entry, the link alone, drops redo, and a link that
// carries the history costs several ms per 1,000 entries to make. `hash` is PenpaProgress.getHash's, whose "penpa" lets Penpa+'s
// Clear all remove ours too.
const SolveProgress = {
  stacks: ['command_undo', 'command_redo', 'command_replay'],
  key: (hash) => `chinstrap-solve-progress-v1:${hash}`,
  // Null when there is none.
  async read (hash) {
    return (await PenpaProgress.canSaveProgress()) ? localforage.getItem(this.key(hash)) : null
  },
  async remove (hash) {
    if (await PenpaProgress.canSaveProgress()) {
      await localforage.removeItem(this.key(hash))
    }
  },
  async write (hash) {
    const stacks = HISTORY_LAYERS.flatMap((layer) => this.stacks.map((name) => pu[layer][name]))
    const history = PuzzleHistory.of(this.stacks)
    const entries = stacks.map((stack) => stack.__a)
    let link
    try {
      stacks.forEach((stack) => { stack.__a = [] })
      link = savedSolveLink()
    } finally {
      stacks.forEach((stack, i) => { stack.__a = entries[i] })
    }
    await localforage.setItem(this.key(hash), { link, history })
  }
}

// Resolves false, writing nothing, when Penpa+ would not save it. index.html and the Setter page keep Penpa+'s entry: PenpaProgress.save
// does not wait for its write, so this repeats its conditions and its stored text and awaits the write.
// MVP gap: a second copy of PenpaProgress.save's conditions, until the engine API owns saving.
async function saveProgressNow () {
  if (!pu.url || !UserSettings.save_current_puzzle || pu.mmode !== 'solve' || pu.replay ||
        !(await PenpaProgress.canSaveProgress())) {
    return false
  }
  const hash = PenpaProgress.getHash(pu.url)
  if (window.solvePage && !window.solvePage.setterPage) {
    await SolveProgress.write(hash)
  } else {
    await localforage.setItem(hash, savedSolveLink())
  }
  return true
}

async function saveProgressAndReport () {
  try {
    await saveProgressNow()
  } catch (err) {
    console.error('progress autosave: could not save to local storage:', err)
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
