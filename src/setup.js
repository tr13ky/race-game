import { nextGame } from './testmode.js'
import { onlineButtons } from './online.js'
import { LEVELS, botName } from './bots.js'
import { TUT_LEVEL, TUT_LABEL, startTutorial } from './tutorial.js'
import { puzzleEntry } from './puzzle.js'
import { openList } from './puzzle-list.js'
import { openEditor } from './puzzle-editor.js'
// Start-game screen (DOM overlay, dark/brass themed). Calls RACE.newGame; the Pixi table takes over on the first render().
let listeners = null, tab = 'play', held = null   // held: the Debug menu's choices, set aside while the tutorial is selected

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
  const el = document.getElementById('ui-setup')
  el.innerHTML = `<div class="box"><h1>RACE</h1><div class="sub">Card table - you vs bots</div>
    <div class="ui-tabs" role="tablist">${[['play', 'Play'], ['puzzles', 'Puzzles']].map(([k, t]) => `<button type="button" role="tab" id="ui-tab-${k}" data-tab="${k}">${t}</button>`).join('')}</div>
    <div data-pane="play">
    <div class="row"><label for="ui-np">Players</label><select id="ui-np"><option>2</option><option>3</option><option>4</option></select></div>
    <div id="ui-seats"></div>
    <div class="row"><label for="ui-vp">Points to win</label><input id="ui-vp" type="number" min="1" max="99" value="${RACE.VP_DEFAULT || 12}" style="width:70px"></div>
    <div id="ui-note" class="ui-note" hidden></div>
    <button class="start" id="ui-start">Start game</button></div>
    <div data-pane="puzzles"></div>
    <div class="ol-start ui-foot"><button type="button" class="ol-btn" id="ui-settings">Settings</button></div></div>`
  const pane = k => el.querySelector(`[data-pane="${k}"]`)
  const showTab = k => {
    tab = k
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
  puzzleEntry(el, RACE, onStart)   // Daily puzzle box (puzzle.js)
  playerEntry(el, RACE, onStart)   // Player puzzles: the community list and the creator
  onlineButtons(pane('play'), RACE, { back: () => showSetup(RACE, onStart), onStart })   // Play online / Join with a code (online.js)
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
    onStart && onStart()
  }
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
