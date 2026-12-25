// The popup titles and the name the pages speak in, and the mark of the dev copy (#892): "(dev)" in the title and a strip linking
// the same address on prod. gallery.html loads this for that mark.
const Identity = {
  // The site's name, as its pages say it
  appOwner: 'Penpa (chinstrap45 fork)',
  // For dismissing popups
  okButtonText: 'OK',
  // Titles specific to popup types
  errorTitle: "That didn't work",
  infoTitle: 'Good to know',
  // What a puzzle with no title is called
  untitled: 'Untitled puzzle',

  solveTitle: undefined,
  solveDefaultMessage: 'Congratulations 🙂', // Default - Congratulations 🙂

  incorrectMessage: 'Keep trying.',

  // What dev says about itself (#892)
  devTitleSuffix: ' (dev)',
  devStripText: 'This is dev, for testing.',
  devStripLinkText: 'Open this page on prod',
  devStripCloseLabel: 'Hide the dev strip',
  devChipText: 'dev',
  devChipLabel: 'Show the dev strip',

  // Usage Button Amendments
  addUsageButtons: {
    // "Submission Rules for GMPuzzles": "https://tinyurl.com/GMPuzzlesFormatting"
  }
};

(function () {
  const usageButtons = document.getElementById('usageButtons')
  for (const buttonName in Identity.addUsageButtons) {
    const button = document.createElement('a')
    button.setAttribute('href', Identity.addUsageButtons[buttonName])
    button.setAttribute('target', '_blank')
    button.classList.add('button')
    button.textContent = buttonName
    usageButtons.appendChild(button)
  }
})()

// Dev (dev_storage.js's check) says so (#892): its title ends with the suffix and a strip
// at the top links the same address on prod.
;(function () {
  if (!window.devStorage.isDev) {
    return
  }

  const title = document.querySelector('title')
  const markTitle = () => {
    if (!document.title.endsWith(Identity.devTitleSuffix)) {
      document.title += Identity.devTitleSuffix
    }
  }
  markTitle()
  // Penpa+ names the tab again once it has read the puzzle's title.
  new MutationObserver(markTitle).observe(title, { childList: true })

  const style = document.createElement('style')
  // The desk and the pages over it are fixed to the window, so they move down by name; the rest moves with the body.
  style.textContent = `
    html.dev-site { --dev-strip-height: 28px; --dev-ground: oklch(0.452 0.123 48); --dev-font: 600 13px/1 system-ui, sans-serif; }
    html.dev-site body { box-sizing: border-box; padding-top: var(--dev-strip-height); }
    html.dev-site :is(.ui-root, .ui-paste-page, .boot, .boot-failure) { top: var(--dev-strip-height); }
    .dev-strip { position: fixed; top: 0; left: 0; right: 0; height: var(--dev-strip-height); z-index: 2001; display: flex; align-items: center; justify-content: center; gap: 12px; white-space: nowrap; background: var(--dev-ground); color: oklch(1 0 0); font: var(--dev-font); }
    .dev-strip a { color: oklch(1 0 0); text-decoration: underline; }
    .dev-strip button, .dev-chip { color: oklch(1 0 0); border: 0; cursor: pointer; }
    .dev-strip button { font: inherit; background: transparent; position: absolute; right: 8px; top: 0; height: 100%; padding: 0 8px; font-size: 18px; }
    .dev-chip { display: none; position: fixed; right: 12px; bottom: 12px; z-index: 2001; padding: 4px 10px; border-radius: 999px; background: var(--dev-ground); font: var(--dev-font); box-shadow: 0 1px 4px oklch(0 0 0 / 0.4); }
    /* Collapsed: the chip stands in for the strip, and the page has its whole height. */
    html.dev-site.dev-strip-collapsed { --dev-strip-height: 0px; }
    html.dev-site.dev-strip-collapsed .dev-strip { display: none; }
    html.dev-site.dev-strip-collapsed .dev-chip { display: block; }
    /* The solve page's failure message hides the rest of the body. */
    html.dev-site.boot-failed body > :is(.dev-strip, .dev-chip) { visibility: visible !important; }
  `
  document.head.appendChild(style)
  document.documentElement.classList.add('dev-site')

  const strip = document.createElement('div')
  strip.className = 'dev-strip'
  strip.setAttribute('role', 'note')
  const link = document.createElement('a')
  link.textContent = Identity.devStripLinkText
  // A page rewrites its own address (a loaded link, the review page's picks), so the link is read again as it is reached.
  const pointAtProd = () => { link.href = location.href.replace(window.devStorage.devPath, window.devStorage.prodPath) }
  pointAtProd()
  for (const type of ['pointerover', 'pointerdown', 'focus']) {
    link.addEventListener(type, pointAtProd)
  }
  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = '×'
  close.setAttribute('aria-label', Identity.devStripCloseLabel)
  strip.append(Identity.devStripText, link, close)

  const chip = document.createElement('button')
  chip.type = 'button'
  chip.className = 'dev-chip'
  chip.textContent = Identity.devChipText
  chip.setAttribute('aria-label', Identity.devChipLabel)

  // The collapsed state is a fork setting; index.html and gallery.html load no settings store, so there it lasts until the page does.
  const COLLAPSED = 'devStripCollapsed'
  const root = document.documentElement
  const collapse = (collapsed) => {
    root.classList.toggle('dev-strip-collapsed', collapsed)
    window.settingsStore?.set(COLLAPSED, collapsed || undefined)
  }
  root.classList.toggle('dev-strip-collapsed', window.settingsStore?.get(COLLAPSED) === true)
  close.addEventListener('click', () => collapse(true))
  chip.addEventListener('click', () => collapse(false))

  // This script can run before the body is parsed.
  const addStrip = () => document.body.prepend(strip, chip)
  if (document.body) {
    addStrip()
  } else {
    document.addEventListener('DOMContentLoaded', addStrip)
  }
})()
