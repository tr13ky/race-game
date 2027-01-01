// Debug menu: set popularity / money / votes / VP, draw, Manipulate, kill / purge / move a card, create or destroy a corporation,
// give Attack or votes, Classified zone, auto-pass, Classified controls A/B, next phase, show opponents' hands and decks.
// Opened with Ctrl+Shift+D (also on the start screen, where it holds only the new-game choices), the Debug button of testing mode,
// or Settings > Debug menu. Built on the engine's own functions and on the old
// playerTools / inspector tools (applyTool, moveMenu, playerTools); every action writes to the game log ("Debug: ...").
import './testmode.css'
import { LOOKS, look, setLook } from './look.js'
import { asTester } from './seatguard.js'
import { nextGame } from './testmode.js'
import { openEditor } from './campaign/editor.js'
import { syncVotePanel } from './votepanel.js'

const W = window
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
let panel, main, tail, seat = 0
const startScreen = () => { const s = document.getElementById('ui-setup'); return !!s && !s.hidden }
const G = () => W.RACE && W.RACE.G
const dlog = t => W.log && W.log('Debug: ' + t)

export function syncOpen() {
  document.body.classList.toggle('tm-open', !!document.querySelector('#tm-panel:not([hidden]), #dbg-panel:not([hidden])'))
}
export function toggleDebug(on) {
  const open = on == null ? panel.hidden : on
  if (open) {
    if (document.getElementById('ce')) return   // the campaign editor covers the screen
    if (W.NETSTATE && W.NETSTATE.role) return   // no debug tools in an online game (they would change the game for everyone)
    const g = G()
    if (startScreen() ? document.querySelector('#pl, #pe') : !g || g.sim) return
  }
  panel.hidden = !open; syncOpen(); if (open) draw()
}

// ---- run a game action the way the old Tools menu does: block the table, wait for prompts, settle popularity bonuses, redraw ----
async function act(fn) {
  const g = G(); if (!g) return
  if (g.busy || g.target) { msg('Finish the current prompt first.'); return }
  g.debugChanged = true   // no coins for this game (collection.js)
  try { await W.RACE.busy(fn) } catch (e) { console.error(e); msg('Error: ' + e.message) }
  draw()
}
function msg(t) { const m = panel.querySelector('#dbg-msg'); if (m) m.textContent = t }
const P = () => G().players[seat]
const num = id => { const v = +panel.querySelector('#' + id).value; return Number.isFinite(v) ? v : 0 }

// the (hidden) cards of one player plus every card in play, as <option>s
function cardOptions() {
  const g = G(), D = W.RACE.def, out = []
  const label = (c, where) => `${esc(c.faceUp || W.RACE.canSee(c, W.RACE.homeSeat()) ? D(c).name : 'Face-down card')} (${esc(g.players[c.owner].name)}: ${where})`
  g.districts.forEach(d => d.cards.forEach(c => out.push([c.uid, label(c, d.name + (c.faceUp ? '' : ', face down'))])))
  const p = g.players[seat]
  ;[['hand', 'hand'], ['classified', 'Classified'], ['discard', 'discard'], ['purged', 'purge'], ['deck', 'deck']].forEach(([z, n]) => p[z].forEach(c => out.push([c.uid, label(c, n)])))
  return out.map(([u, l]) => `<option value="${u}">${l}</option>`).join('')
}
const pick = () => { const v = panel.querySelector('#dbg-card').value; return v ? W.RACE.findCard(+v) : null }

const HEAD = '<header><b>Debug menu</b><span class="sp"></span><button data-a="close">x</button></header>'
const lookSwitches = () => `<h4>Look (this browser only; also in Settings)</h4>
    ${LOOKS.map(([k, t]) => `<div class="tm-zones"><span>${t}</span><button data-a="look:${k}" aria-pressed="${look(k)}">${look(k) ? 'On' : 'Off'}</button></div>`).join('')}`

const campaignButton = () => '<h4>Campaign</h4><div class="tm-zones"><button data-a="campaign">Campaign editor</button></div>'

// main = what changes a running game, then the choices for the next game (nextGame.sec), then tail
function draw() {
  const g = G(), start = startScreen(); if (!g && !start) return
  nextGame.refresh()
  nextGame.sec.querySelector('h4').textContent = start ? 'New game' : 'Next game (used when you start a new one)'
  tail.innerHTML = start ? campaignButton() + lookSwitches() : ''
  if (start) { main.innerHTML = HEAD; return }
  const p = g.players[seat], R = W.RACE, ap = R.clsAutoPass(p)
  const keepSel = panel.querySelector('#dbg-card') ? panel.querySelector('#dbg-card').value : ''
  const deckList = g.dbgSee ? g.players.filter(o => o.idx !== (R.homeSeat() ?? 0)).map(o => `<details><summary>${esc(o.name)}: hand ${o.hand.length}, deck ${o.deck.length}</summary><div class="dbg-lines"><b>Hand:</b> ${o.hand.map(c => esc(R.def(c).name)).join(', ') || '-'}<br><b>Deck, top first:</b> ${[...o.deck].reverse().map(c => esc(R.def(c).name)).join(', ') || '-'}</div></details>`).join('') : ''
  main.innerHTML = `${HEAD}
    <div class="tm-row"><label>Player</label><select id="dbg-seat">${g.players.map(o => `<option value="${o.idx}" ${o.idx === seat ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
      <span class="dbg-stat">Pop <b>${p.pop}</b> | $<b>${p.money}</b> | VP <b>${p.vp}</b> | loose votes <b>${p.bank}</b> | Classified ${p.classified.length}/2</span></div>
    <div class="dbg-grid">
      <label>Popularity</label><input id="dbg-pop" type="number" min="-10" max="10" value="${p.pop}"><button data-a="pop">Set</button><span><button data-a="pop-10">-10</button><button data-a="pop10">10</button></span>
      <label>Money</label><input id="dbg-mon" type="number" value="${p.money}"><button data-a="mon">Set</button><span><button data-a="mon+">+5</button></span>
      <label>VP</label><input id="dbg-vp" type="number" value="${p.vp}"><button data-a="vp">Set</button><span></span>
      <label>Votes (loose)</label><input id="dbg-vote" type="number" value="1"><button data-a="vote">Add</button><span><button data-a="votep">Place on cards</button></span>
      <label>Attack</label><input id="dbg-atk" type="number" min="1" value="1"><button data-a="atk">Place +N</button><span></span>
      <label>Draw</label><input id="dbg-draw" type="number" min="1" value="1"><button data-a="draw">Draw</button><span></span>
      <label>Manipulate X</label><input id="dbg-man" type="number" min="1" value="3"><button data-a="man">Manipulate</button><span></span>
    </div>
    ${campaignButton()}
    ${lookSwitches()}
    <h4>Cards</h4>
    <select id="dbg-card" class="dbg-wide"><option value="">Pick a card (all cards in play, and this player's other zones)</option>${cardOptions()}</select>
    <div class="tm-zones"><button data-a="kill">Kill</button><button data-a="pur">Purge</button><button data-a="dis">Discard</button><button data-a="moveto">Move to...</button><button data-a="a+">+1 Attack</button><button data-a="v+">+1 vote</button><button data-a="v-">-1 vote</button><button data-a="keep">Entrenched on/off</button><button data-a="ctlL">Take control</button></div>
    <div class="tm-zones"><button data-a="killany">Kill a unit (choose on table)</button></div>
    <h4>Corporations and Classified</h4>
    <div class="tm-zones"><span>${g.districts.map((d, i) => `<button data-a="corp+${i}" title="${esc(d.name)}">Create D${i + 1}</button>`).join('')}</span><span>${g.districts.map((d, i) => `<button data-a="corp-${i}" title="${esc(d.name)}" ${d.corps.length ? '' : 'disabled'}>Destroy D${i + 1} (${d.corps.length})</button>`).join('')}</span></div>
    <div class="tm-zones"><button data-a="cls0">Classified: empty</button><button data-a="cls1">Classified: top card of deck</button><button data-a="cls2">Classified: fill to 2</button></div>
    <h4>Game</h4>
    <div class="tm-zones">
      <button data-a="next">Next phase</button><button data-a="ap">Auto-pass Classified: ${ap ? 'ON' : 'off'}</button>
      <button data-a="tools">Old Tools menu</button>
    </div>
    <label class="dbg-ck"><input type="checkbox" id="dbg-see" ${g.dbgSee ? 'checked' : ''}> Show opponents' hands, Classified, face-down cards and decks</label>
    ${deckList}
    <label class="dbg-ck">Votes for a local policy <select id="dbg-base">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${n === (g.localBase || 1) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="dbg-ck"><input type="checkbox" id="dbg-rise" ${g.localRising ? 'checked' : ''}> Each further one in a turn costs 1 more (1, 2, 3)</label>
    <div id="dbg-msg" class="tm-msg"></div>`
  panel.querySelector('#dbg-card').value = keepSel
}

// the base price of a local election, chosen in the menu
function setBase(el) {
  const g = G(); if (!g) return
  if (g.target || g.busy) { el.value = g.localBase || 1; return msg('Finish the current prompt first.') }
  const b = g.localBase = +el.value; g.debugChanged = true
  dlog(`a local election costs ${b} vote${b === 1 ? '' : 's'}${g.localRising ? ', each further one in a turn 1 more' : ''}.`)
  reprice(g)
}

// the price of a local election changed: drop planned ones the votes no longer pay for (last District first), then redraw
function reprice(g) {
  const u = g.ui
  if (u.mode === 'vote') {
    const total = (0, eval)('localTotal'), plan = [...(u.plan || [])].sort((a, b) => a - b)
    while (plan.length && total(plan.length) > u.fist - (u.amt || 0) - (u.store || 0)) plan.pop()
    u.plan = plan
  }
  W.render()
  if (u.mode === 'vote') W.voteUpd()   // now, so the vote panel sees which District can still be added
  syncVotePanel(); draw()
}

async function onClick(e) {
  const t = e.target, a = t.dataset && t.dataset.a, R = W.RACE, g = G()
  if (a === 'close') return toggleDebug(false)
  if (a === 'campaign') { toggleDebug(false); openEditor(); return }
  if (a && a.startsWith('look:')) { const k = a.slice(5); setLook(k, !look(k)); return draw() }
  if (!g) return
  if (t.id === 'dbg-see') { g.dbgSee = t.checked; if (t.checked) g.debugChanged = true; dlog(`opponents' hidden cards are ${t.checked ? 'shown' : 'hidden'}.`); W.render(); draw(); return }
  if (t.id === 'dbg-rise') {
    if (g.target || g.busy) { t.checked = !!g.localRising; return msg('Finish the current prompt first.') }
    g.localRising = t.checked; g.debugChanged = true
    const b = g.localBase || 1
    dlog(`local elections cost ${t.checked ? `${b}, then ${b + 1}, then ${b + 2} votes` : `${b} vote${b === 1 ? '' : 's'} each`}.`)
    return reprice(g)
  }
  if (!a) return
  const p = P(), c = pick()
  if (a === 'ap') { R.toggleAutoPass(seat); dlog(`auto-pass toggled for ${p.name}.`); return draw() }
  if (g.busy && a !== 'next') return msg('Finish the current prompt first.')
  if (a === 'next') {
    if (g.target || g.busy) return msg('Finish the current prompt first.')
    dlog('jump to the next phase.')
    g.debugChanged = true
    asTester(() => { if (g.resp) R.respPass(); else if (g.ui.mode === 'buy') W.doneBuying(); else if (g.ui.mode === 'lay' || g.ui.mode === 'activate') R.endStep() })
    return
  }
  const setPop = v => act(async () => { const d = Math.max(-10, Math.min(10, v)) - p.pop; W.addPop(p, d); dlog(`${p.name} popularity set to ${p.pop}.`) })
  switch (a) {
    case 'pop': return setPop(num('dbg-pop'))
    case 'pop-10': return setPop(-10)
    case 'pop10': return setPop(10)
    case 'mon': return act(async () => { p.money = Math.max(0, num('dbg-mon')); dlog(`${p.name} money set to $${p.money}.`) })
    case 'mon+': return act(async () => { p.money += 5; dlog(`${p.name} gets $5 (now $${p.money}).`) })
    case 'vp': return act(async () => { p.vp = num('dbg-vp'); dlog(`${p.name} VP set to ${p.vp}.`) })
    case 'vote': return act(async () => { p.bank = Math.max(0, p.bank + num('dbg-vote')); dlog(`${p.name} has ${p.bank} loose vote(s) for the next election.`) })
    case 'votep': return act(async () => { dlog(`${p.name} places ${num('dbg-vote')} vote(s).`); await W.placeVotes(p, Math.max(1, num('dbg-vote')), 'debug') })
    case 'atk': return act(async () => { dlog(`${p.name} places +${num('dbg-atk')} Attack.`); await W.placeAtk(p, Math.max(1, num('dbg-atk')), 'debug') })
    case 'draw': return act(async () => { const n = W.drawCards(p, Math.max(1, num('dbg-draw'))); dlog(`${p.name} draws ${n} card(s).`) })
    case 'man': return act(async () => { dlog(`${p.name} Manipulates ${num('dbg-man')}.`); await W.manipulate(p, Math.max(1, num('dbg-man'))) })
    case 'killany': return act(async () => { dlog(`${p.name} kills a unit.`); await W.kill(p) })
    case 'tools': return act(async () => { await W.playerTools() })     // the old Tools menu (acts on the player whose step it is)
    case 'cls0': return act(async () => { dlog(`${p.name}'s Classified zone is emptied.`); for (const k of [...p.classified]) await W.moveTo(k, 'discard') })
    case 'cls1': return act(async () => { if (W.clsFull(p, null)) return dlog('Classified is full.'); const k = p.deck[p.deck.length - 1]; if (!k) return; dlog(`${p.name} classifies the top card of the deck.`); await W.moveTo(k, 'classified') })
    case 'cls2': return act(async () => { dlog(`${p.name}'s Classified zone is filled to 2.`); while (p.classified.length < 2 && p.deck.length) await W.moveTo(p.deck[p.deck.length - 1], 'classified') })
  }
  if (a.startsWith('corp+')) return act(async () => { const d = +a.slice(5); dlog(`create a corporation for ${p.name} in district ${d + 1}.`); W.createCorp(p, d) })
  if (a.startsWith('corp-')) return act(async () => {
    const D = g.districts[+a.slice(5)]; if (!D.corps.length) return
    const k = D.corps.pop(); dlog(`destroy a corporation in ${D.name}.`); W.fireEvent('corpDestroyed', { d: D.idx, owner: k.owner, by: seat, src: null })
  })
  if (!c) return msg('Pick a card first.')
  // card tools: the inspector's own applyTool / moveMenu, plus kill
  const name = R.def(c).name
  if (a === 'kill') return act(async () => { dlog(`kill ${name}.`); await W.toDiscardByEffect(c, true) })
  return act(async () => { dlog(`${a} on ${name}.`); await W.applyTool(c, a) })
}

export function installDebug() {
  panel = document.createElement('div'); panel.id = 'dbg-panel'; panel.hidden = true
  main = document.createElement('div'); tail = document.createElement('div')
  panel.append(main, nextGame.sec, tail)
  document.body.append(panel)
  // it closes when the start screen goes away or shows another page (a game, a puzzle, the online screens)
  new MutationObserver(() => { if (!panel.hidden) toggleDebug(false) }).observe(document.getElementById('ui-setup'), { attributes: true, attributeFilter: ['hidden'], childList: true })
  panel.addEventListener('click', onClick)
  panel.addEventListener('change', e => { if (e.target.id === 'dbg-seat') { seat = +e.target.value; draw() } else if (e.target.id === 'dbg-base') setBase(e.target) })
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { toggleDebug(false); return } e.stopPropagation() })
  window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) { e.preventDefault(); e.stopImmediatePropagation(); toggleDebug() }
  }, true)
  // "show hidden cards": the viewing seat sees everything while G.dbgSee is on (bots are never affected)
  const R = W.RACE, orig = W.canSee
  const wrap = (c, pi) => orig(c, pi) || !!(G() && G().dbgSee && pi != null && pi === R.homeSeat())
  W.canSee = wrap; R.canSee = wrap
  R.debug = { open: () => toggleDebug(true), close: () => toggleDebug(false) }
}
