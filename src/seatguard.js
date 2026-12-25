// Actions only for a seat this screen owns. The engine's UI functions act for whoever's step it is (curP), so a click during a bot's or another
// player's step used to act for them: buy, activate corporations, open their menus, pass their response window. "Owned" is the engine's own
// viewerMayAct: a human; online, the guest's own seat / not a remote seat on the host; in a hot-seat game every human.
// Only functions that bots do not use are replaced globally (bots call layTo / applyTool / endStep, so those are guarded on window.RACE only).
const W = window
let tester = 0
// Debug panel / testing mode may act for any player on purpose.
export function asTester(fn) { tester++; try { return fn() } finally { tester-- } }

export function installSeatGuard(R) {
  const G = () => R.G
  const off = () => { const g = G(); return !g || g.sim || tester > 0 || !!W.__fromGuest }     // __fromGuest: the host running a guest's checked action
  const own = seat => { const g = G(); return !!(g && g.players && g.players[seat] && W.viewerMayAct(g.players[seat])) }
  const myStep = () => { const u = G().ui; return !!(u && u.mode !== 'idle' && own(u.p)) }
  const respOwn = () => !!(G().resp && own(G().resp.seat))
  const card = uid => W.findCard(uid)
  const visible = c => c.faceUp || W.canSee(c, G().viewer)
  const set = (name, fn) => { W[name] = fn; if (name in R) R[name] = fn }
  // wrap(name, allowed, otherwise): run the original only when allowed
  const wrap = (name, ok, else_) => {
    const orig = W[name]; if (typeof orig !== 'function') return
    set(name, function (...a) { if (off() || ok(...a)) return orig.apply(this, a); return else_ ? else_(...a) : undefined })
  }
  // only the table's own reference (window.RACE): the bots keep the engine function
  const wrapR = (name, ok) => { const orig = R[name]; if (typeof orig === 'function') R[name] = (...a) => (off() || ok(...a)) ? orig(...a) : undefined }

  // read-only card sheet (the viewer sits above any prompt and does not replace it)
  const view = c => {
    if (!c || !visible(c)) return
    W.openPview(W.esc(R.def(c).name), `<div class="insp"><div class="big" style="background-image:url('${R.def(c).img}')"></div><div class="tools">${W.cardSheet(c)}</div></div>`)
  }

  // shop
  wrap('buyClick', myStep, i => { const id = G().shop[i]; if (id) W.showCard(id) })
  wrap('slotClick', myStep, (d, i) => { const id = (G().districts[d].slot || [])[i]; if (id) W.showCard(id) })
  for (const n of ['shopRefreshStart', 'shopRefreshGo', 'shopRefreshCancel', 'sandboxHand', 'doneBuying', 'doneActivating', 'commitVotes', 'corpClick', 'quickAct', 'laySelect', 'layUndo']) wrap(n, myStep)
  const shop = W.renderShop
  set('renderShop', function (...a) {
    shop.apply(this, a)
    const bar = document.getElementById('shopRefreshBar'); if (bar && G().ui.mode === 'buy' && !myStep()) bar.innerHTML = ''
  })
  // cards, menus, piles
  wrap('cardClick', myStep, uid => view(card(uid)))
  wrap('inspect', myStep, view)
  wrap('pileCardClick', myStep, uid => view(card(uid)))
  const menu = W.openCardMenu      // it closes any open prompt before showing the menu, so it must not run outside my step
  set('openCardMenu', uid => { if (off() || myStep()) return menu(uid); const c = card(uid); if (!c) return false; W.hideZoom(); view(c); return true })
  const pile = W.openPile
  set('openPile', (pi, z) => {
    const g = G()
    // the "click a card to move it" pile menu only on my own step (someone else's pile: only in games with by-hand cards)
    if (off() || (myStep() && (own(pi) || g.pool !== 'auto'))) return pile(pi, z)
    const busy = g.busy; g.busy = true
    try { return pile(pi, z) } finally { g.busy = busy }
  })
  // Classified response window: only its owner
  const mine = W.respMine
  set('respMine', () => mine() && (off() || respOwn()))
  for (const n of ['respArm', 'respPlay', 'respPass']) wrap(n, respOwn)
  for (const n of ['layTo', 'endStep']) wrapR(n, myStep)

  // the vote / Attack icon on the mouse belongs to whoever places it. For anyone else keep only the "+1" tag on their popularity bar.
  const toast = W.popBonusToast
  W.popBonusToast = (p, kind, o) => toast(W.viewerMayAct(p) ? p : { idx: p.idx, ai: true }, kind, o)
}
