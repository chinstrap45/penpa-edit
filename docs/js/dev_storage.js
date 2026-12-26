// Dev (/penpa-edit/dev/) shares prod's origin, so there every localStorage and sessionStorage key, cookie, Web Lock and
// IndexedDB database name gets PREFIX. Must run before every other script, so none holds the unprefixed stores.
(function () {
  'use strict'

  const PREFIX = 'chinstrap-dev.'
  const HOST = 'chinstrap45.github.io'
  const PROD_PATH = '/penpa-edit/'
  const DEV_PATH = `${PROD_PATH}dev/`
  const isDev = location.hostname === HOST && location.pathname.startsWith(DEV_PATH)
  window.devStorage = Object.freeze({ isDev, host: HOST, prodPath: PROD_PATH, devPath: DEV_PATH, prefix: PREFIX })
  if (!isDev) {
    return
  }

  function scoped (store) {
    const own = (name) => PREFIX + name
    const names = () => Array.from({ length: store.length }, (_, i) => store.key(i))
      .filter((key) => key.startsWith(PREFIX))
      .map((key) => key.slice(PREFIX.length))
    const read = (name) => store.getItem(own(name))
    const methods = {
      getItem: read,
      setItem: (name, value) => store.setItem(own(name), value),
      removeItem: (name) => store.removeItem(own(name)),
      key: (i) => names()[i] ?? null,
      clear: () => names().forEach((name) => store.removeItem(own(name)))
    }
    return new Proxy({}, {
      get (target, name) {
        if (typeof name === 'symbol') return target[name]
        if (name === 'length') return names().length
        return Object.hasOwn(methods, name) ? methods[name] : read(name) ?? undefined
      },
      set (target, name, value) {
        methods.setItem(name, value)
        return true
      },
      deleteProperty (target, name) {
        methods.removeItem(name)
        return true
      },
      has: (target, name) => Object.hasOwn(methods, name) || name === 'length' || (typeof name === 'string' && read(name) !== null),
      ownKeys: names,
      getOwnPropertyDescriptor (target, name) {
        const value = typeof name === 'string' ? read(name) : null
        return value === null ? undefined : { value, writable: true, enumerable: true, configurable: true }
      }
    })
  }

  for (const storage of ['localStorage', 'sessionStorage']) {
    // Read when first used, so a browser that refuses storage throws where the page uses it, as on prod.
    const native = Object.getOwnPropertyDescriptor(window, storage).get
    let own
    Object.defineProperty(window, storage, { configurable: true, get: () => (own ??= scoped(native.call(window))) })
  }

  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => cookie.get.call(document).split('; ')
      .filter((pair) => pair.startsWith(PREFIX))
      .map((pair) => pair.slice(PREFIX.length))
      .join('; '),
    set: (text) => cookie.set.call(document, PREFIX + String(text).trimStart())
  })

  const prefixNameOf = (object, method) => {
    const native = object[method].bind(object)
    object[method] = (name, ...rest) => native(PREFIX + name, ...rest)
  }
  prefixNameOf(window.indexedDB, 'open')
  prefixNameOf(window.indexedDB, 'deleteDatabase')
  // Absent outside a secure context.
  if (navigator.locks) {
    prefixNameOf(navigator.locks, 'request')
  }
})()
