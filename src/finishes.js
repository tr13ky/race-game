// Card finishes for packs and the collection: finishEl() draws a card with its finish as layered DOM. Cosmetic only.
// All geometry is in the 400x560 space of the printed card, so every layer lines up at any width. The styles are in finishes.css.
import './finishes.css'
import { POSTERS, hex, TEXT_BOX, TYPE_COLORS, COST_TAG, STICKER } from './posters.js'

const NS = 'http://www.w3.org/2000/svg'
const card = id => (0, eval)('CARDS')[id]
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

const svgUrl = body => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="${NS}" viewBox="0 0 400 560" preserveAspectRatio="none">${body}</svg>`)}")`
const cut = (shapes, keep = '<rect width="400" height="560" fill="#fff"/>') => `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="560">${keep}${shapes}</mask>`

// The visible part of the art window: everything inside the frame that the title plate, stat circles, faction bar, cost tag and text box do not cover.
const ART = 'M20 20H380V282H20Z M20 306H380V313H335L312 331H88L68 313H20Z'
const PLATE = '<path d="M108 0H292V40H270V49H130V40H108Z"/>'
const circles = atk => `<circle cx="37" cy="37" r="41"/>${atk ? '<ellipse cx="34" cy="106" rx="37" ry="41"/>' : ''}`
const TAG = `<path d="${COST_TAG}"/>`
const artMask = atk => svgUrl(cut(PLATE + circles(atk) + TAG, `<path d="${ART}" fill="#fff"/>`) + '<rect width="400" height="560" fill="#fff" mask="url(#m)"/>')
// The whole card except the coloured stat discs (they keep blue / red); the faction bar is only partly covered so its colour still reads.
const tintMask = (atk, extra = '') => svgUrl(cut(`<circle cx="37" cy="37" r="27"/>${atk ? '<circle cx="34" cy="104" r="27"/>' : ''}<rect y="282" width="400" height="24" fill="#000" opacity=".6"/>${extra}`) + '<rect width="400" height="560" fill="#fff" mask="url(#m)"/>')
const MASKS = { true: artMask(true), false: artMask(false) }, TINTS = { true: tintMask(true), false: tintMask(false) }
// Propaganda: the same without the text box, the type line, the bottom corners and the "Put in Discard" sticker
const frameMask = (atk, sticker) => tintMask(atk, `<path d="${TEXT_BOX} ${TYPE_COLORS}"/><path d="${COST_TAG}" fill="#fff"/>${sticker ? `<path d="${STICKER}"/>` : ''}`)
const FRAMES = new Map()
const frameTint = (atk, sticker) => { const k = `${atk}|${sticker}`; if (!FRAMES.has(k)) FRAMES.set(k, frameMask(atk, sticker)); return FRAMES.get(k) }
// the buy ability printed on the sticker (engine.js reads it the same way)
const hasSticker = d => !!d?.rule?.abilities?.some(a => a.on === 'bought' && a.do?.length === 1 && a.do[0].a === 'toZone' && a.do[0].tgt === 'self' && a.do[0].zone === 'discard')

// Gradient maps: luminance -> a fixed palette.
function defs() {
  if (document.getElementById('fin-defs')) return
  const map = (id, type, r, g, b) => `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
    <feColorMatrix type="matrix" values=".3 .6 .1 0 0 .3 .6 .1 0 0 .3 .6 .1 0 0 0 0 0 1 0"/>
    <feComponentTransfer><feFuncR type="${type}" tableValues="${r}"/><feFuncG type="${type}" tableValues="${g}"/><feFuncB type="${type}" tableValues="${b}"/></feComponentTransfer></filter>`
  const s = document.createElementNS(NS, 'svg')
  s.id = 'fin-defs'; s.setAttribute('width', '0'); s.setAttribute('height', '0'); s.setAttribute('aria-hidden', 'true')
  s.style.position = 'absolute'
  // seven flat steps from the darkest ink to the paper
  const steps = p => [p.dark, p.main, p.main, p.main, p.light, p.paper, p.paper].map(c => c.map(v => +(v / 255).toFixed(3)))
  s.innerHTML =
    Object.entries(POSTERS).map(([key, p]) => map('fin-' + key, 'discrete', ...[0, 1, 2].map(i => steps(p).map(c => c[i]).join(' ')))).join('') +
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
    // sparkles hug the art and the frame
    const side = i % 3 === 0
    const x = side ? (r() < .5 ? 3 + r() * 6 : 91 + r() * 6) : 8 + r() * 84
    const y = side ? 8 + r() * 84 : 8 + r() * 46
    s.style.cssText = `left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--s:${(4.5 + r() * 6).toFixed(1)}cqw;--d:${(-r() * 4).toFixed(2)}s;--t:${(2.2 + r() * 2.4).toFixed(2)}s`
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

// finishes.css draws every poster from these
function posterVars(root, p) {
  const grain = `<filter id='n'><feTurbulence baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${p.grain[0]} 0 0 0 0 ${p.grain[1]} 0 0 0 0 ${p.grain[2]} 0 0 0 .55 0'/></filter><rect width='120' height='120' filter='url(#n)'/>`
  const vars = {
    edge: p.edge.length > 1 ? `linear-gradient(165deg,${p.edge.join()})` : p.edge[0], line: p.line, glow: p.glow, tint: p.tint, blend: p.blend, alpha: p.alpha,
    'ray-a': p.rays[0], 'ray-b': p.rays[1], dots: p.dots, sweep: p.sweep, paper: hex(p.paper),
    grain: `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='${NS}' width='120' height='120'>${grain}</svg>`)}")`,
  }
  for (const [k, v] of Object.entries(vars)) root.style.setProperty('--p-' + k, v)
}

// The card with its finish (finish null = the plain card). width: px number or CSS length (default: fill the parent).
// art: only the art window. live: false = no animation and no tilt (grids).
export function finishEl(id, finish, { width, art = false, live = true } = {}) {
  defs()
  const d = card(id), f = finish && finish !== 'none' ? finish : null
  const src = d?.img || `cards/${id}.webp`, atk = d ? d.atk != null : true
  const poster = POSTERS[f]
  const root = el(`fin${f ? ' fin-' + f : ' fin-plain'}${poster ? ' fin-print' : ''}${live ? ' live' : ' still'}${art ? ' fin-artonly' : ''}`)
  root.dataset.id = id; root.dataset.finish = f || ''
  root.setAttribute('role', 'img'); root.setAttribute('aria-label', d?.name || id)
  if (width != null) root.style.setProperty('--w', typeof width === 'number' ? width + 'px' : width)
  const t = el('fin-tilt', root), c = el('fin-card', t)
  img(src, c, 'fin-face')
  if (f) {
    root.style.setProperty('--m-art', MASKS[atk]); root.style.setProperty('--m-tint', poster ? frameTint(atk, hasSticker(d)) : TINTS[atk])
    if (poster) posterVars(root, poster)
    if (f !== 'foil') el('fin-tint', c)
    const art = img(src, el('fin-art', c))
    if (poster) art.style.filter = `brightness(1.12) url(#fin-${f})`
    for (const k of ['a', 'b', 'c']) el('fin-fx fin-' + k, c)
    if (f === 'gold') sparks(c, id, f, 9)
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
