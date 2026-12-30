// Jim's computer (data.desktop): which icons the dock has and the bot chat's list of conversations (the internet window is internet.js).
// The rules are story.js (desktop, seeApp, readPage, openChat); this only draws what they say is open.
import { h, button } from './dom.js'
import { desktop } from '../story.js'
import { boxAt, pageSpeaker } from '../data.js'
import { faceOf } from '../faces.js'

// a campaign without a desktop has the three windows the story itself needs
export function computer(data, state) {
  if (!data?.desktop) return { apps: ['webcam', 'prompt', 'map'].map(id => ({ id, to: null, fresh: false })), pages: [], chats: [] }
  const d = desktop(state)
  // nothing can be looked up while cards are waiting to be purged
  return state.pending ? { apps: d.apps.filter(a => a.id !== 'internet' && a.id !== 'chat'), pages: [], chats: [] } : d
}

export { internet } from './internet.js'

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
