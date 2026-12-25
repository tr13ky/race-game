// PROTOTYPE: only the example cards are mapped; every other card lights its whole text.
// Which words of a card's printed text each targeting step is for. Keys are step paths in the card's rules (data/rules.js):
// "<ability>.<step>", "<...>.<option>.<step>" inside a "choose one". A key also covers the steps nested under it.
// Values: an exact piece of CARD_TEXT, or [piece, label, tone] where the engine step alone does not say what happens to the target.
export const CLAUSES = {
  '5G Tower': { '0.0.0': 'Move target card', '0.0.1': ['or {corp}', 'Move', 'good'] },
  'Plane 2-4': { '1.0': 'Activate: Move', '2.0.0': 'Destroy target {corp}', '2.0.1': 'or kill a unit you control' },
  'Internet Forum Consultant': { '0.0': 'One gains +1 {vote}.', '0.1': ["The other's controller draws a card and may skip discarding next Clean up.", 'Draw', 'good'] },
  'HOA': { '0.0': 'Purge a card you control in play or discard.' },
  'Semi-Auto Assault Rifle': { '0.0': 'kill target unit.' },
  'Assassinate': { '0.0': 'Kill target unit.' },
}
