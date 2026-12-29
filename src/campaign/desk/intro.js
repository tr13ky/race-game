// Between "Start election" and the table: two inked fields cut by a jagged line with speed lines, you on one side and
// the opponent on the other, then a ballot. About a second; a click skips it; none with reduced motion.
import { h, still } from './dom.js'
import { inkedURL } from './index.js'

// a second, hard shadow behind a portrait already drawn in ink
const bust = u => u.startsWith('data:image/svg+xml,') ? 'data:image/svg+xml,' + encodeURIComponent(decodeURIComponent(u.slice(19))
  .replace('<g opacity=".85">', '<g transform="translate(9 6)" filter="url(#ink)" opacity=".82"><use href="#f"/></g><g opacity=".85">')) : u

function field(W, H) {
  let q = 7
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647
  const cut = []
  for (let i = 0; i <= 7; i++) cut.push([W / 2 + (i % 2 ? -1 : 1) * Math.min(W, H) * .05 + (.5 - i / 7) * W * .06, -20 + (H + 40) * i / 7])
  const pts = cut.map(p => p.join(' ')).join('L')
  const lines = (cx, cy, col, n, wid, from) => {
    let d = ''
    const R = Math.hypot(W, H)
    for (let i = 0; i < n; i++) {
      const a = (i + r() * .8) / n * 6.2832, r0 = Math.min(W, H) * (from + r() * .22), da = wid * (.3 + r()) / R * 6
      d += `M${cx + Math.cos(a) * r0} ${cy + Math.sin(a) * r0}L${cx + Math.cos(a - da) * R} ${cy + Math.sin(a - da) * R}L${cx + Math.cos(a + da) * R} ${cy + Math.sin(a + da) * R}Z`
    }
    return `<path d="${d}" fill="${col}"/>`
  }
  const side = (id, clip, fill, light, cx) => `<clipPath id="${id}"><path d="${clip}"/></clipPath><g clip-path="url(#${id})"><path d="${clip}" fill="${fill}"/>${lines(cx, H * .4, light, 38, 9, .34)}${lines(cx, H * .4, '#0b0714', 54, 7, .42)}</g>`
  const tall = W < H, edge = (col, w, dx = 0) => `<path d="M${pts}" fill="none" stroke="${col}" stroke-width="${w}" transform="translate(${dx} 0)"/>`
  return `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    ${side('cgd-fl', `M-20-20L${pts}L-20 ${H + 20}Z`, '#2f1d5e', '#5a3f9e', W * (tall ? .3 : .29))}
    ${side('cgd-fr', `M${W + 20}-20L${pts}L${W + 20} ${H + 20}Z`, '#5e1738', '#a32f5c', W * (tall ? .7 : .71))}
    ${edge('#2dd7ff', 30, -8)}${edge('#ff2d73', 30, 8)}${edge('#0b0714', 30)}${edge('#f4ecd8', 7)}</svg>`
}
const BALLOT = `<svg class="ballot" viewBox="0 0 150 180" aria-hidden="true"><path d="M8 12L140 6L144 170L12 176Z" fill="#efe4c6" stroke="#0b0714" stroke-width="7" stroke-linejoin="round"/>${[36, 82, 128].map(y => `<rect x="26" y="${y}" width="28" height="28" fill="none" stroke="#0b0714" stroke-width="5"/><path d="M68 ${y + 10}h58M68 ${y + 22}h38" stroke="#0b0714" stroke-width="5" stroke-linecap="round"/>`).join('')}<path class="ink" d="M20 76L60 118M64 72L18 120" stroke="#d3262a" stroke-width="12" stroke-linecap="round" fill="none"/></svg>`

export function fightIntro(root, { you, them, goal }, then) {
  if (still()) return then()
  const el = h('div', 'cgd-fight', root)
  el.style.setProperty('--k', Math.min(root.clientWidth / 760, root.clientHeight / 640, 1.6))
  el.insertAdjacentHTML('beforeend', field(root.clientWidth, root.clientHeight))
  const arena = h('div', 'arena', el)
  for (const [cls, src] of [['you', you], ['them', them]]) {
    const who = h('div', 'who ' + cls, arena)
    if (!src) continue
    const i = h('img', '', who); i.alt = ''; i.src = src
    inkedURL(src).then(u => { if (u) i.src = bust(u) })
  }
  h('div', 'rule', arena, goal)
  arena.insertAdjacentHTML('beforeend', BALLOT)
  let done = false
  const go = () => { if (done || !el.isConnected) return; done = true; then() }
  el.addEventListener('click', go)
  setTimeout(go, 1300)
}
