// The small strip shown during a test run from the editor: where the story stands, and the way back.
import { backToEditor } from './campaign.js'
import { PATHS, deckName, hasDecks } from './data.js'

let el = null
export function testStrip(state, { game = false } = {}) {
  el?.remove(); el = null
  if (!state) return
  el = document.createElement('rt-x'); el.id = 'cg-strip'
  el.classList.toggle('game', game)
  const say = (label, value) => {
    const s = document.createElement('span'), b = document.createElement('b')
    b.textContent = value; s.append(label + ' ', b); el.append(s)
  }
  const tag = document.createElement('span'); tag.className = 'cg-testtag'; tag.textContent = 'Test'; el.append(tag)
  const points = PATHS.filter(f => state.points[f]).map(f => `${f} ${state.points[f]}`)
  say('Points', points.join(', ') || 'none')
  for (const [name, n] of Object.entries(state.counters)) if (n) say(name, n)
  if (state.flags?.length) say('Unlocked', state.flags.join(', '))
  say('Losses', state.losses)
  if (state.data?.lives) say('Lives', state.lives)
  say('Turns', state.turns)
  if (hasDecks(state.data)) say('Deck', deckName(state.data, state.deckId || 'main'))
  const back = document.createElement('button'); back.type = 'button'; back.className = 'cg-plain cg-back'; back.textContent = 'Back to editor'
  back.onclick = () => backToEditor()
  el.append(back)
  document.body.append(el)
}
