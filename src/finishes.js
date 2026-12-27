// Card finishes for packs and the collection: finishEl() draws a card with its finish as layered DOM. Cosmetic only.
// All geometry is in the 400x560 space of the printed card, so every layer lines up at any width. The styles are in finishes.css.
import './finishes.css'

const NS = 'http://www.w3.org/2000/svg'
const card = id => (0, eval)('CARDS')[id]
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

const svgUrl = body => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="${NS}" viewBox="0 0 400 560" preserveAspectRatio="none">${body}</svg>`)}")`
const cut = (shapes, keep = '<rect width="400" height="560" fill="#fff"/>') => `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="560">${keep}${shapes}</mask>`

// The visible part of the art window: everything inside the frame that the title plate, stat circles, faction bar, cost tag and text box do not cover.
const ART = 'M20 20H380V282H20Z M20 306H380V313H335L312 331H88L68 313H20Z'
const PLATE = '<path d="M108 0H292V40H270V49H130V40H108Z"/>'
const circles = atk => `<circle cx="37" cy="37" r="41"/>${atk ? '<ellipse cx="34" cy="106" rx="37" ry="41"/>' : ''}`
const TAG = '<path d="M326 304L346 296L391 339L368 357L329 322Z"/>'
const artMask = atk => svgUrl(cut(PLATE + circles(atk) + TAG, `<path d="${ART}" fill="#fff"/>`) + '<rect width="400" height="560" fill="#fff" mask="url(#m)"/>')
// The whole card except the coloured stat discs (they keep blue / red); the faction bar is only partly covered so its colour still reads.
const tintMask = atk => svgUrl(cut(`<circle cx="37" cy="37" r="27"/>${atk ? '<circle cx="34" cy="104" r="27"/>' : ''}<rect y="282" width="400" height="24" fill="#000" opacity=".6"/>`) + '<rect width="400" height="560" fill="#fff" mask="url(#m)"/>')
// Thin lines around the art window and the text box (Black Budget's prism line).
const LINE = svgUrl('<g fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"><path d="M19 150V282M381 20V282M80 20H106M294 20H381"/><path d="M0 313H68L88 332H312L335 313H400"/><path d="M0 519H64L86 537H314L336 519H400"/><path d="M19 313V519M381 313V519" stroke-width="2"/></g>')
const MASKS = { true: artMask(true), false: artMask(false) }, TINTS = { true: tintMask(true), false: tintMask(false) }

// Gradient maps: luminance -> a fixed palette.
function defs() {
  if (document.getElementById('fin-defs')) return
  const map = (id, type, r, g, b) => `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
    <feColorMatrix type="matrix" values=".3 .6 .1 0 0 .3 .6 .1 0 0 .3 .6 .1 0 0 0 0 0 1 0"/>
    <feComponentTransfer><feFuncR type="${type}" tableValues="${r}"/><feFuncG type="${type}" tableValues="${g}"/><feFuncB type="${type}" tableValues="${b}"/></feComponentTransfer></filter>`
  const s = document.createElementNS(NS, 'svg')
  s.id = 'fin-defs'; s.setAttribute('width', '0'); s.setAttribute('height', '0'); s.setAttribute('aria-hidden', 'true')
  s.style.position = 'absolute'
  s.innerHTML =
    map('fin-poster', 'discrete', '.10 .76 .78 .84 .95 .96 .97', '.14 .11 .12 .20 .72 .90 .93', '.31 .14 .14 .15 .48 .74 .80') +
    map('fin-gold', 'table', '.14 .56 .84 .97 1', '.08 .36 .62 .81 .97', '.01 .03 .12 .34 .80')
  document.body.append(s)
}

function el(cls, parent, tag = 'div') {
  const e = document.createElement(tag); e.className = cls
  if (parent) parent.append(e)
  return e
}
function img(src, parent, cls = '') {
  const e = el(cls, null, 'img'); e.alt = ''; e.draggable = false; e.loading = 'lazy'; e.decoding = 'async'; e.src = src; parent.append(e)
  return e
}

// Small seeded generator, so a card's sparkles sit in the same places every time.
function seeded(str) {
  let h = 2166136261
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296 }
}
function sparks(parent, id, finish, n) {
  const box = el('fin-sparks', parent), r = seeded(id + finish)
  for (let i = 0; i < n; i++) {
    const s = el('', box, 'i')
    // gold sparkles hug the art and the frame; black glints drift anywhere
    const side = i % 3 === 0
    const x = side ? (r() < .5 ? 3 + r() * 6 : 91 + r() * 6) : 8 + r() * 84
    const y = side ? 8 + r() * 84 : finish === 'gold' ? 8 + r() * 46 : 6 + r() * 86
    s.style.cssText = `left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--s:${(finish === 'gold' ? 4.5 + r() * 6 : 2.5 + r() * 4.5).toFixed(1)}cqw;--d:${(-r() * 4).toFixed(2)}s;--t:${(2.2 + r() * 2.4).toFixed(2)}s`
  }
}

function tilt(root) {
  const set = (mx, my, on) => {
    root.style.setProperty('--mx', mx.toFixed(3)); root.style.setProperty('--my', my.toFixed(3))
    root.classList.toggle('tilting', on)
  }
  root.addEventListener('pointermove', e => {
    if (reducedMotion()) return
    const r = root.getBoundingClientRect()
    set(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), true)
  })
  root.addEventListener('pointerleave', () => set(.5, .5, false))
  root.addEventListener('pointercancel', () => set(.5, .5, false))
}

// The card with its finish (finish null = the plain card). width: px number or CSS length (default: fill the parent).
// art: only the art window. live: false = no animation and no tilt (grids).
export function finishEl(id, finish, { width, art = false, live = true } = {}) {
  defs()
  const d = card(id), f = finish && finish !== 'none' ? finish : null
  const src = d?.img || `cards/${id}.webp`, atk = d ? d.atk != null : true
  const root = el(`fin${f ? ' fin-' + f : ' fin-plain'}${live ? ' live' : ' still'}${art ? ' fin-artonly' : ''}`)
  root.dataset.id = id; root.dataset.finish = f || ''
  root.setAttribute('role', 'img'); root.setAttribute('aria-label', d?.name || id)
  if (width != null) root.style.setProperty('--w', typeof width === 'number' ? width + 'px' : width)
  const t = el('fin-tilt', root), c = el('fin-card', t)
  img(src, c, 'fin-face')
  if (f) {
    root.style.setProperty('--m-art', MASKS[atk]); root.style.setProperty('--m-tint', TINTS[atk]); root.style.setProperty('--m-line', LINE)
    if (f !== 'foil') el('fin-tint', c)
    img(src, el('fin-art', c))
    for (const k of ['a', 'b', 'c']) el('fin-fx fin-' + k, c)
    if (f === 'gold') sparks(c, id, f, 9)
    if (f === 'black') sparks(c, id, f, 11)
    el('fin-edge', t)
  }
  if (live) { el('fin-glare', t); tilt(root) }
  return root
}

// The coin: gold with a star, so it is never mistaken for in-game money ($).
export function coinIcon() {
  const s = document.createElementNS(NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'fin-coin'); s.setAttribute('aria-hidden', 'true')
  s.innerHTML = '<circle cx="12" cy="12" r="11" fill="#c8932a" stroke="#6d4a0c" stroke-width="1.2"/><circle cx="12" cy="12" r="8.4" fill="#f4cf5f" stroke="#fdf0b4" stroke-width="1"/><path d="M12 5.4l1.8 4 4.4.5-3.3 3 .9 4.3-3.8-2.2-3.8 2.2.9-4.3-3.3-3 4.4-.5z" fill="#8a5c0e"/>'
  return s
}
