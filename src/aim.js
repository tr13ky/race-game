// Targeting on the table. While an effect is pending or a target is being picked, its source card is shown enlarged (normally on the
// right) with the targeted words boxed in the arrow's colour: red = harmful, blue = helpful. Arrows run from that box to the targets,
// each with a short label. Several effects pending: the big card is #1 (resolves next), the others are numbered strips under it in
// resolve order; hovering a strip previews it. What is drawn comes from the game state (see aimstate.js), so every screen shows it.
import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import { mkText } from './card.js'
import { tex } from './assets.js'
import { tokenize, iconSprite } from './richtext.js'
import { installAimState, textOf } from './aimstate.js'
import { installBoardPick } from './boardpick.js'
import { FinishLayer, finishFor } from './foil-fx.js'
import { pileCardCloser } from './pilecard.js'

export const TONE = { bad: 0xff3b30, good: 0x2fc6f0 }
const BOXBG = 0x231b1b
const ECHO_MS = 2200      // how long another player's targeting stays up after it has resolved
const flat = (str, size, fill, weight) => { const n = mkText(str, size, fill, weight); n.style.stroke = { color: 0, width: 0 }; return n }
const hexOf = c => parseInt(String(c).slice(1), 16)
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const clear = c => c.removeChildren().forEach(x => x.destroy({ children: true }))
// the point on the boxed words' outline nearest to the target (corners are rounded, hence the small inset). A target off to the side
// at about the same height leaves from the bottom corner, so the arrow does not strike through the words beside the box.
function boxExit(rects, to) {
  let best = null
  for (const q of rects) {
    let x = Math.max(q.x, Math.min(q.x + q.w, to.x)), y = Math.max(q.y, Math.min(q.y + q.h, to.y))
    if ((to.x < q.x || to.x > q.x + q.w) && to.y >= q.y) y = q.y + q.h
    if ((x === q.x || x === q.x + q.w) && (y === q.y || y === q.y + q.h)) { x += x === q.x ? 1.5 : -1.5; y += y === q.y ? 1.5 : -1.5 }
    const d = Math.hypot(to.x - x, to.y - y)
    if (!best || d < best.d) best = { x, y, d }
  }
  return { x: best.x, y: best.y, r: 0, box: true }
}

export function installAim() {
  installAimState()
  installBoardPick()
  const R = () => window.RACE
  // No floating None / Cancel box while picking a target: those buttons are in the bottom bar (hud.js), and right-click or Esc cancel.
  // A shop pick keeps its buttons in this bar, moved to the bottom corner over the drawer (style.css), which covers the table's own.
  const banner = window.renderBanner
  window.renderBanner = function () {
    const out = banner.apply(this, arguments), b = document.getElementById('tbanner')
    b?.classList.remove('shoppick')
    const t = R().G?.target
    if (!b || !t || t.polPick || t.kind === 'yesno' || !R().tgtMine()) return out
    if (!b.classList.contains('compact')) b.querySelectorAll('button[onclick^="pickTarget"]').forEach(x => x.remove())   // a bar with a text of its own keeps the text
    else if (t.okShop && t.cancel) { b.classList.add('shoppick'); b.querySelector('.kw')?.remove() }
    else b.hidden = true
    return out
  }
  // core.js right-click-cancels card abilities only; policy abilities and choices made ahead of time have no source card
  document.addEventListener('contextmenu', e => {
    const G = R().G, t = G && !G.sim && G.target
    if (t && t.src == null && t.cancel && !t.polPick && R().tgtMine()) { e.preventDefault(); R().pickTarget(t.back ? '__back' : null) }
  }, true)
}

// With an enlarged card open (card menu or card viewer), a right-click anywhere only closes it. Decided on pointerdown, because
// contextmenu comes before pointerup on Mac / Linux and after it on Windows (where the opening click's lands on the new view).
// Caught on window, so the closing click opens nothing and cancels no targeting. Install BEFORE Pixi starts: it listens for
// pointerup on window too, and keeps the last right-press, so a release it sees over that card would reopen it.
export function installRightClose() {
  let closing = false
  const typing = e => e.target.closest?.('input, textarea, [contenteditable]')
  const closer = () => {
    const front = pileCardCloser()      // a card in front of a pile list
    if (front) return front
    if (document.querySelector('#pview:not([hidden]) .insp')) return () => window.RACE.hidePview()
    if (window.RACE.pviewOpen()) return null      // a pile list on top
    const b = [...document.querySelectorAll('#modal:not([hidden]) .box:has(.insp .tools) .opts button')].find(b => /^close$/i.test(b.textContent.trim()))
    return b ? () => b.click() : null
  }
  window.addEventListener('pointerdown', e => {
    const close = e.button === 2 && !typing(e) && closer()
    closing = !!close
    if (close) { e.stopImmediatePropagation(); close() }
  }, true)
  window.addEventListener('pointerup', e => { if (closing && e.button === 2) e.stopImmediatePropagation() }, true)
  window.addEventListener('contextmenu', e => {
    if (typing(e)) return
    if (closing) { e.preventDefault(); e.stopImmediatePropagation() }
    else if (closer()) e.preventDefault()
  }, true)
}

export class Aim {
  constructor(table) {
    this.t = table
    this.g = table.arrowG
    this.labels = new Container(); table.layers.arrows.addChild(this.labels); this.pills = new Map(); this.badges = new Container()
    // the arrows are drawn over the hover preview, so it never hides part of one
    const stage = table.app.stage; stage.addChildAt(table.layers.arrows, stage.getChildIndex(table.layers.preview))
    this.card = new Container(); this.card.alpha = 0
    this.strips = new Container()
    table.layers.stack.addChild(this.card, this.strips)
    this.sig = ''; this.stripSig = ''; this.badgeSig = ''
    this.peek = null            // id of the strip under the mouse
    this.anchors = new Map()    // clause -> where its arrows start on the big card
    this.place = null           // where the big card and strips are
    this.echo = null; this.echoSeen = ''
    this.lastPt = new Map()     // where each card in play was last seen
    this.top = null; this.order = []; this.grow = null
    // a District prompt takes a click anywhere in the District: on a card, a corporation slot or the policy bar too. Caught on the way
    // down, so whatever was under the pointer does not also act on it.
    stage.addEventListener('pointertap', e => this.tapDistrict(e), { capture: true })
  }
  // the District of a card view, else of a screen point (-1: neither)
  districtOf(card, p) {
    const m = this.t.m, i = card ? this.t.R.G.districts.findIndex(d => d.cards.includes(card)) : -1
    if (i >= 0 || !m || p.y < m.laneTop || p.y > m.laneBottom) return i
    return [0, 1, 2].find(k => p.x >= m.laneL(k, p.y) && p.x <= m.laneR(k, p.y)) ?? -1
  }
  tapDistrict(e) {
    const t = this.t, R = t.R, G = R.G, T = G && !G.sim && G.target
    if (!T || T.kind !== 'district' || !R.tgtMine() || e.button > 0) return
    let o = e.target
    while (o && !o.card && o !== t.layers.lanes && o !== t.layers.cards) o = o.parent
    if (!o) return                  // not on the table: hand, buttons, piles, ...
    const i = this.districtOf(o.card, e.global)
    if (!T.ok.has(i)) return
    e.stopPropagation(); t.hideTip(); R.pickTarget(i)
  }

  // ---------- what is pending, in resolve order ----------
  pending(G) {
    const R = this.t.R, t = G.target && G.target.kind !== 'yesno' && !G.target.polPick ? G.target : null
    const mine = !!t && R.tgtMine()
    // the same source can be pending twice: its id counts from the bottom of the stack, so it stays put as others resolve
    const seen = new Map()
    const list = (G.stack || []).map(e => { const n = seen.get(e.src) || 0; seen.set(e.src, n + 1); return { id: e.src + '#' + n, src: e.src, e } }).reverse()
    const a = t && t.aim
    const from = !t ? null : t.src != null ? t.src : a?.polD != null ? 'pol' + a.polD : a && a.stk >= 0 ? G.stack[a.stk]?.src : t.dist != null && a ? 'pol' + t.dist : null
    if (from != null) {
      const i = list.findIndex(it => it.src === from)
      const it = i < 0 ? { id: from + '#pick', src: from } : list.splice(i, 1)[0]
      it.aim = a; it.pick = mine; list.unshift(it)
    }
    return this.withEcho(G, list)
  }
  withEcho(G, list) {
    const now = performance.now(), e = G.aimEcho
    if (e) {
      const sig = e.n + ':' + e.tg.join()
      if (sig !== this.echoSeen) {
        this.echoSeen = sig
        const p = G.players[e.by]
        this.echo = p && !window.viewerMayAct(p) ? { e, until: now + ECHO_MS } : null
      }
    }
    const x = this.echo; if (!x) return list
    if (list.some(it => it.src === x.e.src)) x.until = now + ECHO_MS
    else if (!list.length) {
      if (now > x.until) this.echo = null
      else return [{ id: x.e.src + '#echo', src: x.e.src, e: x.e, echo: true }]
    }
    return list
  }
  rememberCards(G) {
    const inPlay = new Set(G.districts.flatMap(d => d.cards.map(c => c.uid)))
    for (const v of this.t.views.values()) if (!v.destroyed && v.card && inPlay.has(v.card.uid)) { const p = this.t.boundsOf(v); if (p) this.lastPt.set(v.card.uid, p) }
  }

  // ---------- the source on the table ----------
  sourceView(src) {
    const t = this.t
    if (typeof src === 'string') return t.stripObjs && t.stripObjs[+src.slice(3)]?.policy
    for (const v of t.views.values()) if (v.card && v.card.uid === src && !v.destroyed) return v
    return null
  }

  tick(dt) {
    const t = this.t, G = t.R.G, s = t.m ? t.m.s : 1, g = this.g
    g.clear()
    const on = G && !G.sim && G.players && t.m
    if (on) this.rememberCards(G)
    const list = on ? this.pending(G) : []
    const focus = Math.max(0, list.findIndex(it => it.id === this.peek))
    const arrows = []
    list.forEach((it, n) => {
      const view = this.sourceView(it.src), f = view && t.boundsOf(view), e = it.e
      if (e) e.tg.forEach((k, i) => {
        if (e.tg.indexOf(k) !== i) return
        // a card that has left the table (killed, purged) keeps its arrow on the place it was
        const to = it.echo ? this.lastPt.get(k) || t.targetPoint(k) : t.targetPoint(k) || this.lastPt.get(k)
        if (to) arrows.push({ src: it.src, n, f, to, a: e.aim && e.aim[i], id: it.id + '|' + k })
      })
      if (it.pick && t.pointer && !window.__overDrawer) {
        const over = this.hoverTarget(G)
        const lb = it.aim?.lbs?.[over?.key]      // the label for what is under the pointer, where it differs per target
        arrows.push({ src: it.src, n, f, to: over || { ...t.pointer, r: 0 }, a: lb ? { ...it.aim, lb } : it.aim, pick: true, idle: !over, id: 'pick' })
      }
    })
    arrows.sort((a, b) => (a.n === focus) - (b.n === focus))      // the bright arrows are drawn last, on top
    this.updateCard(dt, G, list, focus, arrows, s)
    if (this.cardFx && !this.cardFx.destroyed) this.cardFx.tick()
    // #1's arrows (or the previewed card's) leave from the boxed words
    for (const a of arrows) {
      if (a.n !== focus || !this.anchors.size) continue
      a.f = boxExit(this.anchors.get(a.a?.m || '') || this.anchors.values().next().value, a.to)
    }
    // with the pointer on the big card and no target under it, there is nothing to aim at: no arrow across the card
    const P = this.place, p = t.pointer
    const onCard = P && p && p.x > P.x && p.x < P.x + P.w && p.y > P.y && p.y < P.y + P.h
    this.drawArrows(arrows.filter(a => a.f && !(a.idle && onCard)), list, focus, s)
  }

  // the valid target under the pointer while choosing (the same things a click would pick): where the arrow snaps to
  hoverTarget(G) {
    const t = this.t, R = t.R, T = G.target, p = t.pointer
    if (!T || !p || !R.tgtMine()) return null
    const inside = o => !!o && !o.destroyed && o.getBounds().containsPoint(p.x, p.y)
    const near = q => !!q && Math.hypot(p.x - q.x, p.y - q.y) <= q.r
    if (T.kind === 'card') {
      const v = [...t.views.values()].filter(v => v.spec?.tgt && v.visible && inside(v)).sort((a, b) => b.zIndex - a.zIndex)[0]
      if (v) return { ...t.boundsOf(v), key: v.card.uid }
    }
    for (const k of Object.keys(T.okC || {})) {
      const [d, i] = k.split(',').map(Number), box = t.stripObjs?.[d]?.corps?.[i]
      if (inside(box)) return { ...t.boundsOf(box), key: 'c' + k }
    }
    for (const i of T.okP || []) { const q = t.targetPoint('p' + i); if (near(q)) return q }
    if (T.kind === 'card') for (const pl of G.players) for (const z of ['deck', 'discard', 'classified', 'purged']) {
      const q = t.targetPoint('z' + pl.idx + ',' + (z === 'purged' ? 'purge' : z))
      if (near(q) && R.tgtInPile(pl, z).length) return q
    }
    if (T.kind === 'district') {
      const v = [...t.views.values()].filter(v => v.card && v.visible && inside(v)).sort((a, b) => b.zIndex - a.zIndex)[0]
      const i = this.districtOf(v?.card, p)
      if (T.ok.has(i)) return t.targetPoint('d' + i)
    }
    return null
  }

  drawArrows(arrows, list, focus, s) {
    const g = this.g, pulse = 0.82 + 0.18 * Math.sin(performance.now() / 260)
    const used = new Set(), perTarget = new Map(), glow = new Map(), badges = []
    for (const { src, n: no, f, to, a, pick, idle, id } of arrows) {
      // idle: still choosing with no target under the pointer, so a faint thin line with nothing written at its end
      const col = TONE[a && a.tone] || TONE.bad, top = no === focus, dim = idle ? 0.5 : top ? 1 : 0.25, thin = idle ? 0.65 : 1, glowOn = idle ? 1 : pulse
      if (top) glow.set(src, col)
      const dx = to.x - f.x, dy = to.y - f.y, len = Math.hypot(dx, dy); if (len < 8) continue
      const ux = dx / len, uy = dy / len
      const sx = f.x + ux * Math.min(f.r * 0.5, 30 * s), sy = f.y + uy * Math.min(f.r * 0.5, 30 * s)
      const stop = pick ? 0 : Math.min(to.r * 0.9, 56 * s) + 6 * s
      const ex = to.x - ux * stop, ey = to.y - uy * stop
      // From the boxed words the curve bows towards the target's side (down for a target below), so it drops away from the line
      // of text at once instead of running along it. From a card on the table it arcs as before.
      const bend = f.box ? Math.min(60 * s, len * 0.12) * ((dy > -80 * s) === (ux >= 0) ? 1 : -1) : Math.min(90 * s, len * 0.22)
      const cx = (sx + ex) / 2 - uy * bend, cy = (sy + ey) / 2 + ux * bend
      const tx = ex - cx, ty = ey - cy, tl = Math.hypot(tx, ty) || 1, hx = tx / tl, hy = ty / tl
      const hl = 24 * s * thin, hw = 13 * s * thin, bx = ex - hx * hl, by = ey - hy * hl
      const line = (w, c, al) => g.moveTo(sx, sy).quadraticCurveTo(cx, cy, bx, by).stroke({ width: w * thin, color: c, alpha: al, cap: f.box ? 'butt' : 'round' })      // butt: starts on the box outline, not over the words
      line(10 * s, 0x000000, 0.45 * glowOn * dim); line(5.5 * s, col, glowOn * dim)
      const head = (c, al, k) => g.poly([ex + hx * 3 * s * k, ey + hy * 3 * s * k, bx - hy * hw * k, by + hx * hw * k, bx + hy * hw * k, by - hx * hw * k]).fill({ color: c, alpha: al })
      head(0x000000, 0.45 * glowOn * dim, 1.35); head(col, glowOn * dim, 1)
      if (idle) continue
      let badge = list.length > 1 ? { x: bx - hx * 30 * s, y: by - hy * 30 * s } : null
      if (a && a.lb) {
        const pid = [id, a.lb, a.ic, a.tone, s].join('|')
        let p = this.pills.get(pid); if (!p) { p = this.pill(a, s); this.pills.set(pid, p); this.labels.addChild(p) }
        p.alpha = top ? 1 : 0.6
        const at = Math.round(to.x) + ',' + Math.round(to.y), n = perTarget.get(at) || 0; perTarget.set(at, n + 1)
        if (pick) p.position.set(to.x - p.pw / 2 + 4 * s, to.y - 40 * s)
        else p.position.set(bx - hx * 8 * s - p.pw / 2, by - hy * 8 * s - 13 * s - n * 28 * s)
        used.add(pid)
        if (badge) badge = { x: p.position.x - 9 * s, y: p.position.y + 13 * s }
      }
      if (badge) badges.push({ ...badge, no, col, al: top ? 1 : 0.7 })
    }
    for (const [k, p] of this.pills) if (!used.has(k)) { p.destroy({ children: true }); this.pills.delete(k) }
    // the number beside each label is the effect's place in the resolve order
    const sig = badges.map(b => b.no + ':' + b.col).join() + '|' + s
    if (sig !== this.badgeSig) { this.badgeSig = sig; clear(this.badges); for (const b of badges) this.badges.addChild(this.badge(b.no + 1, b.col, 12 * s)) }
    badges.forEach((b, i) => { const c = this.badges.children[i]; c.position.set(b.x, b.y); c.alpha = b.al })
    this.labels.addChild(this.badges)
    for (const [src, col] of glow) {
      const o = this.sourceView(src); if (!o || o.destroyed) continue
      const b = o.getBounds()
      for (const [off, w, al] of [[9, 8, 0.16], [6, 5, 0.35], [3, 3, 1]]) g.roundRect(b.x - off * s, b.y - off * s, b.width + 2 * off * s, b.height + 2 * off * s, 12 * s).stroke({ width: w * s, color: col, alpha: al * pulse })
    }
  }
  badge(n, col, r) {
    const c = new Container(), tx = flat(String(n), Math.round(r * 1.25), 0x140e08, '800')
    tx.anchor.set(0.5); c.addChild(new Graphics().circle(0, 0, r).fill(0xf6dd9a).stroke({ color: col, width: 3 }), tx)
    return c
  }
  pill(a, s) {
    const c = new Container(), tx = flat(a.lb, Math.round(15 * s), 0xffffff, '800')
    const iw = a.ic ? 23 * s : 0, w = tx.width + iw + 16 * s, h = 26 * s
    c.addChild(new Graphics().roundRect(0, 0, w, h, h / 2).fill(a.tone === 'good' ? 0x0b5f7c : 0x9c1b16).stroke({ color: TONE[a.tone] || TONE.bad, width: 2 }))
    tx.position.set(8 * s, (h - tx.height) / 2); c.addChild(tx)
    if (a.ic) { const i = iconSprite(a.ic, Math.round(20 * s)); i.position.set(8 * s + tx.width + 3 * s, (h - 20 * s) / 2); c.addChild(i) }
    c.pw = w
    return c
  }

  // ---------- the big card ----------
  // what it shows for one pending item: title, text, art and the words to box
  model(G, item) {
    const R = this.t.R, src = item.src
    const chosen = (item.e?.aim || []).filter(Boolean)
    const picking = item.aim || null
    const refs = []
    if (picking) refs.push({ ...picking, state: 'now' })
    for (const a of chosen) refs.push({ ...a, state: picking ? 'done' : 'now' })
    if (!refs.length && item.e?.info) refs.push({ ...item.e.info, state: 'now' })
    const c = typeof src === 'number' ? R.findCard(src) : null
    const polRef = refs.find(r => r.pol != null)
    const pol = polRef ? polRef.pol : typeof src === 'string' ? +src.slice(3) : null
    if (pol != null) {
      const D = G.districts[pol]; if (!D || !D.policy) return null
      const by = c && (c.faceUp || R.canSee(c, G.viewer)) ? 'used by ' + R.def(c).name : null
      return { src, title: D.name + ' policy', sub: by, text: String(D.policy.text || textOf('pol:' + D.policy.id)), url: null, faction: D.policy.f, refs }
    }
    if (!c || (!c.faceUp && !R.canSee(c, G.viewer))) return null
    const own = R.def(c).name, name = refs[0]?.name || own, text = textOf(name)
    // an ability granted by another card is read on that card
    const d = name === own ? R.def(c) : Object.values((0, eval)('CARDS')).find(v => v.name === name)
    if (!d) return null
    // cosmetic finish: only on the source card's own picture, never while it lies face down in a District
    const finish = name === own && !(R.inPlay(c) && !c.faceUp) ? finishFor(R, c) : null
    return { src, title: name, sub: name === own ? null : 'used by ' + own, text, url: d.img, refs, finish }
  }

  // rectangles the big card must stay off (hard) and would rather stay off (soft)
  obstacles(arrows) {
    const t = this.t, m = t.m, s = m.s, hard = [], soft = []
    const box = b => ({ x: b.x, y: b.y, w: b.width, h: b.height })
    for (let i = 0; i < 3; i++) { const y = m.stripY, l = m.laneL(i, y); hard.push({ x: l, y, w: m.laneR(i, y) - l, h: m.stripH }) }      // policies and corporation slots
    for (const v of t.views.values()) {
      if (v.destroyed || !v.spec || !v.visible) continue
      if (v.spec.tgt) hard.push(box(v.getBounds()))
      else if (v.spec.mode !== 'hand') soft.push(box(v.getBounds()))
    }
    for (const a of arrows) if (!a.pick) { const r = Math.max(a.to.r || 0, 40 * s); hard.push({ x: a.to.x - r, y: a.to.y - r, w: 2 * r, h: 2 * r }) }
    for (const p of Object.values(t.hud.portPos || {})) hard.push({ x: p.x - p.r, y: p.y - p.r, w: 2 * p.r, h: 2 * p.r })
    const cls = t.classRects && t.classRects[0]
    if (cls) hard.push({ x: cls.x - 10 * s, y: cls.y - 46 * s, w: m.W, h: m.H })                      // Auto-pass, Classified slots, phase button
    hard.push({ x: m.W / 2 - 390 * s, y: m.handTop - 20 * s, w: 780 * s, h: m.H })                    // your hand
    hard.push({ x: m.X(490), y: 0, w: 600 * s, h: 125 * s })                                          // the opponent's piles and portrait
    hard.push({ x: 0, y: 0, w: 385 * s, h: 46 * s })                                                  // top buttons
    if (t.pilesBox) hard.push(t.pilesBox)
    const dr = document.querySelector('#shopDrawer.open')                                              // the open shop covers the table
    if (dr) { const w = dr.offsetWidth; hard.push({ x: m.W - w, y: 0, w, h: m.H }) }
    hard.push({ x: m.W - 520 * s, y: m.YB(975), w: m.W, h: m.H })                                      // turn line and its buttons
    const dp = document.getElementById('dp-panel')?.getBoundingClientRect()                            // the Daily puzzle panel
    if (dp) hard.push({ x: dp.left, y: dp.top, w: dp.width, h: dp.height })
    const bar = document.getElementById('tbanner')                                                    // a None / Done / Skip prompt
    if (bar && !bar.hidden) { const r = bar.getBoundingClientRect(); if (r.width) hard.push({ x: r.left, y: r.top, w: r.width, h: r.height }) }
    return { hard, soft }
  }
  // a free w x h spot: the right edge first, then a little further in, then the left edge; as near to prefY as possible
  spot(w, h, prefY, blocks, xs, bottom = this.t.m.H - 8) {
    const m = this.t.m, maxY = bottom - h, top = this.top0()
    if (maxY < top) return null
    const y0 = Math.max(top, Math.min(maxY, prefY))
    for (const x of xs || this.columns(w)) {
      const near = blocks.filter(b => b.x < x + w && x < b.x + b.w)
      for (let d = 0; d <= m.H; d += 6) for (const y of d ? [y0 - d, y0 + d] : [y0]) {
        if (y >= top && y <= maxY && !near.some(b => hit({ x, y, w, h }, b))) return { x: Math.round(x), y: Math.round(y) }
      }
    }
    return null
  }
  // the highest the big card may sit: below the screen edge, with room for its number on the corner
  top0() { return Math.round(36 * this.t.m.s) }
  columns(w) {
    const m = this.t.m, right = m.W - w - 10 * m.s, xs = []
    for (let k = 0; k <= 6; k++) xs.push(right - k * 30 * m.s)
    xs.push(10 * m.s)
    return xs
  }
  // where the card and the waiting strips go. Kept while it stays clear, so it does not jump around.
  layout(ratio, rows, rowH, arrows) {
    const m = this.t.m, s = m.s, { hard, soft } = this.obstacles(arrows), all = hard.concat(soft)
    const stripsH = rows * rowH, key = [m.W, m.H, ratio, rows, !!document.querySelector('#shopDrawer.open')].join()
    const P = this.place
    if (P && P.key === key) {
      const blocks = P.strict ? all : hard
      const rects = [{ x: P.x, y: P.y, w: P.w, h: P.h }]
      if (rows) rects.push({ x: P.sx, y: P.sy, w: P.sw, h: stripsH })
      if (!rects.some(r => blocks.some(b => hit(r, b)))) return P
    }
    const k = Math.max(0.8, s), wMax = Math.round(310 * k), wMin = Math.round(140 * k)
    const search = (blocks, floor, together, bottom) => {
      for (let w = wMax; w >= floor; w -= 6) {
        const h = Math.round(w * ratio), total = together && rows ? h + 8 + stripsH : h
        const columns = bottom ? this.columns(w).slice(0, -1) : null
        const at = this.spot(w, total, bottom ? this.top0() : 405 * s - total / 2, blocks, columns, bottom)
        if (!at) continue
        if (!rows || together) return { ...at, w, h, sx: at.x, sy: at.y + h + 8, sw: w }
        // The strips apart from the card: further down its column, past the District rows. They may be narrower than the card,
        // lined up with its outer edge; only if nothing there is free do they go elsewhere.
        const taken = blocks.concat([{ x: at.x, y: at.y, w, h }]), past = [{ x: 0, y: 0, w: m.W, h: at.y + h }]
        for (let sw = w; sw >= Math.min(w, 150 * k); sw -= 12) {
          const sx = at.x + w / 2 < m.W / 2 ? at.x : at.x + w - sw
          const below = this.spot(sw, stripsH, at.y + h + 8, taken.concat(past), [sx])
          if (below) return { ...at, w, h, sx: below.x, sy: below.y, sw }
        }
        const other = this.spot(w, stripsH, at.y + h + 8, taken)
        if (other) return { ...at, w, h, sx: other.x, sy: other.y, sw: w }
      }
      return null
    }
    // First choice: top right, above the District rows (with the strips under it, or else below the rows). Then anywhere free.
    const comfy = Math.round(215 * k), small = Math.round(180 * k), rowsTop = m.stripY - 6
    let strict = true, found = search(all, comfy, true, rowsTop) || search(hard, comfy, true, rowsTop)
      || (rows ? search(all, comfy, false, rowsTop) || search(hard, comfy, false, rowsTop) : null)
      || search(hard, small, true, rowsTop) || search(all, comfy, true) || (rows ? search(all, comfy, false) : null)
    if (!found) { strict = false; found = search(hard, small, true) || search(hard, wMin, false) || search(hard, wMin, true) }
    if (!found) { const w = wMin, h = Math.round(w * ratio); found = { x: Math.round(m.W - w - 10 * s), y: this.top0(), w, h, sx: Math.round(m.W - w - 10 * s), sy: this.top0() + h + 8, sw: w } }
    if (strict && soft.some(b => hit(found, b))) strict = false
    return (this.place = { ...found, key, strict, left: found.x + found.w / 2 < m.W / 2 })
  }

  updateCard(dt, G, list, focus, arrows, s) {
    const t = this.t
    const md = list.length ? this.model(G, list[focus]) : null
    let want = 0
    if (md) {
      want = 1
      const no = list.length > 1 ? focus + 1 : 0, rowH = Math.round(36 * Math.max(0.85, s))
      const P = this.layout(md.url ? 1.4 : 0.8, list.length - 1, rowH, arrows)
      const sig = JSON.stringify([md.title, md.sub, md.text, md.refs.map(r => [r.m, r.tone, r.state]), P.x, P.y, P.w, no, s, md.finish])
      if (sig !== this.sig) {
        this.sig = sig
        clear(this.card); this.anchors.clear()
        if (md.url) this.buildCard(md, P); else this.buildPolicy(md, P)
        if (no) { const b = this.badge(no, TONE[md.refs[0]?.tone] || TONE.bad, 17 * Math.max(0.85, s)); b.position.set(P.x + (P.left ? P.w : 0), P.y); this.card.addChild(b) }
      }
      this.buildStrips(G, list, focus, P, rowH, s)
      // when #1 has resolved, the next one grows out of its strip into the big card
      const top = list[0].id
      if (this.top !== top) {
        const i = this.order.indexOf(top)
        if (i > 0 && this.order.length > list.length && this.stripRects) this.grow = { t: 0, from: this.stripRects[i - 1] }
        this.top = top
      }
      this.order = list.map(it => it.id)
    } else { this.top = null; this.order = [] }
    this.animate(dt, want)
  }
  animate(dt, want) {
    const c = this.card, P = this.place
    c.alpha += (want - c.alpha) * Math.min(1, dt * 14)
    this.strips.alpha = c.alpha
    if (this.grow && P && this.grow.from) {
      const g = this.grow; g.t = Math.min(1, g.t + dt / 0.22)
      const e = 1 - (1 - g.t) ** 3, k = (g.from.h / P.h) * (1 - e) + e
      c.scale.set(k); c.position.set(g.from.x + (P.x - g.from.x) * e - P.x * k, g.from.y + (P.y - g.from.y) * e - P.y * k); c.alpha = 1
      if (g.t >= 1) this.grow = null
    } else { c.scale.set(1); c.position.set(0, 0) }
    if (!want && c.alpha < 0.03 && this.sig) { this.sig = ''; c.alpha = 0; clear(c); this.place = null }
    if (!want) {
      this.anchors.clear()
      if (this.stripSig) { this.stripSig = ''; this.peek = null; this.stripRects = null; clear(this.strips) }
    }
  }
  // the effects still waiting: number, card name, owner's colour. What each does is at the end of its arrows.
  buildStrips(G, list, focus, P, rowH, s) {
    const R = this.t.R
    const rows = list.slice(1).map((it, i) => {
      const c = typeof it.src === 'number' ? R.findCard(it.src) : null
      const D = c ? null : G.districts[+String(it.src).slice(3)]
      const name = c ? (c.faceUp || R.canSee(c, G.viewer) ? R.def(c).name : 'Hidden card') : D?.name + ' policy'
      return { id: it.id, no: i + 2, name, color: c ? hexOf(G.players[c.owner].color) : 0xb98b3c, on: focus === i + 1 }
    })
    const sig = JSON.stringify([rows, P.sx, P.sy, P.sw])
    if (sig === this.stripSig) return
    this.stripSig = sig; clear(this.strips)
    // a strip that has gone from under the mouse never says so
    const ids = rows.map(r => r.id).join()
    if (ids !== this.stripIds) { this.stripIds = ids; if (this.peek != null) { this.peek = null; rows.forEach(r => { r.on = false }) } }
    this.stripRects = rows.map((r, i) => ({ x: P.sx, y: P.sy + i * rowH, w: P.sw, h: rowH - 4 }))
    rows.forEach((r, i) => {
      const c = new Container(), w = P.sw, h = rowH - 4; c.position.set(P.sx, P.sy + i * rowH); c.eventMode = 'static'; c.cursor = 'pointer'
      c.addChild(new Graphics().roundRect(0, 0, w, h, 7).fill({ color: r.on ? 0x3a2c18 : 0x17110a, alpha: 0.96 }).stroke({ color: r.on ? 0xf6dd9a : 0x6b5230, width: r.on ? 2 : 1 })
        .roundRect(0, 0, 8, h, 4).fill(r.color))
      const b = this.badge(r.no, 0x6b5230, h * 0.34); b.position.set(26, h / 2)
      const n = flat(r.name, Math.max(13, Math.round(15 * s)), 0xf3e8cc, '700'); if (n.width > w - 50) n.scale.set((w - 50) / n.width); n.position.set(44, (h - n.height) / 2)
      c.addChild(b, n)
      c.on('pointerover', () => { this.peek = r.id })
      c.on('pointerout', () => { if (this.peek === r.id) this.peek = null })
      this.strips.addChild(c)
    })
  }

  frame(md, P, h) {
    const tone = TONE[(md.refs.find(r => r.state === 'now') || md.refs[0])?.tone] || TONE.bad, { x, y, w } = P
    this.card.addChild(new Graphics().roundRect(x - 7, y - 7, w + 14, h + 14, w * 0.06 + 6).stroke({ color: tone, width: 10, alpha: 0.25 })
      .roundRect(x - 4, y - 4, w + 8, h + 8, w * 0.06 + 3).fill(0x0c0907).stroke({ color: tone, width: 3 }))
  }
  // the card picture with its text box redrawn larger
  buildCard(md, P) {
    const { x, y, w, h } = P, C = this.card
    this.frame(md, P, h)
    const size = Math.max(13, Math.round(w * 0.052))
    const bx = x + Math.round(w * 0.035), bw = w - 2 * (bx - x), pad = Math.round(w * 0.03)
    const bg = BOXBG
    const body = this.text(md, bw - 2 * pad, size, bg)
    const head = md.sub ? flat(md.title, size, 0xf6dd9a, '800') : null
    const headH = head ? head.height : 0
    const boxBot = y + Math.round(h * 0.885)
    const boxTop = Math.min(y + Math.round(h * 0.645), boxBot - body.th - headH - 2 * pad)      // long text grows up over the art, never shrinks
    const sp = new Sprite(Texture.EMPTY), mk = new Graphics().roundRect(x, y, w, h, w * 0.05).fill(0xffffff)
    sp.mask = mk; sp.position.set(x, y); C.addChild(sp, mk)
    const fx = md.finish ? new FinishLayer(md.src) : null
    if (fx) { this.cardFx = fx; fx.position.set(x, y); fx.set(md.finish, w, h, true); C.addChild(fx) }
    const apply = tx => { if (sp.destroyed) return; sp.texture = tx; sp.width = w; sp.height = h; if (fx && !fx.destroyed) fx.paint(tx) }
    const tx = tex(md.url, apply); if (tx) apply(tx)
    C.addChild(new Graphics().roundRect(bx, boxTop, bw, boxBot - boxTop, 6).fill(bg))
    if (head) { head.position.set(bx + pad, boxTop + pad / 2); C.addChild(head) }
    const oy = boxTop + headH + Math.max(pad, Math.round((boxBot - boxTop - headH - body.th) / 2))
    this.addText(body, bx + pad, oy)
  }
  // a District policy has no card picture: a card in the faction's colour
  buildPolicy(md, P) {
    const { x, y, w, h } = P, C = this.card, pad = Math.round(w * 0.05)
    this.frame(md, P, h)
    const bar = hexOf((0, eval)('PFAC')[md.faction]?.bg || '#f1eee6')
    const headH = Math.round(w * 0.16)
    C.addChild(new Graphics().roundRect(x, y, w, h, w * 0.05).fill(BOXBG).roundRect(x, y, w, headH, w * 0.05).fill(bar))
    const title = flat(md.title, Math.max(14, Math.round(w * 0.072)), 0x140e08, '800')
    if (title.width > w - 2 * pad) title.scale.set((w - 2 * pad) / title.width)
    title.position.set(x + pad, y + (headH - title.height) / 2); C.addChild(title)
    let top = y + headH
    if (md.sub) { const n = flat(md.sub, Math.max(12, Math.round(w * 0.05)), 0xf6dd9a, '700'); n.position.set(x + pad, top + 4); C.addChild(n); top += n.height + 4 }
    const body = this.text(md, w - 2 * pad, Math.max(13, Math.round(w * 0.066)))
    this.addText(body, x + pad, top + Math.max(6, Math.round((y + h - top - body.th) / 2)))
  }
  // puts the text on the card and remembers where each boxed clause is: its arrows start on that outline
  addText(body, ox, oy) {
    body.position.set(ox, oy); this.card.addChild(body)
    // the same rectangles text() outlines, in screen coordinates
    for (const r of new Set(body.rects.map(q => q.r))) this.anchors.set(r.m || '', body.rects.filter(q => q.r === r).map(q => ({ x: ox + q.x - 1.5, y: oy + q.y - 1, w: q.w + 3, h: q.h + 2 })))
  }
  // the printed text with a glowing box round the targeted words; words that can't be placed box the whole text
  text(md, width, size, bg = BOXBG) {
    const str = md.text, marks = new Array(str.length).fill(null)
    const rank = { done: 1, now: 2 }
    let all = null
    for (const r of md.refs) {
      const i = r.m ? str.indexOf(r.m) : -1
      if (i < 0) { if (!all || rank[all.state] < rank[r.state]) all = r; continue }
      for (let j = i; j < i + r.m.length; j++) if (!marks[j] || rank[marks[j].state] < rank[r.state]) marks[j] = r
    }
    if (!md.refs.length) all = { tone: 'bad', state: 'now' }
    if (all) for (let j = 0; j < str.length; j++) if (!marks[j]) marks[j] = all
    const segs = []
    for (let i = 0; i < str.length;) { let j = i + 1; while (j < str.length && marks[j] === marks[i]) j++; segs.push({ s: str.slice(i, j), r: marks[i] }); i = j }
    const c = new Container(), back = new Graphics(); c.addChild(back)
    const probe = flat('a a', size, 0xffffff, '600'); const two = probe.width; probe.text = 'aa'; const space = two - probe.width, lh = Math.round(probe.height * 1.12); probe.destroy()
    const rects = []
    let x = 0, y = 0, gap = false, last = null
    const word = (node, w, r) => {
      if (x > 0 && gap && x + space + w > width) { x = 0; y += lh; gap = false }
      const at = x + (gap && x > 0 ? space : 0)
      node.position.set(at, y + (node.isIcon ? (lh - size * 1.15) / 2 : 0)); c.addChild(node)
      if (r) {
        if (last && last.r === r && last.y === y) last.w = at + w + 3 - last.x
        else rects.push(last = { r, x: at - 3, y, w: w + 6, h: lh })
      }
      x = at + w; gap = false
    }
    for (const sg of segs) {
      const fill = !sg.r ? 0x827a6e : sg.r.state === 'now' ? 0xffffff : 0xd8ccb4
      for (const tk of tokenize(sg.s)) {
        if (tk.i) { const ic = iconSprite(tk.i, Math.round(size * 1.15)); ic.isIcon = true; ic.alpha = sg.r ? 1 : 0.4; word(ic, size * 1.15 + 2, sg.r); continue }
        for (const part of tk.t.split(/(\n|[^\S\n]+)/)) {
          if (!part) continue
          if (part === '\n') { x = 0; y += Math.round(lh * 1.25); gap = false; last = null } else if (/^\s+$/.test(part)) gap = true
          else { const n = flat(part, size, fill, sg.r?.state === 'now' ? '800' : '600'); word(n, n.width, sg.r) }
        }
      }
    }
    // one outline round the whole clause: stroke every line, then fill the inside back in
    for (const r of new Set(rects.map(q => q.r))) {
      const own = rects.filter(q => q.r === r), col = TONE[r.tone] || TONE.bad, al = r.state === 'now' ? 1 : 0.35
      for (const [wd, a] of [[9, 0.28], [3.5, 1]]) for (const q of own) back.roundRect(q.x - 1.5, q.y - 1, q.w + 3, q.h + 2, 5).stroke({ width: wd, color: col, alpha: a * al })
      for (const q of own) back.roundRect(q.x, q.y, q.w, q.h, 3).fill(bg)
      for (const q of own) back.roundRect(q.x, q.y, q.w, q.h, 3).fill({ color: col, alpha: 0.14 * al })
    }
    c.th = y + lh; c.rects = rects
    return c
  }
}
