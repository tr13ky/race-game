// The side panel "Jim's computer": which apps he has, the internet pages and the conversations.
import * as D from './data.js'
import { h, btn, select, plural } from './editor-dom.js'
import { effectRows, condEditor } from './editor-rows.js'

const ABOUT = {
  webcam: 'Jim and his room',
  prompt: 'The current step of the story',
  map: 'The stops played and the next one',
  internet: 'The internet pages below',
  chat: 'The conversations below',
}
const rooms = data => Object.entries(data.rooms || {}).map(([k, r], i) => [D.ROOM + k, r.name || `Room ${i + 1}`])

// what "Turn on" gives: the webcam only when there is a room to look at
export const freshDesktop = data => ({ apps: [...(D.hasRooms(data) ? ['webcam'] : []), 'prompt', 'map'].map(D.newApp), pages: [] })

function move(E, list, i, by) { list.splice(i + by, 0, ...list.splice(i, 1)); E.changed() }
function arrows(E, parent, list, i, what) {
  const up = btn('ce-link', parent, 'up', () => move(E, list, i, -1), `Move ${what} up`); up.disabled = !i
  const down = btn('ce-link', parent, 'down', () => move(E, list, i, 1), `Move ${what} down`); down.disabled = i === list.length - 1
}
function input(E, parent, label, value, key, set, placeholder) {
  const t = h('input', 'ce-wide', parent); t.value = value; t.placeholder = placeholder; t.dataset.f = key; t.setAttribute('aria-label', label)
  t.oninput = () => { set(t.value); E.changed({ redraw: false, coalesce: key }) }
  return t
}
const onlyIf = (E, parent, item, key) => condEditor(E, parent, item.if, v => { item.if = v || null }, key)

function apps(E, body, desk) {
  const have = desk.apps
  const list = [...have, ...D.APPS.map(a => a[0]).filter(id => !have.some(a => a.id === id)).map(id => ({ id, off: true }))]
  let dragged = null
  for (const a of list) {
    const card = h('div', 'ce-card ce-app' + (a.off ? ' off' : ''), body); card.dataset.app = a.id
    const top = h('div', 'ce-row', card), i = have.indexOf(a)
    const l = h('label', 'ce-check ce-appname', top), k = h('input', '', l); k.type = 'checkbox'; k.checked = !a.off
    h('b', '', l, D.appName(a.id))
    h('small', 'ce-hint', top, ABOUT[a.id])
    k.onchange = () => {
      if (k.checked) desk.apps.push(D.newApp(a.id))
      else desk.apps.splice(i, 1)
      E.changed()
      if (!k.checked && a.chats?.length) E.say(`Bot chat removed, with its ${plural(a.chats.length, 'conversation')}.`, false, { undo: true })
    }
    if (a.off) continue
    h('span', 'ce-sp', top)
    arrows(E, top, have, i, D.appName(a.id))
    // or drag it onto another one
    card.draggable = true
    card.ondragstart = e => { if (e.target !== card) return; dragged = i; e.dataTransfer.setData('text/plain', a.id) }
    card.ondragover = e => { if (dragged !== null) e.preventDefault() }
    card.ondrop = e => { e.preventDefault(); if (dragged !== null && dragged !== i) { have.splice(i, 0, ...have.splice(dragged, 1)); E.changed() } dragged = null }
    card.ondragend = () => { dragged = null }
    if (a.id === 'webcam') {
      const row = h('div', 'ce-goto', card)
      h('span', 'ce-word', row, 'Shows')
      const gone = a.to && !rooms(E.data).some(r => r[0] === a.to)
      select('ce-to', row, [['', 'The room the player is in'], ...rooms(E.data), ...(gone ? [[a.to, 'A room that was deleted']] : [])], a.to || '',
        v => { if (v) a.to = v; else delete a.to; E.changed() }, 'Which room the webcam shows').dataset.a = 'webcam-room'
    }
    onlyIf(E, card, a, `desk:app:${a.id}`)
  }
}

function pages(E, body, desk, { pictureRow }) {
  desk.pages.forEach((p, i) => {
    const card = h('div', 'ce-card', body); card.dataset.page = p.id
    const top = h('div', 'ce-lhead', card)
    h('b', '', top, `Page ${i + 1}`)
    arrows(E, top, desk.pages, i, `page ${i + 1}`)
    btn('ce-link', top, 'Remove', () => { desk.pages.splice(i, 1); E.changed(); E.say('Page removed.', false, { undo: true }) }, `Remove page ${i + 1}`).dataset.a = 'remove-netpage'
    input(E, card, `Title of page ${i + 1}`, p.title, `desk:title:${p.id}`, v => { p.title = v }, 'Title')
    pictureRow(E, card, p.image, 'Picture', v => { p.image = v })
    const t = h('textarea', 'ce-wide', card); t.rows = 4; t.value = p.body.join('\n\n'); t.placeholder = 'What the page says. An empty line starts a new paragraph.'
    t.dataset.f = `desk:body:${p.id}`; t.setAttribute('aria-label', `Text of page ${i + 1}`)
    t.oninput = () => { p.body = t.value.split(/\n\s*\n/).filter(x => x.trim()); E.changed({ redraw: false, coalesce: `desk:body:${p.id}` }) }
    onlyIf(E, card, p, `desk:page:${p.id}`)
    h('span', 'ce-word', card, 'Reading it changes (once, the first time)')
    effectRows(E, card, p, `desk:eff:${p.id}`, { without: ['purge'] })
  })
  btn('ce-btn go', body, '+ Add page', () => {
    const p = D.newPage(E.data)
    desk.pages.push(p); E.changed(); E.focus(`[data-f="desk:title:${p.id}"]`)
  }).dataset.a = 'add-netpage'
}

function chats(E, body, app) {
  const scenes = () => E.boxOptions().filter(([id]) => E.data.nodes[id]?.type === 'scene')
  app.chats.forEach((c, i) => {
    const card = h('div', 'ce-card', body); card.dataset.chat = c.id
    const top = h('div', 'ce-lhead', card)
    h('b', '', top, `Conversation ${i + 1}`)
    arrows(E, top, app.chats, i, `conversation ${i + 1}`)
    btn('ce-link', top, 'Remove', () => { app.chats.splice(i, 1); E.changed(); E.say('Conversation removed. Its scene stays on the map.', false, { undo: true }) }, `Remove conversation ${i + 1}`).dataset.a = 'remove-chat'
    input(E, card, `Title of conversation ${i + 1}`, c.title, `desk:chat:${c.id}`, v => { c.title = v }, 'Title, for example who it is with')
    const row = h('div', 'ce-goto', card)
    h('span', 'ce-word', row, 'Goes to')
    const gone = c.to && !E.data.nodes[c.to]
    const s = select('ce-to', row, [['', 'No scene yet'], ...scenes(), ...(gone ? [[c.to, 'A scene that was deleted']] : []), ['\u0000new', 'New chat scene\u2026']], c.to || '', v => {
      if (v !== '\u0000new') { c.to = v || null; return E.changed() }
      s.value = c.to || ''
      E.newChatScene(c)
    }, 'The scene this conversation opens')
    s.dataset.a = 'chat-to'
    if (c.to && !gone) btn('ce-btn small', row, 'Open', () => E.openNode(c.to), 'Show that scene')
    onlyIf(E, card, c, `desk:if:${c.id}`)
    const l = h('label', 'ce-check', card), k = h('input', '', l); k.type = 'checkbox'; k.checked = c.once; k.dataset.a = 'once'
    h('span', '', l, 'Only once: it is gone after it has been opened')
    k.onchange = () => { c.once = k.checked; E.changed() }
  })
  btn('ce-btn go', body, '+ Add conversation', () => {
    const c = D.newChat(E.data)
    app.chats.push(c); E.changed(); E.focus(`[data-f="desk:chat:${c.id}"]`)
  }).dataset.a = 'add-chat'
  h('p', 'ce-hint', body, 'When a conversation reaches "Nowhere yet", the player is back at the computer. Leading to another chat scene carries the conversation on; leading anywhere else moves the story there.')
}

export function desktopPanel(E, parent, { section, pictureRow }) {
  const head = h('div', 'ce-phead', parent)
  const line = h('div', 'ce-row', head)
  h('h3', '', line, "Jim's computer"); h('span', 'ce-sp', line)
  btn('ce-x', line, '\u00d7', () => E.openNode(null), 'Close this panel')
  const body = h('div', 'ce-pbody', parent)
  const desk = E.data.desktop
  if (!desk) {
    h('p', 'ce-hint', body, 'This campaign has no computer. With it the player gets a Computer button between fights, with the apps you choose: the room, the story step, the map, internet pages and conversations.')
    btn('ce-btn go', body, "Turn on Jim's computer", () => { E.data.desktop = freshDesktop(E.data); E.changed() }).dataset.a = 'desk-on'
    return
  }
  E.problemsAt(body, null, { desk: true })
  const a = section(E, body, 'apps', 'Apps', plural(desk.apps.length, 'app'), { open: true, hint: 'Tick the apps he has. They show in this order; drag one or use up and down. An app whose "Only if" is not met is not shown at all.' })
  if (a) apps(E, a, desk)
  const p = section(E, body, 'pages', 'Internet pages', desk.pages.length ? plural(desk.pages.length, 'page') : 'none', { open: true })
  if (p) pages(E, p, desk, { pictureRow })
  const chat = desk.apps.find(x => x.id === 'chat')
  const c = section(E, body, 'chats', 'Conversations', chat?.chats.length ? String(chat.chats.length) : 'none', { open: true })
  if (c) {
    if (chat) chats(E, c, chat)
    else h('p', 'ce-note', c, 'Tick "Bot chat" above to add conversations.')
  }
  btn('ce-btn danger', body, 'Turn off', () => {
    delete E.data.desktop; E.changed()
    E.say("Jim's computer is off. The chat scenes stay on the map.", false, { undo: true })
  }).dataset.a = 'desk-off'
}
