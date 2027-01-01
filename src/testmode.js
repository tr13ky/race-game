// Testing mode + card pool + card editor entry for the next game (in the Debug menu), and the in-game test panel (F2 / backtick).
// Nothing here runs in a normal game: the bar, the panel and the hotkeys only exist when G.testMode is set (see nextGame.after).
// Shared-file hooks are tiny: setup.js uses nextGame; main.js calls installTestMode(). Game logic is reused from core.js / engine.js
// (mk, moveTo, removeCard, onPlayed, addPop, discardCard, zoneMoved, log, openEditor ...), all reachable as globals.
import './testmode.css'
import recent from '../../data/recent-cards.json'
import { installDebug, toggleDebug, syncOpen } from './debug.js'
import { asTester } from './seatguard.js'

const gl = n => (0, eval)(n)               // global lexical lookups (const CARDS, let G ...) from a module
const W = window
const HAND_KEY = 'race.testHand'            // chosen hand (card names), saved in this browser
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const recentNames = () => [...new Set((recent.groups || []).flatMap(g => g.cards || []))]
const cardsById = () => gl('CARDS')
const idOfName = n => Object.keys(cardsById()).find(k => cardsById()[k].name === n)
const isAuto = id => cardsById()[id] && cardsById()[id].status === 'auto'
const savedHand = () => { try { return JSON.parse(localStorage.getItem(HAND_KEY) || '[]').map(n => gl('newName')(n)).filter(n => idOfName(n) && !cardsById()[idOfName(n)].retired) } catch (e) { return [] } }
const saveHand = a => { try { localStorage.setItem(HAND_KEY, JSON.stringify(a)) } catch (e) {} }

// ids for the opening hand: names -> ids, only cards that run automatically unless nonAuto is on
export function idsFor(names, nonAuto) { return names.map(idOfName).filter(id => id && !cardsById()[id].retired && (nonAuto || isAuto(id))) }

// ---------- the choices for the next game ----------
// Shown in the Debug menu (debug.js), built once so they are kept while the page is open. setup.js reads them on Start game.
export let nextGame
function buildNextGame() {
  const sec = document.createElement('div'); sec.className = 'tm-setup'
  sec.innerHTML = `
    <h4>New game</h4>
    <div class="row"><label for="ui-pool">Cards</label><select id="ui-pool"><option value="auto" selected>Automatic cards only</option><option value="all">Include non-automatic cards</option></select></div>
    <label class="dbg-ck">Votes for a local policy <select id="ui-base">${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}</option>`).join('')}</select></label>
    <label class="dbg-ck"><input type="checkbox" id="ui-rise"> Each further one in a turn costs 1 more (1, 2, 3)</label>
    <div class="row"><label class="tm-ck"><input type="checkbox" id="ui-tm"> Testing mode</label><span class="tm-hint">for trying out cards; off for normal games</span></div>
    <div id="ui-tmopts" class="tm-opts" hidden>
      <div class="row"><label for="ui-tmhand">Opening hand</label><select id="ui-tmhand"></select></div>
      <div class="row"><label class="tm-ck"><input type="checkbox" id="ui-tmna"> Include non-automatic cards</label></div>
      <div class="tm-hint" id="ui-tminfo"></div>
      <div class="tm-hint">In the game: Test panel button or F2 / backtick (add any card to any zone), Debug button or Ctrl+Shift+D.</div>
    </div>
    <div class="row"><button type="button" class="tm-btn" id="ui-editor">Card editor</button><span class="tm-hint">edits save in this browser and apply to the next game and to a running one</span></div>`
  const q = s => sec.querySelector(s)
  let hand = 'recent'
  const refresh = () => {
    const na = q('#ui-tmna').checked, rc = idsFor(recentNames(), na).length, sv = idsFor(savedHand(), na).length
    q('#ui-tmhand').innerHTML = `<option value="recent">Recently changed cards (${rc})</option><option value="saved">My chosen hand (${sv})</option><option value="normal">Normal 5-card hand</option>`
    q('#ui-tmhand').value = hand
    q('#ui-tminfo').textContent = `${recentNames().length} recently changed cards listed in data/recent-cards.json` + (na ? '' : '; only those that run automatically are dealt.')
  }
  const note = () => {   // the start screen says so when the next game is not a normal one
    const n = document.getElementById('ui-note'); if (!n) return
    const t = [q('#ui-tm').checked && 'Testing mode is on', q('#ui-pool').value === 'all' && 'Non-automatic cards are included', q('#ui-base').value !== '1' && `Local policies cost ${q('#ui-base').value} votes`, q('#ui-rise').checked && 'Each further local policy in a turn costs 1 more'].filter(Boolean)
    n.textContent = t.join('. '); n.hidden = !t.length
  }
  q('#ui-tmhand').onchange = () => { hand = q('#ui-tmhand').value }
  q('#ui-tmna').onchange = refresh
  q('#ui-tm').onchange = e => { q('#ui-tmopts').hidden = !e.target.checked }
  q('#ui-editor').onclick = () => { if (W.openEditor) W.openEditor() }
  sec.addEventListener('change', note)
  return {
    sec, refresh, note,
    pool: () => q('#ui-pool').value,
    after(G) {                                          // called right after RACE.newGame, before the first Lay step
      if (!G) return
      if (q('#ui-rise').checked) { G.localRising = true; G.debugChanged = true }   // a debug choice: no coins for this game
      if (q('#ui-base').value !== '1') { G.localBase = +q('#ui-base').value; G.debugChanged = true }
      if (!q('#ui-tm').checked) return
      const nonAuto = q('#ui-tmna').checked, mode = q('#ui-tmhand').value
      G.testMode = { nonAuto }
      if (mode !== 'normal') dealHand(G, idsFor(mode === 'saved' ? savedHand() : recentNames(), nonAuto))
      showBar(true); W.render && W.render()
    },
  }
}

// Replace a player's hand (the normal draw goes back on the deck). No draw triggers fire: it is a test setup.
export function dealHand(G, ids, seat = 0) {
  const p = G.players[seat], mk = W.mk
  while (p.hand.length) { const c = p.hand.pop(); delete c.__from; p.deck.push(c) }
  ids.forEach(id => { const c = mk(id, seat); p.hand.push(c) })
  W.log && W.log(`Testing mode: ${p.name}'s hand is set to ${ids.length} chosen card(s).`)
}

// ---------- in-game: add a card to a zone ----------
const ZONES = [['hand', 'Hand'], ['top', 'Deck top'], ['discard', 'Discard'], ['purge', 'Purge'], ['classified', 'Classified']]
export async function addCard(id, seat, zone) {
  const R = W.RACE, G = R.G, p = G.players[seat], d = cardsById()[id]
  if (G.busy || G.target) return say('Finish the current prompt first.')
  const c = W.mk(id, seat)
  if (zone === 'classified' && W.clsFull(p, c)) return say(`${p.name}'s Classified zone is full (2).`)
  W.log(`Test: ${d.name} is added to ${p.name}'s ${zone === 'top' ? 'deck top' : /^d\d$/.test(zone) ? G.districts[+zone.slice(1)].name : zone}.`)
  p.deck.push(c)
  G.busy = true
  try {
    if (/^d\d$/.test(zone)) {                       // face up in a District, enters like a played card (popularity, enter effects)
      const di = +zone.slice(1)
      W.removeCard(c); W.resetCard(c); c.faceUp = true; c.played = G.round; G.districts[di].cards.push(c)
      W.addPop(p, d.pop || 0); W.onPlayed(c, di)
    } else await W.moveTo(c, zone)
    await W.flushPending()
  } finally { G.busy = false; W.render() }
}
function say(t) { const m = document.getElementById('tm-msg'); if (m) { m.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => { m.textContent = '' }, 4000) } }

// ---------- bar + panel ----------
let bar, panel, sel = null, chosen = []
function showBar(on) { if (bar) bar.hidden = !on; document.body.classList.toggle('tm-on', !!on) }
function inTest() { const G = W.RACE && W.RACE.G; return !!(G && G.testMode) }

function build() {
  bar = document.createElement('div'); bar.id = 'tm-bar'; bar.hidden = true
  bar.innerHTML = `<b>TEST</b><button data-a="panel" title="F2 or backtick">Test panel</button><button data-a="debug" title="Ctrl+Shift+D">Debug</button><button data-a="editor">Card editor</button>`
  bar.onclick = e => { const a = e.target.dataset && e.target.dataset.a; if (a === 'panel') togglePanel(); else if (a === 'debug') toggleDebug(); else if (a === 'editor' && W.openEditor) W.openEditor() }
  document.body.append(bar)
  panel = document.createElement('div'); panel.id = 'tm-panel'; panel.hidden = true
  document.body.append(panel)
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { togglePanel(false); return } e.stopPropagation() })
  panel.addEventListener('click', onPanelClick)
  panel.addEventListener('input', e => { if (e.target.id === 'tm-q') listRefresh() })
}
function owners() { const G = W.RACE.G; return G.players.map(p => `<option value="${p.idx}">${esc(p.idx === 0 ? 'You' : p.name)}</option>`).join('') }
function togglePanel(on) {
  if (!inTest()) return
  const open = on == null ? panel.hidden : on
  panel.hidden = !open; syncOpen()
  if (open) { drawPanel(); panel.querySelector('#tm-q').focus() }
}
function drawPanel() {
  const G = W.RACE.G, keep = panel.querySelector('#tm-q'), qv = keep ? keep.value : '', ov = panel.querySelector('#tm-owner')?.value || '0'
  panel.innerHTML = `<header><b>Test panel</b><span class="sp"></span><button data-a="close">x</button></header>
    <div class="tm-row"><label>Owner</label><select id="tm-owner">${owners()}</select><label class="tm-na"><input type="checkbox" id="tm-na" ${G.testMode.nonAuto ? 'checked' : ''}> non-automatic</label></div>
    <input id="tm-q" type="search" placeholder="Search a card by name or text" value="${esc(qv)}" autocomplete="off">
    <div id="tm-list"></div>
    <div id="tm-sel" class="tm-sel">Pick a card above, then a place.</div>
    <div class="tm-zones" id="tm-zones">${ZONES.map(([k, l]) => `<button data-z="${k}">${l}</button>`).join('')}${G.districts.map((d, i) => `<button data-z="d${i}" title="${esc(d.name)}">District ${i + 1}</button>`).join('')}</div>
    <h4>Hand tools</h4>
    <div class="tm-zones">
      <button data-a="hand-recent">Hand = recently changed</button><button data-a="hand-empty">Empty hand</button>
      <button data-a="draw1">Draw 1</button><button data-a="draw5">Draw 5</button>
      <button data-a="next">Next phase</button>
    </div>
    <h4>Chosen hand <small id="tm-ccount"></small></h4>
    <div id="tm-chosen" class="tm-chips"></div>
    <div class="tm-zones"><button data-a="ch-add">+ selected card</button><button data-a="ch-set">Use as my hand now</button><button data-a="ch-save">Save for new games</button><button data-a="ch-clear">Clear</button></div>
    <div id="tm-msg" class="tm-msg"></div>`
  panel.querySelector('#tm-owner').value = ov
  listRefresh(); chosenRefresh(); selRefresh()
}
function pool() {
  const na = panel.querySelector('#tm-na')?.checked, q = (panel.querySelector('#tm-q')?.value || '').trim().toLowerCase(), C = cardsById()
  return Object.keys(C).filter(k => C[k].name !== 'Card Back' && !C[k].campaign && !C[k].retired && (na || isAuto(k)) && (!q || C[k].name.toLowerCase().includes(q) || String(C[k].auto || '').toLowerCase().includes(q)))
    .sort((a, b) => C[a].name.localeCompare(C[b].name)).slice(0, 60)
}
function listRefresh() {
  const C = cardsById(), L = panel.querySelector('#tm-list'), rec = new Set(recentNames())
  L.innerHTML = pool().map(k => `<div class="tm-item ${k === sel ? 'on' : ''}" data-id="${k}"><img src="${esc(C[k].img)}" alt=""><span>${esc(C[k].name)}${rec.has(C[k].name) ? ' <i title="recently changed">*</i>' : ''}</span><small>$${C[k].cost ?? '-'}</small></div>`).join('') || '<div class="tm-empty">No card matches.</div>'
}
function selRefresh() { const s = panel.querySelector('#tm-sel'); s.innerHTML = sel ? `Selected: <b>${esc(cardsById()[sel].name)}</b>` : 'Pick a card above, then a place.'; panel.querySelectorAll('#tm-zones button').forEach(b => { b.disabled = !sel }) }
function chosenRefresh() {
  panel.querySelector('#tm-chosen').innerHTML = chosen.map((n, i) => `<span class="chip" data-i="${i}" title="click to remove">${esc(n)} x</span>`).join('') || '<span class="tm-empty">empty</span>'
  panel.querySelector('#tm-ccount').textContent = `(${chosen.length} cards, saved: ${savedHand().length})`
}
async function onPanelClick(e) {
  const t = e.target, R = W.RACE, G = R.G, seat = +(panel.querySelector('#tm-owner')?.value || 0)
  const item = t.closest('.tm-item')
  if (item) { sel = item.dataset.id; listRefresh(); selRefresh(); return }
  if (t.classList.contains('chip')) { chosen.splice(+t.dataset.i, 1); chosenRefresh(); return }
  if (t.id === 'tm-na') { G.testMode.nonAuto = t.checked; listRefresh(); return }
  if (t.dataset.z && sel) { await addCard(sel, seat, t.dataset.z); drawPanel(); return }
  const a = t.dataset.a; if (!a) return
  if (a === 'close') return togglePanel(false)
  if (G.busy || G.target) return say('Finish the current prompt first.')
  const me = G.players[0]
  if (a === 'hand-recent') dealHand(G, idsFor(recentNames(), G.testMode.nonAuto))
  else if (a === 'hand-empty') dealHand(G, [])
  else if (a === 'draw1') { W.drawCards(me, 1); W.log('Test: draw 1.') }
  else if (a === 'draw5') { W.drawCards(me, 5); W.log('Test: draw 5.') }
  else if (a === 'next') { W.log('Test: next phase.'); asTester(() => { if (G.resp) R.respPass && R.respPass(); else if (G.ui.mode === 'buy') W.doneBuying(); else if (G.ui.mode === 'lay' || G.ui.mode === 'activate') R.endStep() }) }
  else if (a === 'ch-add') { if (sel) chosen.push(cardsById()[sel].name) }
  else if (a === 'ch-clear') chosen = []
  else if (a === 'ch-save') { saveHand(chosen); say(`Saved ${chosen.length} cards for new games.`) }
  else if (a === 'ch-set') dealHand(G, idsFor(chosen, true))
  chosenRefresh(); W.render()
}

export function installTestMode() {
  build(); nextGame = buildNextGame(); installDebug()
  // keep the table's 1-4 / C hotkeys quiet while the card editor is open on top of it
  window.addEventListener('keydown', e => { const ed = document.getElementById('editor'); if (ed && !ed.hidden && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName)) e.stopImmediatePropagation() }, true)
  window.addEventListener('keydown', e => {
    if (e.repeat) return
    const tg = e.target
    if (e.key === 'F2' || (e.key === '`' && !e.ctrlKey && !e.metaKey && !e.altKey && !(tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)))) {
      if (inTest()) { e.preventDefault(); togglePanel() }
    }
  }, true)
  window.__tm = { addCard, dealHand, idsFor, recentNames, togglePanel }
}
