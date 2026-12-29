// Daily puzzle: the start-screen box, the in-game panel and the two end boxes. The position itself is loaded by
// tools/puzzle/position.js (shared with the solver; format in tools/puzzle/README.md).
// Start over, Try again and Leave reload the page (like "New game"), so nothing from the last attempt can be left over.
// Kinds: 'daily', 'custom' (a player's puzzle from the community list) and 'draft' (the author testing their own).
// startBoxPuzzle runs a campaign's puzzle box ('campaign', or 'boxtry'/'boxtest' from the campaign editor): it gets hooks,
// keeps no record, pays nothing, has no Show solution and sends nothing anywhere.
import '../tools/puzzle/position.js'
import './puzzle.css'
import './coins.css'
import { awardDaily } from './collection.js'
import { cleanPosition, positionKey } from './puzzle-data.js'
import { getStore } from './puzzle-store.js'
import { loadDraft, saveDraft, draftForReload, restoreDraft } from './puzzle-draft.js'
import { el, button, userText, ratingText, customRecord, updateCustom, recordsForReload, restoreRecords, dropPuzzleParam } from './puzzle-ui.js'

// puzzles.json may be missing: the glob is then empty and the Daily puzzle box is hidden. window.__PUZZLES replaces it in tests.
const FILES = import.meta.glob('./puzzles.json', { eager: true, import: 'default' })
const puzzles = () => {
  const list = window.__PUZZLES || Object.values(FILES)[0]?.puzzles
  return Array.isArray(list) ? list.filter(p => p && p.position && Array.isArray(p.position.players)) : []
}

// ---------- dates ----------
const two = n => String(n).padStart(2, '0')
const keyOf = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const dateOf = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12) }
const dayBefore = k => { const d = dateOf(k); d.setDate(d.getDate() - 1); return keyOf(d) }
const nice = k => dateOf(k).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
// Whole calendar days since 1 January 2026, from the date parts only, so time zones and clock changes cannot shift it.
export const dayNumber = k => { const [y, m, d] = k.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5) }
const pick = (list, k) => list[((dayNumber(k) % list.length) + list.length) % list.length]

// ---------- the record: localStorage race.puzzle = { days: { 'YYYY-MM-DD': { tries, solved, shown } } } ----------
const KEY = 'race.puzzle', GO = 'race.puzzle.go'
let memory = { days: {} }, blocked = false
function readStore() {
  if (!blocked) {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null')
      memory = v && v.days && typeof v.days === 'object' && !Array.isArray(v.days) ? v : { days: {} }
    } catch (e) {
      if (e instanceof SyntaxError) memory = { days: {} }   // corrupt: start again
      else blocked = true
    }
  }
  return memory
}
function record(k) {
  const r = readStore().days[k] || {}
  return { tries: Number.isFinite(r.tries) && r.tries > 0 ? Math.floor(r.tries) : 0, solved: r.solved === true, shown: r.shown === true }
}
// A solved puzzle never changes again.
function update(k, change) {
  const r = record(k)
  if (r.solved) return r
  change(r)
  memory.days[k] = r
  try { localStorage.setItem(KEY, JSON.stringify(memory)) } catch (e) { blocked = true }
  return r
}
// Consecutive solved dates up to k. A date solved after Show solution keeps the run going but adds nothing to it.
function streak(k) {
  let n = 0
  for (let d = k, r = record(d); r.solved; d = dayBefore(d), r = record(d)) if (!r.shown) n++
  return n
}

// ---------- surviving the reload ----------
// data = { puzzle: dateKey } | { custom: {kind, puzzle, tab} } | { open: 'list'|'editor', tab, publish }
function reloadInto(data) {
  const s = JSON.stringify({ ...data, memory: blocked ? memory : null, records: recordsForReload(), draft: draftForReload() })
  try { sessionStorage.setItem(GO, s) } catch (e) { window.name = GO + s }
  location.reload()
}
function takeResume() {
  let s = null
  try { s = sessionStorage.getItem(GO); sessionStorage.removeItem(GO) } catch (e) { /* blocked */ }
  if (window.name.startsWith(GO)) { s = s || window.name.slice(GO.length); window.name = '' }
  try { return s ? JSON.parse(s) : null } catch (e) { return null }
}

// ---------- start screen ----------
export function puzzleEntry(el, RACE, onStart) {
  const list = puzzles(), pane = el.querySelector('[data-pane="puzzles"]')
  if (!list.length || !pane) return
  const k = keyOf(new Date()), box = document.createElement('div')
  box.className = 'dp-entry'
  box.innerHTML = `<div><b>Daily puzzle</b><span>${nice(k)} \u00B7 ${record(k).solved ? 'Solved' : 'Not solved yet'}</span></div><button type="button">Play</button>`
  box.querySelector('button').onclick = () => startPuzzle(RACE, onStart, k)
  pane.prepend(box)
}

// Called at boot: true when the last page asked for a puzzle to be started again; { open, tab, publish } when it asked
// for the community list or the creator.
export function resumePuzzle(RACE, onStart) {
  const r = takeResume()
  if (!r) return false
  if (r.memory) memory = r.memory
  restoreRecords(r.records)
  restoreDraft(r.draft)
  if (r.open) return { open: r.open, tab: r.tab, publish: r.publish }
  if (r.custom) {
    const { kind, puzzle, tab } = r.custom
    try { puzzle.position = cleanPosition(puzzle.position, (0, eval)('CARDS'), (0, eval)('POLICIES')) } catch (e) { return false }
    startCustom(RACE, onStart, kind === 'draft' ? 'draft' : 'custom', puzzle, tab)
    return true
  }
  if (!r.puzzle || !puzzles().length) return false
  startPuzzle(RACE, onStart, r.puzzle)
  return true
}

// ---------- the puzzle ----------
let cur = null   // { kind, key (daily), puzzle, tab (list tab to return to), start: fingerprint of the first position, done }

// ---------- the free shop take ----------
// Clicking a shop card that cannot be bought used to open "Move X out of the shop to your...", which takes it for free.
// Now it only shows the card: always in a puzzle, and in normal and online games. Testing mode keeps the menu, and so does
// an offline game while the debug panel is open. Set this to false to give the menu back outside puzzles.
const BLOCK_SHOP_TAKE = true

export function installShopBlock(RACE) {
  const W = window, show = i => { const id = RACE.G.shop[i]; if (id) W.showCard(id) }
  const allowed = () => {
    if (cur) return false
    if (!BLOCK_SHOP_TAKE) return true
    const G = RACE.G, debug = document.getElementById('dbg-panel')
    if (G.campaign) return false
    if (W.NETSTATE?.role) return false
    return !!(G.testMode || (debug && !debug.hidden))
  }
  const menu = W.shopMenu
  W.shopMenu = async i => (allowed() ? menu(i) : show(i))
  // An online guest's click is sent to the host, who ignores it outside the Buy step: show the card on the guest's own screen.
  const buy = W.buyClick
  W.buyClick = RACE.buyClick = i => {
    const G = RACE.G
    if (BLOCK_SHOP_TAKE && G.netGuest && !G.ui.rsel && !(G.ui.mode === 'buy' && (0, eval)('shopCost')(G.shop[i]) <= (0, eval)('curP')().money)) return show(i)
    return buy(i)
  }
}

// ---------- only real rules actions while a puzzle runs ----------
// Everything that changes the game outside the rules is switched off here. The page reloads on leaving, so nothing is restored.
// The buy a card effect gives (kill Intern) goes through the normal prompts, not through any of these.
// '?' is here too: it opens the old help overlay, which this table never shows, and the next Escape would go to that instead of Cancel
const PANELS = key => key === 'f2' || key === '`' || key === 'p' || key === '?'
// Registered when this file is imported, so it runs before the debug and test panels' own key listeners.
window.addEventListener('keydown', e => {
  if (!cur) return
  const key = String(e.key).toLowerCase(), debug = e.ctrlKey && e.shiftKey && key === 'd'
  if (document.getElementById('dp-over') || debug || PANELS(key)) e.stopImmediatePropagation()   // under an end box no hotkey works
  if (debug) e.preventDefault()
}, true)

function guard(RACE) {
  const W = window
  const set = (name, fn) => { W[name] = fn; if (name in RACE) RACE[name] = fn }   // the engine calls the global, the UI calls RACE
  const nothing = () => {}
  // a card can be activated only if it has an Activate of its own, a granted one, or one from the discard / purge pile
  const apply = W.applyTool
  set('applyTool', async (c, v) => {
    const s = String(v)
    if (s.startsWith('zact:') || s.startsWith('grant:') || ((s === 'act' || s.startsWith('act:')) && RACE.def(c).act)) return apply(c, v)
  })
  const choose = W.choose
  set('choose', (title, options, more) => choose(title, options.filter(o => o.label !== 'Mark activated'), more))
  for (const n of ['playerTools', 'moveMenu', 'sandboxHand', 'toggleAutoPass', 'openEditor']) set(n, nothing)
  RACE.debug = { open: nothing, close: nothing }
  document.body.classList.add('dp-on')   // puzzle.css hides the debug panel, the test panel and the card editor
  guardRival()
}

// The rival is only ever asked where its spare votes go. Anything else is a fault in a puzzle: say so (the tests fail on any
// console error) and give a harmless answer instead of letting the bot code, which has no weights here, throw.
function guardRival() {
  const W = window, rival = p => cur && p && p.idx === 1
  // A player-made board may well make the rival choose: the harmless answer is enough there.
  const complain = what => { if (cur.kind === 'daily') console.error(`Daily puzzle ${cur.puzzle.id}: the rival was asked something unexpected (${what})`) }
  const wrap = (name, answer) => { const real = W[name]; if (real) W[name] = (p, ...a) => (rival(p) ? answer(p, ...a) : real(p, ...a)) }
  wrap('aiChoose', (p, title, options, desc) => {
    const open = options.filter(o => !o.disabled), values = open.map(o => o.value)
    // held and leftover votes: the same answer the solver takes (a local election first, else the first Entrenched card)
    if (desc && desc.kind === 'voteSpend') return values.find(v => v && v.loc != null) || values.find(v => v && v.uid) || null
    if (open.length > 1) complain(String(title))
    const decline = open.find(o => o.value === null || o.value === false)
    return decline ? decline.value : values[0]
  })
  wrap('aiPickCard', (p, title, cards, optional) => { if (optional || cards.length > 1) complain(String(title)); return optional ? null : cards[0] })
  wrap('aiPickDistrict', (p, title, districts) => { if (districts.length > 1) complain(String(title)); return districts[0] })
  const wants = W.aiWantsActivate   // (card, player), unlike the others
  W.aiWantsActivate = (c, p) => (rival(p) ? (complain(`activate ${c.id}?`), false) : wants(c, p))
}

// What a move changes; used to tell whether Start over throws away a try.
function fingerprint(G) {
  const cards = a => a.map(c => [c.uid, c.votes, c.atkMod, c.activated])
  return JSON.stringify([G.shop, G.ui.mode,   // not the log: a cancelled Activate writes to it but is not a move
    G.players.map(p => [p.vp, p.money, p.pop, ...['hand', 'deck', 'discard', 'purged', 'classified'].map(z => cards(p[z]))]),
    G.districts.map(d => [d.policy && d.policy.id, cards(d.cards), d.corps.map(c => [c.owner, c.used])])])
}

function startPuzzle(RACE, onStart, dateKey) {
  run(RACE, onStart, { kind: 'daily', key: dateKey, puzzle: pick(puzzles(), dateKey) })
}
// A player-made puzzle. puzzle = { id, title, author, hint, solution, position, mine? } with a position already cleaned.
export function startCustom(RACE, onStart, kind, puzzle, tab) {
  run(RACE, onStart, { kind, puzzle, tab })
}
// puzzle = { title, hint, position, custom } (a custom position already cleaned).
// hooks = { sub, canSkip, again(), leave(moved), startOver?(moved), giveUp?(), finish?(won), solved?(log) }
export function startBoxPuzzle(RACE, onStart, kind, puzzle, hooks) {
  run(RACE, onStart, { kind, puzzle: { id: 'campaign', solution: [], ...puzzle }, hooks })
}
function run(RACE, onStart, what) {
  cur = { ...what, start: null, done: false }
  const puzzle = cur.puzzle
  document.getElementById('ui-setup').hidden = true
  // no bot chatter and no "tip seen" marks; the page reloads on leaving, so these need no undo
  window.speak = () => {}
  window.hintDone = () => {}
  guard(RACE)
  try {
    window.RacePuzzle.load(puzzle, { seeded: cur.hooks ? !!puzzle.custom : cur.kind !== 'daily', onEnd: ({ won }) => finish(won) })
  } catch (e) {
    console.error(e)
    overlay('<h2>Sorry</h2><p>This puzzle could not be loaded.</p><button type="button" class="dp-leave">Leave</button>')
    return
  }
  const G = RACE.G
  G.onOver = best => finish(best.idx === 0)   // a game lost to a card's effect does not go through the loader's end
  buildPanel()
  onStart && onStart()
  window.render()
  const first = () => {
    if (cur.done || cur.start != null) return
    if (G.ui.mode === 'activate' && G.ui.p === 0 && !G.busy) cur.start = fingerprint(G)
    else setTimeout(first, 30)
  }
  first()
}

function buildPanel() {
  const el = document.createElement('div'); el.id = 'dp-panel'
  el.innerHTML = `<div class="dp-head"><b>Daily puzzle</b><span>${cur.kind === 'daily' ? nice(cur.key) : ''}</span></div><div class="dp-goal">Win this turn</div>${cur.puzzle.position.rules === 1 ? '<div class="dp-target dp-oldrules">Uses the old rules: local elections cost 2 votes, and an overthrow needs 2 more Districts than the rival.</div>' : ''}${cur.puzzle.position.vpTarget ? `<div class="dp-target">First to ${Number(cur.puzzle.position.vpTarget)} points</div>` : ''}
    <div class="dp-btns"><button type="button" class="dp-again">Start over</button><button type="button" class="dp-hintbtn">Hint</button>${cur.hooks?.canSkip ? '<button type="button" class="dp-giveup">Give up</button>' : ''}<button type="button" class="dp-quit">Leave</button></div>
    <div class="dp-hint" hidden></div>`
  if (cur.hooks) {
    el.classList.add('dp-box2')   // the buttons two by two, so that Give up does not make the panel fold
    el.querySelector('.dp-head b').replaceChildren(userText(cur.puzzle.title))
    el.querySelector('.dp-head span').textContent = cur.hooks.sub || ''
    if (!cur.puzzle.hint) el.querySelector('.dp-hintbtn').remove()
  } else if (cur.kind !== 'daily') {
    const title = el.querySelector('.dp-head b'), by = el.querySelector('.dp-head span')
    if (cur.kind === 'draft') { title.textContent = 'Testing your puzzle'; by.remove() }
    else {
      title.replaceChildren(userText(cur.puzzle.title))
      if (cur.puzzle.author) by.replaceChildren('by ', userText(cur.puzzle.author)); else by.remove()
    }
  }
  el.querySelector('.dp-head').onclick = () => { if (el.classList.contains('dp-fold')) el.classList.toggle('dp-open') }
  el.querySelector('.dp-again').onclick = startOver
  el.querySelector('.dp-quit').onclick = () => leave()
  const giveUp = el.querySelector('.dp-giveup')
  if (giveUp) giveUp.onclick = () => {
    if (cur.done) return
    if (!giveUp.dataset.sure) { giveUp.dataset.sure = '1'; giveUp.textContent = 'Really give up?'; return }
    cur.done = true
    cur.hooks.giveUp()
  }
  const hintButton = el.querySelector('.dp-hintbtn')
  if (hintButton) hintButton.onclick = () => {
    const h = el.querySelector('.dp-hint')
    if (cur.kind === 'daily') h.textContent = cur.puzzle.hint || 'No hint for this puzzle.'
    else h.replaceChildren(userText(cur.puzzle.hint || 'No hint for this puzzle.'))
    h.hidden = !h.hidden
    fit()
  }
  document.body.append(el)
  window.addEventListener('resize', () => setTimeout(fit, 100))
  fit()
}
// The panel shrinks with the table and never reaches the Districts or the Classified slots; a long hint scrolls inside it.
function fit() {
  const el = document.getElementById('dp-panel'), t = window.__table
  if (!el || !t?.m) return
  const m = t.m, zoom = m.s >= 0.8 ? 1 : 0.78
  el.style.zoom = zoom
  el.style.maxHeight = ''
  el.classList.remove('dp-fold')
  const hint = el.querySelector('.dp-hint'), shown = !hint.hidden
  hint.hidden = true
  const box = el.getBoundingClientRect()
  hint.hidden = !shown
  // District C widens downwards: the lowest the panel may reach before its right edge meets it
  let limit = t.classRects?.[0] ? t.classRects[0].y - 8 : m.H
  for (let y = m.laneTop; y < limit; y += 4) if (m.laneR(2, y) > box.left - 2) { limit = y === m.laneTop ? 0 : y - 4; break }
  if (limit >= box.bottom) el.style.maxHeight = (limit - box.top) / zoom + 'px'
  else el.classList.add('dp-fold')
}

// this attempt, on this puzzle's record (a draft has none)
function note(change) {
  if (cur.kind === 'daily') return update(cur.key, change)
  return cur.kind === 'custom' ? updateCustom(cur.puzzle.id, change) : null
}
// has a move been made that leaving or starting over would throw away?
const moved = () => !cur.done && cur.start != null && fingerprint(window.RACE.G) !== cur.start
function startOver() {
  if (cur.hooks?.startOver) return cur.hooks.startOver(moved())
  if (moved()) note(r => { r.tries++ })
  again()
}
function again() {
  if (cur.hooks) return cur.hooks.again()
  if (cur.kind === 'daily') return reloadInto({ puzzle: cur.key })
  reloadInto({ custom: { kind: cur.kind, puzzle: cur.puzzle, tab: cur.tab } })
}
// back to where the puzzle was started from
function leave(publish) {
  if (cur?.hooks) return cur.hooks.leave(moved())
  if (cur?.kind === 'custom') { dropPuzzleParam(); return reloadInto({ open: 'list', tab: cur.tab }) }
  if (cur?.kind === 'draft') return reloadInto({ open: 'editor', publish: publish === true })
  location.reload()
}

function finish(won) {
  if (!cur || cur.done) return
  cur.done = true
  if (cur.hooks) {
    if (won && window.sfxPlay) window.sfxPlay('win')
    if (won) cur.hooks.solved?.(window.RACE.G.log)
    if (cur.hooks.finish) return cur.hooks.finish(won)   // the campaign keeps the result and shows its own box
    return setTimeout(() => tryBox(won), 700)
  }
  if (cur.kind === 'draft' && won) markSolved(window.RACE.G.log)
  const before = cur.kind === 'daily' && record(cur.key).solved   // replaying a solved day pays nothing
  const rec = note(r => { r.tries++; if (won) r.solved = true })
  const earned = won && cur.kind === 'daily' && !before ? awardDaily(cur.key, rec.shown) : 0
  if (won && window.sfxPlay) window.sfxPlay('win')
  // a moment to see the board first
  setTimeout(() => (cur.kind === 'draft' ? draftBox(won) : won ? (cur.kind === 'daily' ? solvedBox(rec, earned) : customSolvedBox(rec)) : failBox()), 700)
}

// the editor trying a box's puzzle out
function tryBox(won) {
  const d = overlay(`<h2>${won ? 'Solved!' : 'Not this time'}</h2><p>${won ? 'This puzzle can be solved.' : 'The turn ended and you did not win.'}</p><div class="dp-btns"><button type="button" class="go dp-retry">${won ? 'Play again' : 'Try again'}</button><button type="button" class="dp-edit">${cur.kind === 'boxtest' ? 'Back to the puzzle maker' : 'Back to the editor'}</button></div>`)
  d.querySelector('.dp-edit').onclick = () => cur.hooks.leave(false)
}

// ---------- the author's winning line, from the game log ----------
// Lines the log writes on its own: not moves.
const NOISE = /^(\u2014 Turn|You is the first President|Rival is the first President)|^(You|Rival): ["\u201c]|popularity: -?\d+ \(.*this turn\)|nothing left to activate/   // turn headings, avatar chatter
export function solutionFrom(log) {
  const plain = html => {
    const doc = new DOMParser().parseFromString(String(html), 'text/html')   // never runs anything
    for (const img of doc.querySelectorAll('img')) img.replaceWith(img.alt || '')
    return doc.body.textContent.replace(/\s+/g, ' ').trim()
  }
  const lines = log.slice().reverse().map(plain).filter(s => s && !NOISE.test(s)).map(s => s.slice(0, 160))   // the log is newest first
  return lines.length > 60 ? [...lines.slice(0, 40), '\u2026', ...lines.slice(-19)] : lines
}
function markSolved(log) {
  const draft = loadDraft(), key = positionKey(cur.puzzle.position)
  let now = null
  try { now = positionKey(cleanPosition(draft.position, (0, eval)('CARDS'), (0, eval)('POLICIES'))) } catch (e) { /* changed in another tab */ }
  if (now !== key) return
  draft.solved = key; draft.solution = solutionFrom(log)
  saveDraft(draft)
}

// ---------- end boxes ----------
function overlay(html) {
  document.getElementById('dp-over')?.remove()
  const d = document.createElement('div'); d.id = 'dp-over'
  d.innerHTML = `<div class="dp-box">${html}</div>`
  const q = s => d.querySelector(s)
  if (q('.dp-leave')) q('.dp-leave').onclick = () => leave()
  if (q('.dp-retry')) q('.dp-retry').onclick = () => again()
  document.body.append(d)
  q('button')?.focus({ preventScroll: true })
  return d
}
function failBox() {
  const d = overlay(`<h2>Not this time</h2><p>The turn ended and you did not win.</p><div class="dp-btns"><button type="button" class="go dp-retry">Try again</button><button type="button" class="dp-show">Show solution</button></div><button type="button" class="dp-leave">Leave</button>`)
  d.querySelector('.dp-show').onclick = solutionBox
  if (cur.kind === 'custom') { d.querySelector('.dp-leave').textContent = 'Leave'; community(d) }
}

// ---------- end boxes of player-made puzzles ----------
function draftBox(won) {
  const d = won
    ? overlay(`<h2>You beat it</h2><p>Now you can publish it.</p><div class="dp-btns"><button type="button" class="go dp-publish">Publish</button><button type="button" class="dp-edit">Back to editing</button></div>`)
    : overlay(`<h2>Not this time</h2><p>The turn ended and you did not win.</p><div class="dp-btns"><button type="button" class="go dp-retry">Try again</button><button type="button" class="dp-edit">Back to editing</button></div>`)
  d.querySelector('.dp-edit').onclick = () => leave()
  if (won) d.querySelector('.dp-publish').onclick = () => leave(true)
}
function customSolvedBox(rec) {
  const d = overlay(`<h2>Solved!</h2><div class="dp-stats"><div class="dp-stat"><b class="dp-tries">${rec.tries}</b><span>${rec.tries === 1 ? 'try' : 'tries'}</span></div></div><div class="dp-btns"><button type="button" class="go dp-leave">Back to puzzles</button></div>`)
  community(d)
}
// Stars and Report, above the last buttons. Not for your own puzzle, and only with somewhere to send them.
async function community(box) {
  const puzzle = cur.puzzle
  if (puzzle.mine) return
  const part = el('div', 'dp-rate'), inner = box.querySelector('.dp-box')
  inner.insertBefore(part, inner.querySelector('.dp-leave').closest('.dp-btns') || inner.querySelector('.dp-leave'))
  let store = null
  try { store = await getStore() } catch (e) { console.warn(e) }
  if (!store) return part.remove()
  const stars = el('div', 'dp-stars'), msg = el('p', 'dp-ratemsg')
  msg.setAttribute('role', 'status')
  let mine = 0, busy = false, touched = false
  const paint = () => [...stars.children].forEach((b, i) => { b.classList.toggle('on', i < mine); b.setAttribute('aria-pressed', String(i + 1 === mine)) })
  for (let n = 1; n <= 5; n++) {
    const b = button('\u2605', '', async () => {
      if (busy) return
      busy = true; touched = true; msg.textContent = 'Saving...'
      try {
        const r = await store.rate(puzzle.id, n)
        mine = n; paint(); msg.textContent = `Saved. Rating now ${ratingText(r.sum, r.count)}`
      } catch (e) { msg.textContent = e.message || 'Could not save your rating.' }
      busy = false
    })
    b.setAttribute('aria-label', n === 1 ? '1 star' : `${n} stars`)
    stars.append(b)
  }
  const report = el('div', 'dp-report')
  const ask = () => report.replaceChildren(button('Report', 'dp-link dp-report-ask', () => {
    const yes = button('Yes, report', 'dp-report-yes', async () => {
      yes.disabled = true
      try { await store.report(puzzle.id); report.replaceChildren(el('span', '', 'Reported. Thank you.')) } catch (e) { report.replaceChildren(el('span', '', e.message || 'Could not send the report.')) }
    })
    report.replaceChildren(el('span', '', 'Report this puzzle?'), yes, button('No', 'dp-report-no', ask))
  }))
  ask()
  part.append(el('b', '', 'Rate this puzzle'), stars, msg, report)
  try { const had = await store.myStars(puzzle.id); if (!touched && had) { mine = had; paint(); msg.textContent = 'Your rating. Click to change it.' } } catch (e) { /* rating still works */ }
}
// The solver's action labels (tools/puzzle/solver.cjs) as short sentences.
export const stepLine = s => {
  const t = String(s).replace(/^target: /, 'target ').replace(/^choose: /, 'choose ').replace(/^player: /, 'target ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}
function solutionBox() {
  note(r => { r.shown = true })
  const d = overlay(`<h2>Solution</h2><ol class="dp-steps"></ol><div class="dp-btns"><button type="button" class="go dp-retry">Try again</button></div><button type="button" class="dp-leave">Leave</button>`)
  const ol = d.querySelector('ol'), steps = cur.puzzle.solution || []
  for (const s of steps.length ? steps : ['No solution is written for this puzzle.']) {
    const li = document.createElement('li'); li.textContent = stepLine(s); ol.append(li)
  }
}

function untilMidnight() {
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const min = Math.max(0, Math.ceil((next - now) / 60000))
  return `${two(Math.floor(min / 60))}:${two(min % 60)}`
}
function solvedBox(rec, earned) {
  const coins = earned ? `<p class="coin-won"><i class="coin-ico" aria-hidden="true"></i>+${earned} coins</p>` : ''
  const d = overlay(`<h2>Solved!</h2>${coins}<div class="dp-stats"><div class="dp-stat"><b class="dp-tries">${rec.tries}</b><span>${rec.tries === 1 ? 'try' : 'tries'}</span></div><div class="dp-stat"><b class="dp-streak">${streak(cur.key)}</b><span>day streak</span></div></div><div class="dp-btns"><button type="button" class="go dp-copy">Copy result</button></div><p class="dp-next">Next puzzle in <b>${untilMidnight()}</b></p><button type="button" class="dp-leave">Leave</button>`)
  const timer = setInterval(() => { if (!d.isConnected) return clearInterval(timer); d.querySelector('.dp-next b').textContent = untilMidnight() }, 5000)
  const text = `RACE daily puzzle, ${nice(cur.key)}: solved in ${rec.tries} ${rec.tries === 1 ? 'try' : 'tries'}`
  const btn = d.querySelector('.dp-copy')
  btn.onclick = async () => {
    if (await copy(text)) { btn.textContent = 'Copied'; return }
    // no clipboard here: show the text to copy by hand
    let out = d.querySelector('.dp-text')
    if (!out) { out = document.createElement('input'); out.className = 'dp-text'; out.readOnly = true; out.value = text; btn.parentNode.after(out) }
    out.select()
  }
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true } catch (e) { /* try the old way */ }
  const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'
  document.body.append(t); t.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch (e) { /* ignore */ }
  t.remove()
  return ok
}
