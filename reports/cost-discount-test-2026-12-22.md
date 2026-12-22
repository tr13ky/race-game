# Cost discount test, 2026-12-22

## Setup
- cf1 champion (Gen 42, iter 1449), mirror games, VP 12, temp 0, no search, no bestGene.
- 1000 games per variant on the same seeds (eval-A, first 1000), so differences are paired. 4000 games, no failures, 0 hung.
- Prices changed in the browser page only; no game file was edited. All 139 shop cards changed; starters and tokens did not. The net's card features were rebuilt with the new prices.
- Checked in every game: money actually deducted equalled the new price on all 19322 checked purchases (0 mismatches).
- The $1 / $2 / $3+ shop piles still group cards by printed price, so every variant draws from the same shop structure.

## Results
| measure | baseline | -$1 | -$2 | free |
|---|---|---|---|---|
| buys per player per game (95% CI) | 2.52 ± 0.07 | 2.69 ± 0.07 | 2.65 ± 0.07 | 2.62 ± 0.07 |
| paired change in buys vs baseline | - | +0.17 ± 0.07 | +0.13 ± 0.08 | +0.10 ± 0.08 |
| buys per player per buy phase | 0.41 | 0.45 | 0.44 | 0.45 |
| player-games with 0 buys | 3.4% | 3.7% | 4.6% | 5.7% |
| player-games with 3+ buys | 45.5% | 51.6% | 50.6% | 48.6% |
| avg $ held after buy phase (median) | 2.71 (2) | 3.20 (3) | 3.98 (4) | 4.75 (4) |
| rounds per game | 7.15 ± 0.06 | 7.00 ± 0.06 | 6.95 ± 0.06 | 6.89 ± 0.06 |
| paired change in rounds | - | -0.15 ± 0.07 | -0.20 ± 0.07 | -0.27 ± 0.07 |
| win rate of the player who bought more | 57.7% ± 3.5 (n=775) | 59.8% ± 3.4 (n=805) | 62.4% ± 3.3 (n=813) | 63.8% ± 3.3 (n=821) |
| games tied on buys (excluded) | 225 | 195 | 187 | 179 |

## Top 10 most-bought cards (share of player-games that bought it)
| rank | baseline | -$1 | -$2 | free |
|---|---|---|---|---|
| 1 | blonde 9.0% | state-assigned-body 9.4% | freedom-fighter 10.4% | freedom-fighter 10.4% |
| 2 | state-assigned-body 8.9% | freedom-fighter 9.0% | bull 9.4% | clockwork-elves 10.4% |
| 3 | freedom-fighter 8.0% | bull 9.0% | state-assigned-body 9.2% | satan 9.4% |
| 4 | insurance-ceo 7.9% | blonde 8.8% | insurance-ceo 8.9% | state-assigned-body 9.3% |
| 5 | bull 7.8% | insurance-ceo 8.8% | clockwork-elves 8.8% | panther 9.2% |
| 6 | dd 7.5% | dd 8.6% | panther 8.8% | insurance-ceo 9.2% |
| 7 | ufc-announcer 7.2% | ufc-announcer 8.0% | blonde 8.6% | bull 8.7% |
| 8 | unhoused 7.2% | wall-street-wolf 7.9% | dd 8.5% | lizard 8.6% |
| 9 | mafia-for-hire 7.1% | inside-trader 7.8% | lizard 8.2% | blonde 8.3% |
| 10 | luigi 6.9% | luigi 7.8% | ufc-announcer 8.1% | dd 8.2% |

## Findings
- Buy rate goes up only a little. The best variant, -$1, adds 0.17 buys per player per game (7%). -$2 and free add no more than that.
- Price is not the main limit for this net. With every card free it still buys only 0.45 cards per player per buy phase, so it mostly passes by choice.
- Players with 0 buys rise slightly as cards get cheaper (3.4% baseline, 5.7% free).
- Money piles up: held cash rises from 2.7 to 4.8 dollars. Money carries over between rounds, so this is cash on hand, not money lost.
- Games get slightly shorter (7.15 rounds to 6.89).
- The player who buys more wins more often as prices fall (58% to 64%). This is a correlation; it does not show that buying caused the win.

## Caveats
- The net was trained at normal prices. It sees the new prices but may under-adjust: it has never played a game where buying was this cheap, so a retrained net could buy more (or fewer) than measured here.
- Effects that read a card's cost also see the discounted cost. For example, Education Camp's "cost 1 or less" purge target covers more cards.
- These are bot-vs-bot games; human buying habits may differ.
