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

// the internet: the campaign's pages; opening one has its effects
export function drawInternet(body, pages, { read }) {
  body.replaceChildren()
  const web = h('div', 'cgd-web', body)
  const list = () => {
    web.replaceChildren()
    for (const p of pages) {
      const b = button('cgd-link', web, null, () => page(p))
      if (p.image) { const i = h('img', '', b); i.alt = ''; i.src = p.image; i.onerror = () => i.remove() }
      h('b', '', b, p.title || p.id)
    }
  }
  function page(p) {
    web.replaceChildren()
    const home = button('cg-plain cgd-home', web, 'Back', () => { list(); web.querySelector('button')?.focus() })
    h('h3', '', web, p.title || '')
    if (p.image) { const i = h('img', 'cgd-pageimg', web); i.alt = ''; i.src = p.image; i.onerror = () => i.remove() }
    for (const t of [p.body].flat()) if (t) h('p', '', web, t)
    home.focus({ preventScroll: true })
    read(p)
  }
  list()
}
