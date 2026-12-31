// Pictures for the story: choose one the game already has, or load one from the computer. A loaded picture is shrunk
// (at most 900 px, webp, about 120 kB) and kept inside the campaign as a data URL until "Save to game files".
import * as D from './data.js'
import { h, btn, img } from './editor-dom.js'
import { ICON } from './editor-cards.js'

export const MAX_SIDE = 900, MAX_BYTES = 120 * 1024
const ROBOT = 'icons/candidate-robot.svg'
const BOTS = ['biden', 'bernie', 'trump', 'desantis', 'obama'].map(n => `icons/bot-${n}.svg`)

// Jim's marked-up "screenshots", and the machine by his bed
const STORY = [['icons/campaign/jim-attack.webp', 'The attack'], ['icons/campaign/jim-votes.webp', 'The votes'], ['icons/campaign/jim-popularity.webp', 'Popularity'], ['icons/campaign/cpap-machine.svg', 'CPAP machine']]

const bytesOf = url => Math.floor((url.length - url.indexOf(',') - 1) * 3 / 4)

export async function shrink(file) {
  if (!/^image\//.test(file.type)) throw new Error('That file is not a picture.')
  const url = URL.createObjectURL(file)
  try {
    const pic = new Image()
    pic.src = url
    await pic.decode().catch(() => { throw new Error('That picture could not be read.') })
    const w0 = pic.naturalWidth || 600, h0 = pic.naturalHeight || 600
    let side = Math.min(MAX_SIDE, Math.max(w0, h0)), q = 0.86
    for (let i = 0; i < 24; i++) {
      const s = side / Math.max(w0, h0), c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(w0 * s)); c.height = Math.max(1, Math.round(h0 * s))
      c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height)
      let out = c.toDataURL('image/webp', q)
      if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/jpeg', q)
      if (bytesOf(out) <= MAX_BYTES) return out
      if (q > 0.55) q -= 0.1
      else side = Math.round(side * 0.82)
    }
    throw new Error('That picture could not be made small enough.')
  } finally { URL.revokeObjectURL(url) }
}

// pickPicture(E, { title, faces: only portraits and uploads, done(src|null) })
export function pickPicture(E, { title, value, faces = false, none = 'No picture', done }) {
  const m = E.modal(title, { wide: true })
  const bar = h('div', 'ce-bar', m.body)
  const file = h('input', '', bar); file.type = 'file'; file.accept = 'image/*'; file.hidden = true; file.dataset.a = 'file'
  btn('ce-btn go', bar, 'Upload a picture from this computer', () => file.click())
  btn('ce-btn', bar, none, () => { m.close(); done(null) }).dataset.a = 'no-picture'
  file.onchange = async () => {
    const f = file.files[0]; file.value = ''
    if (!f) return
    try { const url = await shrink(f); m.close(); done(url); E.say(`Picture added (${Math.round(bytesOf(url) / 1024)} kB).`) }
    catch (e) { E.say(e.message, true) }
  }
  const group = (name, list, cls) => {
    if (!list.length) return
    h('h4', 'ce-gtitle', m.body, name)
    const grid = h('div', 'ce-pics ' + cls, m.body)
    for (const [src, label] of list) {
      const b = btn('ce-pic' + (src === value ? ' on' : ''), grid, null, () => { m.close(); done(src) })
      b.dataset.src = src.length > 100 ? 'upload' : src; b.title = label
      img('', b, src, label).loading = 'lazy'
      h('span', '', b, label)
    }
  }
  const mine = [...E.uploads()].filter(src => !STORY.some(([s]) => s === src)).map((src, i) => [src, `Upload ${i + 1}`])
  group('Already in your story', mine, 'faces')
  if (!faces) group('Story pictures', STORY, 'cards')
  group('Presidents', D.PRESIDENTS.filter(p => p.portrait).map(p => [p.portrait, p.name]).filter(([s], i, a) => a.findIndex(x => x[0] === s) === i), 'faces')
  group('Robot and opponents', [[ROBOT, 'You, the robot'], ...BOTS.map(s => [s, s.slice(10, -4)])], 'faces')
  if (!faces) group('Icons', Object.entries(ICON).map(([k, s]) => [s, { money: 'Money', vote: 'Vote', pop: 'Popularity', atk: 'Attack', corp: 'Corporation' }[k]]), 'icons')
  group('Card art', Object.entries(E.CARDS).filter(([id, c]) => c.img && !c.retired && !/back/i.test(id)).map(([, c]) => [c.img, c.name]).sort((a, b) => a[1].localeCompare(b[1])), 'cards')
  return m
}
