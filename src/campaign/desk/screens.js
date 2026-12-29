// What is seen close: the binder (deck), the trash can (purge pile), the sticky notes (rules), the internet and the
// bot chat. The first three open over the desk; a click on a card enlarges it.
import { h, button } from './dom.js'
import { trashCan } from './art/trash.js'
import { scraps } from './art/paper.js'
import { deckName, hasDecks, screenName } from '../data.js'
import { artFor } from '../art.js'

function cards(parent, entries, table, features, zoom) {
  const row = h('div', 'cg-screencards', parent)
  for (const e of entries) {
    const b = button('cgd-sleeve', row, null, () => zoom(e.id))
    const i = h('img', '', b); i.src = artFor(table, e.id, features); i.alt = table[e.id].name
  }
  if (!entries.length && !parent.classList.contains('cgd-leaf')) h('p', '', parent, 'Nothing here.')
}
// a ring binder: the cards in sleeves on two pages, the scraps on lined paper under them
function binder(parent, deck, table, features, zoom) {
  const book = h('div', 'cgd-binder', parent)
  const pages = h('div', 'cgd-pages', book), half = Math.ceil(deck.length / 2)
  for (const part of [deck.slice(0, half), deck.slice(half)]) cards(h('div', 'cgd-leaf', pages), part, table, features, zoom)
  h('div', 'cgd-rings', pages).innerHTML = '<i></i><i></i><i></i><i></i>'
  if (!deck.length) h('p', '', book, 'Nothing here.')
  const strip = h('div', 'cgd-scraps', book); strip.setAttribute('aria-hidden', 'true'); strip.innerHTML = scraps()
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
  } else if (name === 'rules') {
    const notes = h('div', 'cgd-notes', list)
    notes.innerHTML = (0, eval)('typeof RULES_HTML !== "undefined" ? RULES_HTML : "<p>The rules are on the start menu.</p>"')
  } else h('p', '', list, 'Nothing is here yet.')
}
