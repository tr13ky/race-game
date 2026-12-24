// The city battlefield under the table: a pre-rendered base image plus one overlay per District and policy faction.
// Images live in public/battlefield; battlefield.json holds each overlay's rectangle in base-image pixels.
import { Container, Sprite, Texture } from 'pixi.js'
import { tex } from './assets.js'
import data from './battlefield.json'

const { base } = data, OX = base.frame.x, OY = base.frame.y      // where the 1920x1080 design frame sits in the base image
const NAMES = ['capital', 'heartland', 'coast']
const FLOOR = [[-7.2, -2.45], [-2.33, 2.33], [2.47, 7.2]]          // each District floor's x range in the render's world units
const url = f => 'battlefield/' + f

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
  constructor(onLoad) {
    this.onLoad = onLoad
    this.view = new Container(); this.view.eventMode = 'none'
    this.base = new Sprite(Texture.EMPTY); this.over = NAMES.map(() => new Sprite(Texture.EMPTY))
    this.fade = new Sprite(fadeTexture())                            // softens the image's bottom edge on very tall windows
    this.view.addChild(this.base, ...this.over, this.fade)
  }
  get ready() { return this.base.texture !== Texture.EMPTY }
  place(sp, f, x, y, w, h) { sp.position.set(f.x(x - OX), f.y(y - OY)); sp.width = w * f.kx; sp.height = h * f.ky }
  show(sp, file) {
    const t = file && tex(url(file), this.onLoad)
    sp.visible = !!t
    if (t) sp.texture = t
  }
  // districts: G.districts, or null outside a game (plain floors).
  update(f, H, districts) {
    this.show(this.base, base.file)
    if (this.ready) this.place(this.base, f, 0, 0, base.w, base.h)
    const end = f.y(base.h - OY), h = 160 * f.ky
    this.fade.visible = this.ready && end < H - 1
    if (this.fade.visible) { this.fade.position.set(f.x(-OX), end - h); this.fade.width = base.w * f.kx; this.fade.height = h + 1 }
    this.over.forEach((sp, i) => {
      const p = districts && districts[i] && districts[i].policy
      const o = p && !p.none ? data.overlays[NAMES[i] + '-' + String(p.f).toLowerCase()] : null
      this.show(sp, o && o.file)
      if (o && sp.visible) this.place(sp, f, o.x, o.y, o.w, o.h)
    })
  }
}
