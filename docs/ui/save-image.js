// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { SAVE_IMAGE_TITLE, dialog: closeDialog, el, onDeskReady } = window.uiKit

  const FORMATS = [['png', 'PNG'], ['svg', 'SVG']]
  // What a file system refuses in a name.
  const UNSAFE_IN_NAMES = /[\\/:*?"<>|\p{Cc}]+/gu
  const FALLBACK_NAME = 'puzzle'
  // How long the download may still be reading the file's address.
  const REVOKE_AFTER_MS = 60 * 1000

  const fileName = (title, format) => `${title.replace(UNSAFE_IN_NAMES, ' ').replace(/\s+/g, ' ').trim() || FALLBACK_NAME}.${format}`

  onDeskReady(({ root }) => {
    const formats = FORMATS.map(([value, label]) => {
      const input = el('input', { type: 'radio', name: 'ui-picture-format', value })
      return { value, input, node: el('label', {}, [input, label]) }
    })
    const format = () => formats.find((f) => f.input.checked).value
    const crop = el('wa-switch', {}, ['Crop to the grid'])
    const heading = el('wa-switch', {}, ['Title and author'])
    const rules = el('wa-switch', {}, ['Rules'])
    const background = el('p', { class: 'ui-share-hint' }, ['A background image from another site can block the picture.'])
    const status = el('p', { class: 'ui-share-status', role: 'status' })
    const problem = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' })
    const copyButton = el('wa-button', { slot: 'footer' }, ['Copy image'])
    const downloadButton = el('wa-button', { slot: 'footer', variant: 'brand' }, ['Download'])

    const dialog = closeDialog({
      label: SAVE_IMAGE_TITLE,
      className: 'ui-save-image',
      children: [
        el('fieldset', { class: 'ui-picture-formats' }, [el('legend', {}, ['Format']), ...formats.map((f) => f.node)]),
        el('div', { class: 'ui-picture-switches' }, [crop, heading, rules]),
        background, status, problem
      ],
      buttons: [copyButton, downloadButton]
    })
    root.append(dialog)

    function tell (text, failure = '') {
      status.textContent = text
      problem.textContent = failure
      problem.hidden = !failure
    }
    formats.forEach((f) => f.input.addEventListener('change', () => {
      copyButton.hidden = format() !== 'png'
      tell('')
    }))

    const options = (chosen) => ({ format: chosen, crop: crop.checked, heading: heading.checked, rules: rules.checked })

    downloadButton.addEventListener('click', async () => {
      tell('')
      const chosen = format()
      const name = fileName(engine.getInfo().title, chosen)
      try {
        const url = URL.createObjectURL(await engine.getPicture(options(chosen)))
        el('a', { href: url, download: name }).click()
        setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
        tell(`Downloaded ${name}.`)
      } catch (err) {
        console.warn('saving the picture:', err)
        tell('', err.message)
      }
    })

    copyButton.addEventListener('click', async () => {
      tell('')
      // The clipboard takes the promise, so the write is asked for while the press still counts as the user's.
      const picture = engine.getPicture(options('png'))
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
        tell('Copied the image.')
      } catch (err) {
        console.warn('copying the picture:', err)
        // The picture's own failure says more than the clipboard's.
        const reason = await picture.then(() => 'This browser did not let the page copy the image. Download it instead.', (failure) => failure.message)
        tell('', reason)
      }
    })

    window.saveImage = {
      open: () => {
        const info = engine.getInfo()
        formats[0].input.checked = true
        crop.checked = true
        for (const [toggle, has] of [[heading, info.title || info.author], [rules, info.rules]]) {
          toggle.checked = false
          toggle.disabled = !has
        }
        copyButton.hidden = false
        background.hidden = !engine.hasBackgroundImage()
        tell('')
        dialog.open = true
      }
    }
  })
})()
