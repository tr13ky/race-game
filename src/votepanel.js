// Vote panel: the legacy hidden inputs stay the single source of truth, so commitVotes()/endStep({cand,amt,locs,store}) behave exactly as before.
// Layout: combined counter top-left, President stepper box, and a "Local votes" box with A/B/C squares.
for (const k of ['raceCardStyle', 'raceCardStyle2', 'raceLayout']) { try { localStorage.removeItem(k) } catch (e) { /* ignore */ } }

let R = null, el = null
// The price of a local election comes from the rules (core.js), so the panel cannot disagree with them.
const cost = n => (0, eval)('localCost')(n)          // n = local elections already won or planned before this one
const total = k => (0, eval)('localTotal')(k)
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const LET = 'ABC'

// ---- state of the panel, read from the engine ----
function state() {
  const G = R && R.G; if (!G || G.sim || !G.players) return null
  const me = G.players[G.seat], u = G.ui
  if (u && u.mode === 'vote' && u.p === me.idx && !G.busy && R.viewerMayAct(me)) {
    if (!u._fresh) {                                         // nothing pre-selected: President bid 0, all local elections off
      u._fresh = true; u.amt = 0; u.plan = []
      const a = document.getElementById('amt'); if (a) a.value = 0
      document.querySelectorAll('.vloc').forEach(x => { x.checked = false }); try { R.voteUpd() } catch (e) { /* ignore */ }
    }
    const plan = u.plan || [], rem = u.fist - u.amt - total(plan.length)
    return { kind: 'vote', total: u.fist, amt: u.amt, cand: u.cand, two: G.players.length === 2, locs: u.locs || [], plan, rem, canStore: !!u.canStore }
  }
  // Overthrown election: the original has no commit step; the held votes are spent through prompts (local elections first). Mirror those prompts.
  const m = document.getElementById('modal')
  if (G.overthrew && G.overthrew.round === G.round && m && !m.hidden && G.actor === G.seat && G.fist) {
    const locs = [...m.querySelectorAll('.opts button[data-loc]')].map(b => ({ i: +b.dataset.loc, btn: b }))   // choose() marks them
    if (locs.length) {
      const votes = G.fist[G.seat]
      // the price of the next one depends on how many this player already won: the prompt button says it
      const m1 = /\((\d+) votes?:/.exec(locs[0].btn.textContent), price = m1 ? +m1[1] : cost(0)
      return { kind: 'over', total: votes, price, locs: locs.map(x => x.i), btnFor: Object.fromEntries(locs.map(x => [x.i, x.btn])), plan: [], rem: votes, canStore: true, overBy: G.players[G.overthrew.p].name }
    }
  }
  return null
}

function html(s) {
  const G = R.G
  const tile = i => {
    const elig = s.locs.includes(i), on = s.plan.includes(i), cb = s.kind === 'vote' ? document.querySelector(`.vloc[value="${i}"]`) : null
    // the engine spends in District order, so a chosen tile's price goes by its place in the sorted plan; an open one shows the next price
    const price = s.kind === 'over' ? s.price : cost(on ? [...s.plan].sort((a, b) => a - b).indexOf(i) : s.plan.length)
    const dis = s.kind === 'vote' ? (!elig || (!on && (!cb || cb.disabled))) : !elig || s.total < price
    const nm = esc(G.districts[i].name)
    return `<button class="vp-tile${on ? ' on' : ''}${dis ? ' dis' : ''}" data-loc="${i}" ${dis ? 'disabled' : ''} title="Local election in ${nm}: ${price} vote${price === 1 ? '' : 's'}, +1 VP and a policy"><b>${LET[i] || i + 1}</b><small class="nm">${nm}</small><small class="cost">${price}</small></button>`
  }
  const tiles = G.districts.map((_, i) => tile(i)).join('')
  let pres
  if (s.kind === 'over') pres = `<div class="vp-pres over"><span class="vp-lab">President</span><b class="vp-ovt">OVERTHROWN</b></div>`
  else {
    const cands = s.two ? '' : `<span class="vp-cands">${G.players.map(p => `<button class="vp-cand${s.cand === p.idx ? ' on' : ''}" data-cand="${p.idx}" style="--c:${p.color}">${esc(p.idx === G.seat ? 'Me' : p.name)}</button>`).join('')}</span>`
    pres = `<div class="vp-pres"><span class="vp-lab">President</span>${cands}<span class="vp-step"><button data-adj="-1" aria-label="Fewer votes">&minus;</button><b>${s.amt}</b><button data-adj="1" aria-label="More votes">+</button></span></div>`
  }
  const suffix = s.canStore ? '(leftover stays on Entrenched card)' : '(leftover is lost)'
  const count = `<div class="vp-count"><b>${s.rem}</b> vote${s.rem === 1 ? '' : 's'} <span>${suffix}</span></div>`
  const box = `<div class="vp-locbox"><span class="vp-lab">Local votes</span><div class="vp-sqs">${tiles}</div></div>`
  return `${count}<div class="vp-row">${pres}${box}</div>`
}

export function syncVotePanel() {
  if (!el || !R) return
  const s = state()
  if (!s) { el.style.display = 'none'; document.body.classList.remove('vp-on', 'vp-over'); el.innerHTML = ''; return }
  document.body.classList.add('vp-on'); document.body.classList.toggle('vp-over', s.kind === 'over')
  el.style.display = 'block'; el.className = 'vp' + (s.kind === 'over' ? ' over' : '')
  el.innerHTML = html(s); el._s = s
}
// Commit: same engine call as the legacy panel (the Pixi phase button calls this).
export function commitVote() {
  const s = state()
  if (s && s.kind === 'vote') { const st = document.getElementById('vstore'); if (st && s.canStore) st.value = Math.max(0, s.rem); try { R.voteUpd() } catch (e) { /* ignore */ } }
  R.commitVotes()
}
export function installVotePanel(RACE) {
  R = RACE; window.__commit = commitVote
  el = document.createElement('div'); el.id = 'vote-panel'; el.style.display = 'none'; document.body.appendChild(el)
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !el._s) return
    const s = el._s
    if (s.kind === 'vote') {
      if (b.dataset.adj) R.voteAdj('amt', +b.dataset.adj)
      else if (b.dataset.cand) R.G.ui.cand = +b.dataset.cand
      else if (b.dataset.loc != null) { const cb = document.querySelector(`.vloc[value="${b.dataset.loc}"]`); if (cb && !cb.disabled) cb.click() }
    } else if (b.dataset.loc != null && s.btnFor[b.dataset.loc]) s.btnFor[b.dataset.loc].click()
    setTimeout(syncVotePanel, 0)
  })
  const m = document.getElementById('modal'); if (m) new MutationObserver(() => syncVotePanel()).observe(m, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  syncVotePanel()
}
