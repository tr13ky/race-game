// The box at the end of an election (made by campaign.js) as a window of the desk, on a win and on a loss: the result on
// torn paper, the opponent's photo (crossed out when beaten), Jim behind the desk, your lives as chips, coins and deck.
// After a win the next fight's pick is made right here: the chosen card flies into the deck as you go on.
import './desk.css'
import { load, setPick, cardTable } from '../campaign.js'
import { artFor } from '../art.js'
import { h, button, still } from './dom.js'
import { textures } from './art/desktop.js'
import { Art } from './art/room.js'
import { ink } from './index.js'

const LOUPE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg>'

function decorate(end) {
  if (end.classList.contains('cgd-end') || end.classList.contains('cg-puzzle') || !end.querySelector('.cg-score')) return
  const slot = document.getElementById('cg-strip') ? 'test' : 'real', save = load(slot)
  if (!save) return
  end.classList.add('cgd-end')
  textures(end)
  const box = end.querySelector('.cg-endbox'), state = save.state, btns = box.querySelector('.cg-endbtns')
  const won = end.classList.contains('won')
  const score = box.querySelector('.cg-score'), title = box.querySelector('h2'), face = box.querySelector('.cg-endface')
  const told = [...box.children].filter(c => c !== title && c !== score && c !== face && c !== btns)

  const left = h('div', 'cgd-l', box), right = h('div', 'cgd-r', box)
  const top = h('div', 'cgd-top', left), head = h('div', 'cgd-head', top)
  head.append(title, score)
  if (face) { const photo = h('div', 'cgd-loser', top); photo.append(face); ink(photo) }

  // Jim at his desk: his part of the room's picture, as a print pinned up
  const scene = h('div', 'cgd-scene', left)
  const [bx, by, bw, bh] = Art.BUST, [W, H] = Art.size
  const jim = h('div', 'cgd-jim', scene)
  jim.setAttribute('aria-hidden', 'true'); jim.style.aspectRatio = `${bw} / ${bh}`
  const crop = h('img', '', jim); crop.alt = ''; crop.src = Art.picture
  Object.assign(crop.style, { width: W / bw * 100 + '%', left: -bx / bw * 100 + '%', top: -by / bh * 100 + '%' })
  const deskTop = h('div', 'cgd-desk', left)

  // lives, money and the deck, on the desk
  const before = state.history.at(-1)?.snap?.money
  if (save.data.lives) {
    const row = h('div', 'cgd-chips', deskTop), lost = !won && state.notice?.type === 'life'
    row.setAttribute('role', 'img'); row.setAttribute('aria-label', `Lives ${state.lives}`)
    for (let i = 0; i < state.lives; i++) h('i', '', row)
    if (lost) h('i', 'drop', row)
    h('b', '', row, String(state.lives))
  }
  if (state.money > 0 || before > 0 || state.round?.features?.money !== false) {
    const coins = h('div', 'cgd-coins', deskTop)
    coins.setAttribute('role', 'img'); coins.setAttribute('aria-label', `Money ${state.money}`)
    for (let i = 0; i < 2; i++) { const c = h('img', '', coins); c.src = 'icons/money.png'; c.alt = '' }
    const n = h('b', '', coins, String(state.money))
    // what the fight earned ticks up
    if (won && before != null && state.money > before && !still()) {
      let at = before
      n.textContent = String(at)
      const t = setInterval(() => {
        n.textContent = String(++at); n.classList.remove('tick'); void n.offsetWidth; n.classList.add('tick')
        if (at >= state.money || !n.isConnected) clearInterval(t)
      }, Math.max(90, 900 / (state.money - before)))
    }
  }
  const stack = h('div', 'cgd-deck', deskTop)
  stack.setAttribute('role', 'img'); stack.setAttribute('aria-label', `Your deck, ${state.deck.length} cards`)
  for (const e of state.deck.slice(0, 3)) { const i = h('img', '', stack); i.src = artFor(cardTable(), e.id, state.round?.features); i.alt = '' }
  const count = h('b', '', stack, String(state.deck.length))

  right.append(...told, btns)
  const round = state.round
  if (!won || !round?.pick?.length || state.history.at(-1)?.node === state.node) return
  end.classList.add('picking')
  const picks = h('div', 'cgd-winpicks'), cards = cardTable()
  const enlarge = id => {
    const big = button('cgd-bigcard', end, null, () => { big.remove(); find(id)?.focus() })
    big.setAttribute('aria-label', 'Close')
    const i = h('img', '', big); i.src = artFor(cards, id, round.features); i.alt = cards[id].name
    big.focus()
  }
  const find = id => picks.querySelector(`[data-id="${id}"]`)
  const choose = chosen => { for (const c of picks.querySelectorAll('.cgd-winpick')) c.setAttribute('aria-pressed', String(c === chosen)) }
  for (const id of round.pick) {
    const slotEl = h('div', 'cgd-pickslot', picks)
    // a tap chooses; a second tap, or the glass, enlarges
    const card = button('cgd-winpick', slotEl, null, () => {
      if (card.getAttribute('aria-pressed') === 'true') return enlarge(id)
      setPick(slot, id)
      choose(card)
    })
    card.dataset.id = id
    card.setAttribute('aria-pressed', String(state.pick === id))
    const i = h('img', '', card); i.src = artFor(cards, id, round.features); i.alt = cards[id].name
    const loupe = button('cgd-loupe', slotEl, null, () => enlarge(id))
    loupe.setAttribute('aria-label', `Enlarge ${cards[id].name}`); loupe.innerHTML = LOUPE
  }
  if (round.pick.length > 1) right.prepend(h('p', 'cgd-pickhead', null, 'Choose one card for your deck'), picks)
  else right.prepend(h('p', 'cgd-pickhead', null, 'A card for your deck'), picks)
  // going on: the card flies to the deck, the others drop, then the button does what it does
  const main = btns.querySelector('.cg-go')
  let flown = false
  main.addEventListener('click', e => {
    const card = picks.querySelector('.cgd-winpick[aria-pressed=true]')
    if (flown || !card || still()) return
    e.stopImmediatePropagation()
    if (main.dataset.flying) return
    main.dataset.flying = '1'
    const from = card.getBoundingClientRect(), to = stack.getBoundingClientRect()
    const fly = h('img', 'cgd-fly', end); fly.alt = ''; fly.src = card.querySelector('img').src
    Object.assign(fly.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' })
    for (const s of picks.children) s.classList.add(s.contains(card) ? 'gone' : 'drop')
    fly.animate([{ transform: 'none' }, { transform: `translate(${to.left + 20 - from.left - from.width / 2}px,${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${40 / from.width}) rotate(-9deg)` }],
      { duration: 560, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' }).onfinish = () => {
      fly.remove(); count.textContent = String(state.deck.length + 1)
      flown = true
      setTimeout(() => main.click(), 180)
    }
  }, true)
}
let watching = null
export function watchEnd() {
  watching ||= new MutationObserver(() => {
    const end = document.getElementById('cg-end')
    if (end?.querySelector('.cg-endbtns button')) decorate(end)
  })
  watching.observe(document.body, { childList: true })
}
