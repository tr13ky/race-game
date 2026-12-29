// The box at the end of an election (made by campaign.js) as a window of the desk: your lives as chips, one dropping
// when a life was lost, and the pick of the next fight, so it can be made right there.
import './desk.css'
import { load, setPick, cardTable } from '../campaign.js'
import { artFor } from '../art.js'
import { h, button } from './dom.js'

function decorate(end) {
  if (end.classList.contains('cgd-end') || end.classList.contains('cg-puzzle') || !end.querySelector('.cg-score')) return
  end.classList.add('cgd-end')
  const slot = document.getElementById('cg-strip') ? 'test' : 'real', save = load(slot)
  if (!save) return
  const box = end.querySelector('.cg-endbox'), state = save.state, btns = box.querySelector('.cg-endbtns')
  const before = box.querySelector('.cg-quote') || box.querySelector('.cg-score')
  if (save.data.lives) {
    const row = h('div', 'cgd-chips'), lost = end.classList.contains('lost') && state.notice?.type === 'life'
    row.setAttribute('aria-hidden', 'true')
    for (let i = 0; i < state.lives; i++) h('i', '', row)
    if (lost) h('i', 'drop', row)
    before.after(row)
  }
  const round = state.round
  if (!end.classList.contains('won') || !round?.pick?.length || state.history.at(-1)?.node === state.node) return
  const picks = h('div', 'cgd-winpicks')
  for (const id of round.pick) {
    const b = button('cgd-winpick', picks, null, () => {
      setPick(slot, id)
      for (const c of picks.children) c.setAttribute('aria-pressed', String(c === b))
    })
    b.setAttribute('aria-pressed', String(state.pick === id))
    const i = h('img', '', b); i.src = artFor(cardTable(), id, round.features); i.alt = cardTable()[id].name
  }
  btns.before(picks)
}
let watching = null
export function watchEnd() {
  watching ||= new MutationObserver(() => {
    const end = document.getElementById('cg-end')
    if (end?.querySelector('.cg-endbtns button')) decorate(end)
  })
  watching.observe(document.body, { childList: true })
}
