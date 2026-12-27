// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { DIALOG, askToLoseUnsaved, noticeStack, dialog: closeDialog, dialogAsked, el, floatingNotice, onDeskReady, puzzleRow, undoBar } = window.uiKit

  onDeskReady(({ root }) => {
    const saved = engine.savedPuzzles

    const rows = el('ul', { class: 'ui-puzzle-list' })
    const undoRow = undoBar(showEmpty)
    const empty = el('p', { class: 'ui-saved-empty' }, ['Nothing is saved yet. A puzzle is kept here as you change it.'])
    const dialog = closeDialog({ label: 'Saved puzzles', children: [empty, rows, undoRow.node] })
    window.setterBar.onChoose('Saved puzzles', () => {
      render()
      dialog.open = true
    })

    const notice = floatingNotice()

    const row = (puzzle) => puzzleRow({
      title: puzzle.title,
      changed: puzzle.changed,
      thumbnail: () => saved.thumbnail(puzzle.id),
      onOpen: () => open(puzzle.id),
      onDelete: async (name) => {
        const putBack = await saved.remove(puzzle.id)
        if (putBack) {
          undoRow.show(`Deleted “${name}”.`, `Undo delete of ${name}`, putBack)
        }
        return putBack !== null
      }
    })

    async function open (id, options) {
      const reason = await saved.open(id, options)
      if (reason !== null) {
        askToLoseUnsaved(root, { reason, confirm: 'Open anyway', onConfirm: () => open(id, { discard: true }) })
      }
    }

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
    root.append(dialog)
    noticeStack(root).append(notice.node)
    if (dialogAsked === DIALOG.savedPuzzles) {
      render()
      dialog.open = true
    }
  })
})()
