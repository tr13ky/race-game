// What is seen close: the binder (deck), the trash can (purge pile), the sticky notes (rules), the internet and the
// bot chat. The first three open over the desk; a click on a card enlarges it.
import { h, button } from './dom.js'
import { trashCan } from './art/trash.js'
import { deckName, hasDecks, screenName } from '../data.js'
import { artFor } from '../art.js'

function cards(parent, entries, table, features, zoom) {
  const row = h('div', 'cg-screencards', parent)
  for (const e of entries) {
    const b = button('cgd-sleeve', row, null, () => zoom(e.id))
    const i = h('img', '', b); i.src = artFor(table, e.id, features); i.alt = table[e.id].name
  }
  if (!entries.length) h('p', '', parent, 'Nothing here.')
}
// into box; name: deck | purge | rules
export function fillScreen(box, name, { state, data, cards: table, features, zoom }) {
  h('h3', 'cg-sr', box, screenName('screen:' + name) || 'Screen')
  const list = h('div', 'cg-screen s-' + name, box)
  if (name === 'deck') {
    if (hasDecks(data)) h('p', 'cgd-deckname', list, deckName(data, state.deckId || 'main'))
    cards(list, state.deck, table, features, zoom)
  } else if (name === 'purge') {
    h('div', 'cgd-can', list).innerHTML = trashCan()
    cards(list, state.purged, table, features, zoom)
  } else if (name === 'rules') {
    const notes = h('div', 'cgd-notes', list)
    notes.innerHTML = (0, eval)('typeof RULES_HTML !== "undefined" ? RULES_HTML : "<p>The rules are on the start menu.</p>"')
  } else h('p', '', list, 'Nothing is here yet.')
}
