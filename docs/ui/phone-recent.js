// The phone page's Recent puzzles: the puzzles this browser holds progress for, solved ones too, to open again.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { clockText, el, puzzleRow, solvedText } = window.uiKit
  const { phoneLink, phoneSheet } = window
  const { iconNode } = window.phoneRows

  const TITLE = 'Recent puzzles'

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

  // `leave(data)` opens a puzzle other than the open one. `whenEmpty` is what to show with nothing to list.
  function createList (leave, whenEmpty = []) {
    const problem = el('p', { class: 'ph-link-problem', role: 'alert' })
    const node = el('div', { class: 'ph-recent' }, [problem])

    function row (puzzle) {
      const isOpen = engine.hasPuzzle && puzzle.data === location.search + location.hash
      const made = puzzleRow({
        ...puzzle,
        details: detailsOf(puzzle, isOpen),
        mark: puzzle.solved ? iconNode('solved') : null,
        thumbnail: () => engine.unsolvedPuzzles.thumbnail(puzzle.hash),
        onOpen: () => isOpen ? phoneSheet.closeAll() : leave(puzzle.data)
      })
      if (isOpen) {
        made.querySelector('button').setAttribute('aria-current', 'true')
      }
      return made
    }

    async function fill () {
      try {
        const puzzles = await engine.unsolvedPuzzles.recent()
        node.append(...(puzzles.length ? [el('ul', { class: 'ui-puzzle-list' }, puzzles.map(row))] : whenEmpty))
      } catch (error) {
        console.warn('the recent puzzles could not be read:', error)
        problem.textContent = 'The recent puzzles could not be read.'
      }
      // The read has finished, whatever it found.
      node.dataset.listed = ''
    }
    fill()
    return node
  }

  const open = () => phoneSheet.open(TITLE, [createList(phoneLink.leaveOpenPuzzle, [el('p', { class: 'ph-question' }, ['Puzzles you start are listed here.'])])])

  // For the page with no puzzle, where phone.css hides it while it has nothing to say.
  const createSection = () => el('section', { class: 'ph-recent-section', 'aria-label': TITLE }, [
    el('h2', { class: 'ph-sheet-heading' }, [TITLE]), createList(phoneLink.goTo)
  ])

  window.phoneRecent = { TITLE, open, createSection }
})()
