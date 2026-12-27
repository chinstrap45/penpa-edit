// What the phone page shows of a solve: the message, and from then on the time in Try's place.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { clockText, copyByHand, copyLink, el, solvedText } = window.uiKit

  const CHECK_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.5 3.5L13 4.5"/></svg>'

  function openMessage ({ title, message }) {
    const copy = el('button', { type: 'button', class: 'ph-row' }, ['Copy replay link'])
    const told = el('div', { class: 'ph-copied', role: 'status' })
    copy.addEventListener('click', async () => {
      const { message: said, failed, text } = await copyLink('replay', () => window.boardView.withOrigin(engine.getReplayLink()))
      told.replaceChildren(said, ...(failed && text ? [copyByHand(text)] : []))
    })
    window.phoneSheet.open('Puzzle solved', [
      ...(title ? [el('p', { class: 'ph-solved-title' }, [title])] : []),
      // The clock stopped at the solve, so it reads the time the solve took.
      el('p', { class: 'ph-solved-title' }, [solvedText(engine.getTimer().seconds)]),
      el('p', { class: 'ph-solved-message' }, [message]),
      copy, told
    ])
  }

  function mount (tryButton) {
    const clock = el('span')
    const time = el('div', { class: 'ph-time', role: 'timer', 'aria-label': 'Solved in' })
    time.innerHTML = CHECK_ICON
    time.append(clock)
    tryButton.after(time)
    function render () {
      const { solved, seconds } = engine.getTimer()
      tryButton.hidden = solved
      time.hidden = !solved
      clock.textContent = clockText(seconds)
    }
    engine.on('timer', render)
    engine.on('solved', openMessage)
    render()
  }

  window.phoneSolved = { mount }
})()
