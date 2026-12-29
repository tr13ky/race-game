// The campaign in the game: the save, starting an election, its end box and test runs. The election rules are in
// ../../../campaign.js (main repo), the story's rules in story.js, its data in data.js, the screens in campaign-view.js
// and scene.js, the captions and voice in coach.js.
// Real save: localStorage race.campaign = { v:2, seed, data: the campaign as it was when begun, state: story.js state }.
// A test run from the editor uses a second slot in sessionStorage, so it never touches the real save.
// Jim's computer (campaigns with data.desktop): the Computer button on the campaign screen opens desktop.js.
import * as D from './data.js'
import * as S from './story.js'
import { openCampaign } from './campaign-view.js'
import { coach } from './coach.js'
import { testStrip } from './strip.js'
import { resumeBox } from './puzzle-box.js'
import { showDesktop } from './desktop.js'
import { tableArt } from './art.js'
import { startBoxPuzzle } from '../puzzle.js'
import { cleanPosition } from '../puzzle-data.js'

export const KEY = 'race.campaign'
const OLD = 'race.campaign.v1'   // the save as it was before it was moved to the branching kind
const TEST = 'race.campaign.test'
const GO = 'race.campaign.go'   // what the next page should do (every new election starts on a fresh page)
export const ROBOT = 'icons/candidate-robot.svg'

export const cardTable = () => (0, eval)('CARDS')
export const president = id => D.PRESIDENTS.find(p => p.id === id) || { id, name: id, years: '', portrait: null, note: '' }
// who a fight box (or a history entry of one) is against: its own name and picture, else the president's
export function opponent(x) {
  const p = president(x.president)
  return { name: x.name || p.name, portrait: x.portrait || p.portrait, years: x.name ? '' : p.years }
}

const store = slot => (slot === 'test' ? window.sessionStorage : window.localStorage)
const memory = {}   // when storage is blocked: lasts until the page is left
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const slotKey = slot => (slot === 'test' ? TEST : KEY)

// A save that cannot be played from is no save: the player gets a fresh start, never a crash.
function validV1(s) {
  const CARDS = cardTable(), ids = a => Array.isArray(a) && a.every(id => Object.hasOwn(CARDS, id))
  const owned = ownedCards
  if (!isObj(s.data) || !Array.isArray(s.data.rounds) || !s.data.rounds.length) return false
  if (!Number.isInteger(s.current) || s.current < 0 || s.current > s.data.rounds.length) return false
  if (!Array.isArray(s.snapshots) || !isObj(s.picked)) return false
  if (!s.data.rounds.every(r => isObj(r) && typeof r.president === 'string' && r.vp >= 1 && ids(r.deck) && r.deck.length && ids(r.pick) &&
    Array.isArray(r.shop) && r.shop.every(c => isObj(c) && Object.hasOwn(CARDS, c.id) && Number.isFinite(c.price)) &&
    Array.isArray(r.policies) && isObj(r.features) && isObj(r.lines))) return false
  for (let i = 0; i <= s.current; i++) {
    const t = s.snapshots[i]
    if (!isObj(t) || !owned(t.deck) || !owned(t.purged) || !Number.isFinite(t.money)) return false
  }
  return true
}
const ownedCards = a => Array.isArray(a) && a.every(e => isObj(e) && Object.hasOwn(cardTable(), e.id) && Number.isInteger(e.tag))
function validV2(s) {
  const CARDS = cardTable(), t = s.state, ids = a => Array.isArray(a) && a.every(id => Object.hasOwn(CARDS, id))
  if (D.shapeError2(s.data) || !isObj(t) || !ownedCards(t.deck) || !ownedCards(t.purged) || !Number.isFinite(t.money)) return false
  if (t.decks !== undefined && !(isObj(t.decks) && Object.values(t.decks).every(p => isObj(p) && ownedCards(p.deck) && ownedCards(p.purged)))) return false
  if (!Array.isArray(t.history) || !isObj(t.points) || !isObj(t.counters) || !isObj(t.visits)) return false
  const r = t.round
  return !r || (isObj(r) && r.vp >= 1 && ids(r.deck) && r.deck.length > 0 && ids(r.pick) && Array.isArray(r.shop) && r.shop.every(c => Object.hasOwn(CARDS, c.id)) && isObj(r.features) && isObj(r.lines))
}
function revive(s) {
  if (!isObj(s)) return null
  try {
    if (s.v === 1) {
      if (!validV1(s)) return null
      s = S.fromSaveV1(s)
      if (!s) return null
    } else if (s.v !== 2 || !validV2(s)) return null
    const data = D.migrate(s.data)   // also brings shipped lines up to date
    if (!data) return null
    s.data = data
    // a save from before fights had a turn limit: the fight being played gets its box's
    if (s.state.round && s.state.round.turns === undefined) s.state.round.turns = data.nodes[s.state.node]?.turns
    if (s.state.round) D.upgradeLines({ rounds: [s.state.round] })
    S.attach(s.state, data, cardTable())
    return s
  } catch (e) { console.warn('campaign: unreadable save', e); return null }
}
export function load(slot = 'real') {
  let s = null
  try {
    const raw = store(slot).getItem(slotKey(slot))
    s = raw == null ? (memory[slot] ? JSON.parse(memory[slot]) : null) : JSON.parse(raw)
  } catch (e) { try { s = JSON.parse(memory[slot]) } catch (err) { s = null } }
  return revive(s)
}
// pictures kept inside the data can fill the browser's storage: the save is then written without them
const noPictures = (k, v) => (typeof v === 'string' && v.startsWith('data:') ? '' : v)
export function write(slot, save) {
  const text = JSON.stringify(save)
  memory[slot] = text
  try {
    const box = store(slot)
    if (slot === 'real') try { const was = box.getItem(KEY); if (was && JSON.parse(was)?.v === 1) box.setItem(OLD, was) } catch (e) { /* not worth failing for */ }
    try { box.setItem(slotKey(slot), text) } catch (e) { box.setItem(slotKey(slot), JSON.stringify(save, noPictures)) }
  } catch (e) { console.warn('campaign: could not save', e) }
}
export function clearTest() { delete memory.test; try { sessionStorage.removeItem(TEST) } catch (e) { /* blocked */ } }

const newSeed = () => Math.floor(Math.random() * 1e9)
export function newCampaign() {
  const data = D.loadCampaign({ CARDS: cardTable() }), seed = newSeed()
  const save = { v: 2, seed, data, state: S.begin(data, seed, { CARDS: cardTable() }) }
  write('real', save)
  return save
}
// Run the story up to the next thing the player sees, and save it. { save, view } or null.
export function advance(slot) {
  const save = load(slot)
  if (!save) return null
  const step = S.enter(save.state)
  save.state = step.state
  if (save.computer) { delete save.computer; wantDesk = '' }   // a test run asked to start at the computer
  write(slot, save)
  if (save.data.desktop) { shown = slot; setTimeout(syncComputer) }
  else shown = null
  return { save, view: step.view }
}
// change the story state with one of story.js's moves, and save it
export function move(slot, run) {
  const save = load(slot)
  if (!save) return null
  const talking = !!save.state.chat
  save.state = run(save.state)
  write(slot, save)
  // a conversation that leads nowhere puts the player back at the computer
  if (talking && !save.state.chat && save.state.entered) wantDesk = 'chat'
  return save
}

// ---------- Jim's computer ----------
let shown = null       // the slot the campaign screen is showing, when its campaign has a computer
let wantDesk = null    // open the computer as soon as it can be, at this app ('' = any)
let desk = null, watched = null
const deskOpen = () => !!desk?.el.isConnected
// the button on the campaign screen, kept up to date
function syncComputer() {
  const root = document.getElementById('cg')
  if (!root || !shown) return
  watch(root)
  const state = load(shown)?.state
  // not before the story has been entered (the opening), nor while cards are waiting to be purged
  if (!state || !(state.entered || state.chat) || state.pending) return root.querySelector(':scope>.cg-computer')?.remove()
  const apps = S.desktop(state).apps
  let b = root.querySelector(':scope>.cg-computer')
  if (!apps.length) { wantDesk = null; return b?.remove() }
  if (!b) {
    b = h('button', 'cg-computer', root, 'Computer'); b.type = 'button'
    b.onclick = () => openComputer()
  }
  const fresh = apps.some(a => a.fresh)
  b.classList.toggle('fresh', fresh)
  b.setAttribute('aria-label', fresh ? 'Computer, something new' : 'Computer')
  if (wantDesk !== null) { const app = wantDesk; wantDesk = null; openComputer(app) }
}
function openComputer(app) {
  const root = document.getElementById('cg'), slot = shown
  if (!root || !slot || deskOpen()) return
  if (!S.desktop(load(slot).state).apps.length) return
  let changed = false   // does the screen underneath have to be drawn again?
  desk = showDesktop(root, {
    app, opponent,
    get: () => { const s = load(slot); return { state: s.state, data: s.data, ...S.desktop(s.state) } },
    see: id => move(slot, s => S.seeApp(s, id)),
    read: id => {
      let out
      move(slot, s => (out = S.readPage(s, id)).state)
      if (out.changed && out.page.effects.length) changed = true
      return { page: out.page, notes: out.changed && out.page.effects.length ? out.state.notes : [] }
    },
    chat: id => { move(slot, s => S.openChat(s, id).state); changed = true; desk.close() },
    onClose: () => { desk = null; if (changed) openCampaign({ slot }); else syncComputer() },
  })
}
// a thing in a room that opens the internet or the chat opens the computer there, not the room screen's empty one
function watch(root) {
  if (watched === root) return
  watched = root
  new MutationObserver(changes => {
    for (const node of changes.flatMap(c => [...c.addedNodes])) {
      const screen = node.querySelector?.('.cg-screen.s-internet, .cg-screen.s-chat')
      if (!screen || !shown) continue
      node.remove()
      openComputer(screen.classList.contains('s-chat') ? 'chat' : 'internet')
    }
  }).observe(root, { childList: true })
}
export const replayFrom = (slot, index) => move(slot, s => S.rewind(s, index))
export const setPick = (slot, id) => move(slot, s => ({ ...S.attach({ ...s }, s.data, s.CARDS), pick: id }))

export function reloadInto(go) {
  try { sessionStorage.setItem(GO, JSON.stringify(go)) } catch (e) { /* blocked: lands on the start menu */ }
  location.reload()
}

// ---------- the election ----------
let RACE = null, onStart = null, playing = false, curSlot = 'real', startedAt = 0

export function play(slot = 'real') {
  // a finished game's bots must not leak into the next one, so a used page is reloaded first
  if (RACE.G) return reloadInto({ screen: 'play', slot })
  const step = advance(slot)
  if (step?.view.type === 'puzzle') return playPuzzle(slot, step.save, step.view)
  if (step?.view.type !== 'fight') return openCampaign({ slot })
  const { save, view } = step, round = view.round, state = save.state, key = state.node
  const pick = round.pick.includes(state.pick) ? state.pick : (round.pick[0] ?? null)
  const pres = opponent(round)
  playing = true; curSlot = slot
  // no bot chatter and no "got it" tips over the captions; the page reloads on leaving, so these need no undo
  window.speak = () => {}
  window.botTalk = () => {}
  window.sayLine = () => {}
  window.hint = () => {}
  document.body.classList.add('cg-on')
  const setup = document.getElementById('ui-setup')
  setup.hidden = true; setup.inert = false
  const brain = round.brain || 'medium'
  startedAt = Date.now()
  tableArt(cardTable(), round.features)
  window.campaignStart(round, { deck: state.deck, purged: state.purged, money: state.money }, {
    pick, names: ['You', pres.name.toUpperCase()], bot: RACE.makeAI(brain),
    avatars: [RACE.defaultAvatarFor?.('', 0) || 'obama', RACE.defaultAvatarFor?.(brain, 1) || 'obama'],
    onEnd: result => finish(slot, key, result),
  })
  const G = RACE.G
  G.learned = true   // never train the bots from these preset decks
  G.players[0].portrait = ROBOT   // you are the AI in training
  if (pres.portrait) G.players[1].portrait = pres.portrait
  coach.begin(RACE, round)
  if (slot === 'test') testStrip(state, { game: true })
  onStart?.()
  window.render()
}

const minutesSoFar = () => (startedAt ? (Date.now() - startedAt) / 60000 : 0)

// ---------- a puzzle box ----------
// The puzzle is its own little game: nothing of the campaign's deck or money goes in or comes out. Only the box's
// effects apply, when it is solved or failed. A reload starts the same puzzle again with the tries as they were.
function playPuzzle(slot, save, view) {
  const p = D.puzzleOf(view.node), key = view.id
  if (!p) return openCampaign({ slot })
  let position = p.position
  if (p.custom) {
    try { position = cleanPosition(D.clone(p.position), cardTable(), (0, eval)('POLICIES')) } catch (e) { console.warn('campaign: broken puzzle', e); return openCampaign({ slot }) }
  }
  playing = true; curSlot = slot
  coach.hush()
  const setup = document.getElementById('ui-setup')
  setup.inert = false
  startedAt = Date.now()
  // one try is over: keep it at once, so closing the page keeps what happened
  const result = what => {
    const now = load(slot)
    if (!now || now.state.node !== key) return null
    now.state = S.puzzleDone(now.state, { ...what, minutes: minutesSoFar() })
    startedAt = Date.now()
    const step = S.enter(now.state)
    now.state = step.state
    write(slot, now)
    if (slot === 'test') testStrip(now.state, { game: true })
    return { view: step.view, state: now.state, solved: !!what.solved, gaveUp: !!what.gaveUp }
  }
  const toLadder = () => reloadInto({ screen: 'ladder', slot })
  startBoxPuzzle(RACE, onStart, 'campaign', { title: view.node.title || p.name, hint: p.hint, position, custom: p.custom }, {
    sub: view.left ? `${view.left} ${view.left === 1 ? 'try' : 'tries'} left` : 'No limit on tries',
    canSkip: !!view.node.canSkip,
    again: () => reloadInto({ screen: 'play', slot }),
    // starting over or leaving after a move counts as a failed try
    startOver: moved => {
      const out = moved ? result({ solved: false }) : null
      if (!out || stillOn(out, key)) return reloadInto({ screen: 'play', slot })
      puzzleBox(slot, key, out)
    },
    leave: moved => { if (moved) result({ solved: false }); toLadder() },
    giveUp: () => { const out = result({ gaveUp: true }); if (out) puzzleBox(slot, key, out) },
    finish: won => { const out = result({ solved: won }); if (out) setTimeout(() => puzzleBox(slot, key, out), 700) },
  })
  if (slot === 'test') testStrip(load(slot).state, { game: true })
}
// is the player to try this same puzzle again?
const stillOn = (out, key) => !out.solved && out.view.type === 'puzzle' && out.view.id === key && out.state.notice?.type !== 'checkpoint'
function puzzleBox(slot, key, out) {
  if (document.getElementById('cg-end')) return
  const { view, state, solved, gaveUp } = out
  const again = stillOn(out, key)
  document.getElementById('modal')?.setAttribute('hidden', '')
  RACE.toggleDrawer('shopDrawer', false); RACE.toggleDrawer('logDrawer', false)
  const root = h('rt-x', 'cg-end cg-puzzle ' + (solved ? 'won' : 'lost'), document.body); root.id = 'cg-end'
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', solved ? 'Solved' : 'Not solved')
  const box = h('div', 'cg-endbox', root)
  h('h2', '', box, solved ? 'Solved!' : gaveUp ? 'You gave up' : 'Not this time')
  if (state.notice) h('p', 'cg-small cg-lives', box, livesLine(state.notice))
  if (state.notes.length) h('p', 'cg-changed', box, state.notes.join(', '))
  if (again && view.left) h('p', 'cg-small', box, `${view.left} ${view.left === 1 ? 'try' : 'tries'} left.`)
  if (view.type === 'fight') h('p', 'cg-small', box, `Next: ${opponent(view.round).name}`)
  const btns = h('div', 'cg-endbtns', box)
  const button = (cls, label, run) => { const b = h('button', cls, btns, label); b.type = 'button'; b.onclick = run; return b }
  // a fight that brings out another deck stops at the campaign screen first, which says so
  const straight = view.type === 'fight' && !view.round.pick.length && !state.switched && state.notice?.type !== 'checkpoint'
  const main = button('cg-go', again ? 'Try again' : 'Continue', () => reloadInto({ screen: again || straight ? 'play' : 'ladder', slot }))
  button('cg-plain', 'Campaign menu', () => reloadInto({ screen: 'ladder', slot }))
  main.focus({ preventScroll: true })
}
function finish(slot, key, result) {
  const save = load(slot)
  if (!save || save.state.node !== key || !save.state.round) return
  const round = save.state.round, vp = RACE.G.players.map(p => p.vp)
  save.state = S.fightDone(save.state, { ...result, turns: RACE.G.round, minutes: minutesSoFar() })
  // on to the next thing at once, so closing the page now keeps what happened
  const step = S.enter(save.state)
  save.state = step.state
  write(slot, save)
  coach.stop()
  if (slot === 'test') testStrip(save.state, { game: true })
  setTimeout(() => endBox(slot, { round, vp, won: result.won, timeUp: result.timeUp, again: step.view.type === 'fight' && step.view.id === key, view: step.view, state: save.state }), 700)   // a moment to see the table first
}

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
export const livesLine = n => (n.type === 'life' ? `You lost a life. ${n.lives} left.`
  : n.start ? `No lives left. Back to the start, with ${n.lives} lives.` : `No lives left. Back to the checkpoint, with ${n.lives} lives.`)
function endBox(slot, { round, vp, won, timeUp, again, view, state }) {
  if (document.getElementById('cg-end')) return
  const back = state.notice?.type === 'checkpoint'
  again = again && !back
  const pres = opponent(round)
  const last = won && (view.type === 'end' && state.data.nodes[view.id].good && !D.toBeContinued(state.data.nodes[view.id]) && state.history.every(x => x.won !== false))
  // an opponent that is a group ("The other bots") wins in the plural
  const plural = /^The .*s$/.test(pres.name), them = pres.name.replace(/^The /, 'the ')
  const modal = document.getElementById('modal'); if (modal) modal.hidden = true
  RACE.toggleDrawer('shopDrawer', false); RACE.toggleDrawer('logDrawer', false)
  const root = h('rt-x', 'cg-end ' + (won ? 'won' : 'lost'), document.body); root.id = 'cg-end'
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', won ? 'You won' : timeUp ? 'Out of turns' : 'You lost')
  const box = h('div', 'cg-endbox', root)
  if (pres.portrait) { const im = h('img', 'cg-endface', box); im.src = pres.portrait; im.alt = '' }
  h('h2', '', box, won ? (last ? 'You won the campaign' : `You beat ${them}`) : timeUp ? 'Out of turns' : `${pres.name} ${plural ? 'win' : 'wins'}`)
  h('p', 'cg-score', box, `${vp[0]} VP to ${vp[1]} VP`)
  const line = round.lines[won ? 'win' : 'lose']
  if (line) coach.quote(h('div', 'cg-quote', box), line)
  if (state.notice) h('p', 'cg-small cg-lives', box, livesLine(state.notice))
  if (state.notes.length) h('p', 'cg-changed', box, state.notes.join(', '))
  if (!won && again) h('p', 'cg-small', box, 'Your deck and money are back to how you arrived.')
  else if (view.type === 'fight' && !again && !back) h('p', 'cg-small', box, `Next: ${opponent(view.round).name}`)
  const btns = h('div', 'cg-endbtns', box)
  const button = (cls, label, run) => { const b = h('button', cls, btns, label); b.type = 'button'; b.onclick = run; return b }
  const fight = view.type === 'fight'
  const main = button('cg-go', !won && again ? 'Try again' : won && fight ? 'Next election' : 'Continue',
    // a retry keeps the card already picked; a new election with a pick stops at the campaign screen for it
    () => reloadInto(fight && !back && (again || (!view.round.pick.length && !state.switched)) ? { screen: 'play', slot } : { screen: 'ladder', slot }))
  button('cg-plain', 'Campaign menu', () => reloadInto({ screen: 'ladder', slot }))
  main.focus({ preventScroll: true })
}

// "Leave campaign" on the table: this election is thrown away, so ask first.
export function leaveCampaign() {
  if (document.getElementById('cg-end')) return
  const slot = curSlot
  if (RACE.G?.over) return reloadInto({ screen: 'ladder', slot })
  const root = h('rt-x', 'cg-end', document.body); root.id = 'cg-end'
  root.setAttribute('role', 'alertdialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Leave this election?')
  const box = h('div', 'cg-endbox', root)
  h('h2', '', box, 'Leave this election?')
  h('p', 'cg-small', box, 'You start this round again next time. Your campaign is saved.')
  const btns = h('div', 'cg-endbtns', box)
  const stay = h('button', 'cg-go', btns, 'Keep playing'); stay.type = 'button'; stay.onclick = () => root.remove()
  const go = h('button', 'cg-plain', btns, 'Leave'); go.type = 'button'
  go.onclick = () => {
    // the time spent still counts toward the story
    move(slot, s => { const n = S.attach({ ...s }, s.data, s.CARDS); n.turns += RACE.G.round; n.minutes += minutesSoFar(); return n })
    reloadInto({ screen: 'ladder', slot })
  }
  stay.focus({ preventScroll: true })
}

// under an end box no game hotkey works
window.addEventListener('keydown', e => {
  // at the computer the keys are its own: the campaign screen under it does not hear them
  if (deskOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); desk.close() }
    if (!e.ctrlKey && !e.metaKey) e.stopImmediatePropagation()
    return
  }
  if (!playing || !document.getElementById('cg-end') || e.ctrlKey || e.metaKey || ['Tab', 'Enter', ' '].includes(e.key)) return
  e.stopImmediatePropagation()
}, true)

// ---------- test runs from the editor ----------
function startTest(data, { node, state, computer } = {}) {
  const d = D.migrate(data)
  if (!d) return false
  clearTest()
  wantDesk = null
  const seed = newSeed()
  write('test', { v: 2, seed, data: d, test: true, from: node || d.start.node, ...(computer && d.desktop ? { computer: true } : {}), state: S.begin(d, seed, { node, CARDS: cardTable(), state: state || {} }) })
  if (RACE.G) reloadInto({ screen: 'ladder', slot: 'test' })
  else openCampaign({ slot: 'test' })
  return true
}
export function backToEditor() {
  const node = load('test')?.from ?? null
  if (RACE.G) return reloadInto({ screen: 'editor', node })
  openCampaign.close?.()
  clearTest()
  testStrip(null)
  window.__campaignEditor?.({ node })
}

// ---------- boot ----------
export const startHook = () => onStart
export function installCampaign(race, started) {
  RACE = race; onStart = started
  window.__campaignPlayFrom = ({ data, node, state, computer } = {}) => startTest(data, { node, state, computer })
  // the older editor's "Play this round": index in the list of rounds, or a box id
  window.__campaignPlayRound = ({ data, index }) => {
    const d = D.migrate(data)
    if (d) startTest(d, { node: Object.keys(d.nodes)[index] })
  }
}
// called once the start menu is up: true when the last page asked for the campaign
export function resumeCampaign() {
  let go = null
  try { go = JSON.parse(sessionStorage.getItem(GO)); sessionStorage.removeItem(GO) } catch (e) { /* blocked */ }
  if (!go) return false
  if (resumeBox(go)) return true
  if (go.screen === 'editor') {
    clearTest()
    setTimeout(() => window.__campaignEditor?.({ node: go.node }), 0)
    return true
  }
  const slot = go.slot === 'test' ? 'test' : 'real'
  if (!load(slot)) return false
  if (go.screen === 'play') play(slot)
  else openCampaign({ slot })
  return true
}
export const raceRef = () => RACE

// ---------- the start menu ----------
export function refreshEntry() {
  const el = document.getElementById('ui-setup'), old = el?.querySelector('.cg-entry')
  if (old) { old.remove(); campaignEntry(el) }
}
// which simulation this is. No total: the player is not told how much is still to come
export const count = state => state.history.filter(x => x.type === 'fight').length + 1
export function campaignEntry(el) {
  const pane = el.querySelector('[data-pane="play"]')
  if (!pane) return
  const save = load('real'), box = h('div', 'cg-entry')
  const text = h('div', 'cg-etext', box)
  h('b', '', text, 'Campaign')
  let done = false, line = 'Someone is vibecoding the first robot president. You are the robot. Beat every president before you.'
  if (save) {
    const state = save.state, node = S.nodeOf(state)
    const fights = state.history.filter(x => x.type === 'fight')
    done = !node || node.type === 'end'
    if (done) line = !node || D.toBeContinued(node) ? 'To be continued' : node.good && fights.every(x => x.won) && fights.length ? `All ${fights.length} elections won` : 'The story is over'
    else if (node.type === 'fight') {
      const pres = opponent(node)
      line = `Simulation ${count(state)}: ${pres.name}`
      if (pres.portrait) { const im = h('img', 'cg-eface'); im.src = pres.portrait; im.alt = ''; box.prepend(im) }
    } else line = node.title ? `Next: ${node.title}` : node.type === 'puzzle' ? 'Next: a puzzle' : 'Your story goes on'
  }
  h('span', '', text, line)
  const btns = h('div', 'cg-ebtns', box)
  const main = h('button', 'cg-go', btns, save ? (done ? 'Open' : 'Continue') : 'New campaign'); main.type = 'button'
  main.onclick = () => { RACE.debug?.close(); if (!save) newCampaign(); openCampaign({ slot: 'real', opening: !save }) }
  if (save) {
    const fresh = h('button', 'cg-link', text, 'New campaign'); fresh.type = 'button'
    fresh.onclick = () => { RACE.debug?.close(); openCampaign({ slot: 'real', askNew: true }) }
  }
  const mini = pane.querySelector('.pk-mini')
  if (mini) mini.after(box); else pane.prepend(box)
}
