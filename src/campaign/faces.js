// Who is speaking, as a picture: a president's portrait when the name has one, else a bot in a colour of its own.
import { PRESIDENTS } from './data.js'

const BOT = 'icons/candidate-robot.svg'
const TURN = [0, 150, 270, 60, 210, 320]

export function faceOf(name, cls, parent) {
  const who = String(name || ''), low = who.toLowerCase()
  const p = PRESIDENTS.find(x => x.portrait && low.includes(x.name.toLowerCase()))
  const i = document.createElement('img')
  i.className = cls; i.alt = ''; i.src = p ? p.portrait : BOT
  if (!p) i.style.filter = `hue-rotate(${TURN[[...who].reduce((n, c) => n + c.charCodeAt(0), 0) % TURN.length]}deg)`
  if (parent) parent.append(i)
  return i
}
