import { Assets, Container, Graphics, Sprite, Text, Texture, Rectangle, ColorMatrixFilter } from 'pixi.js'
import { tex, crop } from './assets.js'

const ts = (size, fill, weight = '700') => ({ fontFamily: 'system-ui, Segoe UI, sans-serif', fontSize: size, fill, fontWeight: weight, stroke: { color: 0x000000, width: Math.max(2, size / 4), join: 'round' } })
export const mkText = (str, size, fill = 0xffffff, weight = '700') => { const t = new Text({ text: String(str), style: ts(size, fill, weight), resolution: Math.max(2, window.devicePixelRatio || 1) }); return t }
const plain = t => { t.style.stroke = { color: 0, width: 0 }; return t }

// Compact (in-play) cards show cards/art/<slug>.webp: only the art window of the printed card (x 37-711, y 37-620 of 750x1050).
// The tile is wider than that window, so the art is scaled to fill the width and cropped equally top and bottom (same centre).
// If an art file is missing the tile falls back to the old crop of the full card render.
const artMissing = new Set(), artCrops = new Map()
const artUrl = u => /^cards\/(?!card-back)[^/]+\.webp$/.test(u || '') ? u.replace('cards/', 'cards/art/') : null
function artCrop(url, t, aspect) {
  const key = url + '|' + aspect.toFixed(3); let c = artCrops.get(key)
  if (!c) {
    const w = t.source.pixelWidth, h = t.source.pixelHeight, fh = Math.min(h, Math.round(w / aspect))
    c = new Texture({ source: t.source, frame: new Rectangle(0, Math.round((h - fh) / 2), w, fh) }); artCrops.set(key, c)
  }
  return c
}

const dashed = (g, x, y, w, h, dash, gap) => {
  const seg = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len
    for (let d = 0; d < len; d += dash + gap) { const e = Math.min(len, d + dash); g.moveTo(x1 + ux * d, y1 + uy * d).lineTo(x1 + ux * e, y1 + uy * e) }
  }
  seg(x, y, x + w, y); seg(x + w, y, x + w, y + h); seg(x + w, y + h, x, y + h); seg(x, y + h, x, y)
}

// One reusable display object per card uid. Modes: 'hand' (full card), 'tile' (collapsed art crop), 'small' (back row tile).
export class CardView extends Container {
  constructor(uid) {
    super()
    this.uid = uid; this.eventMode = 'static'; this.cursor = 'pointer'
    this.body = new Container(); this.addChild(this.body)
    this.art = new Sprite(Texture.EMPTY); this.maskG = new Graphics(); this.dim = new Graphics(); this.frame = new Graphics(); this.states = new Graphics(); this.fx = new Graphics(); this.over = new Container()
    this.body.addChild(this.art, this.dim, this.frame, this.states, this.fx, this.maskG, this.over)
    this.art.mask = this.maskG
    this.tx = 0; this.ty = 0; this.trot = 0; this.tscale = 1; this.hovered = false; this.spec = null; this.sig = ''; this.hoverTarget = null
    this.ex = null // eased state
    this.lay = null // last computed overlay layout (local px), used by tests
  }
  setTarget(x, y, rot = 0, scale = 1, first = false) {
    this.tx = x; this.ty = y; this.trot = rot; this.tscale = scale
    if (first || this.ex == null) { this.x = x; this.y = y; this.rotation = rot; this.scale.set(scale); this.ex = true }
  }
  tick(dt) {
    const k = 1 - Math.exp(-dt * 16)
    let x = this.tx, y = this.ty, r = this.trot, s = this.tscale
    const h = this.spec && this.spec.hover
    if (this.hovered && h) { if (h.x != null) x = h.x; if (h.y != null) y += h.y; if (h.abs != null) y = h.abs; if (h.rot != null) r = h.rot; s *= h.scale }
    this.x += (x - this.x) * k; this.y += (y - this.y) * k; this.rotation += (r - this.rotation) * k
    const ns = this.scale.x + (s - this.scale.x) * k; this.scale.set(ns)
  }
  update(sp) {
    this.spec = sp
    const actSig = (sp.acts || []).map(a => a.key + ':' + (a.used ? 1 : 0)).join(',')
    const sig = [sp.mode, sp.w, sp.url, sp.hidden, sp.fd, sp.atk, sp.atkTone, sp.votes, sp.entr, sp.entN, sp.sil, sp.rt, actSig, sp.tgt, sp.sel, sp.res, sp.color, sp.fresh, sp.resp, sp.actMulti, sp.showStats].join('|')
    if (sig === this.sig) return
    this.sig = sig
    const w = sp.w, hand = sp.mode === 'hand'
    const h = hand ? w * 1.4 : w * 0.7
    this.cw = w; this.ch = h
    this.pivot.set(w / 2, h / 2)
    const spill = !hand && sp.acts && sp.acts.length ? 10 * (w / 150) : 0
    this.hitArea = { contains: (x, y) => x >= 0 && x <= w && y >= 0 && y <= h + spill }
    const rad = Math.max(3, w * (hand ? 0.05 : 0.08))
    const k = w / 150
    // art
    const url = sp.hidden ? 'cards/card-back.webp' : sp.url
    this.url = url
    const aurl = hand || sp.hidden ? null : artUrl(url)
    if (aurl && !artMissing.has(aurl)) {
      const applyA = t => { if (this.url !== url) return; this.art.texture = artCrop(aurl, t, w / h); this.art.width = w; this.art.height = h }
      const ta = tex(aurl, applyA)
      if (ta) applyA(ta)
      else {
        this.art.texture = Texture.EMPTY
        Assets.load(aurl).catch(() => { artMissing.add(aurl); if (this.url === url && this.spec) { this.sig = ''; this.update(this.spec) } })
      }
    } else {
      const apply = t => { if (this.url !== url) return; this.art.texture = hand ? t : crop(url, t); this.art.width = w; this.art.height = h }
      const t = tex(url, apply); if (t) apply(t); else this.art.texture = Texture.EMPTY
    }
    this.maskG.clear().roundRect(0, 0, w, h, rad).fill(0xffffff)
    this.art.filters = null
    if (sp.sil && !hand && sp.mode !== 'small') {            // silenced: art desaturated and dimmed (the ribbon is drawn with the overlays)
      const f = new ColorMatrixFilter(); f.desaturate(); f.brightness(0.62, true); this.art.filters = [f]
    }
    this.dim.clear()
    if (sp.fd && !sp.hidden) this.dim.roundRect(0, 0, w, h, rad).fill({ color: 0x0b0806, alpha: 0.55 })
    else if (sp.hidden) this.dim.roundRect(0, 0, w, h, rad).fill({ color: 0x000000, alpha: 0.35 })
    this.frame.clear().roundRect(0.75, 0.75, w - 1.5, h - 1.5, rad).stroke({ color: sp.color || 0x555555, width: hand ? 2 : 1.6, alpha: 0.95 })
    // ---- card states drawn as frames INSIDE the tile edge (outer highlights below stay outside) ----
    const sg = this.states.clear()
    let ins = 0
    const inP = !hand && sp.mode !== 'small'
    if (inP && sp.entr) {                                   // entrenched: riveted iron frame
      const b = 7 * k
      sg.roundRect(b / 2, b / 2, w - b, h - b, rad).stroke({ color: 0x4d5058, width: b })
      sg.roundRect(0.5, 0.5, w - 1, h - 1, rad).stroke({ color: 0xa4aab3, width: 1, alpha: 0.9 })
      sg.roundRect(b, b, w - 2 * b, h - 2 * b, Math.max(1, rad - b)).stroke({ color: 0x15161a, width: 1.2, alpha: 0.95 })
      const rv = [[b / 2, b / 2], [w - b / 2, b / 2], [b / 2, h - b / 2], [w - b / 2, h - b / 2], [w / 2, b / 2], [w / 2, h - b / 2], [b / 2, h / 2], [w - b / 2, h / 2]]
      for (const [x, y] of rv) sg.circle(x, y, Math.max(1.1, 1.25 * k)).fill(0xc9ced6).stroke({ color: 0x1b1c20, width: 0.8 })
      ins += b
    }
    if (inP && sp.fd && !sp.hidden || (inP && sp.fd && sp.hidden)) {   // face-down in play: dashed brass outline
      const o = ins + 2 * k
      dashed(sg, o, o, w - 2 * o, h - 2 * o, 5 * k, 3.5 * k); sg.stroke({ color: 0xe0b24a, width: Math.max(1.4, 1.8 * k) })
    }
    this.fx.clear()
    if (sp.rt) this.fx.roundRect(-2, -2, w + 4, h + 4, rad + 2).stroke({ color: 0xff6fb0, width: 2.5, alpha: 0.95 })
    if (sp.res) this.fx.roundRect(-2, -2, w + 4, h + 4, rad + 2).stroke({ color: 0xff9a3c, width: 3 })
    if (sp.sel) this.fx.roundRect(-3, -3, w + 6, h + 6, rad + 3).stroke({ color: 0xffd25a, width: 3 })
    // Classified response window (controls B): 'ok' = may answer (gold ring), 'armed' = chosen (bright green glow)
    if (sp.resp === 'ok') this.fx.roundRect(-3, -3, w + 6, h + 6, rad + 3).stroke({ color: 0xffd25a, width: 3, alpha: 0.9 })
    if (sp.resp === 'armed') { this.fx.roundRect(-6, -6, w + 12, h + 12, rad + 6).stroke({ color: 0x5dff8a, width: 8, alpha: 0.3 }); this.fx.roundRect(-3, -3, w + 6, h + 6, rad + 3).stroke({ color: 0x5dff8a, width: 3.5 }) }
    if (sp.tgt) { this.fx.roundRect(-4, -4, w + 8, h + 8, rad + 4).stroke({ color: 0x3fe6d8, width: 6, alpha: 0.28 }); this.fx.roundRect(-2, -2, w + 4, h + 4, rad + 2).stroke({ color: 0x3fe6d8, width: 2.5 }) }
    // ---- overlays ----
    for (const c of this.over.removeChildren()) c.destroy({ children: true })
    this.lay = null
    if (!sp.showStats || hand || sp.hidden) return
    this.buildOverlay(sp, w, h, k, ins)
  }

  // Stats: red attack circle in the tile's top-left corner with the brown vote circle (same size) directly under it.
  // Activate: raised gold pill straddling the bottom edge, with a >= 36px tall hit area.
  buildOverlay(sp, w, h, k, ins) {
    const fs = n => Math.max(8, Math.round(n * k))
    const acts = sp.acts || [], n = acts.length
    const lay = this.lay = { w, h, atk: null, vote: null, acts: [], counter: null, sil: null }
    const R = (x, y, ww, hh) => ({ x, y, w: ww, h: hh })
    const ar = Math.max(15 * k, 9), over = 4 * k
    const cx = ar - over, cy = ar - over
    const circle = (y, fill, label, tc) => {
      this.over.addChild(new Graphics().circle(cx, y, ar).fill(fill).stroke({ color: 0xffffff, width: 1.5 }))
      const tx = mkText(label, fs(16), tc, '800'); tx.anchor.set(0.5); tx.position.set(cx, y); tx.style.stroke = { color: 0x000000, width: 2 }; this.over.addChild(tx)
      return R(cx - ar, y - ar, 2 * ar, 2 * ar)
    }
    let vy = cy
    if (sp.atk != null) { lay.atk = circle(cy, 0xc02a2a, sp.atk, 0xffffff); vy = cy + 2 * ar + 2 * k }
    if (sp.votes) lay.vote = circle(vy, 0x8a5a26, sp.votes, 0xfff3d6)
    if (n) {
      const ph = 30 * k, multi = !!sp.actMulti, pw1 = !multi ? 96 * k : 28 * k, gap = 4 * k, tot = n * pw1 + (n - 1) * gap, bottom = h + 3 * k, x0 = (w - tot) / 2
      acts.forEach((a, i) => {
        const r = R(x0 + i * (pw1 + gap), bottom - ph, pw1, ph); lay.acts.push(r)
        const hh = Math.max(ph, 36), hit = R(r.x - 2, Math.min(bottom + 6 * k - hh, r.y - (hh - ph) / 2), pw1 + 4, hh)
        const b = new Container(); b.eventMode = 'static'; b.cursor = 'pointer'; b.position.set(r.x, r.y)
        const g = new Graphics().roundRect(0, 0, pw1, ph, ph / 2).fill(a.used ? 0x4a4338 : 0xd9a93a).stroke({ color: 0xfff0b8, width: 1.5 })
        if (!a.used) g.roundRect(2, 2, pw1 - 4, ph / 2 - 1, ph / 4).fill({ color: 0xffffff, alpha: 0.14 })
        const tx = plain(mkText(!multi ? 'Activate' : String(a.num), fs(13), 0x1b1206, '800')); tx.anchor.set(0.5); tx.position.set(pw1 / 2, ph / 2)
        b.addChild(g, tx); b.hitArea = new Rectangle(hit.x - r.x, hit.y - r.y, hit.w, hit.h); lay.hit = hit
        b.on('pointerdown', e => e.stopPropagation())
        b.on('pointertap', e => { e.stopPropagation(); if (!a.used && sp.onAct) sp.onAct(a) })
        b.on('pointerover', e => { e.stopPropagation(); if (this.actOver) this.actOver(a, b) })
        b.on('pointerout', e => { e.stopPropagation(); if (this.actOut) this.actOut(a, b) })
        this.over.addChild(b)
      })
    }
    if (sp.sil) {                                           // silenced ribbon: dark band, gold lettering, muted speaker-off icon; right of the stat badges so they stay clear
      const rh = Math.max(11, 17 * k), x0 = Math.min(w * 0.3, 29 * k), ry = Math.round(h * 0.5 - rh / 2) - 1, nt = rh * 0.4
      const rg = new Graphics()
      rg.poly([x0 + nt, ry, w, ry, w, ry + rh, x0 + nt, ry + rh, x0, ry + rh / 2]).fill({ color: 0x14100b, alpha: 0.93 })
      rg.moveTo(x0 + nt, ry).lineTo(w, ry).moveTo(x0 + nt, ry + rh).lineTo(w, ry + rh).stroke({ color: 0xd9a93a, width: Math.max(1, 1.2 * k), alpha: 0.95 })
      const ix = x0 + nt + rh * 0.55, iy = ry + rh / 2, u = rh * 0.26                // speaker with a slash, all in a muted grey-gold
      rg.poly([ix - u * 1.1, iy - u * 0.5, ix - u * 0.2, iy - u * 0.5, ix + u * 0.7, iy - u * 1.2, ix + u * 0.7, iy + u * 1.2, ix - u * 0.2, iy + u * 0.5, ix - u * 1.1, iy + u * 0.5]).fill(0x8f8266)
      rg.moveTo(ix - u * 1.3, iy + u * 1.4).lineTo(ix + u * 1.3, iy - u * 1.4).stroke({ color: 0xbfae86, width: Math.max(1.1, 1.3 * k) })
      this.over.addChild(rg)
      const tx = plain(mkText('SILENCED', Math.max(8, Math.round(rh * 0.62)), 0xf0c25a, '800')); tx.anchor.set(0, 0.5)
      const tx0 = ix + u * 1.8, room = w - 2 - tx0; if (tx.width > room) tx.scale.set(room / tx.width)
      tx.position.set(tx0, iy); this.over.addChild(tx)
      lay.sil = R(x0, ry, w - x0, rh)
    }
    if (sp.entN > 0) {                                      // entrench counter plate on the frame, top centre
      const cr = 5.5 * k, cyy = Math.min(ins, 7 * k) / 2 + 1 * k
      this.over.addChild(new Graphics().circle(w / 2, cyy, cr).fill(0x2b2d33).stroke({ color: 0xc9ced6, width: 1 }))
      const tx = plain(mkText(sp.entN, fs(8), 0xffffff, '800')); tx.anchor.set(0.5); tx.position.set(w / 2, cyy); this.over.addChild(tx)
      lay.counter = R(w / 2 - cr, cyy - cr, 2 * cr, 2 * cr)
    }
  }
}
