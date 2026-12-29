// The box at the end of an election (made by campaign.js) as a window of the desk: your lives as chips, one dropping
// when a life was lost, and the pick of the next fight, so it can be made right there.
import './desk.css'
import { load, setPick, cardTable } from '../campaign.js'
import { artFor } from '../art.js'
import { h, button } from './dom.js'
import { textures } from './art/desktop.js'
import { Art } from './art/room.js'
import { ink } from './index.js'

function decorate(end) {
  if (end.classList.contains('cgd-end') || end.classList.contains('cg-puzzle') || !end.querySelector('.cg-score')) return
  end.classList.add('cgd-end')
  textures(end)
  const slot = document.getElementById('cg-strip') ? 'test' : 'real', save = load(slot)
  if (!save) return
  const box = end.querySelector('.cg-endbox'), state = save.state, btns = box.querySelector('.cg-endbtns')
  const head = h('div', 'cgd-head'), score = box.querySelector('.cg-score'), title = box.querySelector('h2'), face = box.querySelector('.cg-endface')
  title.before(head); head.append(title, score)
  if (face) { const photo = h('div', 'cgd-loser'); head.before(photo); photo.append(face); ink(photo) }
  // Jim, only when there is something to be glad about
  if (end.classList.contains('won')) {
    box.insertAdjacentHTML('afterbegin', `<div class="cgd-jim" aria-hidden="true">${Art.DEFS}<svg class="bust"><g>${Art.bust(false)}</g></svg></div>`)
    const jim = box.querySelector('.cgd-jim .bust'), b = jim.firstElementChild.getBBox()
    if (b.width) jim.setAttribute('viewBox', `${b.x - 8} ${b.y - 8} ${b.width + 16} ${b.height + 8}`)
  }
  const before = box.querySelector('.cg-quote') || head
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
