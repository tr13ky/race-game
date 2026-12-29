// The look of foil / special cards on the Pixi table (cosmetic only; which finish a card shows comes from collection.js).
// Sprites over the art with canvas-drawn textures and normal / add / multiply blend modes: no shaders, no filters, no masks, so
// WebGL and WebGPU draw the same. Textures are built once and shared; a frame only moves offsets and alphas (no allocation).
import { Container, Sprite, Texture, Rectangle } from 'pixi.js'
import { shownFinish, onChange } from './collection.js'
import { look } from './look.js'
import { POSTERS, TEXT_BOX, COST_TAG, STICKER } from './posters.js'

// ---------- which finish a card shows ----------
const shown = new Map()      // card id -> finish: collection.js reads localStorage on every call
let watching = false
export function watchFinishes(f) { onChange(() => { shown.clear(); f() }); watching = true }
// Only the local player's own cards. The caller must not ask for a hidden or face-down card.
export function finishFor(R, c) {
  if (!c || !look('finishes')) return null
  const me = R.homeSeat()
  if (me == null || c.owner !== me) return null
  let f = shown.get(c.id)
  if (f === undefined) { f = shownFinish(c.id) || null; if (watching) shown.set(c.id, f) }
  return f
}

const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

// ---------- geometry ----------
// 'full' = the printed 400x560 card (hand, hover preview, targeting card), 'tile' = a card in play (art only, h = 0.7 w).
const GEO = { full: { w: 400, h: 560, rad: 20, gap: 5, bw: 9 }, tile: { w: 340, h: 238, rad: 27, gap: 5, bw: 8 } }
const WIN = { x: 16, y: 30, w: 366, h: 252 }                       // art window of the printed card, above the type bar
const BANNER = { x: 104, y: 0, w: 194, h: 47 }                     // name plate
const STATS = [[35, 37, 30], [33, 103, 30]]                        // popularity and attack circles

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const texture = cv => { const t = Texture.from(cv); t.source.autoGenerateMipmaps = true; return t }
const cache = new Map()
const once = (key, make) => { let t = cache.get(key); if (t === undefined) { t = make(); cache.set(key, t) } return t }

// leave the printed name and the stat circles exactly as printed
function punch(x, ox, oy, sx = 1, sy = sx) {
  x.save(); x.globalCompositeOperation = 'destination-out'; x.setTransform(sx, 0, 0, sy, -ox * sx, -oy * sy); x.fillStyle = '#000'
  x.beginPath(); x.roundRect(BANNER.x, BANNER.y - 10, BANNER.w, BANNER.h + 10, 8); x.fill()
  for (const [cx, cy, r] of STATS) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill() }
  x.restore()
}

// ---------- shared textures ----------
function grad(x, w, h, stops) { const g = x.createLinearGradient(0, 0, w, h); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g }
const EDGE = {
  foil: [[1, ['#7ff6ff', '#c08bff', '#ff8fc4', '#ffe98a', '#8dffb0', '#7ff6ff']]],
  ...Object.fromEntries(Object.entries(POSTERS).map(([key, { edge, line }]) => [key, [[1.25, edge.length > 1 ? edge : edge[0]], [0.3, line]]])),
  gold: [[1.3, ['#8a5a10', '#fff0ae', '#c58a1c', '#fff8d4', '#9a6512', '#ffe38a', '#8a5a10']]],
}
// the finish's border, drawn inside the card with a dark line each side so it never merges with the owner colour or a highlight ring
const edgeTex = (finish, geo) => once(`edge|${finish}|${geo}`, () => {
  const G = GEO[geo], cv = canvas(G.w, G.h), x = cv.getContext('2d')
  const ring = (inset, width, style) => { x.beginPath(); x.roundRect(inset + width / 2, inset + width / 2, G.w - 2 * inset - width, G.h - 2 * inset - width, Math.max(2, G.rad - inset - width / 2)); x.lineWidth = width; x.strokeStyle = style; x.stroke() }
  const parts = EDGE[finish].map(([k, c]) => [k * G.bw, Array.isArray(c) ? grad(x, G.w, G.h, c) : c])
  ring(G.gap - 2, parts.reduce((n, p) => n + p[0], 0) + 4, 'rgba(8,5,3,.85)')
  let at = G.gap
  for (const [w, style] of parts) { ring(at, w, style); at += w }
  if (geo === 'full') punch(x, 0, 0)                                  // the border runs behind the name plate and stat circles
  return texture(cv)
})

// gold: a multiply tint, strong on the art and frame, faint behind the rules text
const goldTex = geo => once('gold|' + geo, () => {
  const G = GEO[geo], cv = canvas(G.w, G.h), x = cv.getContext('2d')
  x.beginPath(); x.roundRect(0, 0, G.w, G.h, G.rad); x.clip()
  x.fillStyle = '#ffc24a'; x.fillRect(0, 0, G.w, G.h)
  if (geo === 'full') {
    x.clearRect(0, 320, G.w, 215); x.fillStyle = '#ffeac0'; x.fillRect(0, 320, G.w, 215)
    punch(x, 0, 0)
  }
  return texture(cv)
})

// two repeating 256px patterns of diagonal bands (period 256 both ways, so they tile)
function bands(stops) {
  const S = 256, cv = canvas(S, S), x = cv.getContext('2d'), img = x.createImageData(S, S), d = img.data
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const t = ((i + j) % S) / S
    let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++
    const a = stops[k], b = stops[k + 1], u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))), o = (j * S + i) * 4
    for (let n = 0; n < 4; n++) d[o + n] = a[n + 1] + (b[n + 1] - a[n + 1]) * u
  }
  x.putImageData(img, 0, 0)
  const t = Texture.from(cv); t.source.style.addressMode = 'repeat'
  return t
}
const rainbow = () => once('rainbow', () => bands([[0, 255, 40, 80, 0], [0.1, 255, 60, 90, 200], [0.2, 255, 190, 30, 235], [0.29, 80, 255, 80, 220], [0.38, 20, 220, 255, 235], [0.47, 110, 80, 255, 220], [0.56, 255, 50, 210, 190], [0.68, 255, 40, 120, 0], [0.82, 80, 200, 255, 0], [0.88, 190, 255, 255, 150], [0.94, 255, 80, 200, 0], [1, 255, 40, 80, 0]]))
const sweep = () => once('sweep', () => bands([[0, 255, 220, 120, 0], [0.34, 255, 210, 100, 0], [0.45, 255, 220, 130, 120], [0.5, 255, 255, 235, 255], [0.55, 255, 220, 130, 120], [0.66, 255, 200, 90, 0], [0.74, 255, 240, 180, 110], [0.78, 255, 210, 100, 0], [1, 255, 220, 120, 0]]))

const star = () => once('star', () => {
  const cv = canvas(64, 64), x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 18)
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.beginPath()
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 4 : 31; x.lineTo(32 + r * Math.cos(a), 32 + r * Math.sin(a)) }
  x.fill()
  return texture(cv)
})

// ---------- textures made from a card's own picture (once per picture) ----------
function pixels(src, sx, sy, sw, sh, w, h) {
  const cv = canvas(w, h), x = cv.getContext('2d', { willReadFrequently: true })
  x.drawImage(src.source.resource, sx, sy, sw, sh, 0, 0, w, h)
  return { cv, x, img: x.getImageData(0, 0, w, h) }
}
const STOPS = [0, 0.26, 0.34, 0.52, 0.6, 0.7, 0.8, 1.01]
// Propaganda poster: the art in three inks with sunburst rays behind it
function posterTex(t, full, finish) {
  const p = POSTERS[finish], ramp = [p.dark, p.dark, p.main, p.main, p.light, p.light, p.paper, p.paper].map((c, i) => [STOPS[i], c])
  const f = t.frame, k = f.width / 400                              // full: f is the whole card
  const [sx, sy, sw, sh] = full ? [f.x + WIN.x * k, f.y + WIN.y * k, WIN.w * k, WIN.h * k] : [f.x, f.y, f.width, f.height]
  const w = full ? WIN.w : 340, h = full ? WIN.h : Math.round(340 * sh / sw)
  return once(`${finish}|${t.source.uid}|${sx | 0},${sy | 0},${sw | 0},${sh | 0}`, () => {
    const { cv, x, img } = pixels(t, sx, sy, sw, sh, w, h), d = img.data, hist = new Array(256).fill(0)
    for (let o = 0; o < d.length; o += 4) hist[(d[o] * 0.3 + d[o + 1] * 0.55 + d[o + 2] * 0.15) | 0]++
    const at = q => { let n = 0, v = 0; while (v < 255 && (n += hist[v]) < q * w * h) v++; return v }
    const lo = at(0.04), hi = Math.max(lo + 40, at(0.96))
    const cx = w / 2, cy = h * 0.46
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
      const v = Math.max(0, Math.min(1, ((d[o] * 0.3 + d[o + 1] * 0.55 + d[o + 2] * 0.15) - lo) / (hi - lo)))
      let n = 0; while (v >= ramp[n + 1][0]) n++
      const a = ramp[n], b = ramp[n + 1], u = (v - a[0]) / (b[0] - a[0])
      const ray = Math.floor((Math.atan2(j - cy, i - cx) / (2 * Math.PI) + 0.5) * 28) % 2
      const far = Math.max(0, Math.min(1, (Math.hypot(i - cx, j - cy) / w - 0.18) * 3.2))
      const m = ray ? far * 0.42 : 0, dk = ray ? 0 : far * 0.12
      for (let c = 0; c < 3; c++) { let v2 = a[1][c] + (b[1][c] - a[1][c]) * u; v2 += (p.paper[c] - v2) * m; d[o + c] = v2 * (1 - dk) }
    }
    x.putImageData(img, 0, 0)
    if (full) punch(x, WIN.x, WIN.y)
    return texture(cv)
  })
}
// The printed card under the poster art, its frame tinted like the DOM card; the text box, the sticker and the stat circles stay as printed
function frameTex(t, finish) {
  return once(`frame|${finish}|${t.source.uid}`, () => {
    const G = GEO.full, p = POSTERS[finish], f = t.frame, cv = canvas(G.w, G.h), x = cv.getContext('2d')
    const draw = () => x.drawImage(t.source.resource, f.x, f.y, f.width, f.height, 0, 0, G.w, G.h)
    x.beginPath(); x.roundRect(0, 0, G.w, G.h, G.rad); x.clip()
    draw()
    const s = x.getImageData(306, 516, 1, 1).data, sticker = s[0] > 170 && s[1] > 160   // pale paper instead of the frame
    x.globalCompositeOperation = p.blend; x.globalAlpha = p.alpha; x.fillStyle = p.tint
    x.fillRect(0, 0, G.w, WIN.y + WIN.h); x.fillRect(0, 306, G.w, G.h - 306)
    x.globalAlpha = p.alpha * 0.4; x.fillRect(0, WIN.y + WIN.h, G.w, 306 - WIN.y - WIN.h)   // the faction bar is only partly tinted
    const printed = d => { x.save(); x.clip(new Path2D(d)); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; draw(); x.restore() }
    printed(TEXT_BOX)
    if (sticker) printed(STICKER)
    printed(COST_TAG); x.globalAlpha = p.alpha; x.fill(new Path2D(COST_TAG))
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1
    for (const [cx, cy, r] of STATS) { x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); draw(); x.restore() }
    return texture(cv)
  })
}

// Twinkle places, as fractions of the card: over the art and along the border, clear of the stat circles and rules text
const SPOTS = { full: [[0.83, 0.12], [0.3, 0.4], [0.93, 0.62], [0.68, 0.3], [0.07, 0.72]], tile: [[0.86, 0.2], [0.28, 0.66], [0.94, 0.7], [0.62, 0.1], [0.45, 0.45]] }

// ---------- the layer put over one card's art ----------
export class FinishLayer extends Container {
  constructor(seed = 0) {
    super()
    this.eventMode = 'none'; this.interactiveChildren = false
    this.seed = (seed * 0.618034) % 1; this.key = ''; this.finish = null; this.moving = []; this.stars = []; this.picture = null; this.frame = null
  }
  clear() {
    for (const m of this.moving) m.t.destroy(false)      // each card has its own window into the shared pattern
    this.moving.length = 0; this.stars.length = 0; this.picture = null; this.frame = null; this.key = ''; this.finish = null
    for (const c of this.removeChildren()) c.destroy()
  }
  destroy(o) { this.clear(); super.destroy(o) }
  // w x h: the card on screen. full: the printed card, else a tile showing art. muted: silenced, so only a faint border.
  set(finish, w, h, full, muted = false, inset = 0) {
    if (!finish) { if (this.key) this.clear(); return }
    const key = [finish, w, h, full, muted, inset].join()
    if (key === this.key) return
    this.clear(); this.key = key; this.finish = finish; this.w = w; this.h = h; this.full = full; this.muted = muted
    const geo = full ? 'full' : 'tile', k = w / GEO[geo].w
    const add = (t, x, y, ww, hh) => { const s = new Sprite(t); s.position.set(x, y); s.width = ww; s.height = hh; this.addChild(s); return s }
    if (!muted) {
      if (POSTERS[finish]) {
        if (full) { this.frame = add(Texture.EMPTY, 0, 0, w, h); this.frame.visible = false }
        this.picture = full ? add(Texture.EMPTY, WIN.x * k, WIN.y * k, WIN.w * k, WIN.h * k) : add(Texture.EMPTY, 0, 0, w, h)
        this.picture.visible = false; this.size = full ? [WIN.w * k, WIN.h * k] : [w, h]
      }
      // a moving pattern: inset so its square corners stay inside the card's rounded ones
      const band = (src, x, y, ww, hh, alpha, speed) => {
        const t = new Texture({ source: src.source, frame: new Rectangle(0, 0, 256, 256 * hh / ww), dynamic: true })
        const s = add(t, x, y, ww, hh); s.alpha = alpha; s.blendMode = 'add'
        this.moving.push({ t, speed, u0: (x + y) / w * 256 })
      }
      const i = Math.max(2, GEO[geo].rad * k * 0.3)
      if (finish === 'foil') {
        if (full) { band(rainbow(), i, i, w - 2 * i, h - 2 * i, 0.09, 0.22); band(rainbow(), 0.155 * w, BANNER.h * k, 0.8 * w, (WIN.y + WIN.h - BANNER.h) * k, 0.27, 0.22) }
        else band(rainbow(), i, i, w - 2 * i, h - 2 * i, 0.34, 0.22)
      } else if (finish === 'gold') {
        add(goldTex(geo), 0, 0, w, h).blendMode = 'multiply'
        if (full) { band(sweep(), i, i, w - 2 * i, h - 2 * i, 0.12, 0.16); band(sweep(), 0.155 * w, BANNER.h * k, 0.8 * w, (WIN.y + WIN.h - BANNER.h) * k, 0.3, 0.16) }
        else band(sweep(), i, i, w - 2 * i, h - 2 * i, 0.4, 0.16)
      }
    }
    const e = add(edgeTex(finish, geo), inset, inset, w - 2 * inset, h - 2 * inset)
    if (muted) e.alpha = 0.45
    else if (finish === 'gold') {
      const n = full ? 5 : w > 130 ? 3 : 2, size = Math.max(8, w * (full ? 0.085 : 0.11))
      for (let j = 0; j < n; j++) {
        const s = new Sprite(star()), [px, py] = SPOTS[geo][j]
        s.anchor.set(0.5); s.blendMode = 'add'; s.tint = 0xfff0b0
        this.addChild(s); this.stars.push({ s, x: px * w, y: py * h, size: size / 64 * (j % 2 ? 0.75 : 1), at: j / n })
      }
    }
    this.tick()
  }
  // the card picture as soon as it has loaded (the posters repaint parts of it)
  paint(t) {
    const s = this.picture
    if (!s || s.destroyed || !t || !t.source?.resource) return
    try {
      s.texture = posterTex(t, this.full, this.finish)
      const fr = this.frame
      if (fr) { fr.texture = frameTex(t, this.finish); fr.width = this.w; fr.height = this.h; fr.visible = true }
    } catch (e) { return }
    s.width = this.size[0]; s.height = this.size[1]; s.visible = true
  }
  tick() {
    if (!this.finish) return
    const fixed = !!still?.matches, sec = fixed ? 0 : performance.now() / 1000
    for (const m of this.moving) {
      const x = (((fixed ? 0.3 : sec * m.speed + this.seed) * -256 + m.u0) % 256 + 256) % 256
      if (Math.abs(m.t.frame.x - x) > 0.4) { m.t.frame.x = x; m.t.update() }
    }
    for (const st of this.stars) {
      // gold sparkles flash in place
      const p = fixed ? 0.25 + st.at * 0.2 : (sec * 0.45 + st.at + this.seed) % 1
      const a = Math.max(0, Math.sin(p * Math.PI * 2)) ** 2
      st.s.alpha = a; st.s.scale.set(st.size * (0.55 + 0.45 * a))
      st.s.position.set(st.x, st.y)
    }
  }
}
