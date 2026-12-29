// The puzzle a player is building: kept in localStorage race.puzzle.draft (in memory only when storage is blocked).
// Draft = { title, author, hint, position, popStart: [n|null, n|null], solved?: positionKey, solution?: [], published?: positionKey, publishedId? }
import { RULES, blankDraft, cleanPosition, positionKey } from './puzzle-data.js'

const KEY = 'race.puzzle.draft'
let memory = null, blocked = false
const gl = n => (0, eval)(n)

export function loadDraft() {
  let d = memory
  if (!blocked) {
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null') || null } catch (e) { if (!(e instanceof SyntaxError)) blocked = true; else d = null }
  }
  return (memory = repair(d))
}
export function saveDraft(d) {
  memory = d
  try { localStorage.setItem(KEY, JSON.stringify(d)); blocked = false } catch (e) { blocked = true }
}
// for the reload after a test: the draft travels with the page when it cannot be stored
export const draftForReload = () => (blocked ? memory : null)
export function restoreDraft(d) { if (d) { memory = repair(d); blocked = true } }

// A stored draft may be from anywhere: keep only the parts that have the right shape.
export function repair(d) {
  const base = blankDraft()
  if (!d || typeof d !== 'object') return { ...base, popStart: [null, null] }
  const str = v => (typeof v === 'string' ? v : '')
  let position = base.position
  try {
    // too many points is allowed while editing (Test says so), everything else must be a real position
    const p = d.position, target = p.vpTarget
    position = cleanPosition({ ...p, rules: RULES, vpTarget: 99, players: p.players.map(x => ({ ...x, vp: Math.min(98, x.vp) })) }, gl('CARDS'), gl('POLICIES'))
    position.vpTarget = target >= 1 && target <= 99 ? Math.trunc(target) : 12
    position.players.forEach((x, i) => { x.vp = Math.max(0, Math.min(99, Math.trunc(p.players[i].vp) || 0)) })
  } catch (e) { /* damaged: start with an empty board */ }
  const ps = Array.isArray(d.popStart) ? d.popStart : []
  return {
    title: str(d.title), author: str(d.author), hint: str(d.hint), position,
    popStart: [0, 1].map(i => (Number.isInteger(ps[i]) ? Math.max(-10, Math.min(10, ps[i])) : null)),
    ...(typeof d.solved === 'string' ? { solved: d.solved, solution: Array.isArray(d.solution) ? d.solution.filter(s => typeof s === 'string') : [] } : {}),
    ...(typeof d.published === 'string' ? { published: d.published, publishedId: str(d.publishedId) } : {}),
  }
}

// Key of the board as it would be played, or null when it cannot be played.
export function draftKey(position) {
  try { return positionKey(cleanPosition(position, gl('CARDS'), gl('POLICIES'))) } catch (e) { return null }
}
