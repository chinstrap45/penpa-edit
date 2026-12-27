// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { SUDOKU_TEXT_TITLE: TITLE, dialog: closeDialog, el, onDeskReady } = window.uiKit

  onDeskReady(({ root }) => {
    // The Web Awesome bundle has no textarea (VENDOR.md).
    const box = el('textarea', { rows: '6', spellcheck: 'false', autocomplete: 'off', 'aria-label': TITLE })
    const numberField = (label) => {
      const input = el('input', { type: 'number', min: '1', step: '1', class: 'ui-sudoku-start' })
      return { input, node: el('label', {}, [label, input]) }
    }
    const row = numberField('First row')
    const column = numberField('First column')
    const status = el('p', { class: 'ui-share-status', role: 'status' })
    const problem = el('div', { class: 'ui-form-problem', role: 'alert', hidden: '' })
    const footerButton = (label, attrs = {}) => el('wa-button', { slot: 'footer', ...attrs }, [label])
    const copyButton = footerButton('Copy')
    const exportButton = footerButton('Export')
    const importButton = footerButton('Import', { variant: 'brand' })

    const dialog = closeDialog({
      label: TITLE,
      className: 'ui-sudoku-text',
      children: [
        el('p', { class: 'ui-share-hint' }, ['A line of digits, or rows as copied from a spreadsheet. 0 and . are empty cells.']),
        box,
        el('div', { class: 'ui-sudoku-starts' }, [row.node, column.node]),
        status, problem
      ],
      buttons: [copyButton, exportButton, importButton]
    })
    root.append(dialog)

    function tell (text, failure = '') {
      status.textContent = text
      problem.textContent = failure
      problem.hidden = !failure
    }

    // A field left empty is the first inside the blank border.
    const start = () => Object.fromEntries([['row', row], ['column', column]]
      .filter(([, field]) => field.input.value !== '').map(([name, field]) => [name, Number(field.input.value)]))

    importButton.addEventListener('click', () => {
      const { imported, skipped, message } = engine.importSudokuText(box.value, start())
      const left = skipped ? ` Cells that hold a given were left as they are: ${skipped}.` : ''
      tell(imported ? `Imported.${left}` : '', message)
    })

    exportButton.addEventListener('click', () => {
      const { text, side, row: firstRow, column: firstColumn, message } = engine.exportSudokuText(start())
      if (message) {
        tell('', message)
        return
      }
      box.value = text
      tell(`Wrote a ${side}\u00d7${side} grid from row ${firstRow}, column ${firstColumn}.`)
    })

    copyButton.addEventListener('click', async () => {
      tell('')
      try {
        await navigator.clipboard.writeText(box.value)
        tell('Copied the text.')
      } catch (err) {
        console.warn('copying the Sudoku text:', err)
        box.select()
        tell('', 'This browser did not let the page copy the text. It is selected above: copy it by hand.')
      }
    })

    if (!engine.hasSudokuText()) {
      return
    }
    window.setterBar.onChoose(TITLE, () => {
      const first = engine.getSudokuStart()
      row.input.value = first.row
      column.input.value = first.column
      box.value = ''
      tell('')
      dialog.open = true
    })
  })
})()
