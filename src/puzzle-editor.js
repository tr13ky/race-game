// The puzzle creator: a full-screen overlay over the start screen, laid out like the table. Click and tap only (no dragging).
// The draft is saved on every change (puzzle-draft.js). It can be published once its author has won the current board.
import './puzzle-editor.css'
import { LIMITS, blankDraft, cleanPosition, cleanPuzzle } from './puzzle-data.js'
import { getStore, storeReason } from './puzzle-store.js'
import { loadDraft, saveDraft, draftKey, repair } from './puzzle-draft.js'
import { startCustom } from './puzzle.js'
import { openList } from './puzzle-list.js'
import { el, button, icon, copyLinkButton } from './puzzle-ui.js'
import { ONLINE_URL } from './online.js'

const gl = n => (0, eval)(n)
const CARDS = () => gl('CARDS')
const POLICIES = () => gl('POLICIES')
const districtNames = () => gl('DISTRICT_NAMES')

let root, RACE, onStart, draft, store, message = null, busy = false, confirmClear = false
// Set while a campaign's puzzle box is being made: { load(), save(draft), back(), use(draft, position), test(puzzle) }.
// The draft is then the box's own (the player's own draft is left alone) and "Use in campaign" takes the place of Publish.
let box = null
const keep = d => (box ? box.save(d) : saveDraft(d))
const open = { details: false, advanced: false, more: false }

export function openEditor(race, start, { publish = false, box: forBox = null } = {}) {
  close()
  box = forBox
  RACE = race; onStart = start; draft = box ? repair(box.load()) : loadDraft(); message = null; busy = false; confirmClear = false
  root = el('div'); root.id = 'pe'
  root.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeModal() })
  document.body.append(root)
  render()
  if (box) { store = null; return }
  store = getStore().catch(e => { console.warn(e); return null })
  const here = root
  store.then(s => { if (root !== here) return; store = s; render(); if (publish) doPublish() })
}
export function closeEditor() { close() }
function close() { document.getElementById('pe')?.remove(); root = null }

// ---------- the draft ----------
// redraw = false while a number is being typed: a redraw then would take the cursor, or swallow the click that ends the typing
function changed(redraw = true) {
  const pos = draft.position
  pos.players.forEach((p, i) => {
    p.popStart = draft.popStart[i] ?? p.pop
    p.net = p.pop - p.popStart
    p.upHit = p.net >= 3; p.downHit = p.net <= -3
  })
  if (draft.solved && draftKey(pos) !== draft.solved) { delete draft.solved; delete draft.solution }
  message = null
  keep(draft)
  if (redraw) return render()
  root.querySelector('.pe-status').replaceWith(statusLine())
  if (!box) root.querySelector('.pe-publish').disabled = busy || !isWon() || isPublished() || store === null
}
const isWon = () => !!draft.solved && draftKey(draft.position) === draft.solved
const isPublished = () => isWon() && draft.published === draft.solved

// ---------- drawing ----------
function render() {
  if (!root) return
  const scroll = root.querySelector('.pe-scroll')?.scrollTop || 0
  const focus = root.contains(document.activeElement) ? document.activeElement.dataset.key : null
  const modal = root.querySelector('.pe-modal')
  const pos = draft.position, you = pos.players[0]
  const main = el('div', 'pe-scroll'), page = el('div', 'pe-page')
  main.append(page)
  page.append(topBar(), statusLine(), details())

  const goal = panel('pe-goal')
  goal.append(stepper('vpTarget', 'Points to win', pos.vpTarget, 1, 99, v => { pos.vpTarget = v }), president(), advanced())
  page.append(goal, side(1, 'Rival'))

  const row = el('div', 'pe-districts')
  pos.districts.forEach((d, i) => row.append(district(d, i)))
  page.append(row)

  const mine = side(0, 'You')
  mine.append(zone('Hand', you.hand, 'hand', LIMITS.cards.hand, 'h'), zone('Classified', you.classified, 'classified', LIMITS.cards.classified, 'c'),
    zone('Deck (top card first)', you.deck, 'deck', LIMITS.cards.deck, 'k'), zone('Discard', you.discard, 'discard', LIMITS.cards.discard, 'x'),
    zone('Shop', pos.shop, 'shop', LIMITS.cards.shop, 's'))
  page.append(mine)

  const more = fold('more', 'More zones: purge, next in the shop', 'pe-panel pe-more')
  more.append(zone('Purge', you.purged, 'purged', LIMITS.cards.purged, 'p'),
    zone('Next in the shop (next card first)', pos.shopDeck, 'shopDeck', LIMITS.cards.shopDeck, 'n'))
  page.append(more)

  root.replaceChildren(main)
  if (modal) root.append(modal)
  main.scrollTop = scroll
  if (focus) root.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true })
}
const panel = cls => el('section', 'pe-panel ' + cls)
function fold(name, title, cls) {
  const d = el('details', cls); d.dataset.fold = name; d.open = open[name]
  d.append(el('summary', '', title))
  d.ontoggle = () => { open[name] = d.open }
  return d
}

function topBar() {
  const bar = el('div', 'pe-top')
  const title = field('title', 'Title', draft.title, LIMITS.title, 'pe-title')
  const test = button('Test puzzle', 'pe-btn pe-test', doTest)
  const pub = box ? button('Use in campaign', 'pe-btn go pe-use', useInBox) : button(busy ? 'Publishing...' : isPublished() ? 'Published' : 'Publish', 'pe-btn go pe-publish', doPublish)
  if (!box) pub.disabled = busy || !isWon() || isPublished() || store === null
  const clear = el('span', 'pe-clearbox')
  if (confirmClear) {
    clear.append(el('span', '', 'Clear the board?'), button('Yes, clear', 'pe-btn danger pe-clear-yes', () => {
      draft.position = blankDraft().position; draft.popStart = [null, null]; delete draft.published; delete draft.solved; delete draft.solution; confirmClear = false; changed()
    }), button('No', 'pe-btn pe-clear-no', () => { confirmClear = false; render() }))
  } else clear.append(button('Clear board', 'pe-btn pe-clear', () => { confirmClear = true; render() }))
  bar.append(button(box ? 'Back to campaign' : 'Back', 'pe-btn pe-back', () => (box ? box.back() : close())), title, test, pub, clear)
  return bar
}
function statusLine() {
  const s = el('div', 'pe-status')
  s.setAttribute('role', 'status')
  if (message) { s.classList.toggle('bad', !!message.bad); s.textContent = message.text }
  else if (box) s.textContent = isWon() ? 'You won this board. Press "Use in campaign".' : 'A puzzle for your campaign. Test it once to be sure it can be solved, then press "Use in campaign".'
  else if (store === null) {
    s.textContent = 'Sharing is not switched on yet. You can still build and test puzzles.'
    if (storeReason() === 'embedded') {
      const a = el('a', '', 'Open the game on the website'); a.href = ONLINE_URL; a.target = '_blank'; a.rel = 'noopener'
      s.replaceChildren('Sharing does not work inside this page. ', a)
    }
  } else if (isPublished()) {
    s.append(el('span', '', 'Published! Other players can find it now. '))
    if (draft.publishedId) s.append(copyLinkButton(draft.publishedId, 'pe-btn'))
    s.append(button('See my puzzles', 'pe-btn pe-seemine', () => { close(); openList(RACE, onStart, { tab: 'mine' }) }))
  } else if (isWon()) s.textContent = 'You won this board. It can be published.'
  else s.textContent = 'Win it once to publish.'
  return s
}
function details() {
  const d = fold('details', box ? 'Details: a hint' : 'Details: your name and a hint', 'pe-panel pe-details')
  if (!box) d.append(labelled('Your name', field('author', 'Your name', draft.author, LIMITS.author)))
  d.append(labelled('Hint', field('hint', 'Hint for players (optional)', draft.hint, LIMITS.hint)))
  return d
}
const labelled = (text, input) => { const l = el('label', 'pe-field'); l.append(el('span', '', text), input); return l }
// Text is saved while typing, without redrawing (that would take the cursor away).
function field(name, placeholder, value, max, cls = '') {
  const i = el('input', cls); i.type = 'text'; i.value = value; i.maxLength = max; i.placeholder = placeholder; i.autocomplete = 'off'
  i.dataset.key = name; i.setAttribute('aria-label', placeholder)
  i.oninput = () => {
    draft[name] = i.value; keep(draft)
    if (message) { message = null; root.querySelector('.pe-status').replaceWith(statusLine()) }
  }
  return i
}

function stepper(key, label, value, min, max, set) {
  const s = el('div', 'pe-step')
  const name = typeof label === 'string' ? label : label.map(x => (typeof x === 'string' ? x : x.alt)).join(' ')
  const lab = el('span', 'pe-step-label'); lab.append(...(typeof label === 'string' ? [label] : label))
  const clamp = v => Math.max(min, Math.min(max, v))
  const to = v => { set(clamp(v)); changed() }
  const less = button('\u2212', '', () => to(Number(num.value) - 1)); less.setAttribute('aria-label', `Less ${name}`); less.dataset.key = key + '-less'; less.disabled = value <= min
  const more = button('+', '', () => to(Number(num.value) + 1)); more.setAttribute('aria-label', `More ${name}`); more.dataset.key = key + '-more'; more.disabled = value >= max
  const num = el('input'); num.type = 'number'; num.min = min; num.max = max; num.value = value; num.dataset.key = key; num.setAttribute('aria-label', name)
  const typed = () => clamp(Math.trunc(Number(num.value)) || 0)
  num.oninput = () => {
    if (num.value === '' || num.value === '-') return
    set(typed()); changed(false)
    less.disabled = typed() <= min; more.disabled = typed() >= max
  }
  num.onchange = () => { num.value = typed(); set(typed()); changed(false) }
  num.onkeydown = e => { if (e.key === 'Enter') changed() }
  s.append(lab, less, num, more)
  return s
}

function president() {
  const l = el('label', 'pe-president'), sel = el('select')
  sel.append(new Option('You', '0'), new Option('Rival', '1'))
  sel.value = String(draft.position.president); sel.dataset.key = 'president'
  sel.onchange = () => { draft.position.president = Number(sel.value); changed() }
  l.append(el('span', '', 'President'), sel)
  return l
}
function advanced() {
  const d = fold('advanced', 'Advanced', 'pe-advanced')
  draft.position.players.forEach((p, i) => {
    const row = el('div', 'pe-steps')
    row.append(stepper('start' + i, [i ? 'Rival\u2019s ' : 'Your ', icon('popularity'), ' at the start of the turn'], draft.popStart[i] ?? p.pop, -10, 10, v => { draft.popStart[i] = v }))
    if (draft.popStart[i] != null) row.append(button('Same as now', 'pe-btn small', () => { draft.popStart[i] = null; changed() }))
    d.append(row)
  })
  return d
}

function side(i, name) {
  const p = draft.position.players[i], s = panel(i ? 'pe-rival' : 'pe-you')
  const row = el('div', 'pe-steps')
  row.append(stepper('vp' + i, 'Points', p.vp, 0, 99, v => { p.vp = v }),
    stepper('pop' + i, [icon('popularity')], p.pop, -10, 10, v => { p.pop = v }),
    stepper('money' + i, [icon('money')], p.money, 0, 99, v => { p.money = v }))
  s.append(el('h3', '', name), row)
  return s
}

function district(d, i) {
  const s = panel('pe-district'), name = districtNames()[i]
  s.append(el('h3', '', name))
  const sel = el('select', 'pe-policy'); sel.setAttribute('aria-label', `Policy in ${name}`); sel.dataset.key = 'policy' + i
  sel.append(new Option('No policy', '0'))
  for (const p of [...POLICIES()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) sel.append(new Option(p.name, String(p.id)))
  sel.value = String(d.policy || 0)
  sel.onchange = () => { d.policy = POLICIES().find(p => String(p.id) === sel.value)?.id || 0; changed() }
  const pol = POLICIES().find(p => p.id === d.policy)
  s.append(sel, el('p', 'pe-poltext', pol ? pol.text : ''))
  const corps = el('div', 'pe-corps'), count = owner => d.corps.filter(o => o === owner).length
  for (const owner of [0, 1]) {
    corps.append(stepper(`corp${i}-${owner}`, [owner ? 'Rival\u2019s ' : 'Your ', icon('corporations')], count(owner), 0, LIMITS.corps - count(1 - owner), v => {
      const other = d.corps.filter(o => o !== owner), own = Array(v).fill(owner)
      d.corps = owner ? [...other, ...own] : [...own, ...other]
    }))
  }
  s.append(corps, zone(null, d.cards, 'district' + i, LIMITS.cards.district, 'd' + i, i))
  return s
}

// ---------- cards ----------
const entry = c => (typeof c === 'string' ? { id: c } : c)
const compact = o => {
  const c = { ...o }
  for (const k of ['owner', 'votes', 'atkMod', 'entX', 'activated']) if (!c[k]) delete c[k]
  return Object.keys(c).length === 1 ? c.id : c
}
function cardImg(id) {
  const i = el('img'); i.src = CARDS()[id].img; i.alt = ''; i.loading = 'lazy'; i.draggable = false
  return i
}
// title = null inside a District (its own heading is above)
function zone(title, cards, name, max, key, di) {
  const z = el('div', 'pe-zone'); z.dataset.zone = name
  if (title) z.append(el('h4', '', title))
  const row = el('div', 'pe-cards')
  cards.forEach((c, n) => {
    const o = entry(c), def = CARDS()[o.id]
    const b = button(null, 'pe-card' + (di == null ? '' : o.owner ? ' rival' : ' mine'), () => cardMenu(cards, n, di))
    b.dataset.key = `${key}-${n}`; b.dataset.card = o.id
    b.append(cardImg(o.id), el('span', 'pe-name', def.name))
    if (name === 'deck' || name === 'shopDeck') b.append(el('span', 'pe-order', String(n + 1)))   // draw order
    if (di != null) b.append(el('span', 'pe-owner', o.owner ? 'Rival\u2019s' : 'Yours'))
    const marks = el('span', 'pe-marks')
    const mark = (...parts) => { const m = el('span', 'pe-mark'); m.append(...parts); marks.append(m) }
    if (o.votes) mark(String(o.votes), icon('votes'))
    if (o.atkMod) mark((o.atkMod > 0 ? '+' : '') + o.atkMod, icon('attack'))
    if (o.entX) mark(`Stays ${o.entX}`)
    if (o.activated) mark('Used')
    if (marks.childNodes.length) b.append(marks)
    row.append(b)
  })
  const add = button('+ Add card', 'pe-add', () => picker(cards, max, title || districtNames()[di], di))
  add.dataset.key = key + '-add'; add.disabled = cards.length >= max
  row.append(add)
  z.append(row)
  return z
}

function closeModal() { const m = root?.querySelector('.pe-modal'); if (m) { m.remove(); render() } }
function modal(cls) {
  root.querySelector('.pe-modal')?.remove()
  const m = el('div', 'pe-modal'), sheet = el('div', 'pe-sheet ' + cls)
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true')
  m.append(sheet)
  m.onclick = e => { if (e.target === m) closeModal() }
  root.append(m)
  return sheet
}

function cardMenu(cards, n, di) {
  const sheet = modal('pe-menu')
  const draw = at => {
    const o = { ...entry(cards[at]) }, def = CARDS()[o.id]
    const set = change => { change(o); cards[at] = compact(o); changed(); draw(at) }
    const head = el('div', 'pe-menu-head')
    head.append(cardImg(o.id), el('b', '', def.name))
    const body = el('div', 'pe-menu-body')
    if (di != null) {
      const who = el('div', 'pe-choice')
      for (const [owner, label] of [[0, 'Yours'], [1, 'Rival\u2019s']]) {
        const b = button(label, 'pe-btn' + ((o.owner || 0) === owner ? ' on' : ''), () => set(c => { c.owner = owner }))
        b.setAttribute('aria-pressed', String((o.owner || 0) === owner)); who.append(b)
      }
      const num = (key, label, min, max) => body.append(menuStep(label, o[key] || 0, min, max, v => set(c => { c[key] = v })))
      body.append(who)
      num('votes', [icon('votes')], 0, 20)
      if (def.atk != null) num('atkMod', [icon('attack'), ' added'], -20, 20)
      num('entX', ['Stays (Entrenched) turns'], 0, 9)
      const used = button(o.activated ? 'Already used: yes' : 'Already used: no', 'pe-btn pe-used' + (o.activated ? ' on' : ''), () => set(c => { c.activated = !c.activated }))
      used.setAttribute('aria-pressed', String(!!o.activated)); body.append(used)
    }
    const move = el('div', 'pe-choice')
    const shift = by => { const t = cards[at]; cards[at] = cards[at + by]; cards[at + by] = t; changed(); draw(at + by) }
    const left = button('Move left', 'pe-btn pe-left', () => shift(-1)), right = button('Move right', 'pe-btn pe-right', () => shift(1))
    left.disabled = at === 0; right.disabled = at === cards.length - 1
    move.append(left, right)
    const end = el('div', 'pe-choice')
    end.append(button('Remove', 'pe-btn danger pe-remove', () => { cards.splice(at, 1); sheet.parentNode.remove(); changed() }), button('Done', 'pe-btn go pe-done', closeModal))
    body.append(move, end)
    sheet.replaceChildren(head, body)
  }
  draw(n)
}
function menuStep(label, value, min, max, set) {
  const s = el('div', 'pe-step'), lab = el('span', 'pe-step-label'); lab.append(...label)
  const name = label.map(x => (typeof x === 'string' ? x : x.alt)).join('').trim()
  const less = button('\u2212', '', () => set(value - 1)), more = button('+', '', () => set(value + 1))
  less.disabled = value <= min; more.disabled = value >= max
  less.setAttribute('aria-label', `Less ${name}`); more.setAttribute('aria-label', `More ${name}`)
  s.append(lab, less, el('output', '', String(value)), more)
  return s
}

// Search and add several cards; stays open until Done.
function picker(cards, max, where, di) {
  const sheet = modal('pe-picker'), all = CARDS()
  const ids = Object.keys(all).filter(k => all[k].status === 'auto' && all[k].name !== 'Card Back' && !all[k].campaign && !all[k].retired).sort((a, b) => all[a].name.localeCompare(all[b].name))
  let owner = 0, added = 0
  const head = el('div', 'pe-picker-head')
  head.append(el('h3', '', `Add cards: ${where}`))
  if (di != null) {
    const who = el('div', 'pe-choice pe-who')
    const buttons = ['Yours', 'Rival\u2019s'].map((label, o) => button(label, 'pe-btn', () => { owner = o; paint() }))
    who.append(...buttons); head.append(who)
    var paint = () => buttons.forEach((b, o) => { b.classList.toggle('on', o === owner); b.setAttribute('aria-pressed', String(o === owner)) })
    paint()
  }
  const search = el('input', 'pe-search'); search.type = 'search'; search.placeholder = 'Search cards'; search.setAttribute('aria-label', 'Search cards'); search.autocomplete = 'off'
  head.append(search)
  const grid = el('div', 'pe-grid')
  const items = ids.map(id => {
    const b = button(null, 'pe-pick', () => {
      if (cards.length >= max) return
      cards.push(di != null && owner ? { id, owner } : id); added++
      b.classList.add('added'); setTimeout(() => b.classList.remove('added'), 400)
      changed(); count()
    })
    b.dataset.card = id
    b.append(cardImg(id), el('span', 'pe-name', all[id].name))
    grid.append(b)
    return [b, `${all[id].name} ${typeof all[id].auto === 'string' ? all[id].auto : ''}`.toLowerCase()]
  })
  const empty = el('p', 'pe-empty', 'No card matches.')
  grid.append(empty)
  const foot = el('div', 'pe-picker-foot'), info = el('span', 'pe-count')
  info.setAttribute('role', 'status')
  foot.append(info, button('Done', 'pe-btn go pe-done', closeModal))
  const count = () => {
    info.textContent = cards.length >= max ? `Full: ${max} of ${max}` : `Added ${added}. ${cards.length} of ${max} here.`
    for (const [b] of items) b.disabled = cards.length >= max
  }
  search.oninput = () => {
    const q = search.value.trim().toLowerCase()
    let shown = 0
    for (const [b, text] of items) { b.hidden = !!q && !text.includes(q); if (!b.hidden) shown++ }
    empty.hidden = shown > 0
  }
  empty.hidden = true
  count()
  sheet.append(head, grid, foot)
  if (matchMedia('(pointer: fine)').matches) search.focus()
}

// ---------- test and publish ----------
function say(text, bad) { message = { text, bad }; render(); root?.querySelector('.pe-scroll')?.scrollTo(0, 0) }
function cleaned() { return cleanPosition(draft.position, CARDS(), POLICIES()) }
function doTest() {
  let position
  try { position = cleaned() } catch (e) { return say(e.message, true) }
  keep(draft)
  close()
  if (box) return box.test({ title: draft.title, hint: draft.hint, position })
  startCustom(RACE, onStart, 'draft', { id: 'draft', title: draft.title, author: draft.author, hint: draft.hint, solution: [], position })
}
function useInBox() {
  let position
  try { position = cleaned() } catch (e) { return say(e.message, true) }
  box.use(draft, position)
}
async function doPublish() {
  if (busy || !isWon() || isPublished()) return
  if (!store || store.then) return
  let puzzle
  try {
    puzzle = cleanPuzzle({ title: draft.title, author: draft.author, hint: draft.hint, solution: draft.solution || [], position: cleaned() }, CARDS(), POLICIES())
  } catch (e) { say(e.message, true); if (!draft.title.trim()) root.querySelector('.pe-title').focus(); return }
  busy = true; message = null; render()
  const here = root, was = draft, key = draft.solved
  try {
    const id = await store.publish(puzzle)
    was.published = key; was.publishedId = id; saveDraft(was)
    busy = false
    if (root === here) render()
  } catch (e) {
    busy = false
    if (root === here) say(e.message || 'Could not publish. Try again.', true)
  }
}
