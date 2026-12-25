// The Setter page's Saved puzzles (#727): a Puzzle menu item opening the list of kept puzzles, newest first, each opened or deleted, and the
// message shown when keeping one failed or the oldest was dropped. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { DIALOG, dialogAsked, el, floatingNotice, onDeskReady, puzzleRow, undoBar } = window.uiKit

  onDeskReady(({ bar }) => {
    const saved = engine.savedPuzzles

    const rows = el('ul', { class: 'ui-puzzle-list' })
    const undoRow = undoBar(showEmpty)
    const empty = el('p', { class: 'ui-saved-empty' }, ['Nothing is saved yet. A puzzle is kept here as you change it.'])
    const dialog = el('wa-dialog', { label: 'Saved puzzles' }, [empty, rows, undoRow.node,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])])
    window.setterBar.onChoose('Saved puzzles', () => {
      render()
      dialog.open = true
    })

    const notice = floatingNotice()

    const row = (puzzle) => puzzleRow({
      title: puzzle.title,
      changed: puzzle.changed,
      thumbnail: () => saved.thumbnail(puzzle.id),
      onOpen: () => saved.open(puzzle.id),
      onDelete: async (name) => {
        const putBack = await saved.remove(puzzle.id)
        if (putBack) {
          undoRow.show(`Deleted “${name}”.`, `Undo delete of ${name}`, putBack)
        }
        return putBack !== null
      }
    })

    // "Nothing is saved yet" would read oddly over the line that offers the last one back.
    function showEmpty () {
      empty.hidden = saved.list().length > 0 || undoRow.isShown()
    }

    function render () {
      rows.replaceChildren(...saved.list().map(row))
      showEmpty()
    }

    // A closed list is not redrawn: the open puzzle is kept after each change, and each redraw reads every thumbnail.
    saved.onChange(() => { if (dialog.open) render() })
    saved.onNotice(notice.show)
    bar.after(dialog, notice.node)
    if (dialogAsked === DIALOG.savedPuzzles) {
      render()
      dialog.open = true
    }
  })
})()
