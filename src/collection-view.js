// The collection: every card in the pool with the best finish owned, filters and totals, and a large view to pick what games show.
import './collection-view.css'
import { FINISHES, coins, owned, shownFinish, setShown, totals, onChange } from './collection.js'
import { finishEl, coinIcon } from './finishes.js'

const KEY = 'race.collection'
let current = null
const chosenHere = new Map()   // for when storage is blocked

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
function button(cls, parent, label, onClick) {
  const b = h('button', cls, parent, label); b.type = 'button'
  if (onClick) b.addEventListener('click', onClick)
  return b
}
const best = own => [...FINISHES].reverse().find(f => own[f.key])?.key || null

// What the player picked: null = automatic, 'none' = plain, or a finish key.
function choice(id) {
  try {
    const show = JSON.parse(localStorage.getItem(KEY))?.show
    if (show) return show[id] || null
  } catch (e) { /* blocked or corrupt */ }
  return chosenHere.get(id) || null
}

export function openCollection({ onClose } = {}) {
  if (current) return current
  const ac = new AbortController(), signal = ac.signal
  const CARDS = (0, eval)('CARDS')
  const ids = Object.keys(CARDS).filter(id => !CARDS[id].token && !CARDS[id].campaign).sort((a, b) => CARDS[a].name.localeCompare(CARDS[b].name, 'en', { numeric: true }))
  const opener = document.activeElement
  const setup = document.getElementById('ui-setup'), wasInert = setup?.inert
  let status = 'all', finish = '', query = '', detail = null, closed = false

  const root = h('rt-x', 'cv')   // rt-x: richtext.js leaves card names and our words alone
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Card collection')
  const head = h('div', 'cv-head', root)
  h('h2', '', head, 'Collection')
  const chip = h('div', 'cv-chip', head); chip.title = 'Your coins'
  button('cv-x', head, '\u00d7', () => close()).setAttribute('aria-label', 'Close')
  const scroll = h('div', 'cv-scroll', root)
  const progress = h('div', 'cv-progress', scroll)
  const bar = h('div', 'cv-bar', scroll)
  const seg = h('div', 'cv-seg', bar)
  seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Show')
  const segs = [['all', 'All'], ['owned', 'Owned'], ['missing', 'Missing']].map(([k, label]) => {
    const b = button('', seg, label, () => { status = k; apply(true) }); b.dataset.k = k
    return b
  })
  const select = h('select', 'cv-finish', bar); select.setAttribute('aria-label', 'Finish')
  for (const [k, label] of [['', 'Any finish'], ...FINISHES.map(f => [f.key, f.name])]) select.append(new Option(label, k))
  select.onchange = () => { finish = select.value; apply(true) }
  const search = h('input', 'cv-search', bar)
  search.type = 'search'; search.placeholder = 'Search by name'; search.setAttribute('aria-label', 'Search by name')
  search.oninput = () => { query = search.value.trim().toLowerCase(); apply(true) }
  const count = h('div', 'cv-count', bar); count.setAttribute('aria-live', 'polite')
  const grid = h('div', 'cv-grid', scroll)
  const empty = h('p', 'cv-empty', scroll)
  document.body.append(root)
  if (setup) setup.inert = true

  // ---------- grid ----------
  const cells = ids.map(id => {
    const el = button('cv-cell', grid, null, () => openDetail(id))
    const art = h('div', 'cv-card', el)
    const marks = h('div', 'cv-marks', el)
    const dots = FINISHES.map(f => h('i', 'cv-m cv-m-' + f.key, marks))
    h('div', 'cv-name', el, CARDS[id].name)
    return { id, el, art, dots, own: null, drawn: undefined }
  })

  function refresh() {
    const t = totals(), n = ids.length
    chip.replaceChildren(coinIcon(), h('b', '', null, String(coins())))
    progress.replaceChildren()
    const all = h('div', 'cv-total', progress)
    const have = h('div', '', all); h('b', '', have, String(t.have)); have.append(` of ${t.all} collected`)
    const meter = h('div', 'cv-meter', all); h('span', '', meter).style.width = (t.all ? t.have / t.all * 100 : 0) + '%'
    h('div', 'cv-packs', all, `${t.packs} ${t.packs === 1 ? 'pack' : 'packs'} opened`)
    for (const f of FINISHES) {
      const box = h('div', 'cv-stat', progress)
      h('i', 'cv-m on cv-m-' + f.key, box); h('span', '', box, f.name); h('b', '', box, `${t.byFinish[f.key]}/${n}`)
    }
    for (const c of cells) {
      c.own = owned(c.id)
      FINISHES.forEach((f, i) => { c.dots[i].classList.toggle('on', !!c.own[f.key]) })
    }
    apply(false)
    detail?.draw()
  }

  function apply(toTop) {
    let shown = 0
    for (const b of segs) b.setAttribute('aria-pressed', String(b.dataset.k === status))
    for (const c of cells) {
      const got = finish ? !!c.own[finish] : !!best(c.own)
      const vis = (status === 'all' || (status === 'owned') === got) && (!query || CARDS[c.id].name.toLowerCase().includes(query))
      c.el.hidden = !vis
      if (vis) shown++
      // the finish on show: the filtered one, otherwise the best owned
      const want = finish ? (got ? finish : null) : best(c.own)
      const key = got ? want : 'missing'
      if (c.drawn === key) continue
      c.drawn = key
      c.art.replaceChildren(finishEl(c.id, got ? want : null, { live: false }))
      c.el.classList.toggle('none', !got)
      const list = FINISHES.filter(f => c.own[f.key]).map(f => f.name).join(', ')
      c.el.setAttribute('aria-label', `${CARDS[c.id].name}. ${list ? 'Owned: ' + list : 'Not owned'}`)
    }
    count.textContent = `${shown} ${shown === 1 ? 'card' : 'cards'}`
    empty.hidden = shown > 0
    empty.textContent = status === 'owned' && !query ? 'Nothing here yet. Open a Super PAC to start your collection.' : 'No cards match.'
    if (toTop && scroll.scrollTop > bar.offsetTop) scroll.scrollTop = bar.offsetTop
  }

  // ---------- large view ----------
  function openDetail(id) {
    closeDetail()
    const d = CARDS[id]
    const wrap = h('div', 'cv-detail', root)
    const panel = h('div', 'cv-panel', wrap)
    const stage = h('div', 'cv-big', panel)
    const side = h('div', 'cv-side', panel)
    h('h3', '', side, d.name)
    const caption = h('div', 'cv-caption', side)
    h('h4', '', side, 'View')
    const views = h('div', 'cv-chips', side)
    h('h4', '', side, 'Use in games')
    const uses = h('div', 'cv-chips', side)
    const note = h('p', 'cv-note', side)
    const back = button('cv-back', side, 'Back', closeDetail)
    let view = (finish && owned(id)[finish]) ? finish : shownFinish(id) || best(owned(id)), drawn

    const chipBtn = (parent, key, label, { on, locked, click }) => {
      const b = button('cv-pick', parent, null, click)
      b.dataset.k = key
      if (FINISHES.some(f => f.key === key)) h('i', 'cv-m on cv-m-' + key, b)
      b.append(label)
      b.setAttribute('aria-pressed', String(on))
      if (locked) { b.disabled = true; b.classList.add('locked'); b.setAttribute('aria-label', `${label}: locked`) }
      return b
    }
    function draw() {
      const own = owned(id), any = !!best(own), sel = choice(id)
      if (view && !own[view]) view = best(own)
      if (drawn !== (view || '')) {
        drawn = view || ''
        stage.replaceChildren(finishEl(id, view, {}))
      }
      stage.classList.toggle('none', !any)
      const f = FINISHES.find(x => x.key === view)
      caption.textContent = !any ? 'Not owned yet. Find it in a Super PAC.' : f ? f.name : 'Plain'
      caption.style.color = f ? f.color : ''
      const focused = document.activeElement, at = [...side.querySelectorAll('.cv-pick')].indexOf(focused)
      views.replaceChildren(); uses.replaceChildren()
      if (any) chipBtn(views, 'none', 'Plain', { on: !view, click: () => { view = null; draw() } })
      for (const x of FINISHES) chipBtn(views, x.key, x.name, { on: view === x.key, locked: !own[x.key], click: () => { view = x.key; draw() } })
      const use = key => () => {
        chosenHere.set(id, key)
        view = key === 'none' ? null : key || best(owned(id))
        setShown(id, key)   // onChange redraws the grid and this panel
        draw()
      }
      const effective = sel && (sel === 'none' || own[sel]) ? sel : null
      chipBtn(uses, 'auto', 'Automatic (best)', { on: any && !effective, locked: !any, click: use(null) })
      for (const x of FINISHES) if (own[x.key]) chipBtn(uses, x.key, x.name, { on: effective === x.key, click: use(x.key) })
      chipBtn(uses, 'none', 'Plain', { on: effective === 'none', locked: !any, click: use('none') })
      const now = FINISHES.find(x => x.key === shownFinish(id))
      note.textContent = any ? `Your games show this card ${now ? 'in ' + now.name : 'plain'}.` : 'Locked until you own it.'
      if (at >= 0) side.querySelectorAll('.cv-pick')[at]?.focus({ preventScroll: true })
    }
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target === panel) closeDetail() })
    detail = { el: wrap, draw, from: cells.find(c => c.id === id)?.el }
    draw()
    head.inert = scroll.inert = true
    back.focus({ preventScroll: true })
  }
  function closeDetail() {
    if (!detail) return
    const { el, from } = detail
    el.remove(); detail = null
    head.inert = scroll.inert = false
    from && !from.hidden && from.focus({ preventScroll: true })
  }

  // ---------- keys, close ----------
  window.addEventListener('keydown', e => {
    if (document.getElementById('st-ovl')?.offsetParent) return
    e.stopPropagation()   // no game hotkeys underneath
    if (e.key === 'Escape') {
      e.preventDefault()
      if (detail) closeDetail()
      else close()
    } else if (e.key === 'Tab') {
      const all = [...(detail?.el || root).querySelectorAll('button:not([disabled]), input, select')].filter(b => b.offsetParent)
      if (!all.length) return
      const at = all.indexOf(document.activeElement)
      if (at < 0 || (e.shiftKey ? at === 0 : at === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus() }
    }
  }, { capture: true, signal })

  const unsubscribe = onChange(refresh)
  function close() {
    if (closed) return
    closed = true; current = null
    ac.abort(); unsubscribe()
    root.remove()
    if (setup) setup.inert = wasInert
    opener?.isConnected && opener.focus?.({ preventScroll: true })
    onClose?.()
  }

  current = { close, el: root }
  refresh()
  segs[0].focus({ preventScroll: true })
  return current
}
