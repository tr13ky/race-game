// A room of the story: a picture with things to click on it. A plain stand-in until the look of rooms is made; it is
// behind showRoom() and fillScreen() so it can be replaced whole.
//   showRoom(parent, view, { use(objectId), note, onClose }) -> { key(event) -> handled, stop() }
//   fillScreen(box, name, { state, data, cards }) -> what one of the built-in screens shows, into box
import './room.css'
import { deckName, hasDecks, screenName, boxAt } from './data.js'

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}

export function showRoom(parent, view, { use, note, onClose }) {
  const root = h('div', 'cg-story cg-roomview', parent)
  const chat = h('div', 'cg-chat', root)
  const head = h('div', 'cg-chathead', chat)
  h('b', '', head, view.node.title || 'A room')
  if (onClose) {
    const x = h('button', 'cg-x', head, '\u00d7'); x.type = 'button'; x.onclick = onClose
    x.setAttribute('aria-label', 'Close the campaign (your place is kept)')
  }
  if (note) h('div', 'cg-changed', chat, note)
  const stage = h('div', 'cg-roomstage', chat)
  const fit = ratio => stage.style.setProperty('--ratio', String(ratio))
  fit(16 / 9)
  if (view.room.picture) {
    const i = h('img', 'cg-roompic', stage)
    i.alt = ''; i.onload = () => fit(i.naturalWidth / i.naturalHeight || 16 / 9); i.onerror = () => i.remove(); i.src = view.room.picture
  }
  const things = view.objects.map(o => {
    const b = h('button', `cg-thing k-${o.kind}${o.open ? '' : ' locked'}`, stage)
    b.type = 'button'; b.dataset.id = o.id; b.disabled = !o.open
    const [x, y, w, hgt] = o.box
    Object.assign(b.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hgt * 100 + '%' })
    h('b', '', b, o.label || o.kind)
    if (!o.open) h('small', '', b, o.reason)
    b.onclick = () => use(o.id)
    return b
  })
  things.find(b => !b.disabled)?.focus({ preventScroll: true })
  return {
    key(e) {
      if (!/^[1-9]$/.test(e.key)) return false
      const b = things[+e.key - 1]
      if (b && !b.disabled) b.click()
      return true
    },
    stop() { root.remove() },
  }
}

export function fillScreen(box, name, { state, data, cards }) {
  h('h3', '', box, screenName('screen:' + name) || 'Screen')
  const list = h('div', 'cg-screen s-' + name, box)
  const pictures = entries => {
    const row = h('div', 'cg-screencards', list)
    for (const e of entries) { const i = h('img', '', row); i.src = cards[e.id].img; i.alt = cards[e.id].name; i.title = cards[e.id].name }
    if (!entries.length) h('p', '', list, 'Nothing here.')
  }
  if (name === 'deck') {
    if (hasDecks(data)) h('p', '', list, deckName(data, state.deckId || 'main'))
    pictures(state.deck)
  } else if (name === 'purge') pictures(state.purged)
  else if (name === 'map') {
    // only where the player has been and is: never what comes later
    const ol = h('ol', '', list)
    for (const x of state.history) h('li', '', ol, x.title || x.name || x.speaker || (x.type === 'fight' ? 'An election' : 'A step'))
    h('li', 'here', ol, `${boxAt(data, state.node)?.title || 'Here'} (you are here)`)
  } else if (name === 'rules') list.innerHTML = (0, eval)('typeof RULES_HTML !== "undefined" ? RULES_HTML : "<p>The rules are on the start menu.</p>"')
  else h('p', '', list, 'Nothing is here yet.')
}
