// The city battlefield under the table: a pre-rendered base image plus one overlay per District and policy faction.
// Images live in public/battlefield; battlefield.json holds each overlay's rectangle in base-image pixels.
// The cards come first, so the images are not shown as they are: the whole picture is darkened and flattened by one even amount (anything
// that overhangs a floor edge, like a tree, must not change shade there), the faction looks are faint, and soft gradients darken the screen
// edges. The picture is baked into a texture only when an image or a policy changes.
import { Container, Sprite, Texture, RenderTexture, ColorMatrixFilter } from 'pixi.js'
import { tex } from './assets.js'
import data from './battlefield.json'

const { base } = data, OX = base.frame.x, OY = base.frame.y      // where the 1920x1080 design frame sits in the base image
const NAMES = ['capital', 'heartland', 'coast']
const FLOOR = [[-7.2, -2.45], [-2.33, 2.33], [2.47, 7.2]]          // each District floor's x range in the render's world units
const url = f => 'battlefield/' + f

// ---- tuning. bright and contrast are multipliers (1 = the image as drawn); sat is -1 (grey) to 0 ----
export const CALM = {
  // strength of each District policy look over the plain floor; dark or thin marks need more to stay readable
  faction: { progressive: 0.55, fascist: 0.5, conspiracy: 0.65, foreigner: 0.45, corporate: 0.4 },
  picture: { bright: 0.68, contrast: 0.79, sat: -0.06 },                       // one treatment for floors and city alike
  // extra darkness, fading smoothly in from the screen edges: corners, both sides, top, behind the hand, behind Classified
  vignette: { corner: 0.45, side: 0.38, top: 0.25, bottom: 0.4, right: 0.25 },
}
const PIVOT = 0.3                                                            // grey level that contrast pulls towards (the floors' middle tone)

function grade(t) {
  const col = new ColorMatrixFilter(), k = t.contrast * t.bright, o = PIVOT * (1 - t.contrast) * t.bright
  const s = 1 + t.sat, r = 0.2126 * (1 - s), g = 0.7152 * (1 - s), b = 0.0722 * (1 - s)
  col.matrix = [k * (r + s), k * g, k * b, 0, o, k * r, k * (g + s), k * b, 0, o, k * r, k * g, k * (b + s), 0, o, 0, 0, 0, 1, 0]
  return col
}

// Darkness over the picture, in screen proportions. Every gradient is wide and eased, so none of them reads as a line.
function vignetteTexture() {
  const W = 480, H = 270, v = CALM.vignette, cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const c = cv.getContext('2d'), a = x => `rgba(8,6,5,${x})`
  const paint = (g, stops) => { stops.forEach(([p, x]) => g.addColorStop(p, a(x))); c.fillStyle = g; c.fillRect(0, 0, W, H) }
  const edge = (x0, y0, x1, y1, x) => paint(c.createLinearGradient(x0, y0, x1, y1), [[0, x], [0.25, x * 0.85], [0.5, x * 0.5], [0.75, x * 0.15], [1, 0]])
  paint(c.createRadialGradient(W / 2, H * 0.45, H * 0.45, W / 2, H * 0.45, W * 0.6), [[0, 0], [0.5, v.corner * 0.35], [1, v.corner]])
  edge(0, 0, W * 0.17, 0, v.side); edge(W, 0, W * 0.83, 0, v.side); edge(0, 0, 0, H * 0.14, v.top)
  paint(c.createLinearGradient(0, H * 0.72, 0, H), [[0, 0], [0.25, v.bottom * 0.35], [0.5, v.bottom * 0.85], [0.65, v.bottom], [1, v.bottom]])
  paint(c.createLinearGradient(W * 0.82, 0, W, 0), [[0, 0], [0.35, v.right * 0.4], [0.7, v.right], [1, v.right]])
  return Texture.from(cv)
}

// How the design frame maps to the screen: the same centred, top-anchored placement as the board (scale s), grown to reach the
// bottom of tall windows, and narrowed if needed so all three District floors stay on screen (never stretched more than 1.2:1).
export function fit(W, H, s) {
  const k = Math.max(s, H / 1260), kx = Math.min(k, W / 1700), ky = Math.min(k, kx * 1.2)
  return { kx, ky, x: u => W / 2 + (u - 960) * kx, y: v => v * ky }
}
// Screen x of the left (side 0) or right (side 1) edge of District i's floor at screen height y (from the render camera).
export function floorEdge(f, i, side, y) {
  const unit = 106.75 + 0.028 * (y / f.ky - 451)                  // design pixels per world unit at that height
  return f.x(960 + FLOOR[i][side] * unit)
}

function fadeTexture() {
  const cv = document.createElement('canvas'); cv.width = 2; cv.height = 64
  const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 64)
  g.addColorStop(0, 'rgba(11,9,7,0)'); g.addColorStop(1, 'rgba(11,9,7,1)'); c.fillStyle = g; c.fillRect(0, 0, 2, 64)   // the app's background colour
  return Texture.from(cv)
}

export class Battlefield {
  constructor(renderer, onLoad) {
    this.renderer = renderer; this.onLoad = onLoad
    this.view = new Container(); this.view.eventMode = 'none'
    this.picture = new Sprite(Texture.EMPTY)
    this.vignette = new Sprite(vignetteTexture())
    this.fade = new Sprite(fadeTexture())                            // softens the image's bottom edge on very tall windows
    this.view.addChild(this.picture, this.vignette, this.fade)
    this.sig = null
  }
  get ready() { return this.sig !== null }
  place(sp, f, x, y, w, h) { sp.position.set(f.x(x - OX), f.y(y - OY)); sp.width = w * f.kx; sp.height = h * f.ky }
  // Bake the calmed picture with its faint faction looks (again when a policy changes).
  compose(baseTex, looks) {
    const sig = looks.map(o => o ? o.file : '-').join('|')
    if (sig === this.sig) return
    if (this.sig === null) this.picture.texture = RenderTexture.create({ width: base.w, height: base.h })
    const sprite = (t, x, y, w, h, alpha = 1) => { const s = new Sprite(t); s.position.set(x, y); s.width = w; s.height = h; s.alpha = alpha; return s }
    const scene = new Container(), art = new Container()
    art.addChild(sprite(baseTex, 0, 0, base.w, base.h))
    looks.forEach(o => { if (o) art.addChild(sprite(o.t, o.x, o.y, o.w, o.h, CALM.faction[o.faction])) })
    art.filters = grade(CALM.picture); scene.addChild(art)
    this.renderer.render({ container: scene, target: this.picture.texture, clear: true }); scene.destroy({ children: true })
    this.sig = sig
  }
  // districts: G.districts, or null outside a game (plain floors).
  update(f, W, H, districts) {
    const baseTex = tex(url(base.file), this.onLoad)
    if (!baseTex) return
    this.compose(baseTex, NAMES.map((n, i) => {
      const p = districts && districts[i] && districts[i].policy
      const faction = p && !p.none ? String(p.f).toLowerCase() : null, o = faction ? data.overlays[n + '-' + faction] : null
      const t = o && tex(url(o.file), this.onLoad)
      return t ? { ...o, t, faction } : null
    }))
    this.place(this.picture, f, 0, 0, base.w, base.h)
    this.vignette.width = W; this.vignette.height = H
    const end = f.y(base.h - OY), h = 160 * f.ky
    this.fade.visible = end < H - 1
    if (this.fade.visible) { this.fade.position.set(f.x(-OX), end - h); this.fade.width = base.w * f.kx; this.fade.height = h + 1 }
  }
}
