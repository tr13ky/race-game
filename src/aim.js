// What the targeting arrows are doing: coloured arrows with a tiny action label, a glow on the source, and an enlarged copy of the
// right-side card where the clause being targeted is highlighted. PROTOTYPE (branch arrow-text-proto).
// Highlight variants A-E, plus L (only a big panel at the top left). Temporary switch for comparing: ?aim=C or localStorage 'race.aimVariant'.
// Several effects waiting: the one resolving next is the big card, the others are numbered strips under it in resolve order.
// The engine is only observed: a few of its global functions are wrapped to remember which rule step is asking. The result is stored as
// plain data on G.target.aim / G.stack[].aim, so it also reaches online guests with the normal state snapshot.
import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import { mkText } from './card.js'
import { tex } from './assets.js'
import { tokenize, iconSprite } from './richtext.js'
import { CLAUSES } from './aimclauses.js'

export const TONE = { bad: 0xff3b30, good: 0x2fc6f0 }
const g_ = n => (0, eval)(n)
const sim = () => { const G = window.RACE && window.RACE.G; return !G || G.sim }

// ---------- which step is asking ----------
const origin = new WeakMap(), bySrc = new Map(), byDist = new Map()
let steps = null
function locate(s) {
  if (!s) return null
  const build = () => {
    steps = new WeakMap()
    for (const d of Object.values(g_('CARDS'))) ((d.rule && d.rule.abilities) || []).forEach((a, i) => {
      const walk = (l, p) => (l || []).forEach((st, j) => {
        const k = p + '.' + j; if (!steps.has(st)) steps.set(st, { name: d.name, path: k })
        ;(st.options || []).forEach((o, q) => walk(o.do, k + '.' + q))
        for (const b of ['A', 'B', 'C', 'do']) if (Array.isArray(st[b])) walk(st[b], k + '.' + b)
      })
      walk(a.do, String(i))
    })
  }
  if (!steps || !steps.has(s)) build()
  return steps.get(s) || null
}
function clause(loc) {
  const t = loc && CLAUSES[loc.name]; if (!t) return null
  const parts = loc.path.split('.')
  for (let n = parts.length; n > 1; n--) { const v = t[parts.slice(0, n).join('.')]; if (v) return Array.isArray(v) ? v : [v] }
  return null
}
const R = () => window.RACE
const ownerOf = k => {
  const G = R().G
  if (typeof k === 'number') { const c = R().findCard(k); return c ? c.owner : null }
  if (k[0] === 'p' || k[0] === 'z') return parseInt(k.slice(1))
  if (k[0] === 'c') { const [d, s] = k.slice(1).split(',').map(Number); return G.districts[d].corps[s]?.owner }
  return null
}
// label / icon / tone of a primitive step, seen from the player who is using it
function action(rs, me, owners, key) {
  const mine = owners.length && owners.every(o => o === me), theirs = owners.length && owners.every(o => o !== me)
  const byOwner = lb => ({ lb, tone: theirs ? 'bad' : 'good' }), bad = lb => ({ lb, tone: 'bad' }), good = lb => ({ lb, tone: 'good' })
  if (typeof key === 'string' && key[0] === 'd') return byOwner('Move')
  const num = v => typeof v === 'number' ? v : null, plus = v => num(v) == null ? '+' : (v < 0 ? '\u2212' + -v : '+' + v)
  switch (rs && rs.a) {
    case 'moveZone': switch (rs.to) {
      case 'discard': return bad(rs.tgt && rs.tgt.kind === 'unit' ? 'Kill' : 'Discard')
      case 'purge': return bad('Purge')
      case 'district': return byOwner('Move')
      case 'classified': return byOwner('Classify')
      case 'hand': return rs.ctl === 'activator' ? bad('Take') : byOwner('Return')
      case 'top': return byOwner('To top')
      case 'deck': return byOwner('Shuffle')
      default: return byOwner('Move')
    }
    case 'modify':
      if (rs.stat === 'atk') return { lb: plus(rs.n), ic: 'atk', tone: 'bad' }
      if (rs.stat === 'votes') return rs.remove ? { lb: '\u2212' + (num(rs.n) ?? 1), ic: 'vote', tone: 'bad' } : { lb: plus(rs.n), ic: 'vote', tone: 'good' }
      return good('Entrench')
    case 'gain': return { lb: plus(rs.n), ic: rs.res === 'money' ? 'money' : rs.res === 'votes' ? 'vote' : 'pop', tone: num(rs.n) < 0 ? 'bad' : 'good' }
    case 'setStatus': return rs.status === 'silenced' ? bad('Silence') : good(rs.status === 'activated' ? 'Ready' : 'Target')
    case 'control': case 'stealCorp': return bad('Take')
    case 'destroyCorp': return bad('Destroy')
    case 'moveCorp': case 'moveUnitOrCorp': return byOwner('Move')
    case 'createCorp': return { lb: '+', ic: 'corp', tone: 'good' }
    case 'createCard': return good('Play AI')
    case 'play': return good('Play')
    case 'activate': return good('Use')
    default: return mine || !theirs ? good('Target') : bad('Target')
  }
}
function info(x, key, ok) {
  const G = R().G, rs = x.prim, loc = locate((rs && origin.get(rs)) || x.curStep), m = clause(loc)
  const owners = key != null ? [ownerOf(key)] : (ok || [])
  const a = action(rs, x.p.idx, owners.filter(o => o != null), key)
  const over = m && m.length > 1 ? { lb: m[1], tone: m[2], ic: undefined } : {}
  const pol = x.polD != null
  return { name: pol ? null : (loc && loc.name) || R().def(x.card).name, pol: pol ? x.polD : null, m: m ? m[0] : null, ...a, ...over }
}
function annotate() {
  if (sim()) return
  const G = R().G; if (G.netGuest) return
  const t = G.target
  if (t && !t.aim && t.kind !== 'yesno') {
    const x = t.src != null ? bySrc.get(t.src) : t.dist != null ? byDist.get(t.dist) : null
    if (x) {
      const ok = [...(t.ok && t.kind === 'card' ? t.ok : [])].map(ownerOf).concat(Object.keys(t.okC || {}).map(k => ownerOf('c' + k)))
      t.aim = { ...info(x, null, ok), from: t.src != null ? t.src : 'pol' + t.dist }
    }
  }
  for (const e of G.stack || []) e.aim = (e.tg || []).map(k => (e.__rec && e.__rec[k]) || null)
}

function note(x) { if (!sim() && x && x.card) { bySrc.set(x.card.uid, x); if (x.polD != null) byDist.set(x.polD, x) } }
function record(x, key) { if (x.stk && key != null) (x.stk.__rec || (x.stk.__rec = {}))[key] = info(x, key) }
function wrap(name, make) { const f = window[name]; if (typeof f === 'function') window[name] = make(f); else console.warn('aim: no engine function ' + name) }
// The little action + Cancel bar is not shown while picking a target (right-click or Esc cancel). Prompts whose button is a real
// choice (optional "None" / "Done") keep it.
const barless = () => { const t = R().G && R().G.target; return !!(t && t.kind !== 'yesno' && !t.polPick && !t.optional && R().tgtMine()) }
export function installAim() {
  wrap('renderBanner', f => function () {
    const out = f.apply(this, arguments), b = document.getElementById('tbanner')
    if (b && barless() && b.classList.contains('compact')) b.hidden = true
    return out
  })
  // core.js right-click-cancels card abilities only; policy abilities have no source card
  document.addEventListener('contextmenu', e => {
    const G = R().G, t = G && !G.sim && G.target
    if (t && t.src == null && t.cancel && !t.polPick && R().tgtMine()) { e.preventDefault(); R().pickTarget(null) }
  }, true)
  wrap('resolveStep', f => function (s) { const out = f.apply(this, arguments); if (out) for (const r of out) origin.set(r, s); return out })
  for (const n of ['preOther', 'pickCorp', 'runPrims', 'whoList', 'ucPick']) wrap(n, f => function (x) { note(x); return f.apply(this, arguments) })
  wrap('pickT', f => function (x) {
    note(x); const p = f.apply(this, arguments)
    if (sim()) return p
    const rs = x.prim
    return p.then(t => { if (t && t.uid != null) { const now = x.prim; x.prim = rs; record(x, window.arrowKey(t)); record(x, t.uid); x.prim = now } return t })
  })
  wrap('prePush', f => function (x, s, k, v, tg) { const r = f.apply(this, arguments); if (!sim() && tg != null) { record(x, tg); window.render() } return r })
  wrap('showTarget', f => function (x, key) {
    const r = f.apply(this, arguments)
    if (!sim() && x && x.card) { note(x); const c = typeof key === 'number' ? R().findCard(key) : null; const k = c ? window.arrowKey(c) : key; if (!x.stk?.__rec?.[k]) { record(x, k); window.render() } }
    return r
  })
  wrap('__pixiRender', f => function () { annotate(); return f.apply(this, arguments) })
}

// ---------- drawing ----------
// w: card width in design px; the card's printed text box is redrawn larger with the targeted clause highlighted
const VARIANTS = {
  A: { w: 290, mark: 'band' },
  B: { w: 310, mark: 'box', from: true },
  C: { w: 330, mark: 'spot' },
  D: { w: 250, mark: 'band', callout: true, from: true },
  E: { w: 310, mark: 'under' },
  L: { panel: true, mark: 'band' },
}
const DEFAULT = 'B'
function variant() {
  let v = null
  try { v = new URLSearchParams(location.search).get('aim') || localStorage.getItem('race.aimVariant') } catch (e) {}
  v = String(v || '').toUpperCase()
  return VARIANTS[v] ? v : DEFAULT
}
const LIGHT = { bad: 0xff7a6e, good: 0x66dcff }
const BOXBG = 0x231b1b
const flat = (str, size, fill, weight) => { const n = mkText(str, size, fill, weight); n.style.stroke = { color: 0, width: 0 }; return n }

export class Aim {
  constructor(table) {
    this.t = table
    this.layer = table.layers.arrows; this.g = table.arrowG
    this.labels = new Container(); this.layer.addChild(this.labels); this.pills = new Map()
    this.panel = new Container(); this.panel.alpha = 0; table.layers.stack.addChild(this.panel)
    this.strips = new Container(); table.layers.stack.addChild(this.strips); this.stripSig = ''; this.peek = null
    this.anchors = new Map(); this.md = null
    this.sig = ''; this.shownAt = 0; this.mine = false
  }
  sourcePoint(src) {
    if (typeof src === 'string' && src.startsWith('pol')) { const so = this.t.stripObjs && this.t.stripObjs[+src.slice(3)]; return so ? this.t.boundsOf(so.policy) : null }
    return this.t.cardPoint(src)
  }
  sourceBox(src) {
    const t = this.t
    let o = null
    if (typeof src === 'string') o = t.stripObjs && t.stripObjs[+src.slice(3)]?.policy
    else for (const v of t.views.values()) if (v.card && v.card.uid === src && !v.destroyed && !String(v.uid).startsWith('s')) o = v
    return o && !o.destroyed ? o.getBounds() : null
  }
  tick(dt) {
    const t = this.t, G = t.R.G, s = t.m ? t.m.s : 1, g = this.g
    g.clear()
    const live = G && !G.sim && G.players
    const tg = live && G.target && G.target.kind !== 'yesno' && t.R.tgtMine() ? G.target : null
    const from = tg ? (tg.src != null ? tg.src : tg.dist != null && tg.aim ? tg.aim.from : null) : null
    const stack = live ? (G.stack || []).filter(e => e.tg && e.tg.length) : []
    // what is waiting, in resolve order: the choice being made now, then the stack from the top
    const list = [...stack].reverse().map(e => ({ src: e.src, e }))
    if (from != null) { const i = list.findIndex(it => it.src === from), it = i < 0 ? { src: from } : list.splice(i, 1)[0]; it.pick = true; list.unshift(it) }
    const focus = Math.max(0, list.findIndex(it => it.src === this.peek))
    const arrows = [], used = new Set()
    list.forEach((it, n) => {
      const e = it.e, f = e && this.sourcePoint(it.src)
      if (f) e.tg.forEach((k, i) => { if (e.tg.indexOf(k) !== i) return; const to = t.targetPoint(k); if (to) arrows.push({ src: it.src, n, f, to, a: e.aim && e.aim[i], id: it.src + '|' + k }) })
      if (it.pick && t.pointer) { const f2 = this.sourcePoint(it.src); if (f2) arrows.push({ src: it.src, n, f: f2, to: { ...t.pointer, r: 0 }, a: tg.aim, pick: true, id: 'pick' }) }
    })
    arrows.sort((a, b) => (a.n === focus) - (b.n === focus))      // the bright arrows are drawn last, on top
    const src = this.updateCard(dt, tg, list, focus, arrows, s)
    // variants B and D: the arrows of the card shown on the right start at its highlighted clause
    for (const a of arrows) {
      const p = a.src === src && a.a && this.anchors.get(a.a.m || '')
      if (p) a.f = { x: p.x, y: p.y, r: 0 }
    }
    const pulse = 0.82 + 0.18 * Math.sin(performance.now() / 260)
    const glow = new Map(), perTarget = new Map()
    const badges = []
    for (const { src, n: no, f, to, a, pick, id } of arrows) {
      const col = TONE[a && a.tone] || TONE.bad, top = no === focus, dim = top ? 1 : 0.28
      if (top && (!glow.has(src) || pick)) glow.set(src, col)
      const dx = to.x - f.x, dy = to.y - f.y, len = Math.hypot(dx, dy); if (len < 8) continue
      const ux = dx / len, uy = dy / len
      const sx = f.x + ux * Math.min(f.r * 0.5, 30 * s), sy = f.y + uy * Math.min(f.r * 0.5, 30 * s)
      const stop = pick ? 4 * s : Math.min(to.r * 0.9, 56 * s) + 6 * s
      const ex = to.x - ux * stop, ey = to.y - uy * stop
      const bend = Math.min(90 * s, len * 0.22), cx = (sx + ex) / 2 - uy * bend, cy = (sy + ey) / 2 + ux * bend
      const tx = ex - cx, ty = ey - cy, tl = Math.hypot(tx, ty) || 1, hx = tx / tl, hy = ty / tl
      const hl = 24 * s, hw = 13 * s, bx = ex - hx * hl, by = ey - hy * hl
      const line = (w, c, al) => g.moveTo(sx, sy).quadraticCurveTo(cx, cy, bx, by).stroke({ width: w, color: c, alpha: al, cap: 'round' })
      line(10 * s, 0x000000, 0.45 * pulse * dim); line(5.5 * s, col, pulse * dim)
      const head = (c, al, k2) => g.poly([ex + hx * 3 * s * k2, ey + hy * 3 * s * k2, bx - hy * hw * k2, by + hx * hw * k2, bx + hy * hw * k2, by - hx * hw * k2]).fill({ color: c, alpha: al })
      head(0x000000, 0.45 * pulse * dim, 1.35); head(col, pulse * dim, 1)
      let badge = list.length > 1 ? { x: bx - hx * 30 * s, y: by - hy * 30 * s } : null
      if (a && a.lb) {
        const key = [a.lb, a.ic, a.tone, s].join('|'), pid = id + '|' + key
        let p = this.pills.get(pid); if (!p) { p = this.pill(a, s); this.pills.set(pid, p); this.labels.addChild(p) }
        p.alpha = top ? 1 : 0.7
        const at = Math.round(to.x) + ',' + Math.round(to.y), n = perTarget.get(at) || 0; perTarget.set(at, n + 1)
        if (pick) p.position.set(to.x - p.pw / 2 + 4 * s, to.y - 40 * s)
        else p.position.set(bx - hx * 8 * s - p.pw / 2, by - hy * 8 * s - 13 * s - n * 28 * s)
        used.add(pid)
        if (badge) badge = { x: p.position.x - 9 * s, y: p.position.y + 13 * s }
      }
      if (badge) badges.push({ ...badge, no, col, al: top ? 1 : 0.85 })
    }
    for (const [k, p] of this.pills) if (!used.has(k)) { p.destroy({ children: true }); this.pills.delete(k) }
    // the number on each arrow matches its place in the resolve order
    const bk = badges.map(b => b.no).join()
    if (bk !== this.badgeKey) { this.badgeKey = bk; this.badges?.destroy({ children: true }); this.badges = new Container(); this.labels.addChild(this.badges); for (const b of badges) this.badges.addChild(this.badge(b.no + 1, b.col, 12 * s)) }
    badges.forEach((b, i) => { const c = this.badges.children[i]; c.position.set(b.x, b.y); c.alpha = b.al })
    if (this.badges) this.labels.addChild(this.badges)
    for (const [src, col] of glow) {
      const b = this.sourceBox(src); if (!b) continue
      for (const [o, w, al] of [[9, 8, 0.16], [6, 5, 0.35], [3, 3, 1]]) g.roundRect(b.x - o * s, b.y - o * s, b.width + 2 * o * s, b.height + 2 * o * s, 12 * s).stroke({ width: w * s, color: col, alpha: al * pulse })
    }
  }
  badge(n, col, r) {
    const c = new Container(), tx = flat(String(n), Math.round(r * 1.25), 0x140e08, '800')
    tx.anchor.set(0.5); c.addChild(new Graphics().circle(0, 0, r).fill(0xf6dd9a).stroke({ color: col, width: 3 }), tx)
    return c
  }
  pill(a, s) {
    const c = new Container(), fz = Math.round(15 * s), tx = mkText(a.lb, fz, 0xffffff, '800'); tx.style.stroke = { color: 0, width: 0 }
    const iw = a.ic ? 20 * s : 0, w = tx.width + iw + (a.ic ? 3 * s : 0) + 16 * s, h = 26 * s
    c.addChild(new Graphics().roundRect(0, 0, w, h, h / 2).fill(a.tone === 'good' ? 0x0b5f7c : 0x9c1b16).stroke({ color: TONE[a.tone] || TONE.bad, width: 2 }))
    tx.position.set(8 * s, (h - tx.height) / 2); c.addChild(tx)
    if (a.ic) { const i = iconSprite(a.ic, Math.round(20 * s)); i.position.set(8 * s + tx.width + 3 * s, (h - 20 * s) / 2); c.addChild(i) }
    c.pw = w
    return c
  }
  // what the right-side card shows: the source, and its lit clauses
  model(tg, item) {
    const t = this.t, G = t.R.G, src = item.src, refs = []
    if (item.pick && tg.aim) refs.push({ ...tg.aim, state: 'now' })
    for (const a of item.e?.aim || []) if (a) refs.push({ ...a, state: item.pick && tg.aim ? 'done' : 'now' })
    if (src == null) return null
    const pol = refs.find(r => r.pol != null)?.pol ?? (typeof src === 'string' ? +src.slice(3) : null)
    if (pol != null) { const D = G.districts[pol]; return { src, title: D.name + ' policy', text: String(D.policy.text || ''), url: null, refs, mine: !!item.pick } }
    const c = t.R.findCard(src); if (!c || (!c.faceUp && !t.R.canSee(c, G.viewer))) return null
    const own = t.R.def(c).name, name = refs[0]?.name || own
    const d = name === own ? t.R.def(c) : Object.values(g_('CARDS')).find(v => v.name === name)
    const text = t.R.CARD_TEXT[name]; if (!d || !text) return null
    return { src, title: name, sub: name === own ? null : 'used by ' + own, text: String(text), url: t.R.def(c).img, art: d.img, refs, mine: !!item.pick }
  }
  // the enlarged card on the right; returns the uid / policy id of the source it shows
  updateCard(dt, tg, list, focus, arrows, s) {
    const t = this.t, now = performance.now()
    const md = list.length ? this.model(tg, list[focus]) : null
    const W = t.app.screen.width, H = t.app.screen.height, key = variant(), V = VARIANTS[key]
    let want = 0
    if (md) {
      this.shownAt = this.sig ? this.shownAt : now; this.mine = md.mine; this.md = md; want = 1
      const no = list.length > 1 ? focus + 1 : 0, waiting = list.length - 1, rowH = Math.round(36 * Math.max(0.85, s))
      const stripsH = waiting * rowH
      let x, y, w, h, left = false
      if (V.panel) { w = Math.round(Math.max(230, 280 * s)); h = 0; x = Math.round(12 * s); y = Math.round(62 * s); left = true }
      else {
        w = Math.round(V.w * Math.max(0.85, s)); h = Math.round(w * 1.4)
        y = Math.round(Math.max(V.callout ? 165 * s : 8, Math.min(H - h - 8, 405 * s - h / 2)))
        if (stripsH) y = Math.round(Math.max(8, Math.min(y, 660 * s - h - stripsH - 8)))
        x = Math.round(W - w - 10 * s)
      }
      // to the other side only if it would hide something being pointed at
      const inside = p => p && (V.panel ? (left ? p.x < x + w + 24 * s : p.x > x - 24 * s) && p.y < H - 210 * s : p.x + 90 * s > x && p.x - 90 * s < x + w && p.y > y && p.y < y + h)      // a tile reaches about 90px either side of its centre
      const things = [...arrows.filter(a => !a.pick).map(a => a.to), ...[...t.views.values()].filter(v => !v.destroyed && v.spec && v.spec.tgt && !String(v.uid).startsWith('s'))]
      const hidden = things.filter(inside).length, home = x, away = Math.round(V.panel ? W - w - 12 * s : 10 * s)
      if (hidden) { x = away; left = !left; if (things.filter(inside).length >= hidden) { x = home; left = !left } }
      const sig = JSON.stringify([key, md.title, md.sub, md.text, md.refs.map(r => [r.m, r.tone, r.state]), W, H, x, y, no])
      if (sig !== this.sig) {
        if (!this.sig) this.shownAt = now; this.sig = sig
        this.bottom = V.panel || !md.url ? this.buildPanel(md, { x, y, w }, s) : (this.build(md, V, { x, y, w, h, left }, s), y + h)      // a district policy has no card: title and text only
        if (no) { const b = this.badge(no, TONE[md.refs[0]?.tone] || TONE.bad, 17 * Math.max(0.85, s)); b.position.set(x + (left ? w - 4 : 4), y + 2); this.panel.addChild(b) }
      }
      // fixed place under the card, so hovering a strip does not move it
      if (V.panel && waiting) this.stripTop = Math.max(this.stripSig ? this.stripTop : 0, this.bottom + 8)
      else this.stripTop = this.bottom + 10
      this.buildStrips(list, focus, x, this.stripTop, w, rowH, s)
    } else if (this.sig && !this.mine && now - this.shownAt < 1800) want = 1      // an opponent's quick choice stays long enough to read
    this.panel.alpha += (want - this.panel.alpha) * Math.min(1, dt * 14)
    this.strips.alpha = this.panel.alpha
    if (!want && this.panel.alpha < 0.03 && this.sig) { this.sig = ''; this.panel.alpha = 0; this.anchors.clear(); this.md = null; this.panel.removeChildren().forEach(c => c.destroy({ children: true })) }
    if (!this.sig && this.stripSig) { this.stripSig = ''; this.peek = null; this.strips.removeChildren().forEach(c => c.destroy({ children: true })) }
    // one big card at a time: the small cards on the right are put away
    for (const v of t.views.values()) if (!v.destroyed && String(v.uid).startsWith('s')) v.visible = !this.sig
    return md ? md.src : this.sig && this.md ? this.md.src : null
  }
  // the effects still waiting: number, card name, owner's colour. What each one does is said at the end of its arrow only.
  buildStrips(list, focus, x, y, w, rowH, s) {
    const G = this.t.R.G
    const rows = list.slice(1).map((it, i) => {
      const c = typeof it.src === 'number' ? this.t.R.findCard(it.src) : null
      const D = c ? null : G.districts[+String(it.src).slice(3)]
      const name = c ? (c.faceUp || this.t.R.canSee(c, G.viewer) ? this.t.R.def(c).name : 'Hidden card') : D?.name + ' policy'
      const owner = c ? G.players[c.owner] : null
      return { src: it.src, no: i + 2, name, color: owner ? parseInt(String(owner.color).slice(1), 16) : 0xb98b3c, on: focus === i + 1 }
    })
    const sig = JSON.stringify([rows, x, y, w])
    if (sig === this.stripSig) return
    this.stripSig = sig; this.strips.removeChildren().forEach(c => c.destroy({ children: true }))
    rows.forEach((r, i) => {
      const c = new Container(); c.position.set(x, y + i * rowH); c.eventMode = 'static'; c.cursor = 'pointer'
      c.addChild(new Graphics().roundRect(0, 0, w, rowH - 4, 7).fill({ color: r.on ? 0x3a2c18 : 0x17110a, alpha: 0.96 }).stroke({ color: r.on ? 0xf6dd9a : 0x6b5230, width: r.on ? 2 : 1 })
        .roundRect(0, 0, 8, rowH - 4, 4).fill(r.color))
      const b = this.badge(r.no, 0x6b5230, (rowH - 4) * 0.34); b.position.set(26, (rowH - 4) / 2)
      const n = flat(r.name, Math.max(13, Math.round(15 * s)), 0xf3e8cc, '700'); if (n.width > w - 50) n.scale.set((w - 50) / n.width); n.position.set(44, (rowH - 4 - n.height) / 2)
      c.addChild(b, n)
      c.on('pointerover', () => { this.peek = r.src })
      c.on('pointerout', () => { if (this.peek === r.src) this.peek = null })
      this.strips.addChild(c)
    })
  }
  // variant L: art, name and text in a panel at the top left; returns its bottom edge
  buildPanel(md, at, s) {
    const P = this.panel; P.removeChildren().forEach(c => c.destroy({ children: true })); this.anchors.clear()
    const { x, y, w } = at, pad = Math.round(10 * s), inner = w - 2 * pad
    const tone = TONE[(md.refs.find(r => r.state === 'now') || md.refs[0])?.tone] || TONE.bad
    const bg = new Graphics(); P.addChild(bg)
    let h = pad
    if (md.art) {
      const ah = Math.round(inner * 0.62), sp = new Sprite(Texture.EMPTY), mk = new Graphics().roundRect(x + pad, y + h, inner, ah, 8).fill(0xffffff)
      sp.mask = mk; P.addChild(sp, mk)
      const top = y + h, apply = tx => { if (sp.destroyed) return; const k = Math.max(inner / tx.width, ah / tx.height); sp.texture = tx; sp.scale.set(k); sp.position.set(x + pad + (inner - tx.width * k) / 2, top + (ah - tx.height * k) / 2) }
      const tx = tex(md.art.replace('cards/', 'cards/art/'), apply); if (tx) apply(tx)
      h += ah + Math.round(8 * s)
    }
    const line = (str, size, fill, weight) => { const n = flat(str, size, fill, weight); if (n.width > inner) n.scale.set(inner / n.width); n.position.set(x + pad, y + h); P.addChild(n); h += n.height }
    line(md.title, Math.max(16, Math.round(21 * s)), 0xf6dd9a, '800')
    h += Math.round(8 * s)
    const body = this.text(md, inner, Math.max(14, Math.round(18 * s)), 'band'); body.position.set(x + pad, y + h); P.addChild(body); h += body.th + pad
    bg.roundRect(x, y, w, h, 12).fill({ color: 0x17110a, alpha: 0.97 }).stroke({ color: tone, width: 3 })
    return y + h
  }
  build(md, V, at, s) {
    const P = this.panel; P.removeChildren().forEach(c => c.destroy({ children: true })); this.anchors.clear()
    const { x, y, w, h, left } = at
    const tone = TONE[(md.refs.find(r => r.state === 'now') || md.refs[0])?.tone] || TONE.bad
    P.addChild(new Graphics().roundRect(x - 7, y - 7, w + 14, h + 14, w * 0.06 + 6).stroke({ color: tone, width: 10, alpha: 0.25 })
      .roundRect(x - 4, y - 4, w + 8, h + 8, w * 0.06 + 3).fill(0x0c0907).stroke({ color: tone, width: 3 }))
    const size = Math.max(13, Math.round(w * (V.mark === 'spot' ? 0.05 : 0.052)))
    const bx = x + Math.round(w * 0.035), bw = w - 2 * (bx - x), pad = Math.round(w * 0.03)
    const bodyW = bw - 2 * pad
    const body = this.text(md, bodyW, size, V.callout ? 'pulled' : V.mark)
    const head = md.sub ? flat(md.title, size, 0xf6dd9a, '800') : null
    const headH = head ? head.height : 0
    let boxTop = y + Math.round(h * 0.645); const boxBot = y + Math.round(h * 0.885)
    {
      const sp = new Sprite(Texture.EMPTY), mk = new Graphics().roundRect(x, y, w, h, w * 0.05).fill(0xffffff)
      sp.mask = mk; sp.position.set(x, y); P.addChild(sp, mk)
      const apply = tx => { if (sp.destroyed) return; sp.texture = tx; sp.width = w; sp.height = h }
      const tx = tex(md.url, apply); if (tx) apply(tx)
    }
    boxTop = Math.min(boxTop, boxBot - body.th - headH - 2 * pad)      // long text grows up over the art, never shrinks
    P.addChild(new Graphics().roundRect(bx, boxTop, bw, boxBot - boxTop, 6).fill(BOXBG))
    if (head) { head.position.set(bx + pad, boxTop + pad / 2); P.addChild(head) }
    const ox = bx + pad, oy = boxTop + headH + Math.max(pad, Math.round((boxBot - boxTop - headH - body.th) / 2))
    body.position.set(ox, oy); P.addChild(body)
    // where each targeted clause sits on screen
    const clauses = []
    for (const r of new Set(body.rects.map(q => q.r))) {
      const q = body.rects.filter(q => q.r === r)
      clauses.push({ r, top: oy + Math.min(...q.map(q => q.y)), bot: oy + Math.max(...q.map(q => q.y + q.h)) })
    }
    if (!V.from) return
    if (!V.callout) {          // B: a tab from the outlined clause to the card's edge, where the arrow leaves
      const g = new Graphics(); P.addChildAt(g, P.getChildIndex(body))
      for (const c of clauses) {
        const q = body.rects.filter(q => q.r === c.r).reduce((a, b) => b.x < a.x ? b : a), ex = left ? x + w + 10 : x - 10, cy = oy + q.y + q.h / 2
        const inner = left ? ox + q.x + q.w : ox + q.x
        const col = TONE[c.r.tone] || TONE.bad, al = c.r.state === 'now' ? 1 : 0.55
        if (Math.abs(inner - ex) < w * 0.12) g.moveTo(ex, cy).lineTo(inner, cy).stroke({ width: 5, color: col, alpha: al })
        else g.moveTo(ex, cy).lineTo(left ? x + w : x, cy).stroke({ width: 5, color: col, alpha: al })
        g.circle(ex, cy, 7).fill({ color: col, alpha: al })
        this.anchors.set(c.r.m || '', { x: ex, y: cy })
      }
      return
    }
    // D: each targeted clause pulled out into a strip above the card
    const cw = Math.round(w * 1.25), cx = left ? x : x + w - cw
    let bottom = y - 14
    for (const c of clauses.sort((a, b) => (a.r.state === 'now' ? -1 : 1) - (b.r.state === 'now' ? -1 : 1))) {
      const now = c.r.state === 'now', col = TONE[c.r.tone] || TONE.bad
      const line = this.text({ text: c.r.m || md.text, refs: [{ ...c.r, m: c.r.m || md.text }] }, cw - 24, Math.max(13, Math.round((now ? 18 : 15) * Math.max(0.85, s))), 'plain')
      const ch = line.th + 16, top = bottom - ch
      const g = new Graphics()
      if (now) g.poly([x + w * 0.4, bottom - 2, x + w * 0.6, bottom - 2, x + w * 0.5, y - 2]).fill(col)
      g.roundRect(cx, top, cw, ch, 12).fill({ color: c.r.tone === 'good' ? 0x0b4a61 : 0x7a1612, alpha: now ? 0.98 : 0.8 }).stroke({ color: col, width: now ? 3 : 2 })
      line.position.set(cx + 12, top + 8); P.addChild(g, line)
      this.anchors.set(c.r.m || '', { x: left ? cx + cw : cx, y: top + ch / 2 })
      bottom = top - 8
    }
  }
  // the printed text with the targeted clauses highlighted in the variant's style; a clause we can't place highlights everything
  text(md, width, size, style) {
    const str = md.text, marks = new Array(str.length).fill(null)
    const rank = { now: 2, done: 1 }
    let all = null
    const lit = (r, a, b) => { for (let i = a; i < b; i++) if (!marks[i] || rank[marks[i].state] < rank[r.state]) marks[i] = r }
    for (const r of md.refs) { const i = r.m ? str.indexOf(r.m) : -1; if (i < 0) all = !all || rank[all.state] < rank[r.state] ? r : all; else lit(r, i, i + r.m.length) }
    if (!md.refs.length) all = { tone: 'bad', state: 'now' }
    if (all) lit(all, 0, str.length)
    const segs = []
    for (let i = 0; i < str.length;) { let j = i + 1; while (j < str.length && marks[j] === marks[i]) j++; segs.push({ s: str.slice(i, j), r: marks[i] }); i = j }
    const c = new Container(), back = new Graphics(); c.addChild(back)
    const bold = r => r && r.state === 'now' && style !== 'plain' ? '800' : '600'
    const probe = flat('a a', size, 0xffffff, '600'); const two = probe.width; probe.text = 'aa'; const space = two - probe.width, lh = Math.round(probe.height * 1.12); probe.destroy()
    const fillOf = r => {
      if (style === 'plain') return 0xffffff
      if (!r) return style === 'under' ? 0xcfc6b4 : style === 'spot' ? 0x6a6258 : 0x827a6e
      if (style === 'under') return r.state === 'now' ? LIGHT[r.tone] || LIGHT.bad : 0xffffff
      return r.state === 'now' ? 0xffffff : 0xd8ccb4
    }
    const rects = []
    let x = 0, y = 0, gap = false, last = null
    const word = (node, w, r) => {
      if (x > 0 && gap && x + space + w > width) { x = 0; y += lh; gap = false }
      const at = x + (gap && x > 0 ? space : 0)
      node.position.set(at, y + (node.isIcon ? (lh - size * 1.15) / 2 : 0)); c.addChild(node)
      if (r && style === 'pulled') node.visible = false
      if (r) {
        if (last && last.r === r && last.y === y) last.w = at + w + 3 - last.x
        else rects.push(last = { r, x: at - 3, y, w: w + 6, h: lh })
      }
      x = at + w; gap = false
    }
    for (const sg of segs) {
      const fill = fillOf(sg.r)
      for (const tk of tokenize(sg.s)) {
        if (tk.i) { const ic = iconSprite(tk.i, Math.round(size * 1.15)); ic.isIcon = true; ic.alpha = sg.r || style === 'under' ? 1 : 0.4; word(ic, size * 1.15 + 2, sg.r); continue }
        for (const part of tk.t.split(/(\n|[^\S\n]+)/)) {
          if (!part) continue
          if (part === '\n') { x = 0; y += Math.round(lh * 1.25); gap = false; last = null } else if (/^\s+$/.test(part)) gap = true
          else { const n = flat(part, size, fill, bold(sg.r)); word(n, n.width, sg.r) }
        }
      }
    }
    const col = r => TONE[r.tone] || TONE.bad, al = r => r.state === 'now' ? 1 : 0.35
    if (style === 'pulled') for (const q of rects) back.roundRect(q.x + 2, q.y + q.h * 0.42, q.w - 4, q.h * 0.22, 3).fill({ color: col(q.r), alpha: 0.55 * al(q.r) })      // where the words were
    if (style === 'band') for (const q of rects) back.roundRect(q.x, q.y, q.w, q.h, 3).fill({ color: col(q.r), alpha: 0.6 * al(q.r) })
    if (style === 'box') {         // one outline around the whole clause: stroke every line, then fill the inside back in
      for (const r of new Set(rects.map(q => q.r))) {
        const own = rects.filter(q => q.r === r)
        for (const [wd, a] of [[9, 0.28], [3.5, 1]]) for (const q of own) back.roundRect(q.x - 1.5, q.y - 1, q.w + 3, q.h + 2, 5).stroke({ width: wd, color: col(r), alpha: a * al(r) })
        for (const q of own) back.roundRect(q.x, q.y, q.w, q.h, 3).fill(BOXBG)
        for (const q of own) back.roundRect(q.x, q.y, q.w, q.h, 3).fill({ color: col(r), alpha: 0.14 * al(r) })
      }
    }
    if (style === 'under') for (const q of rects) for (const [ht, a] of [[9, 0.18], [6, 0.35], [3, 1]]) back.roundRect(q.x + 2, q.y + q.h - 1.5 - ht / 2, q.w - 4, ht, ht / 2).fill({ color: col(q.r), alpha: a * al(q.r) })
    c.th = y + lh; c.rects = rects
    return c
  }
}
