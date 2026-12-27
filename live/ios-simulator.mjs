// Screenshots of the phone page in Safari on Apple's iPhone Simulator, by hand on a Mac (.github/workflows/ios-simulator.yml):
// the whole screen with Safari's own bars, which no test in Playwright's WebKit shows. It asserts nothing about them; they are
// for looking at. It needs `safaridriver --enable` and docs/ served at the base address.
// Usage: node live/ios-simulator.mjs <base address> <folder for the pictures>
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { settle } from './settle.mjs'

const [base, out] = process.argv.slice(2)
const DRIVER = 'http://127.0.0.1:4444'
// A made-up puzzle: 9x9 with two lines of rules.
const LINK = '#m=solve&p=zVTfT6swGH3nryBN7pONwlAvI/FhvzQxbtfdzburZFk66AZaqBZwC0b/dr+WmQ2GJvfhJqbj5HAOfO1XepY8ZURQ3IRh2djAJgzLNtRlH8ufsRnjMGXU0fvEp3r2iFtZGnDh6C19TJOUCoxHgbQSHlHdo4wlhz8a3QHX0xXXE2n5haynPPOCQ/zr/BwvCEsovry9b3cfWqte6+/RyZ1l3QwWB/fd4c29P/ljDo3wSBgDZsf9626bHVzkd/2g9Ux79PQ64V7AKPFJfje5XLP43F4GC7NzGXTsBYmN5MkeN5/bw7Mzzd10MdVcZCKMGnCZaPqWj95chLA51V7y385LPnPc6SvOb7bU3tKR8wI4UGgqvFU4BhvnlsKuQkPhicIr9UxP4URhR+GxwlP1zE85gaa5DVt9gN1x8r0UuYGjTCyIRxFsGko4myXF/YyuiZcip/iou05Ji7NoTkVJYpw/sjCuq/BhlcRwGXNBay0pUn/5WSlp1ZSac+FX1rQijJV7UUkpSV4oPFaWUhGW7okQfFVSIpIGJWFOUkhWEoSP5Uo0rmxmSspLJA+kMlu03Y5XDa2RulwLN/CxPOFNJx/i/MIpZQDnQzjifScfyRNepAGjKGNp6HHGYcqNBidZvdgA2tvSifIl6xSiaQAfbDjQW6DFTs2uCuXacfMxRnLutnpbUhTxZ1h8sTZ57/FoDu25aGeDsAVGkvn8Ids8aspktv6tAyjy0YGkRQeS1XQgG/u/HTSnr8XHMr7Dn9B6E2ouvsj11qzKNekG9YuA77h1+idZ3nGr+l5w5WL3swtqTXxBrSYYpP0Qg7iXY9A+ibKsWk2zXFU10HKqvUzLqXZj7U41xd4B'
// A simulator that has to boot first takes minutes.
const BOOT_MS = 600000
const LISTEN_TRIES = 18

// A connection of its own for each request: `simctl` blocks this process for so long on a slow runner that safaridriver drops
// an idle one, and the next request on it is reset.
async function ask (method, path, body) {
  const response = await fetch(DRIVER + path, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json', connection: 'close' }, signal: AbortSignal.timeout(BOOT_MS) })
  const { value } = await response.json()
  if (!response.ok) throw new Error(`${method} ${path}: ${value.error}: ${value.message}`)
  return value
}

const simctl = (...args) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
// The newest iOS's first iPhone, booted and with Safari run once before safaridriver asks: left to it, a fresh simulator's
// boot outlasts the time it waits for Safari.
const [runtime, devices] = Object.entries(JSON.parse(simctl('list', 'devices', 'available', '--json')).devices)
  .filter(([name, list]) => name.includes('.iOS-') && list.some((device) => device.name.startsWith('iPhone')))
  .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  .at(-1)
const device = devices.find(({ name }) => name.startsWith('iPhone'))
console.log('simulator:', device.name, runtime)
if (device.state !== 'Booted') simctl('boot', device.udid)
simctl('bootstatus', device.udid, '-b')
simctl('openurl', device.udid, base)

// Safari may still be settling after the first boot.
async function newSession (triesLeft = 3) {
  try {
    return await ask('POST', '/session', {
      capabilities: { alwaysMatch: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': device.udid } }
    })
  } catch (error) {
    if (triesLeft === 1) throw error
    console.log(error.message)
    return newSession(triesLeft - 1)
  }
}

mkdirSync(out, { recursive: true })
const driver = spawn('safaridriver', ['--port', '4444'], { stdio: 'inherit' })
try {
  // Beside a simulator that has just booted, safaridriver can take longer to listen than one `settle` waits.
  const listens = () => fetch(`${DRIVER}/status`).then(() => true, () => false)
  for (let tries = 1; !await settle(listens, true, { patient: true }); tries++) {
    if (tries === LISTEN_TRIES) throw new Error('safaridriver does not listen')
  }
  // A session of its own for each theme: its storage starts empty, so the rules show.
  for (const theme of ['light', 'dark']) {
    simctl('ui', device.udid, 'appearance', theme)
    const { sessionId, capabilities } = await newSession()
    console.log('session:', JSON.stringify(capabilities))
    const session = `/session/${sessionId}`
    const run = (script, ...args) => ask('POST', `${session}/execute/sync`, { script, args })
    await ask('POST', `${session}/timeouts`, { script: 120000 })
    // Resolves in the page once `script` holds, so no read of it races a slow simulator.
    const until = (script) => ask('POST', `${session}/execute/async`, { script: `const done = arguments[0]; const look = () => (${script}) ? done() : setTimeout(look, 100); look()`, args: [] })
    // Safari draws after the script returns: two frames, asked of the page itself.
    const drawn = () => ask('POST', `${session}/execute/async`, { script: 'const done = arguments[0]; requestAnimationFrame(() => requestAnimationFrame(() => done()))', args: [] })
    const shoot = async (name) => {
      await drawn()
      simctl('io', device.udid, 'screenshot', join(out, `${name}.png`))
    }
    const press = (selector) => run('[...document.querySelectorAll(arguments[0])].at(-1).click()', selector)

    await ask('POST', `${session}/url`, { url: `${base}/phone.html${LINK}` })
    await until('window.phoneReady && document.querySelector(".ph-sheet[open]")')
    await shoot(`${theme}-rules`)
    await press('.ph-close')
    await run('engine.setTool({ mode: "sudoku", submode: "1" })')
    await until('document.querySelectorAll(".ph-key").length === 12')
    await shoot(`${theme}-keypad`)
    await press('[data-place="tools"]')
    await shoot(`${theme}-tools`)
    await press('[data-place="tools"]')
    await press('[data-place="menu"]')
    await until('document.querySelector(".ph-sheet[open]")')
    await shoot(`${theme}-menu`)
    await press('.ph-close')
    await run(`
      const { left, top, width, height } = document.querySelector('.ph-board').getBoundingClientRect()
      const at = { x: left + width / 2, y: top + height / 2 }
      window.boardView.pinchFrom({ ...at, spread: 40 })({ ...at, spread: 90 })`)
    await shoot(`${theme}-zoomed`)
    await ask('DELETE', session)
  }
} finally {
  driver.kill()
}
