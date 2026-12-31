// The side panel "Jim's computer": which apps he has, the internet (its name, the searches and the pages) and the
// conversations.
import * as D from './data.js'
import * as S from './story.js'
import { h, btn, select, plural } from './editor-dom.js'
import { effectRows, condEditor, flagSelect } from './editor-rows.js'
import { internet } from './desk/internet.js'

const ABOUT = {
  webcam: 'Jim and his room',
  prompt: 'The current step of the story',
  map: 'The stops played and the next one',
  internet: 'The searches and pages below',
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
  // for the rooms too, so it is here whether or not the webcam is ticked
  const row = h('div', 'ce-goto', body)
  h('span', 'ce-word', row, 'Webcam goes dark after this unlock')
  const s = flagSelect(E, row, desk.webcamDarkAfter, v => { if (v) desk.webcamDarkAfter = v; else delete desk.webcamDarkAfter; E.changed() }, 'Never')
  s.dataset.a = 'webcam-dark'; s.setAttribute('aria-label', 'Webcam goes dark after this unlock')
}

const titleOf = p => p?.title.trim() || 'Untitled page'
const wordList = x => (x.words.length ? x.words.join(', ') : 'no words yet')

// the name over the internet, and a look at it as the player has it
function website(E, body, desk) {
  const site = () => (desk.site ||= { ...D.SITE })
  const now = desk.site || D.SITE
  h('span', 'ce-word', body, 'Name')
  input(E, body, 'Website name', now.name, 'desk:site:name', v => { site().name = v }, D.SITE.name)
  h('span', 'ce-word', body, 'Line under the name')
  input(E, body, 'Line under the website name', now.tagline, 'desk:site:tagline', v => { site().tagline = v }, 'Nothing under the name')
  btn('ce-btn', body, 'Try it', () => tryIt(E), 'Open the internet on its own and search it').dataset.a = 'try-net'
}
// the internet alone, on a copy of the campaign: everything that can be unlocked is, and nothing it changes is kept
export function tryIt(E) {
  const data = D.clone(E.data)
  data.desktop.apps = [{ id: 'internet', if: null }]
  let state = S.begin(data, 1, { CARDS: E.CARDS, state: { flags: D.flagNames(data) } })
  const m = E.modal('Try the internet', { wide: true })
  h('p', 'ce-hint', m.body, 'Search and click as the player would. Everything that can be unlocked counts as unlocked. Nothing here is kept.')
  const box = h('div', 'ce-try', m.body)
  const net = internet(box, { get: () => ({ data, state }), read: id => { state = S.readPage(state, id).state; return [] } })
  net.focus()
}

// a new page: its title, and a search for that title so the player can find it
function newPage(E, desk, { search = true, done } = {}) {
  const m = E.modal('New page')
  // a form, so that Enter in the box works: the editor keeps key presses to itself
  const form = h('form', 'ce-form', m.body)
  h('span', 'ce-word', form, 'Title')
  const name = h('input', 'ce-wide', form); name.dataset.a = 'name'; name.setAttribute('aria-label', 'Title of the new page')
  let tick = null
  if (search) {
    const l = h('label', 'ce-check', form); tick = h('input', '', l); tick.type = 'checkbox'; tick.checked = true; tick.dataset.a = 'with-search'
    h('span', '', l, 'The player can find it by searching for its title')
  }
  const row = h('div', 'ce-row end', form)
  btn('ce-btn', row, 'Cancel', m.close)
  form.onsubmit = e => {
    e.preventDefault()
    const p = D.newPage(E.data)
    p.title = name.value.trim()
    desk.pages.push(p)
    const word = p.title.toLowerCase()
    if (tick?.checked && word && !D.searchesOf(E.data).some(x => x.words.some(w => S.plainWords(w) === S.plainWords(word)))) {
      const x = D.newSearch(E.data)
      x.words = [word]; x.results = [p.id]
      ;(desk.searches ||= []).push(x)
    }
    m.close()
    done?.(p)
    E.changed()
    if (!done) E.focus(`[data-f="desk:title:${p.id}"]`)
  }
  const make = btn('ce-btn go', row, 'Create page'); make.type = 'submit'; make.dataset.a = 'confirm'
  name.focus()
}

// an ordered list of pages with "+ Add link"; list() is the array as it is, set() makes it
function linkList(E, parent, desk, { list, set, not, search, what }) {
  const box = h('div', 'ce-links', parent)
  const ids = list()
  ids.forEach((id, i) => {
    const page = desk.pages.find(p => p.id === id)
    const row = h('div', 'ce-row ce-linkrow', box); row.dataset.link = id
    h('b', '', row, page ? titleOf(page) : 'A page that was deleted'); h('span', 'ce-sp', row)
    arrows(E, row, ids, i, `link ${i + 1} of ${what}`)
    btn('ce-link', row, '\u00d7', () => { ids.splice(i, 1); E.changed() }, `Take link ${i + 1} off ${what}`).dataset.a = 'remove-link'
  })
  const rest = desk.pages.filter(p => p.id !== not && !ids.includes(p.id))
  const s = select('ce-addlink', box, [['', '+ Add link\u2026'], ...rest.map(p => [p.id, titleOf(p)]), ['\u0000new', 'New page\u2026']], '', v => {
    if (!v) return
    if (v !== '\u0000new') { set([...ids, v]); return E.changed() }
    s.value = ''
    newPage(E, desk, { search, done: p => set([...ids, p.id]) })
  }, `Add a link to ${what}`)
  s.dataset.a = 'add-link'
}

function searches(E, body, desk) {
  const list = desk.searches || []
  list.forEach((x, i) => {
    const card = h('div', 'ce-card', body); card.dataset.search = x.id
    const top = h('div', 'ce-lhead', card)
    h('b', '', top, `Search ${i + 1}`)
    arrows(E, top, list, i, `search ${i + 1}`)
    btn('ce-link', top, 'Remove', () => { list.splice(i, 1); E.changed(); E.say('Search removed. Its pages stay.', false, { undo: true }) }, `Remove search ${i + 1}`).dataset.a = 'remove-search'
    h('span', 'ce-word', card, 'When the player types')
    const chips = h('div', 'ce-row', card)
    x.words.forEach((w, k) => {
      const chip = h('span', 'ce-chip', chips, w); chip.dataset.word = w
      btn('', chip, '\u00d7', () => { x.words.splice(k, 1); E.changed() }, `Remove the words "${w}"`)
    })
    const row = h('form', 'ce-row ce-addword', card)
    const field = h('input', '', row); field.placeholder = 'Words, then press Add'; field.dataset.f = `desk:word:${x.id}`; field.setAttribute('aria-label', `Words for search ${i + 1}`)
    row.onsubmit = e => {
      e.preventDefault()
      const more = field.value.split(',').map(w => w.trim()).filter(w => S.plainWords(w) && !x.words.some(o => S.plainWords(o) === S.plainWords(w)))
      field.value = ''
      if (!more.length) return
      x.words.push(...more); E.changed(); E.focus(`[data-f="desk:word:${x.id}"]`)
    }
    const more = btn('ce-btn small', row, 'Add'); more.type = 'submit'; more.dataset.a = 'add-word'
    h('span', 'ce-word', card, 'These links come up, in this order')
    linkList(E, card, desk, { list: () => x.results, set: v => { x.results = v }, search: false, what: `search ${i + 1}` })
    onlyIf(E, card, x, `desk:search:${x.id}`)
  })
  btn('ce-btn go', body, '+ Add search', () => {
    const x = D.newSearch(E.data)
    ;(desk.searches ||= []).push(x); E.changed(); E.focus(`[data-f="desk:word:${x.id}"]`)
  }).dataset.a = 'add-search'
  btn('ce-btn', body, 'Copy pages from another campaign\u2026', () => copyFrom(E, desk)).dataset.a = 'copy-pages'
}

// how the player gets to a page, in words
function reach(data, p) {
  const by = D.searchesOf(data).filter(x => x.words.length && x.results.includes(p.id)).map(x => x.words[0])
  const from = D.pagesOf(data).filter(q => q.id !== p.id && q.links?.includes(p.id)).map(titleOf)
  if (!D.searchesOf(data).length) return { lost: false, text: 'Listed on the start page' + (from.length ? `; linked from: ${from.join(', ')}` : '') }
  const text = [by.length ? `Found by: ${by.join(', ')}` : '', from.length ? `${by.length ? 'linked' : 'Linked'} from: ${from.join(', ')}` : ''].filter(Boolean).join('; ')
  return D.findable(data).has(p.id) ? { lost: false, text } : { lost: true, text: "The player can't find this page" + (text ? ` (${text})` : '') }
}

function factRows(E, parent, p, i) {
  const box = h('div', 'ce-facts', parent)
  ;(p.facts || []).forEach((f, k) => {
    const row = h('div', 'ce-row ce-fact', box)
    const cell = (part, label) => {
      const t = h('input', '', row); t.value = f[part]; t.placeholder = label; t.dataset.f = `desk:fact:${p.id}:${k}:${part}`; t.setAttribute('aria-label', `${label} of fact ${k + 1}, page ${i + 1}`)
      t.oninput = () => { f[part] = t.value; E.changed({ redraw: false, coalesce: t.dataset.f }) }
    }
    cell('name', 'Name'); cell('value', 'Value')
    btn('ce-link', row, '\u00d7', () => { p.facts.splice(k, 1); E.changed() }, `Remove fact ${k + 1}`).dataset.a = 'remove-fact'
  })
  btn('ce-btn small', box, '+ Add fact', () => { (p.facts ||= []).push({ name: '', value: '' }); E.changed(); E.focus(`[data-f="desk:fact:${p.id}:${p.facts.length - 1}:name"]`) }).dataset.a = 'add-fact'
}

function pages(E, body, desk, { pictureRow }) {
  desk.pages.forEach((p, i) => {
    const card = h('div', 'ce-card', body); card.dataset.page = p.id
    const top = h('div', 'ce-lhead', card)
    h('b', '', top, `Page ${i + 1}`)
    arrows(E, top, desk.pages, i, `page ${i + 1}`)
    btn('ce-link', top, 'Remove', () => {
      desk.pages.splice(i, 1)
      for (const x of desk.searches || []) x.results = x.results.filter(id => id !== p.id)
      for (const q of desk.pages) if (q.links) q.links = q.links.filter(id => id !== p.id)
      E.changed(); E.say('Page removed, and the links to it.', false, { undo: true })
    }, `Remove page ${i + 1}`).dataset.a = 'remove-netpage'
    h('span', 'ce-word', card, 'Title')
    input(E, card, `Title of page ${i + 1}`, p.title, `desk:title:${p.id}`, v => { p.title = v }, 'Title')
    const how = reach(E.data, p)
    h('p', how.lost ? 'ce-note ce-reach' : 'ce-hint ce-reach', card, how.text)
    h('span', 'ce-word', card, 'Small note at the top')
    input(E, card, `Small note at the top of page ${i + 1}`, p.note || '', `desk:note:${p.id}`, v => { p.note = v }, 'Nothing')
    pictureRow(E, card, p.image, 'Picture', v => { p.image = v })
    if (p.image) {
      h('span', 'ce-word', card, 'Words under the picture')
      input(E, card, `Words under the picture of page ${i + 1}`, p.caption || '', `desk:caption:${p.id}`, v => { p.caption = v }, 'Nothing')
    }
    h('span', 'ce-word', card, 'Text')
    const t = h('textarea', 'ce-wide', card); t.rows = 8; t.value = p.body.join('\n\n'); t.placeholder = 'What the page says. An empty line starts a new paragraph.'
    t.dataset.f = `desk:body:${p.id}`; t.setAttribute('aria-label', `Text of page ${i + 1}`)
    const split = () => { p.body = t.value.split(/\n\s*\n/).filter(x => x.trim()) }
    t.oninput = () => { split(); E.changed({ redraw: false, coalesce: `desk:body:${p.id}` }) }
    btn('ce-btn small', card, '+ Heading', () => {
      const before = t.value.trimEnd(), head = 'New heading'
      t.value = `${before}${before ? '\n\n' : ''}# ${head}`
      split(); E.changed()
      // ready to be typed over
      E.focus(`[data-f="desk:body:${p.id}"]`)
      const now = document.activeElement
      now?.setSelectionRange?.(now.value.length - head.length, now.value.length)
    }).dataset.a = 'add-heading'
    h('small', 'ce-hint', card, 'A line that starts with # is a heading.')
    h('span', 'ce-word', card, 'Links on this page')
    linkList(E, card, desk, { list: () => p.links || [], set: v => { p.links = v }, not: p.id, search: true, what: `page ${i + 1}` })
    h('span', 'ce-word', card, 'Facts in the box at the side')
    factRows(E, card, p, i)
    onlyIf(E, card, p, `desk:page:${p.id}`)
    h('span', 'ce-word', card, 'Reading it changes (once, the first time)')
    effectRows(E, card, p, `desk:eff:${p.id}`, { without: ['purge'] })
  })
  btn('ce-btn go', body, '+ Add page', () => newPage(E, desk)).dataset.a = 'add-netpage'
}

// The searches and pages of another campaign, added beside this one's. Nothing already here is changed; a page that is
// here already (the same title, text and picture) is not added twice.
export function copyInternet(desk, from) {
  desk.searches ||= []
  const ids = new Map(), added = { pages: 0, searches: 0 }
  const same = p => JSON.stringify([p.title, p.body, p.image])
  const fresh = []
  for (const p of from.pages) {
    const here = desk.pages.find(q => same(q) === same(p))
    if (here) { ids.set(p.id, here.id); continue }
    const id = desk.pages.some(q => q.id === p.id) ? D.newDeskId([...desk.pages, ...from.pages], 'page') : p.id
    const copy = { ...D.clone(p), id }
    ids.set(p.id, id); desk.pages.push(copy); fresh.push(copy); added.pages++
  }
  const map = list => list.map(id => ids.get(id)).filter(Boolean)
  for (const p of fresh) if (p.links) p.links = map(p.links)
  for (const x of from.searches || []) {
    const copy = { ...D.clone(x), results: map(x.results) }
    const key = y => JSON.stringify([y.words, y.results])
    if (desk.searches.some(y => key(y) === key(copy))) continue
    if (desk.searches.some(y => y.id === copy.id)) copy.id = D.newDeskId(desk.searches, 'search')
    desk.searches.push(copy); added.searches++
  }
  return added
}
function copyFrom(E, desk) {
  const m = E.modal('Copy pages from another campaign')
  const others = E.otherCampaigns().filter(c => c.data.desktop?.pages.length)
  h('p', 'ce-hint', m.body, others.length ? 'Its searches, pages and pictures are added to this campaign. Nothing here is replaced.' : 'No other campaign in your list has internet pages.')
  for (const c of others) {
    btn('ce-btn', m.body, `${c.name} (${plural(c.data.desktop.pages.length, 'page')})`, () => {
      m.close()
      const got = copyInternet(desk, c.data.desktop)
      if (!desk.apps.some(a => a.id === 'internet')) desk.apps.push(D.newApp('internet'))
      E.changed()
      E.say(`Copied ${plural(got.pages, 'page')} and ${got.searches} ${got.searches === 1 ? 'search' : 'searches'} from "${c.name}".`, false, { undo: true })
    }).dataset.campaign = c.id
  }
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
  const count = D.searchesOf(E.data).length
  const w = section(E, body, 'website', 'Website', D.siteOf(E.data).name, { open: false })
  if (w) website(E, w, desk)
  const q = section(E, body, 'searches', 'Searches', count ? String(count) : 'none', { open: true, hint: 'What the player types, and the links that come up. Without any search the start page lists every page.' })
  if (q) searches(E, q, desk)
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
