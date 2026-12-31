// The collection: every card in the pool with the best finish owned, filters and totals, and a large view to pick what games show.
import './collection-view.css'
import { FINISHES, coins, owned, shownFinish, setShown, skinOrder, setSkinOrder, totals, onChange } from './collection.js'
import { finishEl, coinIcon, reducedMotion } from './finishes.js'
import { POSTERS } from './posters.js'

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
const DEFAULT_ORDER = [...FINISHES].reverse().map(f => f.key).concat('none').join()
const skinName = k => FINISHES.find(f => f.key === k)?.short || 'Default'
// a finish's marker: a dot, or a tiny poster for the Propaganda ones
function mark(key, parent, on = true) {
  const p = POSTERS[key], e = h('i', `cv-m cv-m-${key}${p ? ' cv-m-print' : ''}${on ? ' on' : ''}`, parent)
  if (p) { e.style.setProperty('--mk', p.edge[0]); e.style.setProperty('--ml', p.line) }
  return e
}

// The "Skin order" row: chips dragged with mouse or finger, or moved with the arrow keys. Saved on drop.
function orderRow(parent) {
  const box = h('div', 'cv-order', parent)
  const top = h('div', 'cv-orderhead', box)
  h('h3', '', top, 'Skin order')
  const hint = h('p', '', top, 'Drag to choose which look your cards use first.'); hint.id = 'cv-orderhint'
  const reset = button('cv-reset', top, 'Reset', () => { setSkinOrder(null); row.firstChild.focus({ preventScroll: true }) })
  const row = h('div', 'cv-skins', box)
  row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Skin order, first is used first'); row.setAttribute('aria-describedby', hint.id)
  const live = h('div', 'cv-sr', box); live.setAttribute('aria-live', 'polite')
  let drag = null
  const chips = [...FINISHES.map(f => f.key), 'none'].map(key => {
    const c = button('cv-skin', row)
    c.dataset.k = key
    h('b', '', c)
    mark(key, c)
    h('span', '', c, skinName(key))
    c.addEventListener('pointerdown', e => {
      if (drag || e.button !== 0) return
      const r = c.getBoundingClientRect()
      drag = { c, id: e.pointerId, x: e.clientX, y: e.clientY, gx: e.clientX - r.left, gy: e.clientY - r.top, moved: false, before: [...row.children] }
      c.setPointerCapture(e.pointerId)
    })
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', e => { if (drag?.id === e.pointerId) end(true) })
    for (const type of ['pointercancel', 'lostpointercapture']) c.addEventListener(type, e => { if (drag?.id === e.pointerId) end(false) })
    return c
  })
  const keys = () => [...row.children].map(c => c.dataset.k)

  // run a reorder, and let the chips that changed place slide there
  function slide(change, skip) {
    const from = new Map(chips.map(c => [c, c.getBoundingClientRect()]))
    change()
    number()
    if (reducedMotion()) return
    for (const c of chips) {
      if (c === skip) continue
      c.getAnimations().forEach(a => a.cancel())
      const a = from.get(c), b = c.getBoundingClientRect()
      if (a.left !== b.left || a.top !== b.top) c.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' })
    }
  }
  function number() {
    [...row.children].forEach((c, i) => {
      c.firstChild.textContent = i + 1
      c.setAttribute('aria-label', `${skinName(c.dataset.k)}${POSTERS[c.dataset.k] ? ' Propaganda' : ''}, position ${i + 1} of ${chips.length}`)
    })
  }
  function move(e) {
    if (drag?.id !== e.pointerId) return
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return
      drag.moved = true
      drag.c.getAnimations().forEach(a => a.cancel())
      drag.c.classList.add('dragging')
    }
    const c = drag.c, at = row.getBoundingClientRect()
    const x = e.clientX - at.left - drag.gx, y = e.clientY - at.top - drag.gy
    // all chips are one size, so the places do not move: the nearest one wins, across wrapped rows too
    const gap = el => Math.hypot(el.offsetLeft - x, el.offsetTop - y)
    const now = [...row.children], to = now.reduce((best, el, i) => (gap(el) < gap(now[best]) ? i : best), 0)
    if (to !== now.indexOf(c)) slide(() => {
      const others = now.filter(el => el !== c)
      c.before(...others.slice(0, to)); c.after(...others.slice(to))   // the dragged chip stays put, or it loses the pointer
    }, c)
    c.style.transform = `translate(${x - c.offsetLeft}px,${y - c.offsetTop}px)`
  }
  function end(keep) {
    const { c, moved, before } = drag
    drag = null
    if (!moved) return
    slide(() => {
      c.classList.remove('dragging'); c.style.transform = ''
      if (!keep) { const i = before.indexOf(c); c.before(...before.slice(0, i)); c.after(...before.slice(i + 1)) }
    })
    if (!keep) return
    setSkinOrder(keys())
    live.textContent = `${skinName(c.dataset.k)}, position ${keys().indexOf(c.dataset.k) + 1} of ${chips.length}`
  }

  return {
    render() {
      if (drag?.moved) return
      const order = skinOrder()
      if (keys().join() !== order.join()) {
        const had = document.activeElement
        row.append(...order.map(k => chips.find(c => c.dataset.k === k)))
        if (chips.includes(had)) had.focus({ preventScroll: true })
      }
      number()
      reset.hidden = order.join() === DEFAULT_ORDER
    },
    // the window handler below keeps keys from the page, so it hands ours over; true = used
    key(e) {
      if (e.key === 'Escape' && drag) { const moved = drag.moved; end(false); return moved }
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], c = e.target
      if (!step || !chips.includes(c)) return false
      const other = step < 0 ? c.previousElementSibling : c.nextElementSibling
      if (other && !drag) {
        slide(() => (step < 0 ? c.after(other) : c.before(other)))
        setSkinOrder(keys())
        live.textContent = `${skinName(c.dataset.k)}, position ${keys().indexOf(c.dataset.k) + 1} of ${chips.length}`
      }
      return true
    },
  }
}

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
  const ids = Object.keys(CARDS).filter(id => !CARDS[id].token && !CARDS[id].campaign && !CARDS[id].retired).sort((a, b) => CARDS[a].name.localeCompare(CARDS[b].name, 'en', { numeric: true }))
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
  const order = orderRow(scroll)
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
    const dots = FINISHES.map(f => mark(f.key, marks, false))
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
      const box = h('div', 'cv-stat', progress); box.title = f.name
      mark(f.key, box); h('span', '', box, f.short); h('b', '', box, `${t.byFinish[f.key]}/${n}`)
    }
    for (const c of cells) {
      c.own = owned(c.id)
      FINISHES.forEach((f, i) => { c.dots[i].classList.toggle('on', !!c.own[f.key]) })
    }
    order.render()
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
      // the finish on show: the filtered one, otherwise what games show
      const want = !got ? null : finish || shownFinish(c.id)
      const key = got ? want || 'plain' : 'missing'
      if (c.drawn === key) continue
      c.drawn = key
      c.art.replaceChildren(finishEl(c.id, want, { live: false }))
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
    let view = (finish && owned(id)[finish]) ? finish : shownFinish(id), drawn

    const chipBtn = (parent, key, label, { on, locked, click }) => {
      const b = button('cv-pick', parent, null, click)
      b.dataset.k = key
      const f = FINISHES.find(x => x.key === key)
      if (f) mark(key, b)
      b.append(f ? f.short : label)
      if (f) b.setAttribute('aria-label', label)
      b.setAttribute('aria-pressed', String(on))
      if (locked) { b.disabled = true; b.classList.add('locked'); b.setAttribute('aria-label', `${label}: locked`) }
      return b
    }
    function draw() {
      const own = owned(id), any = !!best(own), sel = choice(id)
      if (view && !own[view]) view = shownFinish(id)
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
        setShown(id, key)   // onChange redraws the grid and this panel
        view = shownFinish(id)
        draw()
      }
      const effective = sel && (sel === 'none' || own[sel]) ? sel : null
      chipBtn(uses, 'auto', 'Automatic (skin order)', { on: any && !effective, locked: !any, click: use(null) })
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
    if (!detail && order.key(e)) e.preventDefault()
    else if (e.key === 'Escape') {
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
