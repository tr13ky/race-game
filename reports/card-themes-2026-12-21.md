# Card themes: strong vs weak vs rarely-bought (cf1 champion, iter 146 + 216 pooled)

Data: 6000 champion player-games (2000 vs TRUMP, 4000 mirror). Lift = win minus matchup baseline (TRUMP 63.4%, mirror 50%), computed within matchup, averaged over player-games where the card was bought. The 9 non-shop cards (ai, dark-money, hoa, intern, protestor, rally, shadow, silence, voter; starting cards/tokens) are excluded entirely: 139 shop cards remain. 56 have n>=30; strong = top quartile (lift >= +4.0 pts, 14 cards), weak = bottom quartile (<= -5.5 pts, 14 cards). Rarely bought = buy rate <0.5% (83 of 139 shop cards, typically n=2-28 of 6000; none are never-bought). Correlational only. Script: scratchpad/themes.py.

## Group profiles (means)
| | strong | weak | all n>=30 | rarely bought |
|---|---|---|---|---|
| cost | 2.64 | 2.43 | 2.25 | 1.96 |
| pop | +0.21 | -1.57 | -0.07 | -1.23 |
| atk | 2.43 | 1.86 | 2.07 | 0.99 |
| votes | 0.14 | 0.71 | 0.30 | 0.05 |
| atk/cost | 1.05 | 0.91 | 1.07 | 0.49 |
| unit (atk or +pop) | 100% | 86% | 96% | 61% |
| activated ability | 43% | 64% | 54% | 66% |
| entrenched | 14% | 7% | 11% | 2% |
| purge text | 21% | 0% | 11% | 36% |
| "bought" / "whenever" trigger | 29% / 14% | 14% / 7% | 16% / 11% | 23% / 16% |
| play/playAI verb | 21% | 0% | 14% | 13% |
| move verb | 0% | 14% | 5% | 11% |

## Strong-card themes
Examples: Lizard (+15), Satan (+13, 6c/6p/6a), State-Assigned Body (+11), Panther (+10), Unhoused (+9), Freedom Fighter (+8), UFO (+8), Florida Man, Blonde, DD, Master Debater.
1. Real units: all 14 have attack (mean 2.4), atk/cost about 1.05. Non-units are 6.9 pts worse than units on average.
2. Mid/high cost: lift by cost: 0-1c -1.7, 2-3c +1.1, 4-5c +5.8, 6+c +13.4 (one card). Regression: +2.7 pts per cost (t=2.6), the only significant term.
3. Pop neutral/positive (+0.2) rather than pop-destroying.
4. Few votes (0.14): they win through board presence.
5. Engine/trigger text: "bought" (+3.9 vs +0.4 without), "whenever" (+4.3 vs +0.5), play AI/shop (+4.9 vs +0.4), persistent (+2.4 vs +0.4); entrenched +1.6 vs +0.9.
6. Faction lean (weak evidence): Child +4.1, Foreigner +3.9, Fascist +2.2, Conspiracy +1.9; Progressive -2.2.

## Weak-card themes
Examples: Masons (-21), Viking (-18), Dove (-17), Think Tank (-14), Trading Card Scalper (-12), Mail in Voting (-9), Internet Forum Consultant, Anunnaki, FOX, Feminist.
1. Negative pop (mean -1.6; Mail in Voting -15, Viking/Anunnaki/Masons -3).
2. Vote-oriented (mean votes 0.71 vs 0.14 for strong).
3. Activated, fiddly effects: 64% have an activate ability (vs 43% strong); move lift -5.8, money -3.6, control -3.7 vs absent.
4. Low-value bodies: atk/cost 0.91, often 1-2 atk with a drawback (Dove, Feminist, FOX, Monkey Chimera).
5. No engine text: none have purge or play-AI effects.
6. Progressive-leaning (36% of weak vs 21% strong).

## Rarely-bought shop cards (83)
- Cheap: mean cost 2.0; 28 of 43 cards costing 0-1 are rarely bought (65%) vs 5 of 12 at 4-5 cost.
- Mostly non-bodies: 39% have no unit stats; 94% of non-unit cards are rarely bought vs 49% of units. Mean atk 1.0 vs 2.1 for tested cards.
- Utility/effect text: purge cards 83% rarely bought (30/36), money 80%, silence 100% (4/4), kill 74%. Examples: Assassinate, Redact, MK Ultra, Space Laser, Education Camp, Lame Stream Media, Fast Food.
- Negative pop (-1.2) and no votes (0.05). 0-cost shop cards (Adderall, Alcohol, Weed, Fentanyl) are bought at about 0.2-0.4%.
- Faction skew: Conspiracy 33/47 and Corporate 24/36 rarely bought, versus Child 3/9.
- Tried-but-rare cards (n 10-28) show no reliable lift; the AI avoiding them is probably right but samples are too small to prove it.

## Weighted regression (56 cards, weight n, R2 0.23)
Pts per unit: cost +2.7 (t=2.6); pop +0.2; atk -1.0; votes -0.3; entrenched +0.5; activate -1.4; kill +1.5; move -5.9; draw -5.1; money -4.0; vote +0.2; persistent +0.8; unit +10.1. Only cost is significant; the rest are within noise (se 1-12 pts) and collinear.

## Caveats
- Selection bias: the AI buys expensive cards when already ahead or rich, so the cost effect is partly confounded.
- Only 56 cards have n>=30; lift SE at n=30-60 is about 6-9 pts, so most strong/weak ranks are noisy; extremes (Masons, Viking, Satan, Lizard) are most credible.
- Mirror dilutes lift; seeds overlap between iter 146 and 216, so pooled samples are not independent.
- Ability flags come from parsing rule JSON/auto text and are approximate. Pop values can be negative (hostile/pop-reducing effects); not verified against game rules.
