import { nextGame } from './testmode.js'
import { onlineButtons } from './online.js'
import { LEVELS, botName } from './bots.js'
import { TUT_LEVEL, TUT_LABEL, startTutorial } from './tutorial.js'
import { puzzleEntry } from './puzzle.js'
import { getStore } from './puzzle-store.js'
import { openList } from './puzzle-list.js'
import { openEditor } from './puzzle-editor.js'
import './coins.css'
import { FINISHES, PACK_COST, PACK_SIZE, coins, totals, onChange, awardGame, awardFives, fivesPaid } from './collection.js'
import { openPack } from './pack-open.js'
import { openCollection } from './collection-view.js'
import { campaignEntry } from './campaign/campaign.js'
// Start-game screen (DOM overlay, dark/brass themed). Calls RACE.newGame; the Pixi table takes over on the first render().
let listeners = null, tab = 'play', held = null   // held: the Debug menu's choices, set aside while the tutorial is selected

const coin = '<i class="coin-ico" aria-hidden="true"></i>'
const OPEN_PACKS = 'race.openPacks'   // set by the win screen's button before it reloads (hud.js)

// Pay coins when an offline game against bots is won (collection.js decides which games count).
function watchReward(G) {
  if (!G || G.testMode) return
  const before = G.onOver
  G.onOver = function (best) {
    before?.(best)
    if (this !== G || G.sim || !G.over) return   // a copy a bot is searching
    try { const n = awardGame(G, best.idx); if (n) G.coinsWon = n } catch (e) { console.error(e) }
  }
}

// The tutorial always uses automatic cards and no testing mode; the choices come back afterwards.
function holdNext(on) {
  const q = s => nextGame.sec.querySelector(s), pool = q('#ui-pool'), tm = q('#ui-tm')
  if (on && !held) { held = { pool: pool.value, tm: tm.checked }; pool.value = 'auto'; tm.checked = false }
  else if (!on && held) { pool.value = held.pool; tm.checked = held.tm; held = null }
  pool.disabled = tm.disabled = !!held
  q('#ui-tmopts').hidden = !tm.checked
  nextGame.note()
}

export function showSetup(RACE, onStart, startTab) {
  listeners?.abort(); listeners = new AbortController()
  if (startTab) tab = startTab
  try { if (sessionStorage.getItem(OPEN_PACKS)) { sessionStorage.removeItem(OPEN_PACKS); tab = 'packs' } } catch (e) { /* storage blocked */ }
  const el = document.getElementById('ui-setup')
  el.innerHTML = `<div class="box"><h1>RACE</h1><div class="sub">Card table - you vs bots</div>
    <div class="ui-tabs" role="tablist">${[['play', 'Play'], ['puzzles', 'Puzzles'], ['packs', 'Packs']].map(([k, t]) => `<button type="button" role="tab" id="ui-tab-${k}" data-tab="${k}">${t}</button>`).join('')}</div>
    <div data-pane="play">
    <button type="button" class="pk-mini" title="Coins for Super PACs">${coin}<b class="pk-coins"></b><span class="pk-sr">coins</span></button>
    <div class="row"><label for="ui-np">Players</label><select id="ui-np"><option>2</option><option>3</option><option>4</option></select></div>
    <div id="ui-seats"></div>
    <div class="row"><label for="ui-vp">Points to win</label><input id="ui-vp" type="number" min="1" max="99" value="${RACE.VP_DEFAULT || 12}" style="width:70px"></div>
    <div id="ui-note" class="ui-note" hidden></div>
    <button class="start" id="ui-start">Start game</button></div>
    <div data-pane="puzzles"></div>
    <div data-pane="packs">${packsPane()}</div></div>
    <button type="button" class="ol-btn" id="ui-settings">Settings</button>`
  const pane = k => el.querySelector(`[data-pane="${k}"]`)
  const showTab = k => {
    tab = k
    if (k !== 'play') checkFives(el)
    for (const b of el.querySelectorAll('.ui-tabs button')) { b.setAttribute('aria-selected', String(b.dataset.tab === k)); pane(b.dataset.tab).hidden = b.dataset.tab !== k }
  }
  for (const b of el.querySelectorAll('.ui-tabs button')) b.onclick = () => showTab(b.dataset.tab)
  showTab(tab)
  el.querySelector('#ui-settings').onclick = () => RACE.openSettings()
  const seats = el.querySelector('#ui-seats')
  const draw = () => {
    const n = +el.querySelector('#ui-np').value
    seats.innerHTML = Array.from({ length: n }, (_, i) => i === 0
      ? `<div class="row seat"><label><b style="background:${RACE.PCOLORS[0]}"></b> Seat 1</label><span>You</span></div>`
      : `<div class="row seat"><label><b style="background:${RACE.PCOLORS[i]}"></b> Seat ${i + 1}</label><select id="ui-lv${i}">${i === 1 ? `<option value="${TUT_LEVEL}">${TUT_LABEL}</option>` : ''}${LEVELS.map(([v, l]) => `<option value="${v}" ${v === 'rl' ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('')
  }
  el.querySelector('#ui-np').onchange = draw; draw()
  el.hidden = false
  campaignEntry(el)   // the Presidents campaign (campaign/campaign.js)
  puzzleEntry(el, RACE, onStart)   // Daily puzzle box (puzzle.js)
  playerEntry(el, RACE, onStart)   // Player puzzles: the community list and the creator
  onlineButtons(pane('play'), RACE, { back: () => showSetup(RACE, onStart), onStart })   // Play online / Join with a code (online.js)
  packsEntry(el, RACE, showTab, listeners.signal)
  holdNext(false)
  // The tutorial is a fixed two-player game to 5 points: lock those choices while it is selected, and put them back after.
  let saved = null
  el.addEventListener('change', e => {
    if (e.target.id !== 'ui-lv1') return
    const tut = e.target.value === TUT_LEVEL, np = el.querySelector('#ui-np'), vp = el.querySelector('#ui-vp')
    if (tut && !saved) {
      saved = { np: np.value, vp: vp.value }
      if (np.value !== '2') { np.value = '2'; draw(); el.querySelector('#ui-lv1').value = TUT_LEVEL }
      vp.value = 5; np.disabled = vp.disabled = true; holdNext(true)
    } else if (!tut && saved) {
      np.disabled = vp.disabled = false
      vp.value = saved.vp; holdNext(false)
      if (saved.np !== np.value) { const lv = e.target.value; np.value = saved.np; draw(); el.querySelector('#ui-lv1').value = lv }
      saved = null
    }
  }, { signal: listeners.signal })
  el.querySelector('#ui-start').onclick = () => {
    if (saved) { startTutorial(onStart); return }
    const n = +el.querySelector('#ui-np').value
    const kinds = Array.from({ length: n }, (_, i) => i === 0 ? '' : el.querySelector('#ui-lv' + i).value)
    const ai = kinds.map(k => k ? RACE.makeAI(k) : null)
    const seen = {}
    const names = kinds.map(k => k ? botName(k, seen) : 'You')
    const avatars = kinds.map((k, i) => RACE.defaultAvatarFor ? RACE.defaultAvatarFor(k, i) : 'obama')
    el.hidden = true
    RACE.newGame(names, false, { ai, avatars, pool: nextGame.pool(), vp: +el.querySelector('#ui-vp').value || RACE.VP_DEFAULT })
    nextGame.after(RACE.G)
    watchReward(RACE.G)
    onStart && onStart()
  }
}

// 5-star ratings on my own puzzles: looked up once per page load, when the Puzzles or Packs tab is first opened.
let fives = null, fivesWon = 0
function checkFives(el) {
  const show = () => { const b = el.querySelector('.pk-fives'); if (b && fivesWon) { b.hidden = false; b.textContent = `+${fivesWon} ${fivesWon === 1 ? 'coin' : 'coins'} from 5-star ratings on your puzzles` } }
  fives ||= (async () => { const s = await getStore(); if (s) fivesWon = awardFives(await s.fives(fivesPaid())) })()
    .catch(() => { fives = null })   // offline: try again next time
  fives.then(show)
}

// ---------- the Packs tab ----------
function packsPane() {
  const odds = [['foil', '80%', ''], ['poster', '15%', '75%'], ['gold', '4.2%', '21%'], ['black', '0.8%', '4%']]
  const rows = odds.map(([k, a, b]) => { const f = FINISHES.find(x => x.key === k); return `<tr><th><i class="pk-dot" style="background:${f.color}"></i>${f.name}</th><td>${a}</td><td>${b || '-'}</td><td>${f.dup}</td></tr>` }).join('')
  return `<div class="pk-balance">${coin}<b class="pk-coins"></b> coins</div>
    <div class="pk-progress"></div>
    <div class="pk-fives" role="status" hidden></div>
    <button type="button" class="start pk-open">Open a Super PAC ${coin}${PACK_COST}</button>
    <div class="pk-short" hidden></div>
    <button type="button" class="ol-btn pk-collection">My collection</button>
    <div class="pk-earn"><b>Earn coins</b><ul>
      <li>Beat a bot: 40 to 130. Stronger bots pay more.</li>
      <li>Each extra bot: 20 more.</li>
      <li>Daily puzzle: 100. Only 25 after Show solution.</li>
      <li>Another player gives your puzzle 5 stars: 1.</li></ul>
      <p>Games to under 12 points pay less. Online games, the tutorial, testing and Debug games pay nothing.</p></div>
    <details class="pk-odds"><summary>Odds</summary>
      <p>A Super PAC has ${PACK_SIZE} different cards. A card you already own in that finish turns into coins.</p>
      <table><tr><th>Finish</th><th>Cards 1-4</th><th>Card 5</th><th>Extra copy</th></tr>${rows}</table></details>`
}
function packsEntry(el, RACE, showTab, signal) {
  const q = s => el.querySelector(s), open = q('.pk-open')
  if (!open) return
  const refresh = () => {
    if (!open.isConnected) return
    const n = coins(), t = totals()
    for (const b of el.querySelectorAll('.pk-coins')) b.textContent = n
    q('.pk-progress').textContent = `${t.have} of ${t.all} versions`
    open.disabled = n < PACK_COST
    q('.pk-short').hidden = n >= PACK_COST
    q('.pk-short').textContent = `You need ${PACK_COST - n} more coins`
  }
  refresh()
  signal.addEventListener('abort', onChange(refresh))
  q('.pk-mini').onclick = () => showTab('packs')
  // blur: Space / Enter inside the opened view must not press this button again
  const go = view => e => { e.currentTarget.blur(); RACE.debug.close(); view({ onClose: refresh }) }
  open.onclick = go(openPack)
  q('.pk-collection').onclick = go(openCollection)
}

function playerEntry(el, RACE, onStart) {
  const box = document.createElement('div')
  box.className = 'pp-entry'
  box.innerHTML = '<b>Player puzzles</b><div><button type="button" class="pp-browse">Browse</button><button type="button" class="pp-create">Create</button></div>'
  const go = open => () => { RACE.debug.close(); open(RACE, onStart) }
  box.querySelector('.pp-browse').onclick = go(openList)
  box.querySelector('.pp-create').onclick = go(openEditor)
  el.querySelector('[data-pane="puzzles"]').append(box)
}
