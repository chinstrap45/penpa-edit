// caneff: saves the progress first, because solve.html reads it back from the store when it has no progress of its own for the puzzle.
async function openInChinStrap () {
  const leaves = await saveProgressNow() || (await Swal.fire({
    title: 'Progress is not being saved',
    text: `Saving in this browser is off or was cleared, so the ${Identity.appOwner} solve page would open the puzzle without what you entered here.`,
    showCancelButton: true,
    cancelButtonText: 'Stay here',
    confirmButtonText: 'Open anyway'
  })).isConfirmed
  if (leaves) {
    // The Penpa+ mark only keeps a link on index.html, so the jump drops it.
    location.href = `solve.html${window.penpaLink.withoutMark(location.search + location.hash)}`
  }
}

// Only a link Penpa+ opens as a solve gets the button, a solve's Clone (`l=solvedup`) included: solve.html has no setter.
function addChinStrapButton () {
  const data = location.search + location.hash
  if (!window.penpaLink.isSolveLink(data) && window.penpaLink.param(data, 'l') !== 'solvedup') {
    return
  }
  const button = document.createElement('button')
  button.id = 'chinstrap'
  button.textContent = `Back to ${Identity.appOwner}`
  button.title = `Open this puzzle on the ${Identity.appOwner} solve page. If you have solved it there before, the solve page shows that solve, not what you entered here. What you entered here stays on this page.`
  button.addEventListener('click', openInChinStrap)
  document.getElementById('top_button').prepend(button)
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', addChinStrapButton)
} else {
  addChinStrapButton()
}
