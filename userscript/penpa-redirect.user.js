// ==UserScript==
// @name         Penpa+ to ChinStrap
// @namespace    https://github.com/chinstrap45/penpa-edit
// @version      1.5.0
// @description  Opens every Penpa+ link on the chinstrap45 fork, with the same query and # data; a solve link opens on its solve page, and a link the fork's Penpa+ button marked stays on Penpa+'s site.
// @match        https://swaroopg92.github.io/penpa-edit/*
// @match        https://zwegner.github.io/penpa-edit/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/chinstrap45/penpa-edit/main/userscript/penpa-redirect.user.js
// @downloadURL  https://raw.githubusercontent.com/chinstrap45/penpa-edit/main/userscript/penpa-redirect.user.js
// ==/UserScript==

(function () {
  // Upstream's address, and Zach Wegner's copy of Penpa+.
  const PENPA_URLS = ['https://swaroopg92.github.io/penpa-edit/', 'https://zwegner.github.io/penpa-edit/']
  const FORK_URL = 'https://chinstrap45.github.io/penpa-edit/'

  const penpa = PENPA_URLS.find((url) => location.href.startsWith(url))
  if (penpa) {
    const tail = location.href.slice(penpa.length)
    const data = tail.replace(/^[^?#]*/, '')
    // The fork's Penpa+ button adds `ui=penpa` to the link it sends here. It stays, or it would be sent straight back.
    if (data.split(/[?#&]/).includes('ui=penpa')) return
    // A solve link says `m=solve` in its query or its # data. It opens on solve.html whatever page it named.
    const isSolve = data.split(/[?#&]/).includes('m=solve')
    // `replace`, so Back does not return to the upstream link and loop.
    location.replace(FORK_URL + (isSolve ? 'solve.html' + data : tail))
  }
})()
