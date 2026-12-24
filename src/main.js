import legacyCss from './legacy.css?raw'
import legacyMarkup from './legacy-markup.html?raw'
import './style.css'
import { Application } from 'pixi.js'
import { Table } from './table.js'
import { showSetup } from './setup.js'
import { joinScreen, onlineSupported, ONLINE_URL } from './online.js'
import { installVotePanel } from './votepanel.js'
import { installSettings } from './settings.js'
import { installFixups } from './fixups.js'
import { installManip, syncManip } from './manip.js'
import { installZonePlay, syncZonePlay } from './zoneplay.js'
import { installTestMode } from './testmode.js'
import { installRichDom } from './richtext.js'

const url = p => new URL(p, document.baseURI).href
const text = async p => { const r = await fetch(url(p)); if (!r.ok) throw new Error(p + ' ' + r.status); return r.text() }
const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = url(src); s.onload = res; s.onerror = () => rej(new Error('failed ' + src)); document.body.append(s) })

async function boot() {
  // 1) legacy markup first, so every getElementById in the old code resolves
  const manifest = await fetch(url('legacy/manifest.json')).then(r => r.json())
  const st = document.createElement('style'); st.id = 'legacy-css'; st.textContent = legacyCss; document.head.prepend(st)
  document.getElementById('legacy-root').innerHTML = legacyMarkup
  // 2) game scripts as classic scripts, in the original order, then the bridge
  await loadScript('legacy/core.js')
  for (const s of manifest.scripts) await loadScript('legacy/' + s)
  await loadScript('legacy/bridge.js')
  const RACE = window.RACE
  installFixups()
  installRichDom()
  installSettings(RACE)
  // 3) Pixi
  const app = new Application()
  await app.init({ resizeTo: window, antialias: true, autoDensity: true, resolution: window.devicePixelRatio || 1, background: '#0b0907' })
  document.getElementById('pixi').appendChild(app.canvas)
  installVotePanel(RACE)
  installManip(RACE)
  installZonePlay(RACE)
  installTestMode()   // test panel + debug menu (hidden until testing mode / Ctrl+Shift+D)
  const table = new Table(app, RACE)
  window.__pixiRender = () => { table.invalidate(); syncManip(); syncZonePlay() }
  window.__table = table
  table.invalidate()
  const onStart = () => table.invalidate()
  const joinParam = new URLSearchParams(location.search).get('join')
  if (joinParam == null) showSetup(RACE, onStart)
  else {   // a friend's link (?join=CODE): straight to the "Join <code>" screen
    const code = window.netCleanCode(joinParam), ctx = { back: () => showSetup(RACE, onStart), onStart }
    if (!onlineSupported()) {
      const el = document.getElementById('ui-setup'); el.hidden = false
      el.innerHTML = `<div class="box ol-box"><h1>RACE</h1><div class="sub">Join ${code}</div><div class="ol-msg ol-plain">Online play does not work inside this page. Open the game on the website to join.</div><a class="ol-btn" href="${ONLINE_URL}?join=${encodeURIComponent(code)}" target="_blank" rel="noopener">Open the game on the website</a></div>`
    } else if (window.netValidCode(code)) joinScreen(RACE, ctx, code)
    else joinScreen(RACE, ctx, '', 'That link does not have a valid game code. Type the code your friend sent.')
  }
  window.__ready = true
}
boot().catch(e => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;top:0;color:#f88;z-index:99">${e.stack}</pre>`) })
