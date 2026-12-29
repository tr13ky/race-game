// Jim's computer (data.desktop): which icons the dock has, the internet window and the bot chat's list of conversations.
// The rules are story.js (desktop, seeApp, readPage, openChat); this only draws what they say is open.
import { h, button } from './dom.js'
import { desktop } from '../story.js'
import { boxAt, pageSpeaker } from '../data.js'
import { faceOf } from '../faces.js'
import { cpapThumb, cpapDiagram } from './art/cpap.js'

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
const cpap = p => /cpap/i.test(p.title || '')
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
        if (!p.image && cpap(p)) h('i', 'cgd-cpap', b).innerHTML = cpapThumb()
        else picture(b, '', p.image)
        h('b', '', b, p.title || 'Untitled')
      }
      return
    }
    h('h3', '', page, full.title || 'Untitled')
    if (notes.length) h('p', 'cg-changed', page, notes.join(', '))
    if (!full.image && cpap(full)) h('div', 'cgd-diagram', page).innerHTML = cpapDiagram()
    else picture(page, 'cgd-pageimg', full.image)
    for (const t of [full.body].flat()) if (t) h('p', '', page, t)
    page.scrollTop = 0
  }
  draw()
  return { draw, home() { open = null; draw() } }
}

// The bot chat: the bots met in conversations so far, down the side.
export function seenBots(data, state) {
  const names = new Set()
  const add = node => {
    if (node?.type !== 'scene' || node.style !== 'chat') return
    for (const p of node.text) { const n = pageSpeaker(p) || node.speaker; if (n) names.add(n) }
  }
  for (const x of state.history) if (x.type === 'scene') add(boxAt(data, x.node))
  const talks = data.desktop?.apps.find(a => a.id === 'chat')?.chats || []
  for (const c of talks) if (state.read?.includes('chat:' + c.id)) add(boxAt(data, c.to))
  return [...names]
}
export function botList(body, names, ink) {
  const list = body.querySelector(':scope>.cgd-bots') || h('div', 'cgd-bots', body)
  const add = name => {
    if ([...list.children].some(c => c.dataset.name === name)) return
    const b = h('div', 'cgd-bot', list); b.dataset.name = name
    b.setAttribute('role', 'img'); b.setAttribute('aria-label', name)
    faceOf(name, 'cgd-face', b)
    ink?.(b)
  }
  names.forEach(add)
  return add
}
// The conversations there are, when none is running.
export function chatList(body, chats, start) {
  body.querySelector(':scope>.cgd-chats')?.remove()
  const list = h('div', 'cgd-chats', body)
  for (const c of chats) {
    const b = button('cgd-convo' + (c.read ? '' : ' fresh'), list, null, () => start(c.id))
    b.dataset.chat = c.id
    faceOf(c.title, 'cgd-bothead', b)
    h('b', '', b, c.title || 'Untitled')
  }
}
