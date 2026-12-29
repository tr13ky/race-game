// Jim's computer, as far as the game needs it until its look is made: a plain window with a button for each app. It is
// behind showDesktop() so it can be replaced whole; the rules are story.js (desktop, readPage, openChat) and only
// campaign.js uses it.
//   showDesktop(parent, { app, get, see, read, chat, opponent, onClose }) -> { el, close() }
//     get() -> { state, data, apps, pages, chats }   see(appId)   read(pageId) -> { page, notes }   chat(chatId): leaves the computer
import './desktop.css'
import { appName, boxAt, pageText } from './data.js'

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
const button = (parent, cls, label, run) => { const b = h('button', cls, parent, label); b.type = 'button'; if (run) b.onclick = run; return b }

export function showDesktop(parent, { app, get, see, read, chat, opponent, onClose }) {
  const behind = [...parent.children].map(e => [e, e.inert])
  for (const [e] of behind) e.inert = true
  const root = h('div', 'cg-desk', parent)
  const win = h('div', 'cg-deskwin', root)
  win.setAttribute('role', 'dialog'); win.setAttribute('aria-modal', 'true'); win.setAttribute('aria-label', "Jim's computer")
  const head = h('div', 'cg-deskhead', win)
  h('b', '', head, "Jim's computer")
  const x = button(head, 'cg-x', '\u00d7', () => close()); x.setAttribute('aria-label', 'Close the computer')
  const dock = h('div', 'cg-dock', win), body = h('div', 'cg-deskbody', win)
  const first = get().apps
  let at = first.find(a => a.id === app)?.id || first.find(a => a.fresh)?.id || first[0]?.id || null
  let open = null   // { id, notes }: the internet page being read

  function close() {
    if (!root.isConnected) return
    root.remove()
    for (const [e, was] of behind) e.inert = was
    onClose?.()
  }
  function choose(id) {
    at = id; open = null
    see(id)
    draw()
    dock.querySelector(`[data-app="${id}"]`)?.focus({ preventScroll: true })
  }
  function draw() {
    const now = get()
    dock.replaceChildren(); body.replaceChildren()
    for (const a of now.apps) {
      const b = button(dock, 'cg-app' + (a.fresh ? ' fresh' : ''), appName(a.id), () => choose(a.id))
      b.dataset.app = a.id; b.setAttribute('aria-pressed', String(a.id === at))
      if (a.fresh) b.setAttribute('aria-label', `${appName(a.id)}, something new`)
    }
    const a = now.apps.find(x => x.id === at)
    if (a) VIEWS[a.id](now, a)
  }
  const note = text => h('p', 'cg-desknote', body, text)
  const VIEWS = {
    webcam({ state, data }, a) {
      const room = boxAt(data, a.to)?.room
      if (!room) return note('No room to show.')
      h('h3', '', body, room.name || 'The room')
      if (room.picture) { const i = h('img', 'cg-deskpic', body); i.src = room.picture; i.alt = ''; i.onerror = () => i.remove() }
      if (state.node === a.to) button(body, 'cg-go cg-deskback', 'Look around the room', close)
      else note('You are not in this room.')
    },
    prompt({ state, data }) {
      const node = boxAt(data, state.node)
      if (!node) return note('Nothing right now.')
      h('h3', '', body, node.type === 'fight' ? `An election against ${opponent(node).name}` : node.speaker || node.title || 'Now')
      const pages = node.type === 'puzzle' ? node.intro : node.type === 'fight' || node.type === 'room' ? [] : node.text
      for (const p of pages || []) if (pageText(p).trim()) h('p', '', body, pageText(p))
      button(body, 'cg-go cg-deskback', 'Back to the story', close)
    },
    map({ state, data }) {
      const ol = h('ol', 'cg-deskmap', body)
      for (const s of state.history) h('li', '', ol, s.title || s.name || s.speaker || (s.type === 'fight' ? 'An election' : 'A step'))
      const node = boxAt(data, state.node)
      h('li', 'here', ol, `${node ? node.title || (node.type === 'fight' ? opponent(node).name : 'Next') : 'The end'} (next)`)
    },
    internet({ data, pages }) {
      if (!pages.length) return note('No pages yet.')
      const cols = h('div', 'cg-deskcols', body), list = h('div', 'cg-desklist', cols), shown = h('article', 'cg-deskpage', cols)
      for (const p of pages) {
        const b = button(list, 'cg-desklink' + (p.read ? '' : ' fresh'), p.title || 'Untitled', () => {
          open = { id: p.id, notes: read(p.id).notes }
          draw()
          body.querySelector(`[data-page="${p.id}"]`)?.focus({ preventScroll: true })
        })
        b.dataset.page = p.id; b.setAttribute('aria-pressed', String(open?.id === p.id))
      }
      const page = open && data.desktop.pages.find(p => p.id === open.id)
      if (!page) return h('p', 'cg-desknote', shown, 'Choose a page.')
      h('h3', '', shown, page.title || 'Untitled')
      if (page.image) { const i = h('img', 'cg-deskpic', shown); i.src = page.image; i.alt = ''; i.onerror = () => i.remove() }
      for (const t of page.body) h('p', '', shown, t)
      if (open.notes.length) h('p', 'cg-changed', shown, open.notes.join(', '))
    },
    chat({ chats }) {
      if (!chats.length) return note('Nobody to talk to yet.')
      const list = h('div', 'cg-desklist wide', body)
      for (const c of chats) {
        const b = button(list, 'cg-desklink' + (c.read ? '' : ' fresh'), c.title || 'Untitled', () => chat(c.id))
        b.dataset.chat = c.id
      }
    },
  }
  if (at) see(at)
  draw()
  ;(dock.querySelector('[aria-pressed="true"]') || x).focus({ preventScroll: true })
  return { el: root, close }
}
