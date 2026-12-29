// Between "Start election" and the table: two fields cut by a jagged line, you on one side and the opponent on the
// other. About a second; a click skips it; none with reduced motion.
import { h, still } from './dom.js'

export function fightIntro(root, { you, them, goal }, then) {
  if (still()) return then()
  const el = h('div', 'cgd-fight', root)
  for (const [cls, src] of [['you', you], ['them', them]]) {
    const who = h('div', 'who ' + cls, el)
    if (src) { const i = h('img', '', who); i.alt = ''; i.src = src }
  }
  h('div', 'rule', el, goal)
  let done = false
  const go = () => { if (done || !el.isConnected) return; done = true; then() }
  el.addEventListener('click', go)
  setTimeout(go, 1100)
}
