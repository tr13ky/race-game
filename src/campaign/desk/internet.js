// The internet on Jim's computer: an online encyclopedia of our own. The player types, gets the links set for those words,
// and follows links from page to page. The rules are story.js (desktop, search, readPage); this draws them.
// Also used alone by the campaign editor's "Try it", so it styles itself (internet.css) and needs nothing of the desk.
import './internet.css'
import { h, button } from './dom.js'
import { desktop, search } from '../story.js'
import { siteOf, searchesOf, blocksOf } from '../data.js'

const INK = '#1d2733'
// our own mark: a globe that is a robot's head
export const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
<path d="M32 13V5"/><circle cx="32" cy="4.5" r="3" fill="#e2483d"/><rect x="2.5" y="28" width="7" height="15" rx="3" fill="#aebccb"/><rect x="54.5" y="28" width="7" height="15" rx="3" fill="#aebccb"/>
<circle cx="32" cy="36" r="24" fill="#dce9f5"/><path d="M32 12C18 24 18 48 32 60C46 48 46 24 32 12M10 26H54M10 48H54" stroke-width="1.7" stroke="#5d7894"/>
<rect x="15" y="27" width="34" height="18" rx="9" fill="${INK}"/><circle cx="24.5" cy="36" r="4" fill="#7df3d0" stroke="none"/><circle cx="39.5" cy="36" r="4" fill="#7df3d0" stroke="none"/></svg>`
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
const BACK = icon('M20 12H5M11 5l-7 7 7 7'), FORWARD = icon('M4 12h15M13 5l7 7-7 7'), HOME = icon('M4 11l8-7 8 7M6 10v10h12V10'), GLASS = icon('M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5L20 20')

const letter = c => !!c && /[\p{L}\p{N}]/u.test(c)
// where a title first stands as words of its own in the text, or -1
function mention(text, title) {
  const low = text.toLowerCase(), t = title.toLowerCase()
  for (let i = low.indexOf(t); i >= 0 && t; i = low.indexOf(t, i + 1)) if (!letter(low[i - 1]) && !letter(low[i + t.length])) return i
  return -1
}
const slugOf = title => encodeURIComponent(String(title || 'page').trim().replace(/\s+/g, '_'))

// get() -> { data, state }; read(id) -> the notes of what reading it changed.
// The window keeps the page it is on and the way there, until reset().
export function internet(body, { get, read }) {
  body.replaceChildren()
  const web = h('div', 'cgn', body)
  const bar = h('div', 'cgn-bar', web)
  const nav = (cls, label, svg, run) => { const b = button(cls, bar, null, run); b.innerHTML = svg; b.title = label; b.setAttribute('aria-label', label); return b }
  const back = nav('cgn-back', 'Back', BACK, () => step(-1))
  const forward = nav('cgn-forward', 'Forward', FORWARD, () => step(1))
  nav('cgn-home', 'Home', HOME, () => go({ type: 'home' }))
  const address = searchForm(bar, 'cgn-addr', 'Type a word', 'Address and search')
  const view = h('div', 'cgn-view', web)
  let trail = [{ type: 'home' }], at = 0, shown = null
  // each page on the way keeps its place, also while the window is closed
  view.addEventListener('scroll', () => { if (shown && view.clientHeight) shown.top = view.scrollTop })

  function searchForm(parent, cls, placeholder, label, words) {
    const form = h('form', cls, parent); form.setAttribute('role', 'search')
    const field = h('input', '', form)
    field.type = 'text'; field.placeholder = placeholder; field.setAttribute('aria-label', label); field.autocomplete = 'off'; field.spellcheck = false; field.enterKeyHint = 'search'
    field.setAttribute('autocapitalize', 'off')
    const b = h('button', '', form, words); b.type = 'submit'
    if (!words) { b.innerHTML = GLASS; b.setAttribute('aria-label', 'Search') }
    form.onsubmit = e => {
      e.preventDefault()
      const q = field.value.trim()
      // pressing Enter on the address of the page you are on does nothing
      if (!q) return field.focus()
      if (field.dataset.address !== q) { field.blur(); go({ type: 'results', q }) }
    }
    // the on-screen keyboard takes half a phone: keep the box in sight
    field.onfocus = () => { if (field.dataset.address) field.select(); setTimeout(() => field.scrollIntoView({ block: 'nearest' }), 250) }
    return { form, field }
  }
  function go(entry) {
    const now = trail[at]
    if (entry.type === now.type && entry.id === now.id && entry.q === now.q) return draw()
    trail = [...trail.slice(0, at + 1), entry].slice(-60); at = trail.length - 1
    draw()
  }
  function step(by) { if (!trail[at + by]) return; at += by; draw() }
  function openPage(id) {
    const notes = read(id) || []
    go({ type: 'page', id, ...(notes.length ? { notes } : {}) })
  }

  // what can be seen now: pages open to the player, and which have been read
  function world() {
    const { data, state } = get()
    const open = new Map(data.desktop && !state.pending ? desktop(state).pages.map(p => [p.id, p]) : [])
    return { data, state, open, page: id => (open.has(id) ? data.desktop.pages.find(p => p.id === id) : null), site: siteOf(data) }
  }
  function link(w, parent, id, text, cls = '') {
    const a = h('a', `cgn-link ${w.open.get(id)?.read ? 'visited' : ''} ${cls}`.trim(), parent, text)
    a.href = '#'; a.dataset.page = id
    a.onclick = e => { e.preventDefault(); openPage(id) }
    return a
  }
  // the text with the first mention of each page in `want` made a link; those found are taken out of `want`
  function linked(w, parent, text, want) {
    for (;;) {
      let best = null
      for (const [id, title] of want) {
        const i = mention(text, title)
        if (i >= 0 && (!best || i < best.i || (i === best.i && title.length > best.title.length))) best = { i, id, title }
      }
      if (!best) break
      parent.append(text.slice(0, best.i))
      link(w, parent, best.id, text.slice(best.i, best.i + best.title.length))
      want.delete(best.id)
      text = text.slice(best.i + best.title.length)
    }
    parent.append(text)
  }
  const brand = (w, parent, cls) => {
    const b = h('div', 'cgn-brand ' + cls, parent)
    h('i', 'cgn-logo', b).innerHTML = LOGO
    h('b', '', b, w.site.name)
    if (w.site.tagline) h('small', '', b, w.site.tagline)
    return b
  }
  // the strip over the results, and over an article where there is no room for the column at the side
  const head = (w, parent) => {
    const top = h('div', 'cgn-head', parent)
    const home = button('cgn-mini', top, null, () => go({ type: 'home' }))
    h('i', 'cgn-logo', home).innerHTML = LOGO; h('b', '', home, w.site.name)
    return top
  }

  function startPage(w) {
    const start = h('div', 'cgn-start', view)
    brand(w, start, 'big')
    if (searchesOf(w.data).length) {
      searchForm(start, 'cgn-big', 'Search ' + w.site.name, 'Search ' + w.site.name, 'Search')
      return
    }
    // a campaign with no searches lists its pages
    const list = h('ul', 'cgn-all', start)
    for (const p of w.open.values()) link(w, h('li', '', list), p.id, p.title || 'Untitled')
    if (!w.open.size) h('p', 'cgn-none', start, 'There are no articles yet.')
  }
  function results(w, q) {
    const top = head(w, view)
    searchForm(top, 'cgn-big small', 'Search ' + w.site.name, 'Search ' + w.site.name, 'Search').field.value = q
    const main = h('div', 'cgn-results', view)
    h('h1', '', main, 'Search results')
    const found = w.data.desktop && !w.state.pending ? search(w.state, q) : []
    if (!found.length) {
      h('p', 'cgn-none', main, `No results for "${q}".`)
      h('p', 'cgn-hint', main, 'Check the spelling, or try other words.')
      return
    }
    h('p', 'cgn-count', main, `${found.length} ${found.length === 1 ? 'article' : 'articles'} for "${q}"`)
    const list = h('ol', '', main)
    for (const r of found) {
      const li = h('li', '', list)
      link(w, li, r.id, r.title || 'Untitled', 'cgn-hit')
      h('p', 'cgn-preview', li, r.preview)
    }
  }
  function article(w, p, notes) {
    const wrap = h('div', 'cgn-wiki', view)
    const side = h('nav', 'cgn-side', wrap); side.setAttribute('aria-label', w.site.name)
    brand(w, side, '')
    button('cgn-main', side, 'Main page', () => go({ type: 'home' }))
    const art = h('article', 'cgn-article', wrap)
    head(w, art)
    h('div', 'cgn-tabs', art).append(h('span', '', null, 'Article'))
    h('h1', '', art, p.title || 'Untitled')
    if (notes?.length) h('p', 'cgn-changed', art, notes.join(', '))
    // the links chosen for this page that are open now
    const links = (p.links || []).filter(id => id !== p.id && w.page(id)).map(id => [id, (w.page(id).title || '').trim() || 'Untitled'])
    const unsaid = new Set(links.map(l => l[0]))
    if (p.note?.trim()) {
      const want = new Map(links), note = h('p', 'cgn-note', art)
      linked(w, note, p.note.trim(), want)
      for (const [id] of links) if (!want.has(id)) unsaid.delete(id)
    }
    const facts = (p.facts || []).filter(f => f.name.trim() || f.value.trim())
    if (p.image || facts.length) {
      const box = h('aside', 'cgn-info', art)
      h('h2', '', box, p.title || 'Untitled')
      if (p.image) {
        const fig = h('figure', '', box), i = h('img', '', fig)
        i.alt = p.caption?.trim() || p.title || ''; i.onerror = () => fig.remove(); i.src = p.image
        if (p.caption?.trim()) h('figcaption', '', fig, p.caption.trim())
      }
      if (facts.length) {
        const table = h('dl', '', box)
        for (const f of facts) { const row = h('div', '', table); h('dt', '', row, f.name); h('dd', '', row, f.value) }
      }
    }
    const blocks = blocksOf(p.body), heads = blocks.filter(b => b.head)
    const want = new Map(links), made = []
    // the contents box stands before the first heading
    const contents = () => {
      const toc = h('div', 'cgn-toc', art)
      h('b', '', toc, 'Contents')
      const list = h('ol', '', toc)
      heads.forEach((b, n) => {
        const a = h('a', '', h('li', '', list), b.head); a.href = '#'
        // only the article moves: scrollIntoView would push the desk around it too
        a.onclick = e => { e.preventDefault(); if (made[n]) view.scrollTop += made[n].getBoundingClientRect().top - view.getBoundingClientRect().top }
      })
    }
    let boxed = false
    for (const b of blocks) {
      if (!b.head) { linked(w, h('p', '', art), b.text, want); continue }
      if (heads.length >= 3 && !boxed) { contents(); boxed = true }
      made.push(h('h2', '', art, b.head))
    }
    for (const [id] of links) if (!want.has(id)) unsaid.delete(id)
    const also = links.filter(([id]) => unsaid.has(id))
    if (also.length) {
      h('h2', 'cgn-also', art, 'See also')
      const list = h('ul', '', art)
      for (const [id, title] of also) link(w, h('li', '', list), id, title)
    }
  }
  function draw() {
    const w = world()
    let entry = trail[at]
    // a page that is not open any more shows the start page in its place
    const page = entry.type === 'page' ? w.page(entry.id) : null
    if (entry.type === 'page' && !page) entry = { type: 'home' }
    const same = shown === trail[at], top = trail[at].top || 0
    const typed = same ? view.querySelector('input')?.value : null
    view.replaceChildren()
    web.dataset.at = entry.type
    web.setAttribute('aria-label', w.site.name)
    if (entry.type === 'results') results(w, entry.q)
    else if (page) article(w, page, entry.notes)
    else startPage(w)
    if (typed) view.querySelector('input').value = typed
    const url = `${slugOf(w.site.name).toLowerCase()}.bot`
    const shows = entry.type === 'results' ? entry.q : page ? `${url}/${slugOf(page.title)}` : ''
    address.field.value = shows; address.field.dataset.address = page ? shows : ''
    back.disabled = !at; forward.disabled = at >= trail.length - 1
    shown = trail[at]
    view.scrollTop = top
  }
  draw()
  return {
    draw,
    // the start page, keeping the way there
    home: () => go({ type: 'home' }),
    reset() { trail = [{ type: 'home' }]; at = 0; shown = null; draw() },
    // ready to type, where there is a real keyboard (on a phone it would cover the page)
    focus() {
      if (window.matchMedia?.('(pointer: fine)').matches) view.querySelector('.cgn-start input')?.focus({ preventScroll: true })
    },
  }
}
