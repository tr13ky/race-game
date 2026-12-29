// Jim's computer (data.desktop): which icons the dock has, the internet window and the bot chat's list of conversations.
// The rules are story.js (desktop, seeApp, readPage, openChat); this only draws what they say is open.
import { h, button } from './dom.js'
import { desktop } from '../story.js'
import { ROBOT } from '../campaign.js'

// a campaign without a desktop has the three windows the story itself needs
export function computer(data, state) {
  if (!data?.desktop) return { apps: ['webcam', 'prompt', 'map'].map(id => ({ id, to: null, fresh: false })), pages: [], chats: [] }
  const d = desktop(state)
  // nothing can be looked up while cards are waiting to be purged
  return state.pending ? { apps: d.apps.filter(a => a.id !== 'internet' && a.id !== 'chat'), pages: [], chats: [] } : d
}

const picture = (parent, cls, src) => {
  if (!src) return null
  const i = h('img', cls, parent); i.alt = ''; i.onerror = () => i.remove(); i.src = src
  return i
}
const BACK = '<svg viewBox="0 0 34 28" aria-hidden="true"><path d="M30 14H6M15 4L5 14l10 10" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>'

// The internet. get() -> { data, pages }; read(id) -> the notes of what reading it changed. Stays on the page it is on
// when drawn again.
export function internet(body, { get, read }) {
  body.replaceChildren()
  const web = h('div', 'cgd-web', body)
  const bar = h('div', 'cgd-addr', web)
  const back = button('cg-plain cgd-home', bar, null, () => { const was = open; open = null; draw(); find(was)?.focus() })
  back.setAttribute('aria-label', 'Back'); back.innerHTML = BACK
  h('span', '', bar)
  const page = h('div', 'cgd-wpage', web)
  let open = null, notes = []
  const find = id => [...page.querySelectorAll('[data-page]')].find(b => b.dataset.page === id)
  function draw() {
    const { data, pages } = get()
    const full = open && data.desktop?.pages.find(p => p.id === open && pages.some(x => x.id === open))
    back.disabled = !full
    page.replaceChildren()
    page.classList.toggle('one', !!full)
    if (!full) {
      open = null
      const list = h('div', 'cgd-links', page)
      for (const p of pages) {
        const b = button('cgd-link' + (p.read ? ' visited' : ' fresh'), list, null, () => {
          open = p.id
          notes = read(p.id)
          draw()
          back.focus({ preventScroll: true })
        })
        b.dataset.page = p.id
        picture(b, '', p.image)
        h('b', '', b, p.title || 'Untitled')
      }
      return
    }
    h('h3', '', page, full.title || 'Untitled')
    if (notes.length) h('p', 'cg-changed', page, notes.join(', '))
    picture(page, 'cgd-pageimg', full.image)
    for (const t of [full.body].flat()) if (t) h('p', '', page, t)
    page.scrollTop = 0
  }
  draw()
  return { draw, home() { open = null; draw() } }
}

// The bot chat when no conversation is running: the conversations there are.
export function chatList(body, chats, start) {
  body.querySelector(':scope>.cgd-chats')?.remove()
  const list = h('div', 'cgd-chats', body)
  for (const c of chats) {
    const b = button('cgd-convo' + (c.read ? '' : ' fresh'), list, null, () => start(c.id))
    b.dataset.chat = c.id
    const head = h('img', 'cgd-bothead', b); head.alt = ''; head.src = ROBOT
    h('b', '', b, c.title || 'Untitled')
  }
}
