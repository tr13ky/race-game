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
import { installSeatGuard } from './seatguard.js'
import { installManip, syncManip } from './manip.js'
import { installZonePlay, syncZonePlay } from './zoneplay.js'
import { installTestMode } from './testmode.js'
import { installAim } from './aim.js'
import { loadJson, loadScript, showLoading, showBootError } from './loader.js'
import { installRichDom } from './richtext.js'
import { installTutorial, startTutorial, tutorialWanted } from './tutorial.js'
import { resumePuzzle, installShopBlock } from './puzzle.js'
import { installBotWorker } from './botworker.js'
import { openList } from './puzzle-list.js'
import { openEditor } from './puzzle-editor.js'
import { installCampaign, resumeCampaign } from './campaign/campaign.js'

async function boot() {
  const loaded = showLoading()
  // 1) legacy markup first, so every getElementById in the old code resolves
  const manifest = await loadJson('legacy/manifest.json')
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
  installSeatGuard(RACE)   // after the bridge and net.js, before the tutorial wraps these
  installShopBlock(RACE)   // no free take from the shop outside testing mode (flag in puzzle.js)
  installBotWorker(RACE)   // the strongest bots search in a Web Worker (switch: BOT_WORKER in botworker.js)
  // 3) Pixi
  const app = new Application()
  await app.init({ resizeTo: window, antialias: true, autoDensity: true, resolution: window.devicePixelRatio || 1, background: '#0b0907' })
  document.getElementById('pixi').appendChild(app.canvas)
  installVotePanel(RACE)
  installManip(RACE)
  installZonePlay(RACE)
  installTutorial(RACE)   // TUTORIAL opponent: its key filter must be registered before the debug menu's
  installTestMode()   // test panel + debug menu (hidden until testing mode / Ctrl+Shift+D)
  const table = new Table(app, RACE)
  window.__pixiRender = () => { table.invalidate(); syncManip(); syncZonePlay() }
  window.__table = table
  installAim()   // after __pixiRender exists: it wraps it
  table.invalidate()
  const onStart = () => table.invalidate()
  installCampaign(RACE, onStart)
  loaded()
  const joinParam = new URLSearchParams(location.search).get('join')
  const puzzleParam = new URLSearchParams(location.search).get('puzzle')
  const resumed = joinParam == null && resumePuzzle(RACE, onStart)
  if (resumed === true) { /* Start over / Try again in a puzzle */ }
  else if (joinParam == null) {
    showSetup(RACE, onStart, resumed?.open || puzzleParam != null ? 'puzzles' : undefined)   // Back from the list or creator
    if (resumed?.open === 'editor') openEditor(RACE, onStart, { publish: resumed.publish })   // Leave / Publish after a test
    else if (resumed?.open === 'list') openList(RACE, onStart, { tab: resumed.tab })
    else if (puzzleParam != null) openList(RACE, onStart, { link: puzzleParam })   // a shared puzzle link
    else if (resumeCampaign()) { /* Next election, Try again or Campaign menu */ }
    else if (tutorialWanted()) startTutorial(onStart)   // "Replay tutorial"
  }
  else {   // a friend's link (?join=CODE): straight to the "Join <code>" screen
    const code = window.netCleanCode(joinParam), ctx = { back: () => showSetup(RACE, onStart), onStart }
    if (!onlineSupported()) {
      const el = document.getElementById('ui-setup'); el.hidden = false
      el.innerHTML = `<div class="box ol-box"><h1>RACE</h1><div class="sub">Join ${code}</div><div class="ol-msg ol-plain">Online play does not work inside this page. Open the game on the website to join.</div><a class="ol-btn" href="${ONLINE_URL}?join=${encodeURIComponent(code)}" target="_blank" rel="noopener">Open the game on the website</a></div>`
    } else if (window.netValidCode(code)) joinScreen(RACE, ctx, code)
    else joinScreen(RACE, ctx, '', 'That link does not have a valid game code. Type the code your friend sent.')
  }
  try { sessionStorage.removeItem('race.reload') } catch (e) { /* ignore */ }
  window.__ready = true
}
boot().catch(e => { console.error(e); showBootError(e) })
