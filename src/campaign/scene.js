// What the story says, inside a window of the desk: a scene with its choices, an ending, and picking cards to purge.
// Same look as the opening. Each returns { key(event) -> handled, stop() }.
import { coach } from './coach.js'
import { ROBOT } from './campaign.js'
import { pageText, pageImage, pageSpeaker, hasPage } from './data.js'

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
const button = (parent, cls, label, run) => { const b = h('button', cls, parent, label); b.type = 'button'; if (run) b.onclick = run; return b }

function frame(parent, cls, title, { onClose, note } = {}) {
  const root = h('div', 'cg-story ' + cls, parent)
  const chat = h('div', 'cg-chat', root)
  const head = h('div', 'cg-chathead', chat)
  h('b', '', head, title)
  const count = h('div', 'cg-kicker', head)
  if (onClose) button(head, 'cg-x', '\u00d7', onClose).setAttribute('aria-label', 'Close the campaign (your place is kept)')
  if (note) h('div', 'cg-changed', chat, note)
  const talk = h('div', 'cg-talk', chat)
  const read = h('p', 'cg-sr', chat); read.setAttribute('aria-live', 'polite')
  const row = h('div', 'cg-storyrow', chat)
  return { root, chat, talk, row, count, read }
}
function picture(parent, src) {
  if (!src) return null
  const box = h('div', 'cg-pic', parent), i = h('img', '', box)
  i.alt = ''; i.onerror = () => box.remove(); i.src = src
  return box
}

// Pages typed and read out one at a time; after the last one `last(row)` fills the bottom row (choices or buttons).
// A page with a picture of its own shows it; the others show the box's (image).
function pages(f, list, last, image, chat) {
  const said = h('div', 'cg-said', f.talk)
  let at = 0, finish = null, shown = false, pic = null, src = null
  const texts = list.filter(hasPage)
  function show(next) {
    if (next === src) return
    src = next; pic?.remove()
    pic = picture(f.talk, src)
    if (pic) f.talk.insertBefore(pic, said)
  }
  if (!texts.length) show(image)
  // a page may be said by someone else than the box's speaker
  const who = f.root.querySelector('.cg-chathead b'), usual = who.textContent
  function page() {
    finish?.(true)
    // a chat keeps what was said before, each with who said it
    const was = said.querySelector('p')?.textContent
    if (chat && was) { const m = h('div', 'cgd-msg'); h('b', '', m, who.textContent); h('p', '', m, was); f.talk.insertBefore(m, said) }
    said.replaceChildren(); f.row.replaceChildren()
    f.count.textContent = texts.length > 1 ? `${at + 1} of ${texts.length}` : ''
    const words = texts.length ? pageText(texts[at]) : ''
    if (texts.length) show(pageImage(texts[at]) || image)
    who.textContent = pageSpeaker(texts[at]) || usual
    said.hidden = !words.trim()
    finish = null
    if (words.trim()) {
      finish = coach.quote(said, words, { type: true })
      const p = said.querySelector('p')
      f.read.textContent = p.textContent; p.setAttribute('aria-hidden', 'true'); p.onclick = () => p.finish?.()
    }
    shown = at >= texts.length - 1
    if (shown) last(f.row)
    else button(f.row, 'cg-go cg-next', 'Next', step).focus({ preventScroll: true })
    f.talk.scrollTop = chat ? f.talk.scrollHeight : 0
  }
  function step() { if (shown) return false; at++; page(); return true }
  page()
  return { step, last: () => shown, stop: () => finish?.(true) }
}

export function showScene(parent, { view, note, onChoose, onClose }) {
  let choices = view.choices
  const node = view.node
  const f = frame(parent, 'cg-scene' + (node.style === 'chat' ? ' cgd-chat' : ''), node.speaker || node.title || 'New chat', { onClose, note })
  let picks = []
  const flow = pages(f, node.text, row => {
    row.classList.add('cg-choices')
    row.classList.toggle('many', view.choices.length > 2)
    picks = []
    choices.forEach((c, n) => {
      const b = button(row, 'cg-choice', null, () => onChoose(c.i))
      h('span', 'cg-num', b, String(n + 1)); h('span', 'cg-ctext', b, c.text || 'Continue')
      if (!c.ok) { b.disabled = true; h('small', '', b, c.reason) }
      picks.push(b)
    })
    if (!view.choices.length || view.stuck) picks.push(button(row, 'cg-go cg-next', 'Continue', () => onChoose(-1)))
    picks.find(b => !b.disabled)?.focus({ preventScroll: true })
  }, node.image, node.style === 'chat')
  return {
    // something learnt at the computer may open or shut a choice; the words stay as they are
    update(next) {
      choices = next.choices
      picks.forEach((b, n) => {
        const c = choices[n]
        if (!c || !b.classList.contains('cg-choice')) return
        b.disabled = !c.ok; b.querySelector('small')?.remove()
        if (!c.ok) h('small', '', b, c.reason)
      })
    },
    key(e) {
      if (e.key === 'ArrowRight') { flow.step(); return true }
      if (/^[1-9]$/.test(e.key) && flow.last()) { const b = picks[+e.key - 1]; if (b && !b.disabled) b.click(); return true }
      return false
    },
    stop() { flow.stop(); f.root.remove() },
  }
}

export function showEnding(parent, { title, text, image, good, stats, note, actions, onClose }) {
  const f = frame(parent, 'cg-ending ' + (good ? 'good' : 'bad'), title, { onClose, note })
  const flow = pages(f, text, row => {
    if (stats) {
      const list = h('dl', 'cg-stats', f.talk)
      for (const [label, value] of stats) { const d = h('div', '', list); h('dt', '', d, label); h('dd', '', d, String(value)) }
      list.scrollIntoView({ block: 'nearest' })
    }
    actions.forEach(([label, run, cls], i) => { const b = button(row, cls || 'cg-plain', label, run); if (i === actions.length - 1) b.focus({ preventScroll: true }) })
  }, image)
  return { key(e) { if (e.key === 'ArrowRight') { flow.step(); return true } return false }, stop() { flow.stop(); f.root.remove() } }
}

// A puzzle box before it is played: its pages, then what there is to do. info = { name, left } or null when the puzzle is gone.
export function showPuzzle(parent, { view, info, note, onPlay, onGiveUp, onMissing, onClose }) {
  const node = view.node
  const f = frame(parent, 'cg-puzzlebox', node.title || 'Puzzle', { onClose, note })
  const flow = pages(f, node.intro || [], row => {
    const card = h('div', 'cg-puzzle-card', f.talk)
    h('b', '', card, info ? info.name : 'This puzzle is missing.')
    h('p', '', card, info ? 'Win this turn.' : 'You can go on without it.')
    if (info) h('small', '', card, view.left ? `${view.left} ${view.left === 1 ? 'try' : 'tries'} left` : 'No limit on tries')
    card.scrollIntoView({ block: 'nearest' })
    row.classList.add('cg-puzzlerow')
    if (!info) return button(row, 'cg-go cg-next', 'Continue', onMissing).focus({ preventScroll: true })
    if (node.canSkip) {
      const b = button(row, 'cg-plain cg-giveup', 'Give up', () => {
        if (b.dataset.sure) return onGiveUp()
        b.dataset.sure = '1'; b.textContent = 'Really give up?'
      })
    }
    button(row, 'cg-go cg-next cg-solve', 'Solve the puzzle', onPlay).focus({ preventScroll: true })
  })
  return { key(e) { if (e.key === 'ArrowRight') { flow.step(); return true } return false }, stop() { flow.stop(); f.root.remove() } }
}

export function showPurge(parent, { n, deck, deckName, cards, note, onDone, onClose }) {
  const f = frame(parent, 'cg-purge', n > 1 ? `Purge ${n} cards` : 'Purge a card', { onClose, note })
  const bot = h('img', 'cg-purgebot', f.talk); bot.src = ROBOT; bot.alt = ''
  h('p', 'cg-purgetext', f.talk, `Choose ${n > 1 ? n + ' cards' : 'a card'} to remove from ${deckName ? `"${deckName}"` : 'your deck'} for the rest of the campaign.`)
  const grid = h('div', 'cg-purgegrid', f.talk), chosen = new Set()
  const ok = button(f.row, 'cg-go cg-next', 'Purge', () => onDone([...chosen]))
  ok.disabled = true
  for (const c of deck) {
    const b = button(grid, 'cg-pick', null, () => {
      if (chosen.has(c.tag)) chosen.delete(c.tag)
      else { if (chosen.size >= n) chosen.delete(chosen.values().next().value); chosen.add(c.tag) }
      for (const x of grid.children) x.setAttribute('aria-pressed', String(chosen.has(+x.dataset.tag)))
      ok.disabled = chosen.size !== n
    })
    b.dataset.tag = c.tag; b.dataset.id = c.id; b.setAttribute('aria-pressed', 'false')
    const i = h('img', '', b); i.src = cards[c.id].img; i.alt = cards[c.id].name
  }
  return { key: () => false, stop: () => f.root.remove() }
}
