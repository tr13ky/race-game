// Loads the game's files for main.js. One dropped download must not kill the page: every file is retried with growing pauses,
// and if it still fails the player gets a plain message with a Reload button (never a raw error trace).
const WAITS = [400, 1200, 2500, 5000]
const V = typeof __BUILD__ === 'undefined' ? '' : __BUILD__                // new address per build, so an old cached file never mixes with a new page
const sleep = ms => new Promise(r => setTimeout(r, ms))
const addr = (p, n) => { const u = new URL(p, document.baseURI); if (V) u.searchParams.set('v', V); if (n) u.searchParams.set('retry', n); return u.href }

async function retry(name, once) {
  for (let n = 0; ; n++) {
    try { return await once(n) } catch (e) {
      if (n >= WAITS.length) { const err = new Error('Could not download ' + name); err.download = true; throw err }
      console.warn(`${name}: download failed, trying again (${n + 1})`)
      await sleep(WAITS[n])
    }
  }
}
export const loadJson = p => retry(p, async n => { const r = await fetch(addr(p, n)); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json() })
// A script that failed to download never ran, so asking for it again cannot run it twice.
export const loadScript = p => retry(p, n => new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = addr(p, n); s.onload = res; s.onerror = () => { s.remove(); rej(new Error(p)) }; document.body.append(s)
}))

export function showLoading() {
  const d = document.createElement('div'); d.id = 'ui-loading'; d.setAttribute('role', 'status'); d.textContent = 'Loading RACE…'; document.body.append(d)
  return () => d.remove()
}
export function showBootError(e) {
  document.getElementById('ui-loading')?.remove()
  const el = document.getElementById('ui-setup'); el.hidden = false; el.innerHTML = ''
  const box = document.createElement('div'); box.className = 'box ol-box'
  const add = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; x.textContent = text; box.append(x); return x }
  const down = e && (e.download || /dynamically imported module|Failed to fetch/i.test(e.message || ''))
  add('h1', '', 'RACE'); add('div', 'sub', 'The game did not load')
  add('div', 'ol-msg ol-plain', down ? 'Part of the game could not be downloaded. Check your internet connection, then reload. If it keeps happening, turn off your ad blocker for this page.' : 'Something went wrong while starting. Reload to try again.')
  const b = add('button', 'start', 'Reload'); b.type = 'button'; b.onclick = () => location.reload()
  add('div', 'sub', (e && e.message) || 'Unknown error')
  el.append(box)
}
