// The Review page (gallery.html, #256): representative puzzles (gallery-puzzles.js) opened in solve.html, or edit.html for the
// built ones, at set sizes.
(function () {
  const FILL = 'fill'
  const SIZES = ['1366x768', '1920x1080', FILL]
  const SOLVE = 'solve'
  const SETTER = 'setter'
  const PAGES = { [SOLVE]: 'Solve page', [SETTER]: 'Setter page' }
  const NO_EDIT_LINK = 'This puzzle has no edit link for the Setter page'

  const list = document.getElementById('puzzle-list')
  const stage = document.getElementById('stage')
  const sizePicker = document.getElementById('size')
  const pagePicker = document.getElementById('page')
  const previous = document.getElementById('previous')
  const next = document.getElementById('next')

  const indexOfId = (id) => GALLERY_PUZZLES.findIndex((p) => p.id === id)

  const params = new URLSearchParams(location.search)
  let current = Math.max(0, indexOfId(params.get('puzzle')))
  let size = SIZES.includes(params.get('size')) ? params.get('size') : FILL
  let pageName = Object.hasOwn(PAGES, params.get('page')) ? params.get('page') : SOLVE

  for (const name of SIZES) sizePicker.add(new Option(name === FILL ? 'Fill the window' : name, name))

  for (const [value, name] of Object.entries(PAGES)) pagePicker.add(new Option(name, value))
  const setterOption = pagePicker.querySelector(`option[value="${SETTER}"]`)

  for (const puzzle of GALLERY_PUZZLES) {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.id = puzzle.id
    button.append(puzzle.name)
    const detail = document.createElement('small')
    detail.textContent = `${puzzle.genre} · ${puzzle.shape}`
    button.append(detail)
    button.addEventListener('click', () => show(indexOfId(puzzle.id)))
    item.append(button)
    list.append(item)
  }

  // A new iframe each time: a changed `#` alone would not reload the page in it.
  function show (index) {
    current = index
    const puzzle = GALLERY_PUZZLES[current]
    for (const button of list.querySelectorAll('button')) {
      button.setAttribute('aria-current', String(button.dataset.id === puzzle.id))
    }
    previous.disabled = current === 0
    next.disabled = current === GALLERY_PUZZLES.length - 1
    // The picker, the address and the frame always name the same page.
    if (!puzzle.editLink) pageName = SOLVE
    setterOption.disabled = !puzzle.editLink
    // A disabled option shows no tooltip of its own, so the picker carries it.
    if (puzzle.editLink) pagePicker.removeAttribute('title')
    else pagePicker.title = NO_EDIT_LINK
    pagePicker.value = pageName
    const frame = document.createElement('iframe')
    frame.title = puzzle.name
    sizeFrame(frame)
    frame.src = pageName === SETTER ? `./edit.html${puzzle.editLink}` : `./solve.html${puzzle.link}`
    stage.replaceChildren(frame)
    writeAddress()
  }

  function sizeFrame (frame) {
    const [width, height] = size === FILL ? ['100%', '100%'] : size.split('x').map((n) => `${n}px`)
    frame.style.width = width
    frame.style.height = height
  }

  function writeAddress () {
    history.replaceState(null, '', `?puzzle=${GALLERY_PUZZLES[current].id}&page=${pageName}&size=${size}`)
  }

  function step (by) {
    const index = current + by
    if (index < 0 || index >= GALLERY_PUZZLES.length) return
    show(index)
    list.querySelector('[aria-current="true"]').focus()
  }

  previous.addEventListener('click', () => show(current - 1))
  next.addEventListener('click', () => show(current + 1))
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    step(e.key === 'ArrowDown' ? 1 : -1)
  })
  pagePicker.addEventListener('change', () => {
    pageName = pagePicker.value
    show(current)
  })
  sizePicker.addEventListener('change', () => {
    size = sizePicker.value
    sizeFrame(stage.querySelector('iframe'))
    writeAddress()
  })

  sizePicker.value = size
  show(current)
})()
