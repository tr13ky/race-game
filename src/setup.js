import { setupExtras } from './testmode.js'
// Start-game screen (DOM overlay, dark/brass themed). Calls RACE.newGame; the Pixi table takes over on the first render().
export function showSetup(RACE, onStart) {
  const el = document.getElementById('ui-setup')
  const levels = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['overthrow', 'Overthrow']]
  el.innerHTML = `<div class="box"><h1>RACE</h1><div class="sub">Card table - you vs bots</div>
    <div class="row"><label for="ui-np">Players</label><select id="ui-np"><option>2</option><option>3</option><option>4</option></select></div>
    <div id="ui-seats"></div>
    <div class="row"><label for="ui-vp">Points to win</label><input id="ui-vp" type="number" min="1" max="99" value="${RACE.VP_DEFAULT || 12}" style="width:70px"></div>
    <div class="row"><label for="ui-cc">Classified controls</label><select id="ui-cc"><option value="B">B (new): click to arm, then a District</option><option value="A">A (classic): prompts</option></select></div>
    <button class="start" id="ui-start">Start game</button></div>`
  const seats = el.querySelector('#ui-seats')
  const draw = () => {
    const n = +el.querySelector('#ui-np').value
    seats.innerHTML = Array.from({ length: n }, (_, i) => i === 0
      ? `<div class="row seat"><label><b style="background:${RACE.PCOLORS[0]}"></b> Seat 1</label><span>You</span></div>`
      : `<div class="row seat"><label><b style="background:${RACE.PCOLORS[i]}"></b> Seat ${i + 1}</label><select id="ui-lv${i}">${levels.map(([v, l]) => `<option value="${v}" ${v === 'medium' ? 'selected' : ''}>Bot: ${l}</option>`).join('')}</select></div>`).join('')
  }
  el.querySelector('#ui-np').onchange = draw; draw()
  el.hidden = false
  const ex = setupExtras(el, RACE)   // card pool, testing mode, card editor button (testmode.js)
  el.querySelector('#ui-cc').value = RACE.clsMode()
  el.querySelector('#ui-cc').onchange = e => RACE.setPref('clsCtl', e.target.value)
  el.querySelector('#ui-start').onclick = () => {
    const n = +el.querySelector('#ui-np').value
    const kinds = Array.from({ length: n }, (_, i) => i === 0 ? '' : el.querySelector('#ui-lv' + i).value)
    const ai = kinds.map(k => k ? RACE.makeAI(k) : null)
    const seen = {}
    const names = kinds.map((k, i) => {
      if (!k) return 'You'
      const b = RACE.BOT_NAMES[k] || k.toUpperCase(); seen[b] = (seen[b] || 0) + 1
      return seen[b] > 1 ? `${b} ${seen[b]}` : b
    })
    const avatars = kinds.map((k, i) => RACE.defaultAvatarFor ? RACE.defaultAvatarFor(k, i) : 'obama')
    el.hidden = true
    RACE.newGame(names, false, { ai, avatars, pool: ex.pool(), vp: +el.querySelector('#ui-vp').value || RACE.VP_DEFAULT })
    ex.after(RACE.G)
    onStart && onStart()
  }
}
