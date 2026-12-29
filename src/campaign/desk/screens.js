// What is seen close: the binder (deck), the trash can (purge pile), the sticky notes (rules), the internet and the
// bot chat. The first three open over the desk; a click on a card enlarges it.
import { h, button } from './dom.js'
import { trashCan } from './art/trash.js'
import { scraps } from './art/paper.js'
import { deckName, hasDecks, screenName, boxAt, hasPage, pageText } from '../data.js'
import { still } from './dom.js'
import { artFor } from '../art.js'

function cards(parent, entries, table, features, zoom) {
  const row = h('div', 'cg-screencards', parent)
  for (const e of entries) {
    const b = button('cgd-sleeve', row, null, () => zoom(e.id))
    const i = h('img', '', b); i.src = artFor(table, e.id, features); i.alt = table[e.id].name
  }
  if (!entries.length && !parent.matches('.cgd-leaf, .s-purge')) h('p', '', parent, 'Nothing here.')
}
// A ring binder: four cards in sleeves on two pages, the scraps on lined paper under them. A bigger deck turns pages.
const PER = 4
const ARROW = d => `<svg viewBox="0 0 24 40" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
function binder(parent, deck, table, features, zoom) {
  const book = h('div', 'cgd-binder', parent)
  const pages = h('div', 'cgd-pages', book)
  const sheets = Math.max(1, Math.ceil(deck.length / PER))
  let at = 0, turns = []
  function draw(dir) {
    pages.replaceChildren()
    const spread = deck.slice(at * PER, at * PER + PER)
    const leaves = [spread.slice(0, 2), spread.slice(2)].map(part => { const l = h('div', 'cgd-leaf', pages); cards(l, part, table, features, zoom); return l })
    h('div', 'cgd-rings', pages).innerHTML = '<i></i><i></i><i></i><i></i>'
    if (dir && !still()) {
      const leaf = leaves[dir > 0 ? 1 : 0]
      leaf.animate([{ transform: `perspective(1400px) rotateY(${dir > 0 ? -80 : 80}deg)`, filter: 'brightness(.6)' }, { transform: 'none', filter: 'none' }], { duration: 320, easing: 'steps(7)' })
      leaf.style.transformOrigin = dir > 0 ? 'left' : 'right'
    }
    if (sheets < 2) return
    turns.forEach((b, i) => { b.disabled = i ? at >= sheets - 1 : at <= 0 })
    count.textContent = `${at + 1} of ${sheets}`
  }
  const count = h('p', 'cgd-sheet')
  if (sheets > 1) {
    const nav = h('div', 'cgd-turn', book)
    turns = [[-1, 'Previous page', 'M18 5L6 20L18 35'], [1, 'Next page', 'M6 5L18 20L6 35']].map(([d, label, path]) => {
      const b = button(d < 0 ? 'prev' : 'next', nav, null, () => { at += d; draw(d); if (b.disabled) turns[d < 0 ? 1 : 0].focus() })
      b.setAttribute('aria-label', label); b.innerHTML = ARROW(path)
      return b
    })
    nav.insertBefore(count, turns[1])
  }
  draw(0)
  if (!deck.length) h('p', '', book, 'Nothing here.')
  const strip = h('div', 'cgd-scraps', book); strip.setAttribute('aria-hidden', 'true'); strip.innerHTML = scraps()
}
// What Jim has said so far that the campaign's rules come from: the pages of the terminal scenes behind the player and
// the lines before the elections, newest first.
const words = t => String(t).replace(/\{(\w+)\}/g, (_, k) => ({ money: 'money', vote: 'votes', pop: 'popularity', atk: 'Attack', corp: 'corporations' }[k] || k)).trim()
export function saidSoFar(data, state) {
  const out = []
  const add = t => { const w = words(t || ''); if (!w) return; const i = out.indexOf(w); if (i >= 0) out.splice(i, 1); out.push(w) }
  for (const x of state.history) {
    const node = boxAt(data, x.node)
    if (x.type === 'scene' && node?.type === 'scene' && node.style !== 'chat') node.text.filter(hasPage).forEach(p => add(pageText(p)))
    else if (x.type === 'fight') add(node?.lines?.intro)
  }
  add(state.round?.lines?.intro)
  return out.reverse()
}
const RULEBOOK = '<svg viewBox="0 0 90 90" aria-hidden="true" stroke="#0b0714" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M10 18Q28 8 45 20Q62 8 80 18V74Q62 64 45 76Q28 64 10 74Z" fill="#fff5d8"/><path d="M45 20V76" fill="none"/><path d="M18 30l18-2M18 42l18-1M18 54l18 0M54 28l18 2M54 41l18 1M54 54l18 0" fill="none" stroke-width="4"/></svg>'
function notes(list, data, state) {
  const wall = h('div', 'cgd-stickies', list)
  for (const t of saidSoFar(data, state)) h('p', 'cgd-sticky', wall, t)
  const full = button('cgd-sticky cgd-allrules', wall, null, () => {
    const page = h('div', 'cgd-notes')
    page.innerHTML = (0, eval)('typeof RULES_HTML !== "undefined" ? RULES_HTML : "<p>The rules are on the start menu.</p>"')
    wall.replaceWith(page)
    page.tabIndex = 0; page.focus()
  })
  full.setAttribute('aria-label', 'All the rules'); full.innerHTML = RULEBOOK
}
// into box; name: deck | purge | rules
export function fillScreen(box, name, { state, data, cards: table, features, zoom }) {
  h('h3', 'cg-sr', box, screenName('screen:' + name) || 'Screen')
  const list = h('div', 'cg-screen s-' + name, box)
  if (name === 'deck') {
    if (hasDecks(data)) h('p', 'cgd-deckname', list, deckName(data, state.deckId || 'main'))
    binder(list, state.deck, table, features, zoom)
  } else if (name === 'purge') {
    h('div', 'cgd-can', list).innerHTML = trashCan()
    cards(list, state.purged, table, features, zoom)
  } else if (name === 'rules') notes(list, data, state)
 else h('p', '', list, 'Nothing is here yet.')
}
