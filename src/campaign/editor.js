// The campaign editor (Debug menu > Campaign editor). Left: the rounds. Right: everything about the chosen one, as cards you
// can click. Every change is checked and saved in this browser at once. On the dev server it can also write rounds.json.
// openEditor({ onPlayRound }) : "Play this round" calls onPlayRound({ data, index }), else window.__campaignPlayRound({ data, index }).
import './editor.css'
import * as D from './data.js'

const W = window
let current = null

const EVENT_LABEL = {
  intro: 'When the round starts', lay: 'While placing cards', reveal: 'When cards are revealed', activate: 'When using abilities',
  election: 'At the election', buy: 'When shopping', turn2: 'Start of turn 2', turn3: 'Start of turn 3', bonus: 'Popularity bonus to place', win: 'If you win', lose: 'If you lose',
}
const BRAIN_LABEL = { easy: 'Easy (plays like Biden)', medium: 'Medium (plays like Bernie)', hard: 'Hard (plays like Trump)', overthrow: 'Overthrow hunter (DeSantis)', rl: 'Very hard (Obama)', lincoln: 'Hardest (Abe Lincoln)' }
const FEATURE_LABEL = {
  popularity: ['Popularity', 'Bonuses at +3 and -3, locked at -10'],
  money: ['Money', 'Unused cards earn money'], shop: ['Shop', 'Buy cards between turns'], classified: ['Classified', 'Face-down cards'],
  policies: ['New policies', 'Election winners draw policies'], overthrow: ['Overthrow', 'Win by holding Districts'],
}
const DISTRICTS = ['Capital', 'Heartland', 'Coast']
const ICON = { money: 'icons/money.png', vote: 'icons/vote.png', pop: 'icons/pop.png', atk: 'icons/atk.png', corp: 'icons/corp.png' }

// ---------- small DOM helpers ----------
function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
function btn(cls, parent, label, onClick, title) {
  const b = h('button', cls, parent, label); b.type = 'button'
  if (title) { b.title = title; b.setAttribute('aria-label', title) }
  if (onClick) b.addEventListener('click', onClick)
  return b
}
function img(cls, parent, src, alt = '') {
  const i = h('img', cls, parent); i.src = src; i.alt = alt; i.draggable = false
  return i
}
function select(cls, parent, options, value, onChange, label) {
  const s = h('select', cls, parent)
  for (const [v, t] of options) s.append(new Option(t, v))
  s.value = value; if (label) s.setAttribute('aria-label', label)
  s.onchange = () => onChange(s.value)
  return s
}
function stepper(parent, value, { min, max, label, onChange }) {
  const box = h('div', 'ce-step', parent)
  const down = btn('', box, '\u2212', () => onChange(Math.max(min, value - 1)), `Less ${label}`)
  h('output', '', box, String(value))
  const up = btn('', box, '+', () => onChange(Math.min(max, value + 1)), `More ${label}`)
  down.disabled = value <= min; up.disabled = value >= max
  return box
}

// the game's card and policy tables (classic scripts: not properties of window)
const game = name => { try { return (0, eval)(`typeof ${name} !== "undefined" ? ${name} : null`) } catch (e) { return null } }
function cardTable() {
  const all = game('CARDS') || {}
  return all.militia ? all : { ...all, militia: { name: 'Militia', cost: 0, atk: 2, pop: -1, factions: ['Citizen'], campaign: 1, img: 'cards/militia.webp' } }
}
const president = id => D.PRESIDENTS.find(p => p.id === id) || { id, name: id, years: '', portrait: null, policy: [], note: '' }
function portrait(parent, p, cls = '') {
  const box = h('div', 'ce-face ' + cls, parent)
  const initials = () => { box.textContent = p.name.split(' ').map(w => w[0]).join('').slice(0, 3) }
  if (p.portrait) img('', box, p.portrait).onerror = initials
  else initials()
  return box
}

export function openEditor({ onPlayRound } = {}) {
  if (current) return current
  const CARDS = cardTable()
  const POLICIES = game('POLICY_DATA') || []
  const PFAC = game('POLICY_FACTIONS') || {}
  const ac = new AbortController(), signal = ac.signal
  const opener = document.activeElement
  const setup = document.getElementById('ui-setup'), wasInert = setup?.inert
  const canWrite = !!import.meta.env?.DEV && ['127.0.0.1', 'localhost'].includes(location.hostname)

  // data from before the story shows the shipped pages, and keeps them from then on
  const withStory = d => { d.story ||= { opening: D.openingOf(d) }; return d }
  let data = withStory(D.loadRounds()), sel = 0, problems = [], modals = [], flash = null, closed = false
  const round = () => (sel >= 0 ? data.rounds[sel] : null)

  const root = h('rt-x', 'ce')
  root.id = 'ce'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Campaign editor')
  const top = h('div', 'ce-top', root)
  h('h2', '', top, 'Campaign editor')
  const status = h('div', 'ce-status', top); status.setAttribute('aria-live', 'polite')
  h('span', 'ce-sp', top)
  const playBtn = btn('ce-btn go', top, 'Play this round', play)
  if (canWrite) btn('ce-btn', top, 'Save to game files', saveToFiles, 'Write these rounds into the game (ui/src/campaign/rounds.json)').dataset.a = 'write'
  btn('ce-btn', top, 'Export', exportFile, 'Download the campaign as a file')
  btn('ce-btn', top, 'Import', () => file.click(), 'Load a campaign file')
  btn('ce-btn', top, 'Reset', reset, 'Throw away your changes and go back to the campaign that ships with the game').dataset.a = 'reset'
  btn('ce-x', top, '\u00d7', close, 'Close the editor')
  const file = h('input', '', top); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) f.text().then(importText) }

  const body = h('div', 'ce-body', root)
  const left = h('div', 'ce-left', body)
  const list = h('div', 'ce-list', left)
  const listTools = h('div', 'ce-listtools', left)
  const main = h('div', 'ce-main', body)
  const toast = h('div', 'ce-toast', root); toast.hidden = true; toast.setAttribute('aria-live', 'polite')
  document.body.append(root)
  if (setup) setup.inert = true

  // ---------- saving and messages ----------
  let toastTimer = 0
  function say(text, bad = false) {
    toast.textContent = text; toast.hidden = false; toast.classList.toggle('bad', bad)
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true }, bad ? 6000 : 2500)
  }
  function setStatus(kind, text) {
    status.className = 'ce-status ' + kind; status.textContent = text
  }
  function check() {
    problems = D.validate(data, CARDS)
  }
  // every change goes through here
  function changed({ redraw = true } = {}) {
    const ok = D.saveEdit(data)
    if (ok) setStatus('ok', 'Saved in this browser')
    else setStatus('bad', 'Could not save in this browser. Use Export.')
    status.classList.remove('pulse'); void status.offsetWidth; status.classList.add('pulse')
    check()
    drawList()
    if (redraw) drawMain()
    else drawProblems()
  }
  function replaceData(d) { data = withStory(d); sel = Math.min(Math.max(sel, -1), data.rounds.length - 1); if (sel < 0 && data.rounds.length) sel = 0 }

  // ---------- modals ----------
  function modal(title, { wide = false, onClose } = {}) {
    const from = document.activeElement
    const wrap = h('div', 'ce-modal', root)
    const panel = h('div', 'ce-panel' + (wide ? ' wide' : ''), wrap)
    const head = h('div', 'ce-mhead', panel)
    h('h3', '', head, title)
    const m = { el: wrap, panel, head, body: null }
    m.close = () => {
      const i = modals.indexOf(m); if (i < 0) return
      modals.splice(i, 1); wrap.remove(); onClose?.()
      if (from?.isConnected) from.focus({ preventScroll: true })
    }
    btn('ce-x', head, '\u00d7', m.close, 'Close')
    m.body = h('div', 'ce-mbody', panel)
    wrap.addEventListener('pointerdown', e => { if (e.target === wrap) m.close() })
    modals.push(m)
    return m
  }
  function ask(title, text, yes, run) {
    const m = modal(title)
    h('p', '', m.body, text)
    const row = h('div', 'ce-row end', m.body)
    btn('ce-btn', row, 'Cancel', m.close)
    const ok = btn('ce-btn danger', row, yes, () => { m.close(); run() })
    ok.dataset.a = 'confirm'; ok.focus()
  }

  // ---------- left: the list of rounds ----------
  // the two items above the rounds: -2 is the opening story, -1 the starting deck. Both have problems with round null.
  const problemsOf = n => problems.filter(p => n >= 0 ? p.round === n : p.round === null && (p.path === 'story') === (n === -2))
  const worst = n => problemsOf(n).some(p => p.level === 'error') ? 'error' : problemsOf(n).length ? 'warn' : ''
  function drawList() {
    const scroll = list.scrollTop
    list.replaceChildren(); listTools.replaceChildren()
    const item = (n, label, sub, face) => {
      const b = btn('ce-item' + (n === sel ? ' on' : ''), list, null, () => { sel = n; drawList(); drawMain(); main.scrollTop = 0 })
      b.dataset.round = n
      face(b)
      const t = h('span', 'ce-itext', b)
      h('b', '', t, label); h('small', '', t, sub)
      const w = worst(n)
      if (w) h('i', 'ce-badge ' + w, b, '!').title = w === 'error' ? 'Something needs fixing' : 'Worth a look'
      return b
    }
    const pages = data.story.opening.length
    item(-2, 'Opening story', `${pages} ${pages === 1 ? 'page' : 'pages'}`, b => h('div', 'ce-face you', b, 'A-Z'))
    item(-1, 'Your starting deck', `${data.start.deck.length} cards, $${data.start.money}`, b => h('div', 'ce-face you', b, 'YOU'))
    data.rounds.forEach((r, n) => {
      const p = president(r.president)
      item(n, `${n + 1}. ${p.name}`, r.lesson || 'No lesson name', b => portrait(b, p))
    })
    const add = btn('ce-btn go wide', listTools, '+ Add round', () => pickPresident('Which president is the new round against?', addRound))
    add.dataset.a = 'add-round'
    const row = h('div', 'ce-row', listTools)
    const up = btn('ce-btn small', row, 'Move up', () => move(-1))
    const dn = btn('ce-btn small', row, 'Move down', () => move(1))
    const dup = btn('ce-btn small', row, 'Duplicate', duplicate)
    const del = btn('ce-btn small danger', row, 'Delete', () => ask('Delete this round?', `Round ${sel + 1} against ${president(round().president).name} will be removed.`, 'Delete round', () => {
      data.rounds.splice(sel, 1); sel = Math.min(sel, data.rounds.length - 1); changed()
    }))
    up.disabled = sel <= 0; dn.disabled = sel < 0 || sel >= data.rounds.length - 1; dup.disabled = del.disabled = sel < 0
    list.scrollTop = scroll
  }
  const freeId = base => { let id = base, n = 2; while (data.rounds.some(r => r.id === id)) id = `${base}-${n++}`; return id }
  function move(by) {
    const [r] = data.rounds.splice(sel, 1); sel += by; data.rounds.splice(sel, 0, r); changed()
    list.querySelector('.ce-item.on')?.scrollIntoView({ block: 'nearest' })
  }
  function duplicate() {
    const r = D.clone(round()); r.id = freeId(r.president)
    data.rounds.splice(++sel, 0, r); changed()
    list.querySelector('.ce-item.on')?.scrollIntoView({ block: 'nearest' }); say('Round copied.')
  }
  function addRound(p) {
    const prev = round() || data.rounds[data.rounds.length - 1]
    const r = prev ? D.clone(prev) : {
      brain: 'easy', vp: 7, features: Object.fromEntries(D.FEATURES.map(f => [f, true])), deck: ['protestor', 'voter', 'militia', 'militia'], shop: [],
    }
    Object.assign(r, { id: freeId(p.id), president: p.id, pick: [], policies: [p.policy[0] ?? null, null, null], policyNote: p.note, lesson: '', lines: Object.fromEntries(D.EVENTS.map(e => [e, ''])) })
    data.rounds.push(r); sel = data.rounds.length - 1; changed()
    list.querySelector('.ce-item.on')?.scrollIntoView({ block: 'nearest' }); main.scrollTop = 0
    say(`Round ${sel + 1} added. It starts as a copy of the round you had open.`)
  }
  function pickPresident(title, done) {
    const m = modal(title, { wide: true })
    const grid = h('div', 'ce-presidents', m.body)
    D.PRESIDENTS.forEach((p, i) => {
      const b = btn('ce-pres', grid, null, () => { m.close(); done(p) })
      b.dataset.president = p.id
      portrait(b, p)
      const t = h('span', 'ce-itext', b)
      h('b', '', t, `${i + 1}. ${p.name}`); h('small', '', t, p.years + (data.rounds.some(r => r.president === p.id) ? ' (in the campaign)' : ''))
    })
  }

  // ---------- right side ----------
  function section(title, hint, path) {
    const s = h('section', 'ce-sec', main)
    if (path) s.dataset.path = path
    const head = h('div', 'ce-shead', s)
    h('h3', '', head, title)
    if (hint) h('p', '', head, hint)
    return s
  }
  let problemBox
  function drawProblems() {
    if (!problemBox) return
    const mine = problemsOf(sel)
    problemBox.replaceChildren(); problemBox.hidden = !mine.length
    for (const p of mine) {
      const b = btn('ce-problem ' + p.level, problemBox, null, () => {
        const key = p.path.split('.')[0]
        main.querySelector(`[data-path="${key}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
      })
      h('b', '', b, p.level === 'error' ? 'Fix this: ' : 'Check this: '); b.append(p.msg)
    }
  }
  function drawMain() {
    const scroll = main.scrollTop
    main.replaceChildren()
    playBtn.disabled = sel < 0
    problemBox = h('div', 'ce-problems', main)
    if (sel === -2) drawStory()
    else if (sel < 0) drawStart()
    else drawRound(round())
    drawProblems()
    main.scrollTop = scroll
    flash = null
  }

  function drawStory() {
    const s = section('Opening story', 'Shown and read out when a new campaign starts, one page at a time. No pages: no opening.', 'story')
    const pages = data.story.opening
    const grid = h('div', 'ce-lines', s)
    pages.forEach((page, i) => {
      const box = h('div', 'ce-line', grid)
      const head = h('div', 'ce-lhead', box)
      h('b', '', head, `Page ${i + 1}`)
      const count = h('small', '', head)
      const listen = btn('ce-link', head, 'Listen', () => {
        if (!W.speechSynthesis) return say('This browser cannot read aloud.', true)
        W.speechSynthesis.cancel(); W.speechSynthesis.speak(new SpeechSynthesisUtterance(t.value))
      }, `Read page ${i + 1} aloud`)
      btn('ce-link', head, 'Remove', () => { pages.splice(i, 1); changed() }, `Remove page ${i + 1}`).dataset.a = 'remove-page'
      const t = h('textarea', '', box); t.value = page; t.rows = 4; t.dataset.page = i; t.setAttribute('aria-label', `Page ${i + 1}`)
      const measure = () => {
        const n = t.value.trim() ? t.value.trim().split(/\s+/).length : 0
        count.textContent = n ? `${n} words` : 'empty'; count.classList.toggle('long', n > 40); listen.disabled = !n
      }
      t.oninput = () => { pages[i] = t.value; measure(); changed({ redraw: false }) }
      measure()
    })
    btn('ce-btn go', s, '+ Add page', () => { pages.push(''); changed(); main.querySelector(`textarea[data-page="${pages.length - 1}"]`)?.focus() }).dataset.a = 'add-page'
  }

  function drawStart() {
    const s = section('Your starting deck', 'The cards you have in round 1. Cards you buy or purge later carry from round to round.', 'start')
    deckEditor(s, data.start.deck, { key: 'start', what: 'your starting deck' })
    const m = section('Starting money', 'What you have when the campaign begins.', 'start')
    const row = h('div', 'ce-row', m); img('ce-ic', row, ICON.money, 'money')
    stepper(row, data.start.money, { min: 0, max: 99, label: 'starting money', onChange: v => { data.start.money = v; changed() } })
  }

  function drawRound(r) {
    const p = president(r.president)
    // who, and the basics
    const hero = section(`Round ${sel + 1}: ${p.name}`, `${p.years}. ${p.note}`, 'president')
    hero.classList.add('ce-hero')
    const row = h('div', 'ce-herorow', hero)
    const who = btn('ce-who', row, null, () => pickPresident('Choose the president for this round', q => {
      r.president = q.id; r.id = data.rounds.some(x => x !== r && x.id === q.id) ? freeId(q.id) : q.id; changed()
    }), 'Change president')
    who.dataset.a = 'president'
    portrait(who, p, 'big'); h('small', '', who, 'Change')
    const fields = h('div', 'ce-fields', row)
    const field = label => { const f = h('label', 'ce-field', fields); h('span', '', f, label); return f }
    const lesson = h('input', '', field('Lesson name')); lesson.value = r.lesson; lesson.placeholder = 'What this round teaches'; lesson.dataset.a = 'lesson'
    lesson.oninput = () => { r.lesson = lesson.value; changed({ redraw: false }) }
    select('', field('Opponent skill'), D.BRAINS.map(b => [b, BRAIN_LABEL[b]]), r.brain, v => { r.brain = v; changed() })
    const vp = h('div', 'ce-field', fields); h('span', '', vp, 'VP to win')
    stepper(vp, r.vp, { min: 1, max: 30, label: 'VP to win', onChange: v => { r.vp = v; changed() } })

    const fs = section('What is switched on', 'Click to turn a part of the game on or off for this round.', 'features')
    const chips = h('div', 'ce-chips', fs)
    for (const f of D.FEATURES) {
      const on = f === 'popularity' ? r.features[f] !== false : !!r.features[f]   // popularity is on unless said otherwise
      const b = btn('ce-toggle' + (on ? ' on' : ''), chips, null, () => { r.features[f] = !on; changed() })
      b.dataset.feature = f; b.setAttribute('aria-pressed', String(on))
      h('i', '', b, on ? 'ON' : 'OFF')
      const t = h('span', '', b); h('b', '', t, FEATURE_LABEL[f][0]); h('small', '', t, FEATURE_LABEL[f][1])
    }

    const od = section(`${p.name}'s deck`, 'Click a card to swap it. Use + and \u2212 for copies.', 'deck')
    deckEditor(od, r.deck, { key: 'deck', what: "the opponent's deck", opponent: true })

    const pk = section('Card pick', 'Before the round you choose one of these and add it to your deck. Leave empty for no pick.', 'pick')
    slotRow(pk, r.pick, { key: 'pick', what: 'the card pick', get: e => e, set: (i, e) => { r.pick[i] = e }, make: e => e })

    const sh = section('Shop', 'These cards are for sale in this round only. Each one can be bought once.', 'shop')
    slotRow(sh, r.shop, {
      key: 'shop', what: 'the shop', get: s => s.card, set: (i, e) => { r.shop[i] = { ...r.shop[i], card: e } }, make: e => ({ card: e }), priced: true,
    })

    drawPolicies(r, p)
    drawLines(r)
  }

  // ---------- cards ----------
  function cardFace(parent, id) {
    const d = Object.hasOwn(CARDS, id) ? CARDS[id] : null
    const box = h('div', 'ce-art', parent)
    const words = () => { box.classList.add('noart'); box.textContent = d ? d.name : `Unknown card: ${id}` }
    if (d?.img) img('', box, d.img, d.name).onerror = words
    else words()
    return box
  }
  function randomFace(parent, entry, opponent, onChange) {
    const f = entry.random
    const box = h('div', 'ce-art ce-random', parent)
    h('b', '', box, '?'); h('span', '', box, 'Random card')
    const set = (k, v) => { if (v === '') delete f[k]; else f[k] = k === 'cost' ? +v : v; onChange() }
    const costs = [...new Set(Object.values(CARDS).filter(c => c.cost != null && !c.token).map(c => c.cost))].sort((a, b) => a - b)
    select('', box, [['', 'Any cost'], ...costs.map(c => [String(c), `Cost ${c}`])], f.cost === undefined ? '' : String(f.cost), v => set('cost', v), 'Random card cost')
    select('', box, [['', 'Any type'], ...D.FACTIONS.map(x => [x, x])], f.faction || '', v => set('faction', v), 'Random card type')
    const pool = D.poolFor(f, { CARDS, opponent })
    const n = btn('ce-count' + (pool.length ? '' : ' none'), box, pool.length ? `${pool.length} possible` : 'Nothing matches', () => showPool(f, pool), 'See which cards this can be')
    n.disabled = !pool.length
  }
  function showPool(f, pool) {
    const m = modal(`A ${D.describeRandom(f)} can be any of these`, { wide: true })
    const grid = h('div', 'ce-grid', m.body)
    for (const id of pool) { const b = btn('ce-cell', grid, null, () => zoom(id), CARDS[id].name); cardFace(b, id); h('span', 'ce-name', b, CARDS[id].name) }
  }
  function zoom(id) {
    const m = modal(D.cardName(id, CARDS))
    cardFace(m.body, id).classList.add('zoom')
  }

  // A deck: copies of the same card share a tile with a counter; each random slot has its own.
  function deckEditor(sec, deck, { key, what, opponent = false }) {
    const total = h('div', 'ce-total', sec.querySelector('.ce-shead'), `${deck.length} ${deck.length === 1 ? 'card' : 'cards'}`)
    total.dataset.total = key
    const row = h('div', 'ce-cards', sec)
    const groups = []
    deck.forEach((e, i) => {
      const g = typeof e === 'string' && groups.find(x => x.e === e)
      if (g) g.at.push(i)
      else groups.push({ e, at: [i] })
    })
    for (const g of groups) {
      const tile = h('div', 'ce-tile', row)
      if (typeof g.e === 'string') {
        tile.dataset.card = g.e
        if (flash === `${key}:${g.e}`) tile.classList.add('new')
        const b = btn('ce-face-btn', tile, null, () => picker({
          title: `Swap ${D.cardName(g.e, CARDS)} for`, opponent, once: true, add: id => { for (const i of g.at) deck[i] = id; flash = `${key}:${id}`; changed() },
        }), `${D.cardName(g.e, CARDS)}: click to swap`)
        cardFace(b, g.e)
        h('span', 'ce-name', tile, D.cardName(g.e, CARDS))
        const c = h('div', 'ce-step', tile)
        btn('', c, '\u2212', () => { deck.splice(g.at[g.at.length - 1], 1); changed() }, `One less ${D.cardName(g.e, CARDS)}`)
        h('output', '', c, `\u00d7${g.at.length}`)
        btn('', c, '+', () => { deck.splice(g.at[g.at.length - 1] + 1, 0, g.e); changed() }, `One more ${D.cardName(g.e, CARDS)}`)
      } else {
        tile.dataset.random = '1'
        if (flash === `${key}:random` && g.at[0] === deck.length - 1) tile.classList.add('new')
        randomFace(tile, g.e, opponent, () => changed())
        h('span', 'ce-name', tile, 'Rolled once')
        btn('ce-btn small', tile, 'Remove', () => { deck.splice(g.at[0], 1); changed() })
      }
    }
    addTiles(row, {
      what, onCard: () => picker({
        title: `Add cards to ${what}`, opponent, count: id => deck.filter(e => e === id).length,
        add: id => { deck.push(id); flash = `${key}:${id}`; changed() },
      }), onRandom: () => { deck.push({ random: { cost: 1 } }); flash = `${key}:random`; changed() },
    })
  }

  // The pick and the shop: one tile per slot, in order.
  function slotRow(sec, items, { key, what, get, set, make, priced = false }) {
    const row = h('div', 'ce-cards', sec)
    items.forEach((item, i) => {
      const e = get(item)
      const tile = h('div', 'ce-tile', row)
      if (flash === `${key}:${i}`) tile.classList.add('new')
      if (typeof e === 'string') {
        tile.dataset.card = e
        const b = btn('ce-face-btn', tile, null, () => picker({ title: `Swap ${D.cardName(e, CARDS)} for`, once: true, add: id => { set(i, id); flash = `${key}:${i}`; changed() } }),
          `${D.cardName(e, CARDS)}: click to swap`)
        cardFace(b, e)
        h('span', 'ce-name', tile, D.cardName(e, CARDS))
      } else {
        tile.dataset.random = '1'
        randomFace(tile, e, false, () => changed())
        h('span', 'ce-name', tile, 'Rolled once')
      }
      if (priced) priceControl(tile, item)
      btn('ce-btn small', tile, 'Remove', () => { items.splice(i, 1); changed() })
    })
    addTiles(row, {
      what,
      onCard: () => picker({ title: `Add cards to ${what}`, count: id => items.filter(x => get(x) === id).length, add: id => { items.push(make(id)); flash = `${key}:${items.length - 1}`; changed() } }),
      onRandom: () => { items.push(make({ random: { cost: 1 } })); flash = `${key}:${items.length - 1}`; changed() },
    })
  }
  function priceControl(tile, slot) {
    const box = h('div', 'ce-price', tile)
    const usual = D.priceOf({ card: slot.card }, CARDS), own = slot.price !== undefined
    const value = own ? slot.price : usual
    img('ce-ic', box, ICON.money, 'price')
    const put = v => { if (v === usual) delete slot.price; else slot.price = v; changed() }
    if (value === null) {   // a random card without its own price
      btn('ce-btn small', box, 'Card price', () => { slot.price = slot.card.random.cost ?? 1; changed() }, 'Set a fixed price for this slot')
      return
    }
    stepper(box, value, { min: 0, max: 99, label: 'price', onChange: put })
    if (own) btn('ce-link', box, 'usual', () => { delete slot.price; changed() }, 'Back to the usual price')
  }
  function addTiles(row, { what, onCard, onRandom }) {
    const add = h('div', 'ce-tile ce-addtile', row)
    const a = btn('ce-add', add, null, onCard, `Add a card to ${what}`); a.dataset.a = 'add-card'
    h('b', '', a, '+'); h('span', '', a, 'Add card')
    const r = btn('ce-add dice', add, null, onRandom, `Add a random card to ${what}`); r.dataset.a = 'add-random'
    h('b', '', r, '?'); h('span', '', r, '+ Random card')
  }

  // ---------- card picker ----------
  const filters = { q: '', cost: '', faction: '' }
  function picker({ title, add, count, once = false, opponent = false }) {
    const m = modal(title, { wide: true })
    const bar = h('div', 'ce-bar', m.body)
    const search = h('input', '', bar); search.type = 'search'; search.placeholder = 'Search by name'; search.value = filters.q; search.setAttribute('aria-label', 'Search by name')
    const costs = h('div', 'ce-seg', bar)
    const ids = Object.keys(CARDS).filter(id => !CARDS[id].token && !/back/i.test(id)).sort((a, b) => (CARDS[a].cost ?? 99) - (CARDS[b].cost ?? 99) || CARDS[a].name.localeCompare(CARDS[b].name))
    const values = [...new Set(ids.map(id => CARDS[id].cost).filter(c => c != null))].sort((a, b) => a - b)
    const costBtns = [['', 'Any cost'], ...values.map(c => [String(c), String(c)])].map(([v, t]) => {
      const b = btn('', costs, t, () => { filters.cost = v; apply() }); b.dataset.cost = v
      return b
    })
    select('', bar, [['', 'Any type'], ...D.FACTIONS.map(x => [x, x])], filters.faction, v => { filters.faction = v; apply() }, 'Card type')
    const shown = h('span', 'ce-shown', bar)
    if (!once) btn('ce-btn go', bar, 'Done', m.close).dataset.a = 'done'
    const grid = h('div', 'ce-grid', m.body)
    const cells = ids.map(id => {
      const el = btn('ce-cell', grid, null, () => {
        add(id)
        if (once) m.close()
        else { mark(); say(`Added ${D.cardName(id, CARDS)}.`); el.classList.remove('new'); void el.offsetWidth; el.classList.add('new') }
      }, CARDS[id].name)
      el.dataset.card = id
      cardFace(el, id).querySelector('img')?.setAttribute('loading', 'lazy')
      h('span', 'ce-name', el, CARDS[id].name)
      if (opponent && D.SHOP_CARDS.includes(id)) h('small', '', el, 'uses the shop')
      const n = h('i', 'ce-have', el)
      return { id, el, n }
    })
    function mark() { if (count) for (const c of cells) { const n = count(c.id); c.n.textContent = `\u00d7${n}`; c.n.hidden = !n } else for (const c of cells) c.n.hidden = true }
    function apply() {
      let n = 0
      const q = filters.q.trim().toLowerCase()
      for (const c of cells) {
        const d = CARDS[c.id]
        const vis = (!q || d.name.toLowerCase().includes(q)) && (filters.cost === '' || d.cost === +filters.cost) && (!filters.faction || d.factions.includes(filters.faction))
        c.el.hidden = !vis; if (vis) n++
      }
      for (const b of costBtns) b.setAttribute('aria-pressed', String(b.dataset.cost === filters.cost))
      shown.textContent = `${n} ${n === 1 ? 'card' : 'cards'}`
    }
    search.oninput = () => { filters.q = search.value; apply() }
    mark(); apply(); search.focus()
  }

  // ---------- policies ----------
  const colour = f => PFAC[f]?.bg || '#f1eee6'
  function words(parent, text) {   // policy text with {money} {vote} ... as icons
    String(text).split(/\{(\w+)\}/).forEach((part, i) => {
      if (i % 2 && ICON[part]) img('ce-ic', parent, ICON[part], part)
      else if (part) parent.append(part)
    })
  }
  function policyFace(parent, value) {
    const box = h('div', 'ce-policy', parent)
    if (value === null) { box.classList.add('none'); h('span', '', box, 'No policy') }
    else if (D.isRandom(value)) { box.classList.add('random'); if (value.random.faction) box.style.background = colour(value.random.faction); h('b', '', box, '?'); h('span', '', box, `Random ${value.random.faction || ''} policy`) }
    else {
      const p = POLICIES[value - 1]
      if (!p) { box.classList.add('none'); h('span', '', box, `Unknown policy ${value}`); return box }
      box.style.background = colour(p.f)
      h('small', '', box, p.f)
      words(h('span', '', box), p.text)
    }
    return box
  }
  function drawPolicies(r, p) {
    const s = section('Policies in play', 'A rule that sits in a District from the start. Click a District to choose.', 'policies')
    const row = h('div', 'ce-districts', s)
    DISTRICTS.forEach((name, i) => {
      const col = h('div', 'ce-district', row)
      h('h4', '', col, name)
      const b = btn('ce-face-btn', col, null, () => pickPolicy(`Policy in the ${name}`, p, r.policies[i], v => { r.policies[i] = v; changed() }), `${name}: choose policy`)
      b.dataset.district = i
      policyFace(b, r.policies[i])
    })
    const f = h('label', 'ce-field full', s); h('span', '', f, 'Why this policy fits (shown to the player)')
    const note = h('input', '', f); note.value = r.policyNote
    note.oninput = () => { r.policyNote = note.value; changed({ redraw: false }) }
  }
  function pickPolicy(title, p, value, done) {
    const m = modal(title, { wide: true })
    const grid = h('div', 'ce-policies', m.body)
    const choice = (v, tag) => {
      const b = btn('ce-face-btn' + (JSON.stringify(v) === JSON.stringify(value) ? ' on' : ''), grid, null, () => { m.close(); done(v) })
      b.dataset.policy = JSON.stringify(v)
      const face = policyFace(b, v)
      if (tag) h('em', '', face, tag)
    }
    choice(null)
    choice({ random: {} })
    for (const f of D.POLICY_FACTIONS) choice({ random: { faction: f } })
    const order = [...D.POLICY_IDS].sort((a, b) => p.policy.includes(b) - p.policy.includes(a) || a - b)
    for (const id of order) choice(id, p.policy.includes(id) ? `Suggested for ${p.name}` : '')
  }

  // ---------- voice lines ----------
  function drawLines(r) {
    const s = section('Voice lines', 'What the narrator says. Leave a box empty to stay quiet. Short is best: about 25 words.', 'lines')
    const grid = h('div', 'ce-lines', s)
    for (const ev of D.EVENTS) {
      const box = h('div', 'ce-line', grid)
      const head = h('div', 'ce-lhead', box)
      h('b', '', head, EVENT_LABEL[ev])
      const count = h('small', '', head)
      const listen = btn('ce-link', head, 'Listen', () => {
        if (!W.speechSynthesis) return say('This browser cannot read aloud.', true)
        W.speechSynthesis.cancel(); W.speechSynthesis.speak(new SpeechSynthesisUtterance(t.value))
      }, `Read "${EVENT_LABEL[ev]}" aloud`)
      const t = h('textarea', '', box); t.value = r.lines[ev] || ''; t.rows = 3; t.dataset.line = ev; t.setAttribute('aria-label', EVENT_LABEL[ev])
      const measure = () => {
        const n = t.value.trim() ? t.value.trim().split(/\s+/).length : 0
        count.textContent = n ? `${n} words` : 'silent'; count.classList.toggle('long', n > 25); listen.disabled = !n
      }
      t.oninput = () => { r.lines[ev] = t.value; measure(); changed({ redraw: false }) }
      measure()
    }
  }

  // ---------- the buttons on top ----------
  function play() {
    if (sel < 0) return
    check()
    const bad = problems.find(p => p.level === 'error' && (p.round === sel || p.round === null))
    if (bad) return say(`Fix this first: ${bad.msg}`, true)
    const hook = onPlayRound || W.__campaignPlayRound
    if (!hook) return say('Playing a round is not ready in this version yet.', true)
    const args = { data: D.clone(data), index: sel }
    close()
    hook(args)
  }
  async function saveToFiles() {
    check()
    const bad = problems.find(p => p.level === 'error')
    if (bad) return say(`Not saved. Fix this first${bad.round === null ? '' : ` (round ${bad.round + 1})`}: ${bad.msg}`, true)
    try {
      const res = await fetch('__campaign/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: D.exportJson(data) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok || !out.ok) return say(`Not saved: ${out.error || 'the dev server said ' + res.status}`, true)
      D.setShipped(data)
      say('Saved to the game files.')
      setStatus('ok', 'Saved to the game files')
    } catch (e) { say('Not saved: the dev server did not answer.', true) }
  }
  function exportFile() {
    const a = h('a'); a.href = URL.createObjectURL(new Blob([D.exportJson(data)], { type: 'application/json' }))
    a.download = 'race-campaign.json'; document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    say('Downloaded race-campaign.json.')
  }
  function importText(text) {
    let d
    try { d = D.importJson(text) } catch (e) { return say(`Not imported. ${e.message}`, true) }
    ask('Replace your campaign?', `The file has ${d.rounds.length} rounds. It replaces what is in the editor now.`, 'Replace', () => {
      replaceData(d); changed(); main.scrollTop = 0; say('Campaign imported.')
    })
  }
  function reset() {
    ask('Reset to the shipped campaign?', 'All your changes in this browser are thrown away. Export first if you want to keep them.', 'Reset', () => {
      D.resetEdit(); replaceData(D.loadShipped()); check()
      setStatus('', 'Showing the campaign that ships with the game'); drawList(); drawMain(); say('Reset done.')
    })
  }

  // ---------- keys, close ----------
  window.addEventListener('keydown', e => {
    e.stopPropagation()   // no game hotkeys underneath
    if (e.key === 'Escape') {
      e.preventDefault()
      if (modals.length) modals[modals.length - 1].close()
      else close()
    } else if (e.key === 'Tab') {
      const box = modals.length ? modals[modals.length - 1].el : root
      const all = [...box.querySelectorAll('button:not([disabled]), input, select, textarea')].filter(b => b.offsetParent)
      if (!all.length) return
      const at = all.indexOf(document.activeElement)
      if (at < 0 || (e.shiftKey ? at === 0 : at === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus() }
    }
  }, { capture: true, signal })

  function close() {
    if (closed) return
    closed = true; current = null
    ac.abort(); clearTimeout(toastTimer); W.speechSynthesis?.cancel()
    root.remove()
    if (setup) setup.inert = wasInert
    opener?.isConnected && opener.focus?.({ preventScroll: true })
  }

  if (!data.rounds.length) sel = -1
  check(); drawList(); drawMain()
  setStatus(D.hasEdit() ? 'ok' : '', D.hasEdit() ? 'Saved in this browser' : 'Showing the campaign that ships with the game')
  current = { close, el: root }
  return current
}
