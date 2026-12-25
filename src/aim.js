// What the targeting arrows are doing: coloured arrows with a tiny action label, a glow on the source, and a side panel with the
// source's text where the clause being targeted is lit. PROTOTYPE (branch arrow-text-proto).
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
export function installAim() {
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
export class Aim {
  constructor(table) {
    this.t = table
    this.layer = table.layers.arrows; this.g = table.arrowG
    this.labels = new Container(); this.layer.addChild(this.labels); this.pills = new Map()
    this.panel = new Container(); this.panel.eventMode = 'none'; this.panel.alpha = 0; this.layer.addChildAt(this.panel, 0)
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
    const arrows = [], used = new Set()
    for (const e of stack) {
      const f = this.sourcePoint(e.src); if (!f) continue
      e.tg.forEach((k, i) => { if (e.tg.indexOf(k) !== i) return; const to = t.targetPoint(k); if (to) arrows.push({ src: e.src, f, to, a: e.aim && e.aim[i], id: e.src + '|' + k }) })
    }
    if (from != null && t.pointer) { const f = this.sourcePoint(from); if (f) arrows.push({ src: from, f, to: { ...t.pointer, r: 0 }, a: tg.aim, pick: true, id: 'pick' }) }
    const pulse = 0.82 + 0.18 * Math.sin(performance.now() / 260)
    const glow = new Map(), perTarget = new Map()
    for (const { src, f, to, a, pick, id } of arrows) {
      const col = TONE[a && a.tone] || TONE.bad
      if (!glow.has(src) || pick) glow.set(src, col)
      const dx = to.x - f.x, dy = to.y - f.y, len = Math.hypot(dx, dy); if (len < 8) continue
      const ux = dx / len, uy = dy / len
      const sx = f.x + ux * Math.min(f.r * 0.5, 30 * s), sy = f.y + uy * Math.min(f.r * 0.5, 30 * s)
      const stop = pick ? 4 * s : Math.min(to.r * 0.9, 56 * s) + 6 * s
      const ex = to.x - ux * stop, ey = to.y - uy * stop
      const bend = Math.min(90 * s, len * 0.22), cx = (sx + ex) / 2 - uy * bend, cy = (sy + ey) / 2 + ux * bend
      const tx = ex - cx, ty = ey - cy, tl = Math.hypot(tx, ty) || 1, hx = tx / tl, hy = ty / tl
      const hl = 24 * s, hw = 13 * s, bx = ex - hx * hl, by = ey - hy * hl
      const line = (w, c, al) => g.moveTo(sx, sy).quadraticCurveTo(cx, cy, bx, by).stroke({ width: w, color: c, alpha: al, cap: 'round' })
      line(10 * s, 0x000000, 0.45 * pulse); line(5.5 * s, col, pulse)
      const head = (c, al, k2) => g.poly([ex + hx * 3 * s * k2, ey + hy * 3 * s * k2, bx - hy * hw * k2, by + hx * hw * k2, bx + hy * hw * k2, by - hx * hw * k2]).fill({ color: c, alpha: al })
      head(0x000000, 0.45 * pulse, 1.35); head(col, pulse, 1)
      if (a && a.lb) {
        const key = [a.lb, a.ic, a.tone, s].join('|'), pid = id + '|' + key
        let p = this.pills.get(pid); if (!p) { p = this.pill(a, s); this.pills.set(pid, p); this.labels.addChild(p) }
        const at = Math.round(to.x) + ',' + Math.round(to.y), n = perTarget.get(at) || 0; perTarget.set(at, n + 1)
        if (pick) p.position.set(to.x - p.pw / 2 + 4 * s, to.y - 40 * s)
        else p.position.set(bx - hx * 8 * s - p.pw / 2, by - hy * 8 * s - 13 * s - n * 28 * s)
        used.add(pid)
      }
    }
    for (const [k, p] of this.pills) if (!used.has(k)) { p.destroy({ children: true }); this.pills.delete(k) }
    for (const [src, col] of glow) {
      const b = this.sourceBox(src); if (!b) continue
      for (const [o, w, al] of [[9, 8, 0.16], [6, 5, 0.35], [3, 3, 1]]) g.roundRect(b.x - o * s, b.y - o * s, b.width + 2 * o * s, b.height + 2 * o * s, 12 * s).stroke({ width: w * s, color: col, alpha: al * pulse })
    }
    this.updatePanel(dt, tg, from, stack, arrows, s)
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
  // what the panel shows: the source, and its lit clauses
  model(tg, from, stack) {
    const t = this.t, G = t.R.G
    let src = from, refs = []
    if (from != null) {
      if (tg.aim) refs.push({ ...tg.aim, state: 'now' })
      for (const e of stack) if (e.src === from) for (const a of e.aim || []) if (a) refs.push({ ...a, state: tg.aim ? 'done' : 'now' })
    } else if (stack.length) {
      const e = stack[stack.length - 1]; src = e.src
      for (const a of e.aim || []) if (a) refs.push({ ...a, state: 'now' })
    }
    if (src == null) return null
    const pol = refs.find(r => r.pol != null)?.pol ?? (typeof src === 'string' ? +src.slice(3) : null)
    if (pol != null) { const D = G.districts[pol]; return { title: D.name + ' policy', text: String(D.policy.text || ''), url: null, refs, mine: from != null } }
    const c = t.R.findCard(src); if (!c || (!c.faceUp && !t.R.canSee(c, G.viewer))) return null
    const own = t.R.def(c).name, name = refs[0]?.name || own
    const d = name === own ? t.R.def(c) : Object.values(g_('CARDS')).find(v => v.name === name)
    const text = t.R.CARD_TEXT[name]; if (!d || !text) return null
    return { title: name, sub: name === own ? null : 'used by ' + own, text: String(text), url: d.img, refs, mine: from != null }
  }
  updatePanel(dt, tg, from, stack, arrows, s) {
    const t = this.t, now = performance.now()
    const md = t.R.G && !t.R.G.sim && t.R.G.players ? this.model(tg, from, stack) : null
    const W = t.app.screen.width, H = t.app.screen.height, pw = Math.max(212, 262 * s)
    let want = 0
    if (md) {
      this.shownAt = this.sig ? this.shownAt : now; this.mine = md.mine; want = 1
      // left side; to the right only when that would cover the source or a target
      const under = arrows.some(a => [a.src === from && a.pick ? null : a.to, a.f].some(p => p && p.x < pw + 24 * s && p.y < H - 210 * s))
      const sig = JSON.stringify([md.title, md.sub, md.text, md.refs.map(r => [r.m, r.tone, r.state]), W, H, under])
      if (sig !== this.sig) { if (!this.sig) this.shownAt = now; this.sig = sig; this.build(md, pw, s, under ? W - pw - 12 * s : 12 * s, 72 * s) }
    } else if (this.sig && !this.mine && now - this.shownAt < 1800) want = 1      // an opponent's quick choice stays long enough to read
    this.panel.alpha += (want - this.panel.alpha) * Math.min(1, dt * 14)
    if (!want && this.panel.alpha < 0.03 && this.sig) { this.sig = ''; this.panel.alpha = 0; this.panel.removeChildren().forEach(c => c.destroy({ children: true })) }
  }
  build(md, pw, s, x, y) {
    const P = this.panel; P.removeChildren().forEach(c => c.destroy({ children: true })); P.position.set(x, y)
    const bg = new Graphics(); P.addChild(bg)
    const pad = Math.round(10 * s), inner = pw - 2 * pad
    let h = pad
    if (md.url) {
      const ah = Math.round(inner * 0.66), sp = new Sprite(Texture.EMPTY), mk = new Graphics().roundRect(pad, h, inner, ah, 8).fill(0xffffff)
      sp.mask = mk; P.addChild(sp, mk)
      const top = h, apply = tx => { if (sp.destroyed) return; const k = Math.max(inner / tx.width, ah / tx.height); sp.texture = tx; sp.scale.set(k); sp.position.set(pad + (inner - tx.width * k) / 2, top + (ah - tx.height * k) / 2) }
      const url = md.url.replace('cards/', 'cards/art/'), tx = tex(url, apply); if (tx) apply(tx)
      h += ah + Math.round(8 * s)
    }
    const line = (str, size, fill, weight) => { const n = mkText(str, size, fill, weight); n.style.stroke = { color: 0, width: 0 }; if (n.width > inner) n.scale.set(inner / n.width); n.position.set(pad, h); P.addChild(n); h += n.height }
    line(md.title, Math.max(15, Math.round(20 * s)), 0xf6dd9a, '800')
    if (md.sub) line(md.sub, Math.max(11, Math.round(13 * s)), 0xb8a888, '600')
    h += Math.round(8 * s)
    const body = this.text(md, inner, Math.max(13, Math.round(17 * s))); body.position.set(pad, h); P.addChild(body); h += body.th
    h += pad
    bg.roundRect(0, 0, pw, h, 12).fill({ color: 0x17110a, alpha: 0.96 }).stroke({ color: 0xb98b3c, width: 2 })
  }
  // the printed text with the clauses lit and the rest dimmed; a clause we can't place lights everything
  text(md, width, size) {
    const str = md.text, marks = new Array(str.length).fill(null)
    const rank = { now: 2, done: 1 }
    let all = null
    const lit = (r, a, b) => { for (let i = a; i < b; i++) if (!marks[i] || rank[marks[i].state] < rank[r.state]) marks[i] = r }
    for (const r of md.refs) { const i = r.m ? str.indexOf(r.m) : -1; if (i < 0) all = !all || rank[all.state] < rank[r.state] ? r : all; else lit(r, i, i + r.m.length) }
    if (!md.refs.length) all = { tone: 'bad', state: 'now' }
    if (all) lit(all, 0, str.length)
    const segs = []
    for (let i = 0; i < str.length;) { let j = i + 1; while (j < str.length && marks[j] === marks[i]) j++; segs.push({ s: str.slice(i, j), r: marks[i] }); i = j }
    // words (runs of text / icons), each with its mark
    const c = new Container(), back = new Graphics(); c.addChild(back)
    const probe = mkText('a a', size, 0xffffff, '600'); probe.style.stroke = { color: 0, width: 0 }; const two = probe.width; probe.text = 'aa'; const space = two - probe.width, lh = Math.round(probe.height * 1.12); probe.destroy()
    let x = 0, y = 0, gap = false, last = null
    const word = (node, w, r) => {
      if (x > 0 && gap && x + space + w > width) { x = 0; y += lh; gap = false }
      const at = x + (gap && x > 0 ? space : 0)
      node.position.set(at, y + (node.isIcon ? (lh - size * 1.15) / 2 : 0)); c.addChild(node)
      if (r) { const from = last && last.r === r && last.y === y ? last.end : at - 3; back.rect(from, y, at + w + 3 - from, lh).fill({ color: TONE[r.tone] || TONE.bad, alpha: r.state === 'now' ? 0.34 : 0.14 }); last = { r, y, end: at + w + 3 } }
      x = at + w; gap = false
    }
    for (const sg of segs) {
      const fill = sg.r ? (sg.r.state === 'now' ? 0xffffff : 0xd8ccb4) : 0x6e665a
      for (const tk of tokenize(sg.s)) {
        if (tk.i) { const ic = iconSprite(tk.i, Math.round(size * 1.15)); ic.isIcon = true; ic.alpha = sg.r ? 1 : 0.35; word(ic, size * 1.15 + 2, sg.r); continue }
        for (const part of tk.t.split(/(\n|[^\S\n]+)/)) {
          if (!part) continue
          if (part === '\n') { x = 0; y += Math.round(lh * 1.3); gap = false; last = null } else if (/^\s+$/.test(part)) gap = true
          else { const n = mkText(part, size, fill, sg.r && sg.r.state === 'now' ? '700' : '600'); n.style.stroke = { color: 0, width: 0 }; word(n, n.width, sg.r) }
        }
      }
    }
    c.th = y + lh
    return c
  }
}
