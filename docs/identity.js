const Identity = {
  // The site's name, as its pages say it
  appOwner: 'Penpa (chinstrap45 fork)',
  // For dismissing popups
  okButtonText: 'OK',
  // Titles specific to popup types
  errorTitle: 'That didn’t work',
  infoTitle: 'Good to know',

  solveTitle: undefined,
  solveDefaultMessage: 'Congratulations 🙂', // Default - Congratulations 🙂
  solveOKButtonText: 'Hurray!',

  incorrectMessage: 'Keep trying.',

  // What the dev copy of the site says about itself (#892)
  devTitleSuffix: ' (dev)',
  devStripText: 'This is the dev copy of the site, for testing.',
  devStripLinkText: 'Open this page on the real site',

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

// The dev copy, under /penpa-edit/dev/ (dev_storage.js's check), says so (#892): its title ends with the suffix and a strip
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
    html.dev-site { --dev-strip-height: 28px; }
    html.dev-site body { box-sizing: border-box; padding-top: var(--dev-strip-height); }
    html.dev-site :is(.ui-root, .ui-paste-page, .boot, .boot-failure) { top: var(--dev-strip-height); }
    .dev-strip { position: fixed; top: 0; left: 0; right: 0; height: var(--dev-strip-height); z-index: 2001; display: flex; align-items: center; justify-content: center; gap: 12px; white-space: nowrap; background: #8a3b00; color: #fff; font: 600 13px/1 system-ui, sans-serif; }
    .dev-strip a { color: #fff; text-decoration: underline; }
    /* The solve page's failure message hides the rest of the body. */
    html.dev-site.boot-failed body > .dev-strip { visibility: visible !important; }
  `
  document.head.appendChild(style)
  document.documentElement.classList.add('dev-site')

  const strip = document.createElement('div')
  strip.className = 'dev-strip'
  strip.setAttribute('role', 'note')
  const link = document.createElement('a')
  link.textContent = Identity.devStripLinkText
  // A page rewrites its own address (a loaded link, the review page's picks), so the link is read again as it is reached.
  const pointAtProd = () => { link.href = location.href.replace('/penpa-edit/dev/', '/penpa-edit/') }
  pointAtProd()
  for (const type of ['pointerover', 'pointerdown', 'focus']) {
    link.addEventListener(type, pointAtProd)
  }
  strip.append(Identity.devStripText, link)

  // This script can run before the body is parsed.
  const addStrip = () => document.body.prepend(strip)
  if (document.body) {
    addStrip()
  } else {
    document.addEventListener('DOMContentLoaded', addStrip)
  }
})()
