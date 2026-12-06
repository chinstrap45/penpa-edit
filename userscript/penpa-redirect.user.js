// ==UserScript==
// @name         Penpa+ to ChinStrap
// @namespace    https://github.com/chinstrap45/penpa-edit
// @version      1.3.0
// @description  Opens every Penpa+ link on the chinstrap45 fork, with the same query and # data; a solve link opens on its solve page.
// @match        https://swaroopg92.github.io/penpa-edit/*
// @match        https://zwegner.github.io/penpa-edit/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/chinstrap45/penpa-edit/master/userscript/penpa-redirect.user.js
// @downloadURL  https://raw.githubusercontent.com/chinstrap45/penpa-edit/master/userscript/penpa-redirect.user.js
// ==/UserScript==

(function () {
  // Penpa+'s address, and Zach Wegner's copy of it.
  const UPSTREAM_URLS = ['https://swaroopg92.github.io/penpa-edit/', 'https://zwegner.github.io/penpa-edit/']
  const FORK_URL = 'https://chinstrap45.github.io/penpa-edit/'

  const upstream = UPSTREAM_URLS.find((url) => location.href.startsWith(url))
  if (upstream) {
    const tail = location.href.slice(upstream.length)
    const data = tail.replace(/^[^?#]*/, '')
    // A solve link says `m=solve` in its query or its # data. It opens on solve.html whatever page it named.
    const isSolve = data.split(/[?#&]/).includes('m=solve')
    // `replace`, so Back does not return to the upstream link and loop.
    location.replace(FORK_URL + (isSolve ? 'solve.html' + data : tail))
  }
})()
