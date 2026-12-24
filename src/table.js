import { Container, Graphics, Sprite, Texture, Rectangle } from 'pixi.js'
import { CardView, mkText } from './card.js'
import { tex, avatarTex } from './assets.js'
import { makeBackground, geom } from './bg.js'
import { Battlefield, fit, floorEdge } from './battlefield.js'
import { Hud } from './hud.js'
import { syncVotePanel } from './votepanel.js'
import { richText } from './richtext.js'
import { look, onLook } from './look.js'

const hex = c => parseInt(String(c).replace('#', ''), 16)

// Pixi table: layout + diffing of card views (reused by uid). Game state is read from window.RACE (the untouched legacy engine).
export class Table {
  constructor(app, RACE) {
    this.app = app; this.R = RACE
    this.views = new Map(); this.dirty = true; this.dragging = null; this.down = null; this.hoverTimer = null
    const st = app.stage; st.eventMode = 'static'; st.hitArea = app.screen
    this.bg = new Sprite(); this.layers = {}
    for (const n of ['bg', 'lanes', 'cards', 'hud', 'hand', 'stack', 'arrows', 'drag', 'preview', 'tip', 'toast', 'over']) { const c = new Container(); c.label = n; this.layers[n] = c; st.addChild(c) }
    this.battlefield = new Battlefield(app.renderer, () => this.invalidate()); this.layers.bg.addChild(this.bg, this.battlefield.view); this.layers.hand.sortableChildren = true; this.layers.cards.sortableChildren = true
    this.layers.arrows.eventMode = 'none'; this.arrowG = new Graphics(); this.layers.arrows.addChild(this.arrowG); this.layers.preview.eventMode = 'none'; this.layers.tip.eventMode = 'none'; this.layers.toast.eventMode = 'none'; this.layers.bg.eventMode = 'none'; this.layers.drag.eventMode = 'none'; this.layers.preview.interactiveChildren = false; this.layers.tip.interactiveChildren = false; this.layers.bg.interactiveChildren = false
    this.hud = new Hud(this)
    onLook(() => { this.hud.sig = ''; this.invalidate() })      // redraw live when a visual switch is flipped
    this.size = { w: 0, h: 0 }
    window.addEventListener('keydown', e => this.onKey(e))
    st.on('globalpointermove', e => this.onMove(e)); st.on('pointerup', e => this.onUp(e)); st.on('pointerupoutside', e => this.onUp(e))
    app.canvas.addEventListener('contextmenu', e => e.preventDefault())
    app.renderer.on('resize', () => { this.dirty = true })
    app.ticker.add(t => {
      if (this.dirty) { this.dirty = false; try { this.render() } catch (e) { console.error('render failed', e) } }
      const dt = Math.min(0.05, t.deltaMS / 1000)
      for (const [k, v] of this.views) { if (v.destroyed) { this.views.delete(k); continue } if (!v.dragging) v.tick(dt) }   // a view destroyed elsewhere (a layer cleared mid-frame) has no position/scale left: never tick it
      this.hud.tickPreview(dt)
      this.drawArrows()
      const pt = this.pointer
      for (const v of this.views.values()) if (v.hovered && !v.dragging && !v.destroyed && !(pt && v.getBounds().containsPoint(pt.x, pt.y))) { v.hovered = false; this.hoverEnd(); this.hideTip(); this.updatePreview() }
    })
  }
  invalidate() { this.dirty = true }

  // ---------- targeting arrows: from the card whose ability is waiting for Classified responses to each thing it targets (G.stack[].src / .tg) ----------
  // tg keys: card uid (number), 'p<seat>' player portrait, 'c<district>,<slot>' corporation box, 'd<district>' District.
  boundsOf(o) { if (!o || o.destroyed) return null; const b = o.getBounds(); return b.width > 0 ? { x: b.x + b.width / 2, y: b.y + b.height / 2, r: Math.min(b.width, b.height) / 2 } : null }
  cardPoint(uid) {
    let best = null
    for (const v of this.views.values()) if (v.card && v.card.uid === uid && !v.destroyed) { if (!best || (String(best.uid).startsWith('s') && !String(v.uid).startsWith('s'))) best = v }
    return best ? this.boundsOf(best) : null
  }
  targetPoint(k) {
    const m = this.m; if (!m) return null
    if (typeof k === 'number') return this.cardPoint(k)
    if (k[0] === 'p') { const p = this.hud.portPos && this.hud.portPos[+k.slice(1)]; return p ? { x: p.x, y: p.y, r: p.r } : null }
    if (k[0] === 'c') { const [d, s] = k.slice(1).split(',').map(Number); const so = this.stripObjs && this.stripObjs[d]; return so && so.corps ? this.boundsOf(so.corps[s]) : null }
    if (k[0] === 'z') return this.hud.pilePos && this.hud.pilePos[k] || null
    if (k[0] === 'd') { const d = +k.slice(1), y = m.stripY + m.stripH / 2; return { x: m.laneC(d, y), y, r: 26 * m.s } }
    return null
  }
  drawArrows() {
    const g = this.arrowG, G = this.R.G, s = this.m ? this.m.s : 1
    const st = G && !G.sim && G.stack ? G.stack.filter(e => e.tg && e.tg.length) : []
    if (!st.length) { if (this.arrowsOn) { g.clear(); this.arrowsOn = false } return }
    g.clear(); this.arrowsOn = true
    const pulse = 0.78 + 0.22 * Math.sin(performance.now() / 260)
    for (const e of st) {
      const f = this.cardPoint(e.src); if (!f) continue
      e.tg.forEach(k => {
        const to = this.targetPoint(k); if (!to) return
        const dx = to.x - f.x, dy = to.y - f.y, len = Math.hypot(dx, dy); if (len < 8) return
        const ux = dx / len, uy = dy / len
        const sx = f.x + ux * Math.min(f.r * 0.5, 30 * s), sy = f.y + uy * Math.min(f.r * 0.5, 30 * s)    // start just inside the source card
        const stop = Math.min(to.r * 0.9, 56 * s) + 6 * s
        const ex = to.x - ux * stop, ey = to.y - uy * stop
        const bend = Math.min(90 * s, len * 0.22), cx = (sx + ex) / 2 - uy * bend, cy = (sy + ey) / 2 + ux * bend
        const tx = ex - cx, ty = ey - cy, tl = Math.hypot(tx, ty) || 1, hx = tx / tl, hy = ty / tl      // tangent at the tip
        const hl = 24 * s, hw = 13 * s, bx = ex - hx * hl, by = ey - hy * hl
        const line = (w, col, a) => g.moveTo(sx, sy).quadraticCurveTo(cx, cy, bx, by).stroke({ width: w, color: col, alpha: a, cap: 'round' })
        line(10 * s, 0x000000, 0.45 * pulse); line(5.5 * s, 0xff3b30, pulse)
        const head = (col, a, k2) => g.poly([ex + hx * 3 * s * k2, ey + hy * 3 * s * k2, bx - hy * hw * k2, by + hx * hw * k2, bx + hy * hw * k2, by - hx * hw * k2]).fill({ color: col, alpha: a })
        head(0x000000, 0.45 * pulse, 1.35); head(0xff3b30, pulse, 1)
      })
    }
  }

  // ---------- metrics (design space 1920x1080, scaled by s) ----------
  metrics() {
    const W = this.app.screen.width, H = this.app.screen.height
    const s = Math.max(0.7, Math.min(W / 1920, H / 1080))
    const m = { W, H, s }
    m.Y = y => y * s; m.YB = y => H - (1080 - y) * s; m.X = x => W / 2 + (x - 960) * s
    if (m.city = look('battlefield')) {
      const f = m.fit = fit(W, H, s)
      // each lane sits on its District's floor in the background; capped so the outer two stay clear of the Classified slots
      m.laneL = (i, y) => Math.max(floorEdge(f, i, 0, y) + 10 * s, m.X(160))
      m.laneR = (i, y) => Math.min(floorEdge(f, i, 1, y) - 10 * s, m.X(1762))
      m.laneWd = y => Math.min(m.laneR(0, y) - m.laneL(0, y), m.laneR(1, y) - m.laneL(1, y), m.laneR(2, y) - m.laneL(2, y))
    } else {
      const g = geom(W, H), margin = 44 * s
      const Lh = y => g.half(y) - margin                              // lane half-width at height y (follows the table sides)
      m.laneL = (i, y) => g.cx - Lh(y) + i * 2 * Lh(y) / 3
      m.laneR = (i, y) => m.laneL(i, y) + 2 * Lh(y) / 3
      m.laneWd = y => 2 * Lh(y) / 3
    }
    m.laneC = (i, y) => (m.laneL(i, y) + m.laneR(i, y)) / 2
    m.pad = 10 * s; m.gap = 8 * s
    m.tw = 170 * s; m.th = m.tw * 0.7
    m.ow = 110 * s; m.oh = 77 * s; m.bw = 140 * s; m.bh = m.bw * 0.7
    m.laneTop = m.Y(112); m.oppBackY = m.Y(130); m.oppFrontY = m.Y(214)
    m.stripY = m.Y(396); m.stripH = 60 * s
    m.myFrontY = m.Y(464); m.backY = m.Y(678); m.laneBottom = m.Y(790)
    m.fscale = y => 0.88 + 0.12 * Math.max(0, Math.min(1, (y - m.Y(214)) / (m.Y(678) - m.Y(214))))
    m.handW = 140 * s; m.handH = 196 * s; m.handTop = m.YB(912)
    m.portR = 38 * s; m.portCY = m.YB(816)
    m.dock = H - (m.portCY - m.portR - 16 * s)
    return m
  }

  // ---------- main render ----------
  render() {
    const R = this.R, G = R.G
    const m = this.m = this.metrics()
    if (m.W !== this.size.w || m.H !== this.size.h) {
      this.size = { w: m.W, h: m.H }
      const cv = makeBackground(m.W, m.H, m.s)
      this.bg.texture?.destroy?.(true)
      this.bg.texture = Texture.from(cv); this.bg.width = m.W; this.bg.height = m.H
      this.app.stage.hitArea = this.app.screen
      this.hud.force = true
    }
    this.battlefield.view.visible = m.city
    if (m.city) this.battlefield.update(m.fit, m.W, m.H, G && G.players ? G.districts : null)
    this.bg.visible = !m.city || !this.battlefield.ready              // the drawn tabletop: the old look, and the stand-in until the image has loaded
    window.__dock = Math.round(m.dock)
    document.documentElement.style.setProperty('--dock', window.__dock + 'px')
    if (!G || G.sim || !G.players) { for (const v of this.views.values()) v.destroy({ children: true }); this.views.clear(); this.hud.clear(); return }
    const me = G.players[G.seat], u = G.ui || { mode: 'idle' }
    const active = u.mode !== 'idle' && u.p === me.idx, show = G.viewer === me.idx
    const myTurn = active && show && R.viewerMayAct(me)
    const resp = G.resp && R.respMine() && G.resp.seat === me.idx && show ? G.resp : null     // Classified controls B: you hold priority in a response window
    const lay = u.mode === 'lay' && myTurn && !resp
    const tgt = G.target && R.tgtMine() ? G.target : null
    this.ctx = { G, me, u, active, show, lay, tgt, myTurn, resp }
    const used = new Set()
    const place = (key, c, mode, w, x, y, o = {}) => {
      used.add(key)
      const layer = o.layer || this.layers.cards
      let v = this.views.get(key)
      if (v && v.dragging) return v                       // a dragged card is excluded from layout, easing and diffing until drop
      if (!v) { v = new CardView(key); this.views.set(key, v); this.bindCard(v); layer.addChild(v); v.fresh = true }
      if (v.parent !== layer && v !== (this.dragging && this.dragging.view)) layer.addChild(v)
      v.card = c
      const zone = layer.label + '|' + mode + '|' + (c.faceUp ? 1 : 0)
      if (v.zone !== zone) { v.zone = zone; if (v.hovered) { v.hovered = false; this.hoverEnd(); this.hideTip() } }
      v.update(this.cardSpec(c, mode, w, o))
      if (!(this.dragging && this.dragging.view === v)) v.setTarget(x, y, o.rot || 0, o.scale || 1, v.fresh)
      v.fresh = false; v.zIndex = o.z || 0; v.baseZ = o.z || 0
      return v
    }
    const laneInfo = []
    G.districts.forEach((d, i) => {
      laneInfo.push({ i, x0: m.laneL(i, m.stripY), w: m.laneWd(m.stripY), y0: m.laneTop, stripY: m.stripY, mineY: m.myFrontY })
      const cs = d.cards
      const mineUp = cs.filter(c => c.owner === me.idx && c.faceUp), mineDown = cs.filter(c => c.owner === me.idx && !c.faceUp)
      const oppUp = cs.filter(c => c.owner !== me.idx && c.faceUp).sort((a, b) => a.owner - b.owner), oppDown = cs.filter(c => c.owner !== me.idx && !c.faceUp)
      // Side-by-side tiles, never overlapping: shrink uniformly (to a floor), then wrap to more rows, then shrink further.
      const rows = (list, ytop, avH, baseW, hoverDy, minW) => {
        const n = list.length; if (!n) return
        const g = 6 * m.s, rg = 14 * m.s
        let w = baseW, per = 1, nr = 1, h = w * 0.7
        const fit = ww => {
          const hh = ww * 0.7, maxRows = Math.max(1, Math.floor((avH + rg) / (hh + rg)))
          const avail = m.laneWd(ytop) - 2 * m.pad                       // narrowest width of the quad at the row's top
          const pp = Math.max(1, Math.floor((avail + g) / (ww + g)))
          return { pp, rr: Math.ceil(n / pp), ok: Math.ceil(n / pp) <= maxRows, hh }
        }
        for (w = baseW; w > 20 * m.s; w -= 2 * m.s) {
          if (w < minW && w > minW - 2 * m.s) w = minW
          const f = fit(w); if (f.ok) { per = f.pp; nr = f.rr; h = f.hh; break }
          if (w <= minW) { /* keep shrinking below the floor only because nothing else fits */ }
        }
        const f = fit(w); per = f.pp; nr = f.rr; h = f.hh
        // even out the rows so the last one is not a single orphan
        const perRow = Math.ceil(n / nr)
        list.forEach((c, k) => {
          const r = Math.floor(k / perRow), inRow = Math.min(perRow, n - r * perRow), col = k % perRow
          const yTop = ytop + r * (h + rg), tot = inRow * w + (inRow - 1) * g
          place('c' + c.uid, c, 'tile', w, m.laneC(i, yTop) - tot / 2 + w / 2 + col * (w + g), yTop + h / 2, { hoverDy, z: r * 10 + col })
        })
      }
      rows(oppDown, m.oppBackY, m.oh + 4, m.ow, -3 * m.s, 56 * m.s)
      rows(oppUp, m.oppFrontY, m.stripY - m.oppFrontY - 8 * m.s, m.tw, -6 * m.s, 110 * m.s)
      rows(mineUp, m.myFrontY, m.backY - m.myFrontY - 8 * m.s, m.tw, -6 * m.s, 110 * m.s)
      rows(mineDown, m.backY, m.bh + 4, m.bw, -4 * m.s, 56 * m.s)
    })
    // ----- Classified: two labelled slots at the end of the back row (right of the lanes) -----
    this.classRects = [0, 1].map(k => ({ x: m.X(1768), y: m.Y(704) + k * (m.bh + 10 * m.s), w: m.bw, h: m.bh }))
    me.classified.forEach((c, k) => { const r = this.classRects[k]; if (r) place('c' + c.uid, c, 'small', m.bw, r.x + r.w / 2, r.y + r.h / 2, { z: k }) })
    this.pilesBox = { x: 14 * m.s, y: m.YB(884), w: 330 * m.s, h: 184 * m.s }
    // ----- hand -----
    const hand = me.hand, n = hand.length, mid = (n - 1) / 2
    const span = 680 * m.s
    const step = n > 1 ? Math.min(m.handW * 0.8, (span - m.handW) / (n - 1)) : 0
    hand.forEach((c, k) => {
      const ar = Math.abs(k - mid)
      const x = m.W / 2 + (k - mid) * step, y = m.handTop + m.handH / 2 + ar * ar * 1.2 * m.s
      const sel = u.sel === c.uid
      const v = place('c' + c.uid, c, 'hand', m.handW, x, sel ? y - 26 * m.s : y, { rot: (k - mid) * 0.03, layer: this.layers.hand, z: k, hand: true, sel })
      v.spec.hover = { scale: 1.3, abs: m.H - m.handH * 1.3 / 2 - 6 * m.s, rot: 0 }
    })
    // ----- stack: compact fanned pile at the right, newest on top -----
    const stk = []
    for (const e of (G.stack || [])) { const c = R.findCard(e.src); if (c && !stk.includes(c)) stk.push(c) }
    if (tgt && tgt.src != null) { const c = R.findCard(tgt.src); if (c && !stk.includes(c)) stk.push(c) }
    const sw = 150 * m.s, sh = sw * 1.4, n2 = stk.length
    const sstep = n2 > 1 ? Math.min(34 * m.s, (260 * m.s - sh) / (n2 - 1) + 0) : 0
    stk.forEach((c, k) => {
      const f = k - (n2 - 1) / 2
      place('s' + c.uid, c, 'hand', sw, m.X(1775) + f * 12 * m.s, m.Y(300) + sh / 2 + k * Math.max(sstep, 26 * m.s), { layer: this.layers.stack, rot: 0.07 * f + 0.02, z: k, stackView: true })
    })
    for (const [k, v] of this.views) if (!used.has(k)) { if (this.dragging && this.dragging.view === v) this.dragging = null; if (v.hovered) this.hoverEnd(); v.destroy({ children: true }); this.views.delete(k) }
    this.laneInfo = laneInfo
    if (![...this.views.values()].some(v => v.hovered && v.spec && v.spec.mode !== 'hand')) this.hoverEnd()
    this.hud.update(m, this.ctx, laneInfo)
    this.updatePreview()
    syncVotePanel()
  }

  cardSpec(c, mode, w, o) {
    const R = this.R, G = R.G, ctx = this.ctx, owner = G.players[c.owner]
    const inHand = owner.hand.includes(c) || owner.classified.includes(c)
    const inP = R.inPlay(c)
    const hidden = ((inHand && !R.canSee(c, G.viewer)) || (inP && !c.faceUp && !R.canSee(c, G.viewer))) && !(G.campaign && typeof campSee === 'function' && campSee(c))
    const d = hidden ? null : R.def(c)
    const T = !!R.tgtOkCard(c) && ctx.tgt
    const sp = { mode: mode === 'small' ? 'small' : mode, w, hidden, url: d ? d.img : 'cards/card-back.webp', types: d ? d.factions : null, color: hex(owner.color), tgt: !!T,
      sel: !!o.sel, res: !o.stackView && !!(G.stack && G.stack.some(e => e.src === c.uid)), rt: !o.stackView && !!(G.stack && G.stack.some(e => e.tg && e.tg.includes(c.uid))), resp: ctx.resp && ctx.resp.ids.includes(c.uid) ? (ctx.resp.armed === c.uid ? 'armed' : 'ok') : null, fd: inP && !c.faceUp, showStats: mode !== 'hand' && inP && c.faceUp && !hidden, hover: mode === 'hand' ? null : { scale: 1.06, y: o.hoverDy != null ? o.hoverDy : -3 }, fresh: !!(c.fresh && c.owner === ctx.me.idx && ctx.lay && (inP || owner.classified.includes(c))) }
    if (inP && mode !== 'small' && !hidden) {            // card states are border effects; "used" has no visual (the Activate control just disappears)
      sp.sil = !!c.silenced
      sp.entr = !!R.staysEntrenched(c)
      sp.entN = sp.entr && c.entX > 0 && !c.silenced ? c.entX : 0
    }
    if (mode === 'small') sp.hover = { scale: 1.12, y: -4 }
    if (o.stackView) { sp.hover = null }
    if (sp.showStats) {
      if (R.isUnit(c)) { const a = R.atkOf(c); sp.atk = a; sp.atkTone = Math.sign(a - R.baseAtk(c)) } else sp.atk = null
      const v = R.votesOn(c); sp.votes = v > 0 ? v : 0
      if (!T && R.viewerMayAct(R.curP())) {
        const es = R.actEntries(c)
        if (es.some(e => !e.used)) { sp.acts = es.map((e, i) => ({ num: i + 1, key: e.key, text: (e.text || this.cardText(c)) + (e.by ? ` (granted by ${e.by})` : ''), used: !!e.used })).filter(a => !a.used); sp.actMulti = es.length > 1 }
      }
      sp.onAct = a => R.quickAct(c.uid, sp.actMulti || typeof a.key === 'string' ? a.key : null)
    }
    return sp
  }

  // ---------- interaction ----------
  cardText(c) {
    const R = this.R, d = R.def(c), t = R.CARD_TEXT && R.CARD_TEXT[d.name]
    const m = t && String(t).match(/Activate:[^\n]*/)
    return m ? m[0] : t ? String(t) : d.name   // {tokens} stay: showActTip draws them as icons
  }
  bindCard(v) {
    v.actOver = (a, b) => { this.hoverEnd(); this.showActTip(a.text, b) }
    v.actOut = () => { this.hideTip(); if (v.hovered) this.hoverStart(v) }
    v.on('pointerover', e => {
      if (e && e.global) this.pointer = { x: e.global.x, y: e.global.y }
      v.hovered = true; this.hoverOwner = v
      if (v.spec && v.spec.mode === 'hand') { if (v.parent === this.layers.hand) v.zIndex = 1000; this.updatePreview(); return }
      v.zIndex = 500
      this.hoverStart(v)
    })
    v.on('pointerout', e => {
      if (e && e.global && v.getBounds().containsPoint(e.global.x, e.global.y)) return     // moved onto a child control, still on the tile
      if (this.hoverOwner && this.hoverOwner !== v) { v.hovered = false; v.zIndex = v.parent === this.layers.hand && v.card && this.ctx ? this.ctx.me.hand.indexOf(v.card) : (v.baseZ || 0); return }   // a newer tile already took over the tooltip/preview
      this.hoverOwner = null
      v.hovered = false; this.hoverEnd(); this.hideTip(); this.updatePreview(); if (v.parent === this.layers.hand && v.card) { v.zIndex = this.ctx ? this.ctx.me.hand.indexOf(v.card) : 0 } else v.zIndex = v.baseZ || 0
    })
    v.on('pointerdown', e => { this.suppressTap = false; this.hoverEnd(); this.hideTip(); this.down = { v, x: e.global.x, y: e.global.y } })
    v.on('pointertap', e => {
      if (this.suppressTap) { this.suppressTap = false; return }
      const R = this.R, c = v.card; if (!c) return
      this.hideTip()
      if (this.ctx && this.ctx.resp && this.ctx.resp.ids.includes(c.uid)) { R.respArm(c.uid); return }      // Classified controls B: click arms / un-arms
      if (R.tgtOkCard(c) && R.G.target) { R.tgtCard(c.uid); return }
      if (false && v.spec.acts.length === 1) { if (!v.spec.acts[0].used && v.spec.onAct) v.spec.onAct(v.spec.acts[0]); return }
      R.cardClick(c.uid)
    })
    v.on('rightclick', e => { const c = v.card; if (!c) return; if (!this.R.G.target && !this.R.G.busy) this.R.openCardMenu(c.uid); else if (c.faceUp || this.R.canSee(c, this.R.G.viewer)) this.R.showCard(c.id) })
  }
  onMove(e) {
    this.pointer = { x: e.global.x, y: e.global.y }
    const d = this.down
    const respDrag = d && this.ctx && this.ctx.resp && d.v.card && this.ctx.resp.ids.includes(d.v.card.uid)
    if (d && !this.dragging && this.ctx && (this.ctx.lay || respDrag) && d.v.spec && !d.v.destroyed && (respDrag || (d.v.spec.mode === 'hand' && d.v.parent === this.layers.hand) || d.v.spec.fresh) && Math.hypot(e.global.x - d.x, e.global.y - d.y) > 8) this.startDrag(d, e)
    const dr = this.dragging
    if (dr) {
      const v = dr.view
      v.x = v.tx = e.global.x + dr.ox; v.y = v.ty = e.global.y + dr.oy; v.rotation = 0
      const lane = dr.ret ? null : this.laneAt(e.global.x, e.global.y)
      if (lane !== dr.lane) { dr.lane = lane; this.drawDragHL(lane) }
    }
  }
  startDrag(d, e) {
    this.hoverEnd(); this.hideTip()
    const R = this.R, G = R.G, me = G.players[G.seat], v = d.v, c = v.card
    v.hovered = false; v.dragging = true; v.eventMode = 'none'
    const src = this.ctx.resp && c && this.ctx.resp.ids.includes(c.uid) ? 'resp' : v.spec.mode === 'hand' ? 'hand' : (me.classified.includes(c) ? 'cls' : 'lane')
    const srcLane = src === 'lane' ? G.districts.findIndex(dd => dd.cards.includes(c)) : -1
    this.dragging = { view: v, ox: v.x - d.x, oy: v.y - d.y, lane: undefined, layer: v.parent, src, srcLane, ret: src !== 'hand' && src !== 'resp' }
    this.layers.drag.addChild(v); v.scale.set(1.08); v.tscale = 1.08; v.trot = 0
    this.suppressTap = true; this.updatePreview()
    // cheap drop highlights straight from the lane quads / slot rects (no engine call, no re-render)
    this.dragHL = new Container(); this.dragG = new Graphics(); this.dragHL.addChild(this.dragG); this.layers.drag.addChildAt(this.dragHL, 0)
    this.dragOK = [0, 1, 2].map(i => i !== srcLane && R.canPlayHere(me, i))
    const canNew = !(G.ui.classifiedPlayed || me.classified.length >= 2)
    this.dragSlots = this.classRects.map((r, k) => {
      if (src === 'cls' || src === 'resp') return 'none'
      const occ = me.classified[k]
      if (R.hasCant(c, 'classify')) return 'none'
      if (occ) return occ.fresh ? 'swap' : 'none'
      return canNew ? 'free' : 'none'
    })
    this.dragSlots.forEach((st, k) => { if (st === 'swap') { const r = this.classRects[k], t = mkText('Swap', Math.round(14 * this.m.s), 0x7ff3ea, '800'); t.anchor.set(0.5); t.position.set(r.x + r.w / 2, r.y + 12 * this.m.s); this.dragHL.addChild(t) } })
    this.drawDragHL(undefined)
  }
  clsSlotAt(x, y) { return this.classRects ? this.classRects.findIndex(r => x >= r.x - 6 && x <= r.x + r.w + 6 && y >= r.y - 6 && y <= r.y + r.h + 6) : -1 }
  laneAt(x, y) {
    const m = this.m
    const k = this.clsSlotAt(x, y); if (k >= 0) return 'cls' + k
    if (y >= m.stripY && y <= m.laneBottom) for (let i = 0; i < 3; i++) if (x >= m.laneL(i, y) && x <= m.laneR(i, y)) return i
    return null
  }
  drawDragHL(active) {
    const m = this.m, g = this.dragG; if (!g) return
    g.clear()
    const y0 = m.stripY + m.stripH, y1 = m.laneBottom
    for (let i = 0; i < 3; i++) if (this.dragOK[i]) g.poly([m.laneL(i, y0), y0, m.laneR(i, y0), y0, m.laneR(i, y1), y1, m.laneL(i, y1), y1]).fill({ color: 0xffd25a, alpha: active === i ? 0.22 : 0.07 }).stroke({ color: 0xffd25a, width: active === i ? 3 : 1.5, alpha: active === i ? 1 : 0.5 })
    this.classRects.forEach((r, k) => {
      const st = this.dragSlots[k]; if (st === 'none') return
      const col = st === 'swap' ? 0x3fe6d8 : 0xffd25a, on = active === 'cls' + k
      g.roundRect(r.x, r.y, r.w, r.h, 8).fill({ color: col, alpha: on ? 0.25 : 0.08 }).stroke({ color: col, width: on ? 3.5 : 2, alpha: on ? 1 : 0.6 })
    })
  }
  toast(msg) {
    const m = this.m, L = this.layers.toast
    L.removeChildren().forEach(c => c.destroy({ children: true }))
    const t = richText(msg, { size: Math.round(16 * m.s), fill: 0xfff0d8, weight: '600' }); t.position.set(-t.rtW / 2, -t.rtH / 2)
    const bg = new Graphics().roundRect(-t.rtW / 2 - 16, -t.rtH / 2 - 8, t.rtW + 32, t.rtH + 16, 10).fill({ color: 0x2a1410, alpha: 0.96 }).stroke({ color: 0xd9a93a, width: 1.5 })
    const c = new Container(); c.addChild(bg, t); c.position.set(m.W / 2, m.portCY - m.portR - 70 * m.s); L.addChild(c)
    clearTimeout(this.toastT); this.toastT = setTimeout(() => L.removeChildren().forEach(x => x.destroy({ children: true })), 2600)
  }
  onUp(e) {
    this.down = null
    const dr = this.dragging; if (!dr) return
    this.dragging = null
    const v = dr.view, c = v.card, R = this.R, G = R.G, m = this.m
    v.dragging = false; v.eventMode = 'static'; this.updatePreview()
    if (this.dragHL) { this.dragHL.destroy({ children: true }); this.dragHL = null; this.dragG = null }
    dr.layer.addChild(v)
    this.dirty = true                                        // any rejected drop simply eases back to where it came from (~150ms)
    const x = e.global.x, y = e.global.y
    if (dr.src === 'resp') { const d = this.laneAt(x, y); if (c && typeof d === 'number' && this.dragOK[d]) R.respPlay(d, c.uid); return }      // Classified controls B: drop on a valid District plays it; anywhere else it goes back
    if (!c || v.destroyed || G.ui.mode !== 'lay') return
    const from = dr.src
    if (from !== 'hand' && y >= m.handTop - 40 * m.s) { R.layUndo(c.uid); return }
    const tgt = this.laneAt(x, y)
    if (tgt == null) return
    this.dropOn(c, from, dr.srcLane, tgt)
  }
  // The single move function behind both drag-and-drop and the 1-4 hotkeys. from: 'hand' | 'lane' | 'cls'; tgt: district index or 'cls'+k.
  dropOn(c, from, srcLane, tgt) {
    const R = this.R, G = R.G, me = G.players[G.seat]
    const sel = uid => { if (G.ui.sel !== uid) R.laySelect(uid) }
    if (typeof tgt === 'string') { this.dropCls(c, from, srcLane, +tgt.slice(3)); return }
    // a lane
    if (from === 'hand') { if (!R.canPlayHere(me, tgt)) { this.toast('The policy there blocks playing another card.'); return } sel(c.uid); R.layTo(tgt); return }
    if (from === 'lane' && tgt === srcLane) return
    if (!R.canPlayHere(me, tgt)) { this.toast('The policy there blocks playing another card.'); return }
    R.layUndo(c.uid); sel(c.uid); R.layTo(tgt)
  }
  // Drop (or hotkey) onto a Classified slot k: free slot, or swap with a card laid this turn. Same rules for drag and keys.
  dropCls(c, from, srcLane, k) {
    const R = this.R, G = R.G, me = G.players[G.seat], occ = me.classified[k]
    const sel = uid => { if (G.ui.sel !== uid) R.laySelect(uid) }
    if (from === 'cls') return
    if (R.hasCant(c, 'classify')) { this.toast(`${R.def(c).name} can't be Classified.`); return }
    if (occ) {
      if (!occ.fresh) { this.toast("That Classified card was set in an earlier turn and can't be taken back."); return }
      if (from === 'hand') { R.layUndo(occ.uid); sel(c.uid); R.layTo('classified') }
      else {                                               // lane -> occupied slot: swap, the slot's card goes into that lane
        R.layUndo(c.uid); R.layUndo(occ.uid); sel(c.uid); R.layTo('classified')
        if (srcLane >= 0 && R.canPlayHere(me, srcLane)) { sel(occ.uid); R.layTo(srcLane) } else this.toast(`${R.def(occ).name} went back to your hand.`)
      }
    } else {
      if (G.ui.classifiedPlayed || me.classified.length >= 2) { this.toast('You can Classify only one card per turn. Drop on a Classified card to swap.'); return }
      if (from === 'lane') R.layUndo(c.uid)
      sel(c.uid); R.layTo('classified')
    }
  }
  // Hotkeys while laying: 1/2/3 = district, 4 or C = Classified. Acts on the hovered card (a hand card, or one of your own cards laid this
  // phase in a district / Classified slot), else on the selected hand card. Every move goes through dropOn/dropCls, the same code as a drag.
  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    const tg = e.target; if (tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable)) return
    const key = String(e.key).toLowerCase(); let dest
    if (key === '1' || key === '2' || key === '3') dest = +key - 1; else if (key === '4' || key === 'c') dest = 'cls'; else return
    const open = id => { const el = document.getElementById(id); return !!el && !el.hidden }
    if (open('modal') || open('pview')) return
    const R = this.R, G = R.G, ctx = this.ctx
    if (!G || G.sim || !ctx || !ctx.lay || G.busy || G.target || G.ui.mode !== 'lay' || this.dragging) return
    const me = ctx.me
    const hv = [...this.views.values()].find(v => v.hovered && v.card && v.card.owner === me.idx && v.spec && !v.destroyed && (v.parent === this.layers.hand || v.parent === this.layers.cards))
    // A tile that just moved out from under a still pointer gets no new pointerover from Pixi, so fall back to a bounds test at the pointer.
    const pt = this.pointer
    const under = !hv && pt ? [...this.views.values()].filter(v => v.card && v.card.owner === me.idx && v.spec && !v.destroyed && v.parent === this.layers.cards && v.getBounds().containsPoint(pt.x, pt.y)).sort((a, b) => b.zIndex - a.zIndex)[0] : null
    let c = hv ? hv.card : under ? under.card : me.hand.find(x => x.uid === G.ui.sel)
    if (!c) return
    let from = 'hand', srcLane = -1
    if (!me.hand.includes(c)) {
      if (c.owner !== me.idx) return
      srcLane = G.districts.findIndex(dd => dd.cards.includes(c))
      from = srcLane >= 0 ? 'lane' : me.classified.includes(c) ? 'cls' : null
      if (!from) return
      e.preventDefault()
      if (!c.fresh) { this.toast("That card was set in an earlier turn and can't be moved."); return }
    }
    e.preventDefault()
    if (dest === 'cls') {
      const fresh = [0, 1].find(i => me.classified[i] && me.classified[i].fresh), free = [0, 1].find(i => !me.classified[i])
      const k = (G.ui.classifiedPlayed || free == null) ? (fresh != null ? fresh : 0) : free
      this.dropOn(c, from, srcLane, 'cls' + k); return
    }
    this.dropOn(c, from, srcLane, dest)
  }
  // Projected popularity (same formula as the original popPv): all face-down cards laid this phase + the hovered / dragged / selected hand card.
  updatePreview() {
    const R = this.R, G = R.G, ctx = this.ctx
    let pv = null
    if (G && !G.sim && ctx && G.ui.mode === 'lay' && !G.busy && G.ui.p === ctx.me.idx && !ctx.me.ai) {
      const me = ctx.me; let add = 0, n = 0
      for (const d of G.districts) for (const c of d.cards) if (!c.faceUp && c.owner === me.idx) { add += R.def(c).pop || 0; n++ }
      let hc = null
      if (this.dragging && this.dragging.view.card && me.hand.includes(this.dragging.view.card)) hc = this.dragging.view.card
      else { const hv = [...this.views.values()].find(v => v.hovered && v.spec && v.spec.mode === 'hand' && v.parent === this.layers.hand); if (hv && hv.card) hc = hv.card; else if (G.ui.sel != null) hc = me.hand.find(c => c.uid === G.ui.sel) }
      if (hc) { add += R.def(hc).pop || 0; n++ }
      if (n) {
        const cur = me.upop ?? me.pop, st = me.popStart ?? me.pop, pred = cur + add, net = pred - st
        pv = { add, pred, disp: Math.max(-10, Math.min(10, pred)), vote: net >= 3 && !me.upHit, atk: !(net >= 3 && !me.upHit) && net <= -3 && !me.downHit }
      }
    }
    this.hud.setPreview(pv)
  }
  hoverStart(v) {
    clearTimeout(this.hoverTimer)
    this.hoverTimer = setTimeout(() => this.showPreview(v), v.spec && v.spec.mode === 'hand' ? 120 : 330)
  }
  hoverEnd() { clearTimeout(this.hoverTimer); this.layers.preview.removeChildren().forEach(c => c.destroy({ children: true })) }
  showPreview(v) {
    const c = v.card, m = this.m; if (!c || !v.parent || this.dragging) return
    if (v.spec.hidden) return
    const url = v.spec.url, pw = 250 * m.s, ph = pw * 1.4
    const p = this.pointer || v.getGlobalPosition()
    let px = p.x + 40 * m.s; if (px + pw > m.W - 8) px = p.x - 40 * m.s - pw
    px = Math.max(8, Math.min(m.W - pw - 8, px))
    const py = Math.max(8, Math.min(m.H - ph - 8, p.y - ph * 0.45))
    const cont = new Container(); const g = new Graphics().roundRect(px - 3, py - 3, pw + 6, ph + 6, 12).fill({ color: 0x000000, alpha: 0.75 }).stroke({ color: 0xb98b3c, width: 2 }); cont.addChild(g)
    const sp = new Sprite(Texture.EMPTY); sp.position.set(px, py); cont.addChild(sp)
    const apply = t => { if (cont.destroyed) return; sp.texture = t; sp.width = pw; sp.height = ph }
    const t = tex(url, apply); if (t) apply(t)
    const mk = new Graphics().roundRect(px, py, pw, ph, 10).fill(0xffffff); cont.addChild(mk); sp.mask = mk
    this.layers.preview.addChild(cont)
  }
  showTip(text, anchor) {
    this.hideTip(); const m = this.m
    const t = richText(text, { size: 12 * m.s + 1, fill: 0xf3e8cc, weight: '500', wrapWidth: 280 * m.s })
    const g = new Graphics().roundRect(-6, -4, t.rtW + 12, t.rtH + 8, 6).fill({ color: 0x120c07, alpha: 0.95 }).stroke({ color: 0xb98b3c, width: 1 })
    const c = new Container(); c.addChild(g, t)
    const b = anchor.getBounds()  // real on-screen box (getGlobalPosition is the container origin, often 0,0 for drawn shapes)
    let y = b.y - t.rtH - 12; if (y < 8) y = b.y + b.height + 10
    c.position.set(Math.min(m.W - t.rtW - 20, Math.max(8, b.x + b.width / 2 - t.rtW / 2)), y)
    this.layers.tip.addChild(c)
  }
  showActTip(text, anchor) {
    this.hideTip(); const m = this.m, L = this.layers.tip
    const t = richText(text, { size: Math.max(12, Math.round(13 * m.s)), fill: 0xf3e8cc, weight: '500', wrapWidth: 244 })
    const pw = t.rtW + 16, ph = t.rtH + 12
    const g = new Graphics().roundRect(0, 0, pw, ph, 6).fill({ color: 0x2a1b0e, alpha: 0.97 }).stroke({ color: 0xb98b3c, width: 1.5 })
    t.position.set(8, 6)
    const c = new Container(); c.addChild(g, t)
    const b = anchor.getBounds()
    const x = b.x + b.width / 2 - pw / 2; let y = b.y - ph - 6
    if (y < 8) y = b.y + b.height + 6
    c.position.set(Math.max(8, Math.min(m.W - pw - 8, x)), y)
    c.label = 'acttip'; L.addChild(c)
  }
  hideTip() { this.layers.tip.removeChildren().forEach(c => c.destroy({ children: true })) }
}
export { hex }
