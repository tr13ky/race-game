// The bots you can pick, weakest first. elo = measured on the training scale (TRUMP fixed at 1000), 2026-12-23, rounded to 10.
// OBAMA is the net in ui/bot/rl-weights.js: update its elo whenever that file changes.
// The GEMINI bots have no elo: their training ratings are not on this scale.
export const BOTS = [
  { level: 'easy', name: 'BIDEN', elo: 770, note: 'Easy' },
  { level: 'overthrow', name: 'DESANTIS', elo: 920, note: 'Overthrow' },
  { level: 'medium', name: 'BERNIE', elo: 950, note: 'Medium' },
  { level: 'hard', name: 'TRUMP', elo: 1000, note: 'Hard' },
  { level: 'rl', name: 'OBAMA', elo: 1230, note: 'Champion' },
  { level: 'lincoln', name: 'ABE LINCOLN', elo: 1260, note: 'Strongest' }, // RL_WEIGHTS_LINCOLN in ui/bot/rl-weights.js (cf5 Gen 135, 2026-12-26)
  { level: 'gemini31', name: 'GEMINI GEN 31', note: 'New' }, // RL_WEIGHTS_GEMINI31 (cf7 iter 1065, 2026-12-30)
  { level: 'gemini150', name: 'GEMINI GEN 150', note: 'New' }, // RL_WEIGHTS_GEMINI150 (cf6 iter 5230, 2026-12-29)
]
const title = b => b.elo ? `${b.name} ${b.elo}` : b.name
export const LEVELS = BOTS.map(b => [b.level, `${title(b)} (${b.note})`])
// "TRUMP 1000"; a second copy of the same bot in one game is "TRUMP 1000 #2"
export function botName(level, seen = {}) {
  const b = BOTS.find(x => x.level === level), n = b ? title(b) : String(level).toUpperCase()
  seen[n] = (seen[n] || 0) + 1
  return seen[n] > 1 ? `${n} #${seen[n]}` : n
}
