# Card behaviour tests: baseline results (/tmp/baseline = origin/main 3853732)

Run: `node /mnt/project-files/dev/refactor/cardtests/run.cjs <codeDir> [--out results.json] [--only "A,B"] [--verbose]`
(about 8 s for all cards). Files: `run.cjs` (runner + checker), `cases.cjs` (expectations as data), `adapter.cjs` (the only
file that touches engine internals; edit it if the refactor renames something), `baseline-results.json`.

Counts: 143 cards covered (every card with rules in DEFAULT_RULES), 308 scenarios.
pass 136, fail 3, manual 4, skipped 0.

## Failing on baseline (text says X, code does Y)
| Card | Reason |
|---|---|
| Fentanyl | Purging the target in response to a targeted effect does not cancel the effect: Assassinate then still "kills" the already purged card, which moves from the purge pile to the discard. Expected: stays purged. |
| Florida Man | Also triggers when discarded from hand at Clean up (not "from a card effect"); it is played instead of staying in the discard. (audit medium) |
| Black Squares Matter | While Entrenched it does not trigger when an opponent's card targets Black Squares Matter itself (only cards it owns). Expected: opposing card loses abilities and BSM is purged. (audit low) |

## Manual (rule is by hand, test written against the printed text so it flips to pass when automated)
- Hyperstition: whole wager/play ability by hand.
- Lame Stream Media: corporation is created, the popularity gain is by hand.
- Deep State: only a note; "pay 1 pop to move a card that changed zones" by hand.
- Union Worker: whole ability by hand (no observable assertion; reported manual without running).
- Victim: "Activate: lose the game" is by hand (that one case is manual; its Phase End and Entrench 1 cases pass).

## Notes
- Items the 2026-12-16 audit listed (Cancel with no target, Alien/Silence any zone, GOD vs Classify from deck, FOX same unit twice, Patriots bonus, Voter ID, Unalive Vest purge option, Crisis Actor, Internet Forum Consultant, UFO to hand, Ghostly Grifter, Dark Money) already pass on this baseline; cases for them are kept as regression guards.
- Foreigner buy box: every buy-box card is bought into the discard (generic case per card). Education Camp, Fish Ins, Houthi Pirates and Florida Man are excluded from that generic check because their own "When put in Discard" trigger fires on the purchase (engine behaviour; text ambiguous whether buying counts as "put in discard").
- Mutation check: changing Rust Belt Worker / AI money and Macro Plastics in a copy makes exactly those cards fail.
