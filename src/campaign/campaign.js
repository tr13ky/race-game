// The Presidents campaign: the save, starting an election and its end box. The rules are in ../../../campaign.js (main repo),
// the data in data.js, the screens in campaign-view.js and the captions and voice in coach.js.
// Real save: localStorage race.campaign = { v:1, seed, data: the rounds as rolled, snapshots: [entry state per round], current, picked }.
// The editor's "Play this round" uses a second slot in sessionStorage, so it never touches the real save.
import * as D from './data.js'
import { openCampaign } from './campaign-view.js'
import { coach } from './coach.js'

export const KEY = 'race.campaign'
const TEST = 'race.campaign.test'
const GO = 'race.campaign.go'   // what the next page should do (every new election starts on a fresh page)
export const ROBOT = 'icons/candidate-robot.svg'

export const cardTable = () => (0, eval)('CARDS')
export const president = id => D.PRESIDENTS.find(p => p.id === id) || { id, name: id, years: '', portrait: null, note: '' }

const store = slot => (slot === 'test' ? window.sessionStorage : window.localStorage)
const memory = {}   // when storage is blocked: lasts until the page is left
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)

// A save that cannot be played from is no save: the player gets a fresh start, never a crash.
function valid(s) {
  const CARDS = cardTable(), ids = a => Array.isArray(a) && a.every(id => Object.hasOwn(CARDS, id))
  const owned = a => Array.isArray(a) && a.every(e => isObj(e) && Object.hasOwn(CARDS, e.id) && Number.isInteger(e.tag))
  if (!isObj(s) || s.v !== 1 || !isObj(s.data) || !Array.isArray(s.data.rounds) || !s.data.rounds.length) return false
  if (!Number.isInteger(s.current) || s.current < 0 || s.current > s.data.rounds.length) return false
  if (!Array.isArray(s.snapshots) || !isObj(s.picked)) return false
  if (!s.data.rounds.every(r => isObj(r) && typeof r.president === 'string' && r.vp >= 1 && ids(r.deck) && r.deck.length && ids(r.pick) &&
    Array.isArray(r.shop) && r.shop.every(c => isObj(c) && Object.hasOwn(CARDS, c.id) && Number.isFinite(c.price)) &&
    Array.isArray(r.policies) && isObj(r.features) && isObj(r.lines))) return false
  // every round up to the current one needs its entry state (replay); a finished campaign also keeps the final one
  for (let i = s.test ? s.current : 0; i <= s.current; i++) {
    const t = s.snapshots[i]
    if (!isObj(t) || !owned(t.deck) || !owned(t.purged) || !Number.isFinite(t.money)) return false
  }
  return true
}
export function load(slot = 'real') {
  try {
    const raw = store(slot).getItem(slot === 'test' ? TEST : KEY)
    const s = raw == null ? memory[slot] : JSON.parse(raw)
    return upgraded(s)
  } catch (e) { return upgraded(memory[slot]) }
}
function upgraded(s) {
  if (!s || !valid(s)) return null
  D.upgradeLines(s.data)   // campaigns begun with earlier shipped lines get today's
  return s
}
export function write(slot, save) {
  memory[slot] = save
  try { store(slot).setItem(slot === 'test' ? TEST : KEY, JSON.stringify(save)) } catch (e) { console.warn('campaign: could not save', e) }
}
export function clearTest() { delete memory.test; try { sessionStorage.removeItem(TEST) } catch (e) { /* blocked */ } }

// the data with every random slot rolled, in the shape the rules take
function roll(data, seed) {
  const out = D.rollRandom(data, seed, cardTable())
  out.rounds.forEach((r, i) => { r.shop = r.shop.map(s => ({ id: s.card, price: s.price })); r.first = i === 0 ? 0 : null })
  return out
}
function makeSave(data, at = 0) {
  const seed = Math.floor(Math.random() * 1e9)
  const rolled = roll(data, seed)
  const state = window.campaignStartState(rolled)
  const snapshots = []; snapshots[at] = state
  return { v: 1, seed, data: rolled, snapshots, current: at, picked: {} }
}
export function newCampaign() {
  const save = makeSave(D.loadRounds({ CARDS: cardTable() }))
  write('real', save)
  return save
}
// Play round i again from the deck and money it was entered with; everything after it is forgotten.
export function replayFrom(slot, i) {
  const save = load(slot)
  if (!save || !save.snapshots[i]) return
  save.current = i; save.snapshots.length = i + 1
  for (const k of Object.keys(save.picked)) if (+k > i) delete save.picked[k]
  write(slot, save)
}
export function setPick(slot, id) {
  const save = load(slot)
  if (!save) return
  save.picked[save.current] = id
  write(slot, save)
}

export function reloadInto(go) {
  try { sessionStorage.setItem(GO, JSON.stringify(go)) } catch (e) { /* blocked: lands on the start menu */ }
  location.reload()
}

// ---------- the election ----------
let RACE = null, onStart = null, playing = false, curSlot = 'real'

export function play(slot = 'real') {
  // a finished game's bots must not leak into the next one, so a used page is reloaded first
  if (RACE.G) return reloadInto({ screen: 'play', slot })
  const save = load(slot), i = save?.current, round = save?.data.rounds[i]
  if (!round) return openCampaign({ slot })
  const pick = round.pick.includes(save.picked[i]) ? save.picked[i] : (round.pick[0] ?? null)
  const pres = president(round.president)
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
  window.campaignStart(round, save.snapshots[i], {
    pick, names: ['You', pres.name.toUpperCase()], bot: RACE.makeAI(brain),
    avatars: [RACE.defaultAvatarFor?.('', 0) || 'obama', RACE.defaultAvatarFor?.(brain, 1) || 'obama'],
    onEnd: result => finish(slot, i, result),
  })
  const G = RACE.G
  G.learned = true   // never train the bots from these preset decks
  G.players[0].portrait = ROBOT   // you are the AI in training
  if (pres.portrait) G.players[1].portrait = pres.portrait
  coach.begin(RACE, round)
  onStart?.()
  window.render()
}

function finish(slot, i, result) {
  const save = load(slot)
  if (!save || save.current !== i) return
  if (result.won) {
    save.current = i + 1
    save.snapshots.length = i + 1
    save.snapshots[i + 1] = { deck: result.deck, purged: result.purged, money: result.money }
    write(slot, save)   // at once, so closing the page now keeps the win
  }
  coach.stop()
  setTimeout(() => endBox(slot, i, result.won), 700)   // a moment to see the table first
}

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
function endBox(slot, i, won) {
  const save = load(slot), G = RACE.G
  if (!save || document.getElementById('cg-end')) return
  const round = save.data.rounds[i], pres = president(round.president), next = save.data.rounds[i + 1]
  const modal = document.getElementById('modal'); if (modal) modal.hidden = true
  RACE.toggleDrawer('shopDrawer', false); RACE.toggleDrawer('logDrawer', false)
  const root = h('rt-x', 'cg-end ' + (won ? 'won' : 'lost'), document.body); root.id = 'cg-end'
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', won ? 'You won' : 'You lost')
  const box = h('div', 'cg-endbox', root)
  if (pres.portrait) { const im = h('img', 'cg-endface', box); im.src = pres.portrait; im.alt = '' }
  h('h2', '', box, won ? (next ? `You beat ${pres.name}` : 'You won the campaign') : `${pres.name} wins`)
  h('p', 'cg-score', box, `${G.players[0].vp} VP to ${G.players[1].vp} VP`)
  const line = round.lines[won ? 'win' : 'lose']
  if (line) coach.quote(h('div', 'cg-quote', box), line)
  if (!won) h('p', 'cg-small', box, 'Your deck and money are back to how you arrived.')
  else if (next) h('p', 'cg-small', box, `Next: ${president(next.president).name}`)
  const btns = h('div', 'cg-endbtns', box)
  const button = (cls, label, run) => { const b = h('button', cls, btns, label); b.type = 'button'; b.onclick = run; return b }
  let main = null
  if (won && next) main = button('cg-go', 'Next election', () => reloadInto(next.pick.length ? { screen: 'ladder', slot } : { screen: 'play', slot }))
  if (!won) main = button('cg-go', 'Try again', () => reloadInto({ screen: 'play', slot }))
  const menu = button(main ? 'cg-plain' : 'cg-go', 'Campaign menu', () => reloadInto({ screen: 'ladder', slot }))
  ;(main || menu).focus({ preventScroll: true })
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
  const go = h('button', 'cg-plain', btns, 'Leave'); go.type = 'button'; go.onclick = () => reloadInto({ screen: 'ladder', slot })
  stay.focus({ preventScroll: true })
}

// under an end box no game hotkey works
window.addEventListener('keydown', e => {
  if (!playing || !document.getElementById('cg-end') || e.ctrlKey || e.metaKey || ['Tab', 'Enter', ' '].includes(e.key)) return
  e.stopImmediatePropagation()
}, true)

// ---------- boot ----------
export function installCampaign(race, started) {
  RACE = race; onStart = started
  window.__campaignPlayRound = ({ data, index }) => {
    clearTest()
    const save = { ...makeSave(data, index), test: true }
    write('test', save)
    if (RACE.G) return reloadInto({ screen: 'ladder', slot: 'test' })
    openCampaign({ slot: 'test' })
  }
}
// called once the start menu is up: true when the last page asked for the campaign
export function resumeCampaign() {
  let go = null
  try { go = JSON.parse(sessionStorage.getItem(GO)); sessionStorage.removeItem(GO) } catch (e) { /* blocked */ }
  if (!go) return false
  const slot = go.slot === 'test' ? 'test' : 'real'
  if (!load(slot)) return false
  if (go.screen === 'play' && load(slot).current < load(slot).data.rounds.length) play(slot)
  else openCampaign({ slot })
  return true
}
export const raceRef = () => RACE

// ---------- the start menu ----------
export function refreshEntry() {
  const el = document.getElementById('ui-setup'), old = el?.querySelector('.cg-entry')
  if (old) { old.remove(); campaignEntry(el) }
}
export function campaignEntry(el) {
  const pane = el.querySelector('[data-pane="play"]')
  if (!pane) return
  const save = load('real'), box = h('div', 'cg-entry')
  const text = h('div', 'cg-etext', box)
  h('b', '', text, 'Campaign')
  const n = save?.data.rounds.length
  const done = save && save.current >= n
  const round = save && !done ? save.data.rounds[save.current] : null
  const pres = round ? president(round.president) : null
  if (pres?.portrait) { const im = h('img', 'cg-eface'); im.src = pres.portrait; im.alt = ''; box.prepend(im) }
  h('span', '', text, !save ? 'Someone is vibecoding the first robot president. You are the robot. Beat every president before you.' : done ? `All ${n} elections won` : `Simulation ${save.current + 1} of ${n}: ${pres.name}`)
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
