import { Container, Graphics, Sprite, Texture, Rectangle } from 'pixi.js'
import { mkText } from './card.js'
import { tex, avatarTex } from './assets.js'
import { commitVote } from './votepanel.js'
import { richText } from './richtext.js'
import { coins, PACK_COST } from './collection.js'
import { leaveCampaign } from './campaign/campaign.js'
import { turnChip } from './campaign/turns.js'

const hex = c => parseInt(String(c).replace('#', ''), 16)
const poss = n => (n === 'You' ? 'Your' : n + "'s")
// What a campaign round has switched on (G.campaign.features); everything in any other game.
export const feat = (G, k) => G?.campaign?.features?.[k] !== false
// New game = a fresh page. Online, leaving goes to the plain start page (no ?join), so a friend cannot start a new game over the host's.
function leaveGame(online) { if (online) location.href = location.href.split(/[?#]/)[0] + (/[?&]net=local\b/.test(location.search) ? '?net=local' : ''); else location.reload() }
// The coins won, inside the engine's "You win RACE!" box (it lies on top of the table's own game-over screen).
function coinLine() {
  const G = window.RACE?.G
  if (!G?.over || G.winner !== 0 || !G.coinsWon) return
  const box = document.querySelector('#modal:not([hidden]) .box')
  if (!box || box.querySelector('.coin-won') || !/wins? RACE/.test(box.querySelector('h3')?.textContent || '')) return
  const line = document.createElement('div'); line.className = 'coin-won'
  const balance = coins()
  line.innerHTML = `<div><i class="coin-ico" aria-hidden="true"></i><b>+${Number(G.coinsWon)} coins</b></div><span>You have ${balance}</span>`
  if (balance >= PACK_COST) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'coin-pac'; b.textContent = 'Open a Super PAC'
    // leaving a game is a page reload; setup.js then shows the Packs tab
    b.onclick = () => { try { sessionStorage.setItem('race.openPacks', '1') } catch (e) { /* lands on the menu */ } leaveGame(false) }
    line.append(b)
  }
  box.append(line)
}

// Online: the phase button says whose move everyone is waiting for.
function waitLabel(R, G, u, me) {
  const nm = i => (G.players[i] ? G.players[i].name : 'a player')
  if (G.voteWait && G.voteWait.length && !G.voteWait.includes(me.idx)) return `Waiting for ${G.voteWait.map(nm).join(', ')} to vote\u2026`   // everyone votes at once
  if (G.resp && G.resp.seat !== me.idx) return `Waiting for ${nm(G.resp.seat)} to respond\u2026`
  if (G.manip && G.manip.p !== me.idx) return `Waiting for ${nm(G.manip.p)}\u2026`
  if (G.target && !R.tgtMine()) { const a = G.actor != null ? G.actor : u.p; if (a != null && a !== me.idx) return `Waiting for ${nm(a)}\u2026` }
  if (u.mode !== 'idle' && u.p != null && u.p !== me.idx) return `Waiting for ${nm(u.p)}\u2026`
  if (G.actor != null && G.actor !== me.idx) return `Waiting for ${nm(G.actor)}\u2026`
  return null
}

// Everything that is not a card view: lanes, strips, portraits, resource chips, piles, phase button. Rebuilt only when its signature changes.
export class Hud {
  constructor(table) {
    this.t = table; this.sig = ''; this.force = false; this.buyKey = null; this.drawerOpen = false; this.voteAt = 0
    const modal = document.getElementById('modal')
    if (modal) new MutationObserver(coinLine).observe(modal, { childList: true, attributes: true, attributeFilter: ['hidden'] })
    // Space / Enter click the hidden legacy button
    document.addEventListener('click', e => { if (e.target.id === 'mainBtn' && this.voteEarly()) e.stopPropagation() }, true)
  }
  // a press aimed at "Done activating" (the step ended by itself) must not commit zero votes: ignored until "Commit votes" has been up 600 ms
  voteEarly() { return this.t.R.G?.ui?.mode === 'vote' && !(this.voteAt && performance.now() - this.voteAt >= 600) }
  clear() { this.t.hideTip(); for (const k of ['lanes', 'hud', 'over']) this.t.layers[k].removeChildren().forEach(c => c.destroy({ children: true })); this.sig = '' }

  update(m, ctx, lanes) {
    const t = this.t, R = t.R, G = ctx.G, me = ctx.me, u = ctx.u
    // shop drawer opens by itself while buying
    const bk = ctx.myTurn && u.mode === 'buy' ? G.round + ':' + u.p : null
    if (bk !== this.buyKey) {
      this.buyKey = bk
      if (bk) { R.toggleDrawer('shopDrawer', true); this.drawerOpen = true } else if (this.drawerOpen) { R.toggleDrawer('shopDrawer', false); this.drawerOpen = false }
    }
    const votesOn = p => G.districts.reduce((s, d) => s + d.cards.filter(c => c.owner === p.idx && c.faceUp).reduce((a, c) => a + R.votesOn(c), 0), 0) + ((G.fist && G.fist[p.idx]) || 0)
    const canClass = u.mode === 'lay' && ctx.active && !u.classifiedPlayed && me.classified.length < 2
    const tg = ctx.tgt ? { k: ctx.tgt.kind, ok: [...(ctx.tgt.ok || [])], p: [...(ctx.tgt.okP || [])], c: Object.keys(ctx.tgt.okC || {}), cancel: !!ctx.tgt.cancel, back: !!ctx.tgt.back, opt: !!ctx.tgt.optional, nl: ctx.tgt.noneLabel, d: ctx.tgt.dist, h: ctx.tgt.hint, kw: ctx.tgt.kw } : null
    // zoneAct cards (Ghosts in the purge pile, Migrant Worker in the discard pile, ...) that the engine says can activate right now
    const modalOpen = !!(document.getElementById('modal') && !document.getElementById('modal').hidden)
    const zq = { discard: [], purged: [] }
    if (ctx.myTurn && u.mode === 'activate' && !G.busy && !G.target && !modalOpen) for (const z of ['discard', 'purged']) zq[z] = this.zoneEntries(me, z).map(e => e.c.uid + ':' + e.i)
    ctx.zq = zq
    const sig = JSON.stringify([m.W, m.H, this.force, G.round, G.phase, G.president, G.over, R.clsAutoPass ? R.clsAutoPass(me) : 0, G.districts.map((d, i) => R.corpCap ? R.corpCap(i) : 3), u.mode, u.sel, u.p, ctx.myTurn, ctx.lay, canClass, G.busy, tg,
      G.players.map(p => [p.vp, p.money, p.pop, p.popStart, p.upHit, p.downHit, p.hand.length, p.deck.length, p.discard.length, p.classified.length, p.purged.length, p.avatar, votesOn(p), R.avatarStateFor ? R.avatarStateFor(p) : 0]),
      G.districts.map((d, i) => [d.policy && d.policy.text, d.policy && d.policy.f, R.controller(i), G.players.map(p => R.power(i, p.idx)), d.corps.map((k, ki) => [k.owner, k.used, R.corpReady(i, ki)])]),
      [G.resp && G.resp.seat, G.manip && G.manip.p, G.actor, G.voteWait, G.target && G.target.kind, R.net && R.net.role], ctx.lay && u.sel && G.districts.map((d, i) => R.canPlayHere(me, i)), zq, modalOpen, ctx.resp && [ctx.resp.src, ctx.resp.armed, G.districts.map((d, i) => R.canPlayHere(me, i))]])
    if (sig === this.sig) return
    this.sig = sig; this.force = false
    this.clear(); this.sig = sig
    const L = t.layers
    this.drawLanes(m, ctx, lanes, canClass)
    this.drawPlayers(m, ctx, votesOn)
    this.drawPiles(m, ctx, canClass)
    this.drawControls(m, ctx)
    if (G.over && G.puzzle == null && !G.campaign) this.drawOver(m, G)   // a puzzle and the campaign have their own end boxes
  }

  // Cards in my discard / purged pile with a zoneAct ability that is legal now (the engine's own canZoneAct, then zoneActOK per ability: condition, cost and something to do, e.g. Migrant Worker needs a District with a corporation).
  zoneEntries(me, z) {
    const R = this.t.R, out = []
    for (const c of me[z]) {
      if (!R.canZoneAct(c, me)) continue
      R.zoneActs(c).forEach((a, i) => { if (R.zoneActOK(c, a, me)) out.push({ c, a, i }) })
    }
    return out
  }
  // One entry: start it. Several: ask which card (one choice per distinct card name; copies are interchangeable).
  async pileActivate(z) {
    const t = this.t, R = t.R, G = R.G, me = G.players[G.seat], md = document.getElementById('modal')
    if (G.busy || G.target || (md && !md.hidden) || G.ui.mode !== 'activate' || G.ui.p !== me.idx) return
    const seen = new Set(), es = this.zoneEntries(me, z).filter(e => { const k = R.def(e.c).name + ':' + e.i; if (seen.has(k)) return false; seen.add(k); return true })
    if (!es.length) return
    let e = es[0]
    if (es.length > 1) {
      const opts = es.map((x, j) => ({ label: `${R.esc(R.def(x.c).name)}: ${R.esc((x.a.do || []).map(R.stepText).join(', then '))}`, value: j, primary: j === 0 }))
      opts.push({ label: 'Cancel', value: null })
      const v = await R.choose(`Activate which card from your ${z === 'purged' ? 'purge pile' : 'discard pile'}?`, opts)
      if (v == null) return
      e = es[v]
    }
    if (!R.canZoneAct(e.c, me) || !R.zoneActOK(e.c, e.a, me)) return
    R.busy(() => R.applyTool(e.c, 'zact:' + e.i))
  }
  btn(label, w, h, o = {}) {
    const c = new Container(); c.eventMode = o.disabled ? 'none' : 'static'; c.cursor = 'pointer'
    const fill = o.disabled ? 0x3a3128 : (o.fill ?? 0xd9a93a)
    const g = new Graphics().roundRect(0, 0, w, h, h / 2).fill(fill).stroke({ color: o.disabled ? 0x5a4a38 : 0xfff0b8, width: 1.5 })
    if (!o.disabled) g.roundRect(2, 2, w - 4, h / 2 - 1, h / 4).fill({ color: 0xffffff, alpha: 0.14 })
    const tx = mkText(label, o.size || Math.round(h * 0.42), o.disabled ? 0x8f8270 : (o.text ?? 0x1b1206), '800'); tx.style.stroke = { color: 0, width: 0 }; tx.anchor.set(0.5); tx.position.set(w / 2, h / 2)
    c.addChild(g, tx)
    if (o.onTap) c.on('pointertap', o.onTap)
    c.on('pointerover', () => { g.alpha = 0.88 }); c.on('pointerout', () => { g.alpha = 1 })
    return c
  }
  chipIcon(url, n, s, x, y, parent, color = 0xf3e8cc, fsz = 16) {
    const h = (fsz + 12) * s, w = (fsz * 1.9 + String(n).length * fsz * 0.6) * s
    const g = new Graphics().roundRect(x, y - h / 2, w, h, h / 2).fill({ color: 0x120c07, alpha: 0.88 }).stroke({ color: 0x8a6a32, width: 1 })
    parent.addChild(g)
    const isz = (fsz + 2) * s
    const ic = new Sprite(Texture.EMPTY); ic.width = ic.height = isz; ic.position.set(x + 6 * s, y - isz / 2); parent.addChild(ic)
    const a = tx => { if (!ic.destroyed) { ic.texture = tx; ic.width = ic.height = isz } }; const tt = tex(url, a); if (tt) a(tt)
    const tx = mkText(n, Math.round(fsz * s), color); tx.anchor.set(0, 0.5); tx.position.set(x + isz + 10 * s, y); parent.addChild(tx)
    return w
  }

  drawLanes(m, ctx, lanes, canClass) {
    const t = this.t, R = t.R, G = ctx.G, me = ctx.me, u = ctx.u, L = t.layers.lanes, s = m.s
    const dropOn = ctx.lay && u.sel
    const quad = (g, i, y0, y1, inset = 0) => g.poly([m.laneL(i, y0) + inset, y0, m.laneR(i, y0) - inset, y0, m.laneR(i, y1) - inset, y1, m.laneL(i, y1) + inset, y1])
    G.districts.forEach((d, i) => {
      const y0 = m.laneTop, y1 = m.laneBottom, sy = m.stripY, sy1 = m.stripY + m.stripH
      const zone = new Graphics()
      if (m.city) quad(zone, i, y0, y1, 3).fill({ color: 0x000000, alpha: 0.001 })      // invisible: only the click area, the floor art shows the District
      else quad(zone, i, y0, y1, 3).fill({ color: 0x000000, alpha: 0.14 }).stroke({ color: 0xd9b46a, width: 1, alpha: 0.22 })
      quad(zone, i, sy, sy1, 3).fill({ color: 0x090604, alpha: m.city ? 0.82 : 0.65 }).stroke({ color: 0xb98b3c, width: 1, alpha: 0.45 })
      const DT = ctx.tgt && ctx.tgt.kind === 'district' && ctx.tgt.ok.has(i)
      const respHere = !!(ctx.resp && ctx.resp.armed != null && R.canPlayHere(me, i))
      const canHere = (dropOn && R.canPlayHere(me, i)) || respHere
      const polPick = DT && ctx.tgt.polPick
      if (canHere) quad(zone, i, sy1, y1, 3).fill({ color: 0xffd25a, alpha: respHere ? 0.16 : 0.07 }).stroke({ color: 0xffd25a, width: 2, alpha: 0.65 })
      if (DT) quad(zone, i, y0, y1, 1).fill({ color: 0x3fe6d8, alpha: 0.06 }).stroke({ color: 0x3fe6d8, width: 3 })
      zone.eventMode = 'static'; zone.cursor = DT || canHere ? 'pointer' : 'default'
      zone.on('pointertap', () => {
        const g = R.G, tg = g.target
        if (tg && tg.kind === 'district' && tg.ok.has(i) && R.tgtMine()) R.pickTarget(i)
        else if (!tg && g.resp && g.resp.armed != null && R.respMine()) R.respPlay(i)
        else if (!tg && g.ui.mode === 'lay' && g.ui.sel != null && g.ui.p === g.seat) R.layTo(i)
      })
      L.addChild(zone)
      // label strip. Left column: name + controller dot over the Attack totals. Centre: policy box with the corporation-yield chip centred under it. Right: the 3 corporation boxes.
      const sh = m.stripH, cy1 = sy + 17 * s, cy2 = sy + 43 * s, xl = Math.max(m.laneL(i, sy), m.laneL(i, sy + sh)) + 7 * s, xr = Math.min(m.laneR(i, sy), m.laneR(i, sy + sh)) - 7 * s, lw = xr - xl, x0 = xl, fz = Math.round(14 * s)
      const w = R.controller(i), wp = w != null ? G.players[w] : null
      const so = { dot: null, name: null, attack: [], policy: null, yield: null, corps: [], strip: { y: sy, h: sh } }; (t.stripObjs = t.stripObjs || [])[i] = so
      const dot = new Graphics().circle(x0 + 8 * s, cy1, 6 * s).fill(wp ? hex(wp.color) : 0x6b6458).stroke({ color: 0xfff0b8, width: wp ? 1.5 : 0.5 })
      const nm = mkText(d.name, fz, 0xf3e8cc); nm.anchor.set(0, 0.5); nm.position.set(x0 + 20 * s, cy1); nm.style.stroke = { color: 0, width: 0 }
      const hit = new Container(); hit.eventMode = 'static'; const hw = 20 * s + nm.width + 24 * s; hit.hitArea = { contains: (px, py) => px >= x0 && px <= x0 + hw && py >= cy1 - 12 * s && py <= cy1 + 12 * s }
      hit.on('pointerover', () => t.showTip(wp ? `${wp.name} controls ${d.name}` : `No one controls ${d.name}`, dot)); hit.on('pointerout', () => t.hideTip())
      L.addChild(dot, nm, hit); so.dot = dot; so.name = nm
      // attack totals (left column, second row)
      let px = x0 + 2 * s
      const al = mkText('Attack', Math.round(11 * s), 0xb8a888, '600'); al.style.stroke = { color: 0, width: 0 }; al.anchor.set(0, 0.5); al.position.set(px, cy2); L.addChild(al); px += al.width + 6 * s; so.attack.push(al)
      G.players.forEach(pl => {
        const v = R.power(i, pl.idx), pw = (18 + String(v).length * 8) * s, ph = 20 * s
        const g = new Graphics().roundRect(px, cy2 - ph / 2, pw, ph, ph / 2).fill(hex(pl.color)).stroke({ color: w === pl.idx ? 0xffffff : 0x000000, width: w === pl.idx ? 2 : 1 })
        const tx = mkText(v, Math.round(13 * s), 0xffffff, '800'); tx.anchor.set(0.5); tx.position.set(px + pw / 2, cy2); tx.style.stroke = { color: 0, width: 2 }
        const hh = new Container(); hh.eventMode = 'static'; hh.addChild(g, tx)
        hh.on('pointerover', () => t.showTip(`${poss(pl.name)} Attack here: ${v}`, hh)); hh.on('pointerout', () => t.hideTip())
        L.addChild(hh); so.attack.push(hh); px += pw + 3 * s
      })
      const leftEnd = Math.max(x0 + 20 * s + nm.width + 6 * s, px)
      const p = d.policy
      const boxW = 32 * s, boxH = 24 * s, boxG = 4 * s + 2, boxesW = 3 * boxW + 2 * boxG
      const rightX = x0 + lw - 2 * s - boxesW                        // right column: the 3 corporation boxes
      const bCY = sy + sh - 5 * s - boxH / 2
      let px0 = leftEnd + 10 * s, pw0 = rightX - 10 * s - px0, py0 = sy + sh - 4 * s - 36 * s, ph0 = 36 * s      // old table: between the two columns, along the bottom
      if (m.city) {                                                  // city: centred in the District, strip-high
        const xm = x0 + lw / 2, half = Math.min(xm - leftEnd - 8 * s, rightX - 8 * s - xm)
        px0 = xm - half; pw0 = 2 * half; py0 = sy + 3 * s; ph0 = sh - 6 * s
      }
      const full = p ? String(p.text || '') : 'No policy yet.'   // raw {tokens}: richText draws the icons
      {
        const hasPol = p && !p.none
        const faction = hasPol && R.PFAC[p.f] ? R.PFAC[p.f].bg : '#f1eee6'
        const chip = new Container(); chip.eventMode = 'static'
        chip.addChild(new Graphics().roundRect(px0, py0, pw0, ph0, 8 * s).fill(0x17110a).stroke({ color: polPick ? 0x3fe6d8 : 0x6b5230, width: polPick ? 2.5 : 1 }))
        if (hasPol) chip.addChild(new Graphics().roundRect(px0, py0, 8 * s, ph0, 4 * s).fill(hex(faction)))
        const inner = pw0 - (hasPol ? 22 : 12) * s
        let lt = null
        const po = { fill: 0xf0e6d2, weight: '500', wrapWidth: inner }
        if (hasPol) {
          for (let fs = 13; fs >= 10; fs--) {
            if (lt) lt.destroy({ children: true })
            lt = richText(full, { ...po, size: Math.round(fs * s) })
            if (lt.rtH <= ph0 - 4 * s) break
          }
          if (lt.rtH > ph0 - 3 * s) { lt.destroy({ children: true }); lt = richText(full, { ...po, size: Math.round(10 * s), maxHeight: ph0 - 3 * s }) }
          lt.position.set(px0 + 14 * s, py0 + (ph0 - lt.rtH) / 2)
        } else {
          lt = richText(full, { size: Math.round(12 * s), fill: 0x9a8d74, weight: '500' }); lt.position.set(px0 + (pw0 - lt.rtW) / 2, py0 + (ph0 - lt.rtH) / 2)
        }
        chip.addChild(lt)
        chip.on('pointerover', () => t.showTip(full, chip)); chip.on('pointerout', () => t.hideTip())
        if (polPick) { chip.cursor = 'pointer'; chip.on('pointertap', () => R.pickTarget(i)) }
        L.addChild(chip); so.policy = chip
        // A prompt asked by this District's policy: highlight the strip. A yes / no question also gets its hint and buttons on the policy bar;
        // picking a target needs neither (the enlarged policy and the arrow say what for, and a None button shows when that is a real choice).
        const T = ctx.tgt
        if (T && T.dist === i && !G.over && T.kind !== 'yesno') {
          const hl = new Graphics(); quad(hl, i, sy, sy1, 1).stroke({ color: 0xffd25a, width: 2.5, alpha: 0.95 }); hl.eventMode = 'none'; L.addChild(hl)
        }
        if (T && T.dist === i && !G.over && T.kind === 'yesno') {
          const hint = T.hint || 'Use this policy?'
          const bar = new Container(); bar.eventMode = 'static'
          bar.addChild(new Graphics().roundRect(px0, py0, pw0, ph0, 8 * s).fill(0x2a1d08).stroke({ color: 0xffd25a, width: 2.5 }))
          const bs = []
          bs.push(['Yes', true, 0xd9a93a, 'Yes (Y)'], ['Skip', false, 0x5a4a38, 'Skip: do nothing (N, Esc)'])
          const bw = 44 * s, bh = Math.min(24 * s, ph0 - 8 * s), gp = 5 * s, btnsW = bs.length ? bs.length * bw + (bs.length - 1) * gp + 8 * s : 0
          const hw = Math.max(40, pw0 - btnsW - 20 * s), hint2 = fs => richText(hint, { size: Math.round(fs * s), fill: 0xfff0c8, weight: '600', wrapWidth: hw })
          let ht = hint2(11.5)
          for (let fs = 11; fs >= 9.5 && ht.rtH > ph0 - 4 * s; fs -= 0.5) { ht.destroy({ children: true }); ht = hint2(fs) }
          ht.position.set(px0 + 9 * s, py0 + (ph0 - ht.rtH) / 2); bar.addChild(ht)
          bs.forEach(([lb, v, fill, tip], k) => {
            const b = this.btn(lb, bw, bh, { fill, text: v === false ? 0xf3e8cc : 0x1b1206, size: Math.round(13 * s), onTap: e => { e && e.stopPropagation && e.stopPropagation(); R.pickTarget(v) } })
            b.position.set(px0 + pw0 - btnsW + 4 * s + k * (bw + gp), py0 + (ph0 - bh) / 2)
            b.on('pointerover', () => t.showTip(tip, b)); b.on('pointerout', () => t.hideTip()); bar.addChild(b)
          })
          bar.on('pointerover', () => t.showTip(hint, bar)); bar.on('pointerout', () => t.hideTip())
          L.addChild(bar)
          const hl = new Graphics(); quad(hl, i, sy, sy1, 1).stroke({ color: 0xffd25a, width: 2.5, alpha: 0.95 }); hl.eventMode = 'none'; L.addChild(hl)
        }
      }
      {
        const y = p && R.polYield ? R.polYield(p) : null
        const yc = new Container(); yc.eventMode = 'static'
        const yW = (y && y.n > 1 ? 74 : 62) * s, yH = 20 * s, yCY = sy + 4 * s + yH / 2, yx = rightX + boxesW / 2 - yW / 2
        yc.addChild(new Graphics().roundRect(yx, yCY - yH / 2, yW, yH, yH / 2).fill({ color: 0x120c07, alpha: 0.9 }).stroke({ color: 0x8a6a32, width: 1 }))
        const ci = new Sprite(Texture.EMPTY); ci.position.set(yx + 6 * s, yCY - 7 * s); yc.addChild(ci)
        const ca = tx => { if (!ci.destroyed) { ci.texture = tx; ci.width = ci.height = 14 * s } }; const ct = tex('icons/corp.png', ca); if (ct) ca(ct)
        const ar = mkText('\u2192', Math.round(12 * s), 0xe6d7b0); ar.style.stroke = { color: 0, width: 0 }; ar.anchor.set(0, 0.5); ar.position.set(yx + 22 * s, yCY); yc.addChild(ar)
        if (y) {
          const icon = { money: 'icons/money.png', votes: 'icons/vote.png', vote: 'icons/vote.png', pop: 'icons/pop.png', atk: 'icons/atk.png' }[y.res]
          const ri = new Sprite(Texture.EMPTY); ri.position.set(yx + 35 * s, yCY - 7 * s); yc.addChild(ri)
          const ra = tx => { if (!ri.destroyed) { ri.texture = tx; ri.width = ri.height = 14 * s } }; const rt = icon && tex(icon, ra); if (rt) ra(rt)
          if (y.n > 1) { const nt = mkText('\u00D7' + y.n, Math.round(11 * s), 0xf3e8cc); nt.style.stroke = { color: 0, width: 0 }; nt.anchor.set(0, 0.5); nt.position.set(yx + 50 * s, yCY); yc.addChild(nt) }
        } else { const dd = mkText('\u2014', Math.round(12 * s), 0x9a8d74); dd.style.stroke = { color: 0, width: 0 }; dd.anchor.set(0, 0.5); dd.position.set(yx + 37 * s, yCY); yc.addChild(dd) }
        yc.on('pointerover', () => t.showTip(y ? `Corporation Activate here: gain ${y.n} ${y.res === 'votes' ? 'vote' : y.res}` : 'No corporation yield here', yc)); yc.on('pointerout', () => t.hideTip())
        L.addChild(yc); so.yield = yc
      }
      const cap = R.corpCap ? R.corpCap(i) : 3
      for (let k = 0; k < 3; k++) {
        const bx = rightX + k * (boxW + boxG), by = bCY - boxH / 2
        const corp = d.corps[k], locked = k >= cap
        const CT = corp && ctx.tgt && (ctx.tgt.kind === 'corp' || (ctx.tgt.kind === 'card' && ctx.tgt.corpVals)) && ctx.tgt.okC[i + ',' + k] != null, ready = corp && R.corpReady(i, k)
        const box = new Container(); box.eventMode = 'static'; box.cursor = corp ? 'pointer' : 'default'
        const g = new Graphics()
        g.roundRect(bx - 1.5, by - 1.5, boxW + 3, boxH + 3, 6 * s).fill(locked ? 0x2a2218 : 0xb98b3c)
        g.roundRect(bx, by, boxW, boxH, 5 * s).fill(corp ? hex(G.players[corp.owner].color) : 0x0e0a06)
        if (!corp) g.roundRect(bx, by, boxW, boxH * 0.4, 5 * s).fill({ color: 0x000000, alpha: 0.35 })
        else g.roundRect(bx + 1, by + 1, boxW - 2, boxH * 0.35, 4 * s).fill({ color: 0xffffff, alpha: 0.18 })
        g.roundRect(bx - 1.5, by - 1.5, boxW + 3, boxH + 3, 6 * s).stroke({ color: CT ? 0x3fe6d8 : ready ? 0xffe27a : 0x5a4222, width: CT || ready ? 3 : 1 })
        box.addChild(g)
        const ic = new Sprite(Texture.EMPTY); box.addChild(ic)
        const ia = tx => { if (ic.destroyed) return; ic.texture = tx; ic.width = ic.height = 17 * s; ic.position.set(bx + (boxW - 17 * s) / 2, by + (boxH - 17 * s) / 2); ic.alpha = corp ? (corp.used ? 0.5 : 1) : 0.16 }
        const it = tex('icons/corp.png', ia); if (it) ia(it)
        if (corp && corp.used) { const ck = mkText('\u2713', Math.round(14 * s), 0xffffff); ck.anchor.set(0.5); ck.position.set(bx + boxW / 2, by + boxH / 2); box.addChild(ck) }
        if (corp) {
          box.on('pointertap', e => { e.stopPropagation(); if (CT) R.tgtCorp(i, k); else R.corpClick(i, k) })
          box.on('pointerover', () => t.showTip(`${poss(G.players[corp.owner].name)} corporation${corp.used ? ' (used)' : ' - Activate it in the Activate phase for this District resource'}`, box)); box.on('pointerout', () => t.hideTip())
        }
        L.addChild(box); so.corps.push(box)
      }
    })
  }

  // Popularity drain bar (same data/meaning/colours as the original popBar): -10..10, gold fill right of zero, red fill left,
  // gold tick = start of turn, red "Atk" tag at start-3, blue "Vote" tag at start+3 (check once claimed), white marker = current popularity.
  setPreview(pv) { this.pv = pv }
  tickPreview(dt) {
    const b = this.bar; if (!b || b.gh.destroyed) return
    const target = this.pv ? this.pv.disp : b.pop
    let sh = b.shown + (target - b.shown) * (1 - Math.exp(-dt * 25)); if (Math.abs(target - sh) < 0.01) sh = target
    const key = sh + '|' + (this.pv ? this.pv.pred + (this.pv.vote ? 'v' : '') + (this.pv.atk ? 'a' : '') : '-')
    if (key === b.last) return
    b.last = key; b.shown = sh
    const g = b.gh, s = b.s, y = b.y, h = b.h; g.clear()
    b.gt.text = ''
    if (!this.pv && Math.abs(sh - b.pop) < 0.02) return
    const x1 = b.pos(b.pop), x2 = b.pos(sh)
    g.roundRect(Math.min(x1, x2), y - h / 2 + 1, Math.abs(x2 - x1), h - 2, 3).fill({ color: sh >= b.pop ? 0xffd34d : 0xff6b5e, alpha: 0.55 })
    const gc = sh <= b.dn ? 0xff4a4a : sh >= b.up ? 0x4aa8ff : 0
    if (gc) b.glow(g, x2, y, gc, 11 * s, 0.22)
    g.circle(x2, y, 11 * s).fill({ color: 0xffffff, alpha: 0.28 }).stroke({ color: gc || 0xffffff, width: 2, alpha: 0.9 })
    // The number you would land on: a small outlined pill just BELOW the bar (clear of the VP badge, the Atk/Vote labels and the current-value bubble). Hidden when it equals the current value.
    if (this.pv && this.pv.disp !== b.pop) {
      const col = this.pv.disp > b.pop ? 0xffd34d : 0xff8a7e, gt = b.gt
      gt.text = String(this.pv.disp); gt.style.fill = col; gt.style.fontSize = Math.max(9, Math.round(10.5 * s)); gt.anchor.set(0.5)
      const pw = Math.max(17 * s, gt.width + 9 * s), ph = 13 * s, top = y + 11.5 * s
      g.moveTo(x2, y + h / 2).lineTo(x2, top).stroke({ color: col, width: 1, alpha: 0.7 })
      g.roundRect(x2 - pw / 2, top, pw, ph, ph / 2).fill({ color: 0x100a05, alpha: 0.8 }).stroke({ color: col, width: 1.2 })
      gt.position.set(x2, top + ph / 2)
    }
  }
  popBar(parent, p, cx, y, w, s, isMe) {
    const t = this.t
    const h = 10 * s, x0 = cx - w / 2, pos = v => x0 + (Math.max(-10, Math.min(10, v)) + 10) / 20 * w
    const st = p.popStart ?? p.pop, up = st + 3, dn = st - 3, mid = pos(0)
    const c = new Container(); c.eventMode = 'static'
    const g = new Graphics().roundRect(x0, y - h / 2, w, h, h / 2).fill(0x14101c).stroke({ color: 0xffffff, width: 1, alpha: 0.2 })
    for (let i = 1; i < 10; i++) g.moveTo(x0 + w * i / 10, y - h / 2 + 1).lineTo(x0 + w * i / 10, y + h / 2 - 1).stroke({ color: 0xffffff, width: 1, alpha: 0.08 })
    if (p.pop > 0) g.roundRect(mid, y - h / 2 + 1.5, pos(p.pop) - mid, h - 3, 3).fill(0xf0a430)
    else if (p.pop < 0) g.roundRect(pos(p.pop), y - h / 2 + 1.5, mid - pos(p.pop), h - 3, 3).fill(0xd8483c)
    g.moveTo(mid, y - h / 2 - 2).lineTo(mid, y + h / 2 + 2).stroke({ color: 0xffffff, width: 2, alpha: 0.6 })
    g.roundRect(pos(st) - 1.5, y - h / 2 - 3, 3, h + 6, 1.5).fill(0xffd34d)
    c.addChild(g)
    // threshold points: static soft glow (red = Attack at start-3, blue = Vote at start+3) with "Atk"/"Vote" labels; check once claimed
    const glow = (gg, x, yy, col, r0, a0 = 0.16) => { for (let k = 4; k >= 1; k--) gg.circle(x, yy, r0 * (1 + k * 0.38)).fill({ color: col, alpha: a0 * (5 - k) / 4 }) }
    const pt = (v, label, col, fill, hit) => {
      const r = 7 * s, ix = pos(v), tc = new Container(), gg = new Graphics()
      glow(gg, ix, y, col, r)
      gg.circle(ix, y, r).fill(fill).stroke({ color: 0xffffff, width: 1.5 }); tc.addChild(gg)
      const lb = mkText(label, Math.round(12 * s), 0xffffff, '800'); lb.anchor.set(0.5, 1); lb.position.set(ix, y - 12 * s); lb.style.stroke = { color: col === 0xff4a4a ? 0x7a1c1c : 0x1c4d8a, width: 3 }; tc.addChild(lb)
      if (hit) { tc.alpha = 0.6; const ck = new Graphics().circle(ix + r * 0.9, y - r * 0.9, 5 * s).fill(0x2f9e55).stroke({ color: 0xffffff, width: 1 }); const ct = mkText('\u2713', Math.round(8 * s), 0xffffff, '800'); ct.style.stroke = { color: 0, width: 0 }; ct.anchor.set(0.5); ct.position.set(ix + r * 0.9, y - r * 0.9); tc.addChild(ck, ct) }
      c.addChild(tc)
    }
    pt(dn, 'Atk', 0xff4a4a, 0xd23a3a, p.downHit); pt(up, 'Vote', 0x4aa8ff, 0x2f7fd6, p.upHit)
    // live preview ghost (own bar only; eased in tickPreview)
    if (isMe) {
      const gh = new Graphics(), gt = mkText('', Math.round(12 * s), 0xffffff, '800'); gt.anchor.set(0.5); gt.style.stroke = { color: 0, width: 0 }
      c.addChild(gh, gt)
      this.bar = { gh, gt, glow, x0, w, y, h, s, pop: p.pop, pos, dn, up, shown: this.pv ? this.pv.disp : p.pop, last: null }
    }
    const mx = pos(p.pop)
    const mg = new Graphics(); const mcol = p.pop <= dn ? 0xff4a4a : p.pop >= up ? 0x4aa8ff : 0
    if (mcol) glow(mg, mx, y, mcol, 11 * s, 0.22)
    mg.circle(mx, y, 11 * s).fill(0xffffff).stroke({ color: mcol || 0x000000, width: mcol ? 3 : 2 }); c.addChild(mg)
    const mt = mkText(p.pop, Math.round(12 * s), 0x000000, '800'); mt.style.stroke = { color: 0, width: 0 }; mt.anchor.set(0.5); mt.position.set(mx, y); c.addChild(mt)
    c.hitArea = { contains: (px, py) => px >= x0 - 12 && px <= x0 + w + 12 && py >= y - 26 * s && py <= y + 14 * s }
    c.on('pointerover', () => t.showTip(`Popularity ${p.pop} (-10 to 10). Started this turn at ${st}. Net +3 or more (${up}+): +1 vote. Net -3 or less (${dn} or lower): +1 Attack. Each once per turn.`, c)); c.on('pointerout', () => t.hideTip())
    parent.addChild(c)
  }

  portrait(m, ctx, p, cx, cy, r, layer, votes) {
    const t = this.t, R = t.R, G = ctx.G, s = m.s
    const PT = ctx.tgt && ctx.tgt.kind === 'player' && ctx.tgt.okP.has(p.idx);(this.portPos = this.portPos || {})[p.idx] = { x: cx, y: cy, r }
    const turn = ctx.u.mode !== 'idle' && ctx.u.p === p.idx
    const c = new Container(); c.eventMode = 'static'; c.cursor = PT ? 'pointer' : 'default'
    if (turn) c.addChild(new Graphics().circle(cx, cy, r + 8 * s).fill({ color: 0xffc95a, alpha: 0.22 }))
    if (PT) c.addChild(new Graphics().circle(cx, cy, r + 8 * s).fill({ color: 0x3fe6d8, alpha: 0.2 }).stroke({ color: 0x3fe6d8, width: 3 }))
    c.addChild(new Graphics().circle(cx, cy, r + 3 * s).fill(0x1a1208).stroke({ color: hex(p.color), width: 3 * s }).circle(cx, cy, r + 5.5 * s).stroke({ color: 0xc9a04a, width: 1.5 }))
    c.addChild(new Graphics().circle(cx, cy, r).fill(0x2a2016))
    const sp = new Sprite(Texture.EMPTY); sp.anchor.set(0.5); sp.position.set(cx, cy); c.addChild(sp)
    const mk = new Graphics().circle(cx, cy, r).fill(0xffffff); c.addChild(mk); sp.mask = mk
    const apply = tx => { if (sp.destroyed) return; sp.texture = tx; sp.width = sp.height = r * 2 }
    const at = avatarTex(R, p, apply); if (at) apply(at)
    const br = 15 * s, by = cy + r * 0.82, bxx = cx + r * 0.82
    const vt = mkText(p.vp, Math.round(18 * s), 0xffe39a, '800'); vt.anchor.set(0.5); vt.position.set(bxx, by); vt.style.stroke = { color: 0, width: 2 }
    c.addChild(new Graphics().circle(bxx, by, br).fill(0x2a1c08).stroke({ color: 0xf0c25a, width: 2 }), vt)
    if (G.president === p.idx) { const st = mkText('\u2605', Math.round(20 * s), 0xffd25a); st.anchor.set(0.5); st.position.set(cx - r * 0.8, cy - r * 0.8); c.addChild(st) }
    c.on('pointertap', () => { if (PT) R.tgtPlayer(p.idx) })
    c.on('pointerover', () => t.showTip(`${p.name}: ${p.vp} VP${G.president === p.idx ? ' - President' : ''} (first to ${R.vpWin()} wins)`, c)); c.on('pointerout', () => t.hideTip())
    layer.addChild(c)
    return c
  }

  drawPlayers(m, ctx, votesOn) {
    const t = this.t, R = t.R, G = ctx.G, me = ctx.me, s = m.s, L = t.layers.hud
    const cx = m.W / 2, cy = m.portCY, r = m.portR
    this.portrait(m, ctx, me, cx, cy, r, L)
    this.bar = null; if (feat(G, 'popularity')) this.popBar(L, me, cx, cy + r + 34 * s, 240 * s, s, true)
    const nm = mkText(me.name, Math.round(16 * s), 0xf3e8cc, '700'); nm.anchor.set(0, 1); nm.position.set(cx + r + 16 * s, cy - 18 * s); L.addChild(nm)
    let x = cx + r + 16 * s
    if (feat(G, 'money')) x += this.chipIcon('icons/money.png', me.money, s, x, cy, L) + 6 * s
    this.chipIcon('icons/vote.png', votesOn(me), s, x, cy, L)
    const opps = G.players.filter(p => p.idx !== me.idx), n = opps.length
    const xs = n === 1 ? [0.5] : n === 2 ? [0.36, 0.64] : [0.24, 0.5, 0.76]
    opps.forEach((p, k) => {
      const ox = m.W * xs[k], orr = 32 * s, oy = 12 * s + orr + 4 * s
      this.portrait(m, ctx, p, ox, oy, orr, L)
      if (feat(G, 'popularity')) this.popBar(L, p, ox, oy + orr + 32 * s, 200 * s, s)
      const nt = mkText(p.name, Math.round(15 * s), 0xf3e8cc, '700'); nt.anchor.set(0, 1); nt.position.set(ox + orr + 14 * s, oy - 12 * s); L.addChild(nt)
      let cxp = ox + orr + 14 * s
      if (feat(G, 'money')) cxp += this.chipIcon('icons/money.png', p.money, s, cxp, oy + 4 * s, L, 0xf3e8cc, 14) + 4 * s
      this.chipIcon('icons/vote.png', votesOn(p), s, cxp, oy + 4 * s, L, 0xf3e8cc, 14)
      // pile group: deck / discard / purge, left of the portrait
      const pw = 44 * s, ph = 62 * s, pg = 20 * s
      const pileX0 = ox - orr - 18 * s - 4 * pw - 3 * pg
      const pileDefs = [['deck', 'Deck', p.deck], ['discard', 'Disc', p.discard], ['classified', 'Class', p.classified], ['purged', 'Purge', p.purged]].filter(d => d[0] !== 'classified' || feat(G, 'classified'))
      pileDefs.forEach(([z, lb, arr], j) => {
        const x0 = pileX0 + j * (pw + pg), y0 = oy - ph / 2 - 6 * s
        ;(this.pilePos = this.pilePos || {})['z' + p.idx + ',' + (z === 'purged' ? 'purge' : z)] = { x: x0 + pw / 2, y: y0 + ph / 2, r: pw / 2 + 8 * s }
        const c = new Container(); c.eventMode = 'static'; c.cursor = 'pointer'
        c.addChild(new Graphics().roundRect(x0, y0, pw, ph, 4).fill(z === 'deck' || z === 'classified' ? 0x2b3a5a : z === 'purged' ? 0x3a1e1e : 0x35291a).stroke({ color: hex(p.color), width: 1.2 }))
        if (arr.length) {
          const sp = new Sprite(Texture.EMPTY); sp.position.set(x0, y0); c.addChild(sp)
          const mk = new Graphics().roundRect(x0, y0, pw, ph, 4).fill(0xffffff); c.addChild(mk); sp.mask = mk
          const top = arr[arr.length - 1]
          const url = ((z === 'deck' || z === 'classified') && !R.canSee(top, G.viewer)) ? 'cards/card-back.webp' : R.def(top).img
          const a2 = tx => { if (!sp.destroyed) { sp.texture = tx; sp.width = pw; sp.height = ph } }; const tt = tex(url, a2); if (tt) a2(tt)
        }
        const lt = mkText(`${lb} ${arr.length}${z === 'classified' ? '/2' : ''}`, Math.round(13 * s), 0xf3e8cc, '700'); lt.anchor.set(0.5, 0); lt.position.set(x0 + pw / 2, y0 + ph + 2 * s); c.addChild(lt)
        c.on('pointertap', () => { if (ctx.tgt && R.tgtInPile(p, z).length) R.tgtPile(p.idx, z); else R.openPile(p.idx, z) })
        L.addChild(c)
      })
      // hand of card backs, further left
      const hc = p.hand.length, bw = 30 * s, bh = 42 * s, stp = Math.min(16 * s, 120 * s / Math.max(1, hc))
      const bx0 = pileX0 - 24 * s - bw - (hc - 1) * stp
      for (let i = 0; i < hc; i++) {
        const bx = bx0 + i * stp, by = oy - bh / 2
        const sp = new Sprite(Texture.EMPTY); sp.position.set(bx, by); L.addChild(sp)
        const mk = new Graphics().roundRect(bx, by, bw, bh, 3).fill(0xffffff); L.addChild(mk); sp.mask = mk
        const a = tx => { if (!sp.destroyed) { sp.texture = tx; sp.width = bw; sp.height = bh } }; const hc2 = p.hand[i], tt = tex(hc2 && R.canSee(hc2, G.viewer) ? R.def(hc2).img : 'cards/card-back.webp', a); if (tt) a(tt)
        L.addChild(new Graphics().roundRect(bx, by, bw, bh, 3).stroke({ color: hex(p.color), width: 1 }))
        // a target in an opponent's hand (still face down) is picked by clicking its back: a required target must always be clickable
        if (hc2 && ctx.tgt && R.tgtOkCard(hc2)) {
          const hit = new Graphics().roundRect(bx, by, bw, bh, 3).fill({ color: 0xffd25a, alpha: 0.12 }).stroke({ color: 0xffd25a, width: 2 })
          hit.eventMode = 'static'; hit.cursor = 'pointer'; hit.on('pointertap', () => R.tgtCard(hc2.uid)); L.addChild(hit)
        }
      }
      if (hc) { const ht = mkText(`Hand ${hc}`, Math.round(13 * s), 0xf3e8cc, '700'); ht.anchor.set(1, 0.5); ht.position.set(bx0 - 6 * s, oy); L.addChild(ht) }
    })
  }

  drawPiles(m, ctx, canClass) {
    const t = this.t, R = t.R, G = ctx.G, me = ctx.me, u = ctx.u, s = m.s, L = t.layers.hud, b = t.pilesBox
    L.addChild(new Graphics().roundRect(b.x, b.y, b.w, b.h, 10 * s).fill({ color: 0x0c0805, alpha: 0.75 }).stroke({ color: 0x8a6a32, width: 1.5 }))
    const slot = (key, label, x, count, onTap, glow) => {
      const c = new Container(); c.eventMode = 'static'; c.cursor = 'pointer'
      const w = 70 * s, h = 98 * s, y = b.y + 38 * s
      if (key !== 'deck') (this.pilePos = this.pilePos || {})['z' + me.idx + ',' + (key === 'purged' ? 'purge' : key)] = { x: x + w / 2, y: y + h / 2, r: w / 2 + 8 * s }
      c.addChild(new Graphics().roundRect(x + 3, y + 3, w, h, 5).fill(0x000000).roundRect(x, y, w, h, 5).fill(key === 'deck' ? 0x2b3a5a : key === 'purged' ? 0x3a1e1e : 0x3a2c1a).stroke({ color: glow ? 0x3fe6d8 : hex(me.color), width: glow ? 3 : 1.5 }))
      if (count) {
        const sp = new Sprite(Texture.EMPTY); sp.position.set(x, y); c.addChild(sp); const mk = new Graphics().roundRect(x, y, w, h, 5).fill(0xffffff); c.addChild(mk); sp.mask = mk
        const a = tx => { if (!sp.destroyed) { sp.texture = tx; sp.width = w; sp.height = h } }
        const top = key === 'purged' ? me.purged[me.purged.length - 1] : me.discard[me.discard.length - 1]
        const url = key === 'deck' ? 'cards/card-back.webp' : (top ? R.def(top).img : null)
        if (url) { const tt = tex(url, a); if (tt) a(tt) }
      }
      const lt = mkText(`${label} ${count}`, Math.round(14 * s), 0xe6d7b0, '700'); lt.style.stroke = { color: 0, width: 0 }; lt.anchor.set(0, 0); lt.position.set(x, b.y + 10 * s); c.addChild(lt)
      c.on('pointertap', onTap); L.addChild(c)
    }
    const pileTap = z => () => { if (ctx.tgt && R.tgtInPile(me, z).length) R.tgtPile(me.idx, z); else R.openPile(me.idx, z) }
    slot('deck', 'Deck', b.x + 14 * s, me.deck.length, pileTap('deck'), ctx.tgt && R.tgtInPile(me, 'deck').length > 0)
    slot('discard', 'Discard', b.x + 118 * s, me.discard.length, pileTap('discard'), ctx.tgt && R.tgtInPile(me, 'discard').length > 0)
    slot('purged', 'Purged', b.x + 220 * s, me.purged.length, pileTap('purged'), ctx.tgt && R.tgtInPile(me, 'purged').length > 0)
    // "Activate" pill over a pile (same look as the pills on cards in play) when one of its cards can use a zoneAct ability now
    for (const [z, x] of [['discard', b.x + 118 * s], ['purged', b.x + 220 * s]]) {
      if (!(ctx.zq && ctx.zq[z] && ctx.zq[z].length)) continue
      const pw = 84 * s, ph = Math.max(24 * s, 22), px = x + 35 * s - pw / 2, py = b.y + 38 * s + 98 * s - ph * 0.62
      const pc = new Container(); pc.eventMode = 'static'; pc.cursor = 'pointer'; pc.position.set(px, py); pc.label = 'pilepill-' + z
      const g = new Graphics().roundRect(0, 0, pw, ph, ph / 2).fill(0xd9a93a).stroke({ color: 0xfff0b8, width: 1.5 })
      g.roundRect(2, 2, pw - 4, ph / 2 - 1, ph / 4).fill({ color: 0xffffff, alpha: 0.14 })
      const tx = mkText('Activate', Math.max(11, Math.round(13 * s)), 0x1b1206, '800'); tx.style.stroke = { color: 0, width: 0 }; tx.anchor.set(0.5); tx.position.set(pw / 2, ph / 2)
      pc.addChild(g, tx); pc.hitArea = new Rectangle(-2, Math.min(0, (ph - 36) / 2), pw + 4, Math.max(ph, 36))
      pc.on('pointertap', e => { e.stopPropagation(); this.pileActivate(z) })
      pc.on('pointerover', () => { g.alpha = 0.88; t.showTip(`Activate from your ${z === 'purged' ? 'purge' : 'discard'} pile`, pc) }); pc.on('pointerout', () => { g.alpha = 1; t.hideTip() })
      L.addChild(pc)
    }
    if (R.clsAutoPass && !me.ai && G.puzzle == null && feat(G, 'classified')) {   // a puzzle never auto-passes
      const on = R.clsAutoPass(me), r0 = t.classRects[0]
      const ap = this.btn(`Auto-pass ${on ? 'ON' : 'OFF'} (P)`, r0.w, 26 * s, { fill: on ? 0x2f7d4a : 0x3a2c1a, text: 0xf3e8cc, size: Math.round(13 * s), onTap: () => { R.toggleAutoPass(me.idx); t.invalidate() } })
      ap.position.set(r0.x, r0.y - 34 * s); L.addChild(ap)
      ap.on('pointerover', () => t.showTip('Auto-pass Classified responses (P)', ap)); ap.on('pointerout', () => t.hideTip())
    }
    // Classified slots (end of the back row)
    const cg = canClass && u.sel
    const tg = ctx.tgt && R.tgtInPile(me, 'classified').length > 0
    if (feat(G, 'classified')) t.classRects.forEach((r, k) => {
      const glow = (cg || tg) && !me.classified[k]
      const c = new Container(); c.eventMode = me.classified[k] ? 'none' : 'static'; c.cursor = 'pointer'
      c.addChild(new Graphics().roundRect(r.x, r.y, r.w, r.h, 10 * s).fill({ color: 0x000000, alpha: me.classified[k] ? 0 : 0.28 }).stroke({ color: glow ? 0xffd25a : 0x7a5a28, width: glow ? 2.5 : 1.5, alpha: glow ? 1 : 0.8 }))
      if (!me.classified[k]) { const lt = mkText('Classified', Math.round(15 * s), 0xb8a888, '600'); lt.style.stroke = { color: 0, width: 0 }; lt.anchor.set(0.5); lt.position.set(r.x + r.w / 2, r.y + r.h / 2 - 8 * s); const ln = mkText(`${k + 1} / 2`, Math.round(12 * s), 0x8a7d66, '500'); ln.style.stroke = { color: 0, width: 0 }; ln.anchor.set(0.5); ln.position.set(r.x + r.w / 2, r.y + r.h / 2 + 12 * s); c.addChild(lt, ln) }
      if (u.mode === 'lay' && ctx.active) { const kt = mkText(k === 0 ? '4 / C' : '4 / C', Math.round(11 * s), 0xcdbb94, '700'); kt.style.stroke = { color: 0, width: 0 }; kt.anchor.set(1, 0); kt.position.set(r.x + r.w - 6 * s, r.y + 4 * s); c.addChild(kt) }
      c.hitArea = { contains: (x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h }
      c.on('pointertap', () => { if (cg) R.layTo('classified'); else if (tg) R.tgtPile(me.idx, 'classified'); else if (!me.classified[k]) R.openPile(me.idx, 'classified') })
      L.addChild(c)
    })
  }

  drawControls(m, ctx) {
    const t = this.t, R = t.R, G = ctx.G, u = ctx.u, s = m.s, L = t.layers.hud
    const camp = !!G.campaign, sb = this.btn(`Shop (${G.shop.length})`, 104 * s, 30 * s, { fill: 0x3a2c1a, text: 0xf3e8cc, size: Math.round(14 * s), onTap: () => R.toggleDrawer('shopDrawer') }); sb.position.set(12 * s, 10 * s)
    const lb = this.btn('Log', 60 * s, 30 * s, { fill: 0x3a2c1a, text: 0xf3e8cc, size: Math.round(14 * s), onTap: () => R.toggleDrawer('logDrawer') }); lb.position.set(124 * s, 10 * s)
    const online = !!(R.net && R.net.role)   // online game: nobody can start a new game over the others; "Leave" goes back to the start page
    const nb = this.btn(online ? 'Leave' : camp ? 'Leave campaign' : 'New game', (camp ? 128 : 90) * s, 30 * s, { fill: 0x2a1c14, text: 0xd8c8a8, size: Math.round(13 * s), onTap: () => (camp ? leaveCampaign() : leaveGame(online)) }); nb.position.set(192 * s, 10 * s)
    const gb = this.btn('Settings', 84 * s, 30 * s, { fill: 0x2a1c14, text: 0xd8c8a8, size: Math.round(13 * s), onTap: () => R.openSettings() }); gb.position.set((camp ? 328 : G.puzzle == null ? 290 : 192) * s, 10 * s)
    L.addChild(lb, gb)
    if (feat(G, 'shop')) L.addChild(sb); else sb.destroy({ children: true })
    if (G.puzzle == null) L.addChild(nb); else nb.destroy({ children: true })   // no New game during a Daily puzzle
    const bw = 270 * s, bh = 62 * s, bx = m.W - bw - 6 * s, by = m.H - bh - 6 * s
    let label, onTap, on = ctx.myTurn && !G.busy
    const mode = u.mode
    this.voteAt = ctx.myTurn && mode === 'vote' ? this.voteAt || performance.now() : 0
    if (ctx.myTurn) {
      if (mode === 'lay') { label = 'Done laying'; onTap = () => { if (R.G.ui.mode === 'lay') R.endStep() } }   // not on a button from an earlier step
      else if (mode === 'activate') { label = 'Done activating'; onTap = () => R.doneActivating() }
      else if (mode === 'vote') { label = 'Commit votes'; onTap = () => { if (!this.voteEarly()) commitVote() } }
      else if (mode === 'buy') { label = 'Done buying'; onTap = () => R.doneBuying() }
    }
    if (ctx.resp) { label = 'Pass (Space)'; onTap = () => R.respPass(); on = true }
    if (!label) { label = G.over ? 'Game over' : (R.net && R.net.role && waitLabel(R, G, u, ctx.me)) || (G.busy ? 'Resolving\u2026' : (G.phase || '') + '\u2026'); on = false }
    L.addChild(Object.assign(this.btn(label, bw, bh, { disabled: !on, onTap, size: Math.round(24 * s * Math.min(1, 19 / label.length)) }), { x: bx, y: by }))
    const pr = G.players[G.president]
    const info = mkText(ctx.resp ? `Respond to ${ctx.resp.src}? Click a Classified card, then a District` : `${G.campaign?.turns ? '' : `Turn ${G.round}  \u00B7  `}${G.phase || ''}  \u00B7  \u2605 ${pr ? pr.name : ''}`, Math.round(18 * s), 0xe9d7a6, '700')
    info.anchor.set(1, 1); info.position.set(m.W - 12 * s, by - 8 * s); L.addChild(info)
    turnChip(G, { ...(m.H > 480 ? { right: 12 * s, bottom: m.H - by + 36 * s } : { left: 12 * s, top: 48 * s }), size: Math.max(13, Math.round(18 * s)) })   // a campaign fight's turn limit (on a phone: under the top buttons, clear of the districts)
    // (not for a shop pick: the drawer covers this corner, so aim.js moves the prompt's own bar down here, on top of the drawer)
    if (ctx.tgt && ctx.tgt.cancel && !ctx.tgt.okShop) {
      // None and Cancel are separate answers: both get a button, side by side
      const bs = []
      if (ctx.tgt.optional) bs.push([ctx.tgt.noneLabel || 'Skip', null])
      if (ctx.tgt.back) bs.push(['Cancel', '__back'])
      bs.forEach(([lb, v], k) => { const sk = this.btn(lb, 130 * s, 40 * s, { fill: 0x5a3a2a, text: 0xfff0d8, size: Math.round(16 * s), onTap: () => R.pickTarget(v) }); sk.position.set(bx - (bs.length - k) * 140 * s, by + (bh - 40 * s) / 2); L.addChild(sk) })
    }
  }

  drawOver(m, G) {
    const L = this.t.layers.over, s = m.s
    L.addChild(new Graphics().rect(0, 0, m.W, m.H).fill({ color: 0x000000, alpha: 0.6 }))
    const w = typeof G.winner === 'number' ? G.players[G.winner] : G.winner
    const tx = mkText(G.campaign?.timeUp ? 'Out of turns' : w && w.name ? (w.name === 'You' ? 'You win!' : `${w.name} wins!`) : 'Game over', Math.round(44 * s), 0xffe39a); tx.anchor.set(0.5); tx.position.set(m.W / 2, m.H / 2 - 20 * s); L.addChild(tx)
    const online = !!(this.t.R.net && this.t.R.net.role)
    const b = this.btn(online ? 'Back to start' : 'New game', 180 * s, 46 * s, { onTap: () => leaveGame(online) }); b.position.set(m.W / 2 - 90 * s, m.H / 2 + 24 * s); L.addChild(b)
    // seen when no box lies on top (a game lost to a card's effect has none)
    if (G.winner === 0 && G.coinsWon) {
      const c = mkText(`+${G.coinsWon} coins  \u00B7  You have ${coins()}`, Math.round(24 * s), 0xffe39a); c.anchor.set(0.5); c.position.set(m.W / 2 + 14 * s, m.H / 2 + 100 * s); L.addChild(c)
      const x = c.x - c.width / 2 - 18 * s
      L.addChild(new Graphics().circle(x, c.y, 12 * s).fill(0xe8b830).stroke({ width: 2 * s, color: 0xffe9a8 }).star(x, c.y, 5, 8 * s).fill(0x7a5200))
    }
  }
}
