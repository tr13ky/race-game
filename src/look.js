// Visual switches kept in this browser: the city battlefield, the new president portraits and foil / special cards, all on unless switched off.
// They only change what is drawn, so they also work in online games. Shown in the Debug panel and in Settings.

// The portraits, one still image per person, used for every mood. To try another set, change the names here (files in public/).
const DIR = 'portraits/'
const PORTRAITS = { obama: 'obama-a.webp', trump: 'trump-a.webp', bernie: 'bernie-a.webp', biden: 'biden-a.webp', desantis: 'desantis-a.webp', lincoln: 'lincoln-a.webp' }

export const LOOKS = [['battlefield', 'New battlefield'], ['portraits', 'New president icons'], ['finishes', 'Foil and special cards']]
const KEY = k => 'race.look.' + k
const state = {}, listeners = []
for (const [k] of LOOKS) { try { state[k] = localStorage.getItem(KEY(k)) !== 'off' } catch (e) { state[k] = true } }

export const look = k => state[k]
export const onLook = f => listeners.push(f)
export function setLook(k, on) {
  state[k] = !!on
  try { localStorage.setItem(KEY(k), on ? 'on' : 'off') } catch (e) { /* storage blocked: lasts until reload */ }
  listeners.forEach(f => f(k))
}

// The new portrait for a player, or null for the old pixel avatar (switched off, or no portrait for that avatar).
// The overthrow bot wears the generic "rebel" avatar, so it is recognised by its level and shown as DeSantis.
export function portraitUrl(p) {
  if (p?.portrait) return p.portrait   // a campaign president (campaign/campaign.js)
  if (!state.portraits || !p) return null
  const who = p.avatar === 'rebel' && p.ai && p.ai.level === 'overthrow' ? 'desantis' : p.avatar
  return Object.hasOwn(PORTRAITS, who) ? DIR + PORTRAITS[who] : null
}
