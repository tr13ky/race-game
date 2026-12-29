// Voter, Protestor and Militia have a second picture without the blue popularity circle, used in every fight where
// popularity is switched off (features.popularity false). Only the picture changes: the cards themselves do not.
export const PLAIN_ART = ['voter', 'protestor', 'militia']
export const plainPath = id => `cards/${id}-nopop.webp`
const off = features => features?.popularity === false
// the picture of a card on a screen that belongs to a fight with these features
export const artFor = (CARDS, id, features) => (off(features) && PLAIN_ART.includes(id) ? plainPath(id) : CARDS[id].img)
// at the table everything reads the card's own picture path, so that is changed (a page plays one election, then reloads)
export function tableArt(CARDS, features) {
  for (const id of PLAIN_ART) if (CARDS[id]) CARDS[id].img = off(features) ? plainPath(id) : `cards/${id}.webp`
}
