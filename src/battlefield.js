// The city battlefield under the table: a pre-rendered base image plus one overlay per District and policy faction.
// Images live in public/battlefield; battlefield.json holds each overlay's rectangle in base-image pixels.
// The cards come first, so the images are not shown as they are: the city around the floors is blurred and dimmed, the floors are
// darkened and flattened, and the faction looks are faint. Both layers are baked into textures only when an image or a policy changes.
import { Container, Sprite, Texture, Graphics, RenderTexture, BlurFilter, ColorMatrixFilter } from 'pixi.js'
import { tex } from './assets.js'
import data from './battlefield.json'

const { base } = data, OX = base.frame.x, OY = base.frame.y      // where the 1920x1080 design frame sits in the base image
const NAMES = ['capital', 'heartland', 'coast']
const FLOOR = [[-7.2, -2.45], [-2.33, 2.33], [2.47, 7.2]]          // each District floor's x range in the render's world units
const url = f => 'battlefield/' + f

// ---- tuning. blur is in baked-texture pixels; bright and contrast are multipliers (1 = the image as drawn); sat is -1 (grey) to 0 ----
export const CALM = {
  // strength of each District policy look over the plain floor; dark or thin marks need more to stay readable
  faction: { progressive: 0.55, fascist: 0.5, conspiracy: 0.65, foreigner: 0.45, corporate: 0.4 },
  floor: { blur: 1.2, bright: 0.7, contrast: 0.78, sat: 0, res: 1 },
  city: { blur: 4, bright: 0.6, contrast: 0.85, sat: -0.2, res: 0.5 },       // half resolution: it is blurred anyway
  vignette: { corner: 0.5, bottom: 0.38, right: 0.35 },                       // extra darkness: corners, behind the hand, behind Classified
}
const PIVOT = 0.3                                                            // grey level that contrast pulls towards (the floors' middle tone)

function grade(t) {
  const blur = new BlurFilter({ strength: t.blur, quality: 4 })
  const col = new ColorMatrixFilter(), k = t.contrast * t.bright, o = PIVOT * (1 - t.contrast) * t.bright
  const s = 1 + t.sat, r = 0.2126 * (1 - s), g = 0.7152 * (1 - s), b = 0.0722 * (1 - s)
  col.matrix = [k * (r + s), k * g, k * b, 0, o, k * r, k * (g + s), k * b, 0, o, k * r, k * g, k * (b + s), 0, o, 0, 0, 0, 1, 0]
  return [blur, col]
}

// Darkness over the city only (it sits under the floors), in screen proportions: corners, the hand along the bottom, Classified on the right.
function vignetteTexture() {
  const W = 480, H = 270, v = CALM.vignette, cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const c = cv.getContext('2d'), a = x => `rgba(8,6,5,${x})`
  const paint = (g, stops) => { stops.forEach(([p, x]) => g.addColorStop(p, a(x))); c.fillStyle = g; c.fillRect(0, 0, W, H) }
  paint(c.createRadialGradient(W / 2, H * 0.45, H * 0.35, W / 2, H * 0.45, W * 0.6), [[0, 0], [1, v.corner]])
  paint(c.createLinearGradient(0, H * 0.7, 0, H), [[0, 0], [0.6, v.bottom], [1, v.bottom]])
  paint(c.createLinearGradient(W * 0.84, 0, W, 0), [[0, 0], [0.6, v.right], [1, v.right]])
  return Texture.from(cv)
}

// The part of the base image the three floors cover, with room for their edges.
const BOX = (() => {
  const pts = Object.values(data.districts).flatMap(d => d.quad), xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
  const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys))
  return { x, y, w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y }
})()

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
    this.city = new Sprite(Texture.EMPTY); this.floors = new Sprite(Texture.EMPTY)
    this.vignette = new Sprite(vignetteTexture())
    this.fade = new Sprite(fadeTexture())                            // softens the image's bottom edge on very tall windows
    this.view.addChild(this.city, this.vignette, this.floors, this.fade)
    this.sig = null
  }
  get ready() { return this.sig !== null }
  place(sp, f, x, y, w, h) { sp.position.set(f.x(x - OX), f.y(y - OY)); sp.width = w * f.kx; sp.height = h * f.ky }
  // Bake the blurred city (once) and the calmed floors with their faint faction looks (again when a policy changes).
  compose(baseTex, looks) {
    const sig = looks.map(o => o ? o.file : '-').join('|')
    if (sig === this.sig) return
    const sprite = (t, x, y, w, h, alpha = 1) => { const s = new Sprite(t); s.position.set(x, y); s.width = w; s.height = h; s.alpha = alpha; return s }
    const bake = (target, scene) => { this.renderer.render({ container: scene, target, clear: true }); scene.destroy({ children: true }) }
    if (this.sig === null) {
      const c = CALM.city, scene = new Container(), art = new Container()
      art.addChild(sprite(baseTex, 0, 0, base.w * c.res, base.h * c.res)); art.filters = grade(c); scene.addChild(art)
      this.city.texture = RenderTexture.create({ width: base.w * c.res, height: base.h * c.res })
      bake(this.city.texture, scene)
      this.floors.texture = RenderTexture.create({ width: BOX.w * CALM.floor.res, height: BOX.h * CALM.floor.res })
    }
    const scene = new Container(), art = new Container(), mask = new Graphics()
    art.addChild(sprite(baseTex, -BOX.x, -BOX.y, base.w, base.h))
    looks.forEach(o => { if (o) art.addChild(sprite(o.t, o.x - BOX.x, o.y - BOX.y, o.w, o.h, CALM.faction[o.faction])) })
    for (const d of Object.values(data.districts)) mask.poly(d.quad.flatMap(([x, y]) => [x - BOX.x, y - BOX.y])).fill(0xffffff)
    art.filters = grade(CALM.floor); art.mask = mask; scene.addChild(art, mask); scene.scale.set(CALM.floor.res)
    const outer = new Container(); outer.addChild(scene)
    bake(this.floors.texture, outer)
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
    this.place(this.city, f, 0, 0, base.w, base.h)
    this.place(this.floors, f, BOX.x, BOX.y, BOX.w, BOX.h)
    this.vignette.width = W; this.vignette.height = H
    const end = f.y(base.h - OY), h = 160 * f.ky
    this.fade.visible = end < H - 1
    if (this.fade.visible) { this.fade.position.set(f.x(-OX), end - h); this.fade.width = base.w * f.kx; this.fade.height = h + 1 }
  }
}
