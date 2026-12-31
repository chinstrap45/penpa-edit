// The phone page's Recent puzzles: the puzzles this browser holds progress for, solved ones too, to open again or delete.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { clockText, el, icon16, puzzleRow, solvedText, TRASH_PATH, undoBar } = window.uiKit
  const { phoneLink, phoneSheet } = window
  const { iconNode } = window.phoneRows
  const { LitElement, html, nothing, repeat } = window.lit

  const TITLE = 'Recent puzzles'
  const DELETE_ICON = icon16(TRASH_PATH)

  function deleteButton (label) {
    const button = el('button', { type: 'button', class: 'ph-icon' })
    button.innerHTML = DELETE_ICON
    button.append(label)
    return button
  }

  const sizeText = ({ columns, rows, grid, side }) => grid ? `${grid}, side ${side}` : `${columns} × ${rows}`
  // An entry kept by an older version of the page has no size and no time.
  function detailsOf ({ size, seconds, solved }, isOpen) {
    const details = [isOpen && 'Open now', size && sizeText(size)]
    if (seconds !== undefined) {
      details.push(solved ? solvedText(seconds) : `${clockText(seconds)} so far`)
    } else if (solved) {
      details.push('Solved')
    }
    // No line ends inside one of them.
    return details.filter(Boolean).map((detail) => detail.replaceAll(' ', '\u00a0')).join(' · ')
  }

  class PhoneRecentList extends LitElement {
    static properties = { rows: { state: true }, problem: { state: true } }

    constructor () {
      super()
      // `leave(data)` opens a puzzle other than the open one. `whenEmpty` is what to show with nothing to list.
      this.leave = null
      this.whenEmpty = nothing
      this.rows = null
      this.problem = ''
      this.offer = undoBar(() => this.requestUpdate())
    }

    createRenderRoot () { return this }

    connectedCallback () {
      super.connectedCallback()
      this.read()
    }

    rowOf (puzzle, isOpen) {
      const made = puzzleRow({
        ...puzzle,
        details: detailsOf(puzzle, isOpen),
        mark: puzzle.solved ? iconNode('solved') : null,
        thumbnail: () => engine.unsolvedPuzzles.thumbnail(puzzle.hash),
        onOpen: () => isOpen ? phoneSheet.closeAll() : this.leave(puzzle.data),
        // The open puzzle would be saved again at its next change.
        onDelete: isOpen ? undefined : (name) => this.remove(puzzle.hash, name),
        deleteButton
      })
      if (isOpen) {
        made.querySelector('button').setAttribute('aria-current', 'true')
      }
      return made
    }

    async remove (hash, name) {
      try {
        const putBack = await engine.unsolvedPuzzles.remove(hash)
        this.offer.show(`Deleted “${name}”.`, `Undo delete of ${name}`, async () => {
          try {
            await putBack()
            await this.read()
          } catch (error) {
            console.warn('the puzzle could not be put back:', error)
            this.problem = `Could not put “${name}” back.`
          }
        })
        await this.read()
        return true
      } catch (error) {
        console.warn('the puzzle could not be deleted:', error)
        this.problem = `Could not delete “${name}”.`
        return false
      }
    }

    // puzzleRow makes a node, so an entry that reads as before keeps the one it has.
    async read () {
      try {
        const puzzles = await engine.unsolvedPuzzles.recent()
        const kept = new Map(this.rows?.map((row) => [row.from, row]))
        this.rows = puzzles.map((puzzle) => {
          const isOpen = engine.hasPuzzle && puzzle.data === location.search + location.hash
          const from = JSON.stringify([puzzle, isOpen])
          return kept.get(from) ?? { hash: puzzle.hash, from, node: this.rowOf(puzzle, isOpen) }
        })
        this.problem = ''
      } catch (error) {
        console.warn('the recent puzzles could not be read:', error)
        this.problem = 'The recent puzzles could not be read.'
      }
      await this.updateComplete
      // The read has finished, whatever it found.
      this.dataset.listed = ''
    }

    listed () {
      if (this.rows === null) {
        return nothing
      }
      return this.rows.length ? html`<ul class="ui-puzzle-list">${repeat(this.rows, ({ hash }) => hash, ({ node }) => node)}</ul>` : this.whenEmpty
    }

    render () {
      return [html`<p class="ph-link-problem" role="alert">${this.problem || nothing}</p>`, this.listed(), html`<div class="ph-offer">${this.offer.node}</div>`]
    }
  }
  customElements.define('ph-recent', PhoneRecentList)

  function createList (leave, whenEmpty) {
    const list = el('ph-recent', { class: 'ph-recent' })
    Object.assign(list, { leave }, whenEmpty && { whenEmpty })
    return list
  }

  const open = () => phoneSheet.open(TITLE, [createList(phoneLink.leaveOpenPuzzle, html`<p class="ph-question">Puzzles you start are listed here.</p>`)])

  // For the page with no puzzle, where phone.css hides it while it has nothing to say.
  const section = () => html`<section class="ph-recent-section" aria-label=${TITLE}><h2 class="ph-sheet-heading">${TITLE}</h2>${createList(phoneLink.goTo)}</section>`

  window.phoneRecentPuzzles = { TITLE, open, section }
})()
