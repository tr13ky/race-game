# cf1 card stats: iter 146 vs iter 216

Same method/seeds/VP target 12 (eval-A, 1000 vs TRUMP + 1000 mirror, temp 0, no search, no bestGene). Sources: card-stats-cf1-iter146.csv and card-stats-cf1-iter216.csv. Buy rate = share of champion player-games buying the card at least once; WR = win rate in player-games where bought (mix is 2/3 mirror). Single-run noise is large for small n: WR changes under about 10 points with n<100 are within noise.

Overall champion WR vs TRUMP (1000 games each, same seeds, 500 seeds x both seats): iter 146 = 61.0% (95% CI 57.9-64.0); iter 216 = 65.8% (95% CI 62.8-68.7); change +4.8 points (CIs overlap partially; not decisive on its own).

## 10 biggest buy-rate changes (n>=30 in either run)
| card | buy% 146 | buy% 216 | d buy | n 146 | n 216 | WR 146 | WR 216 | d WR |
|---|---|---|---|---|---|---|---|---|
| union-worker | 2.4 | 5.4 | +3.1 | 71 | 163 | 49.3 | 49.1 | -0.2 |
| popstar | 0.3 | 2.8 | +2.5 | 10 | 84 | 50.0 | 58.3 | 8.3 |
| luigi | 4.5 | 6.3 | +1.8 | 136 | 189 | 57.4 | 53.4 | -3.9 |
| gay-frogs | 6.2 | 4.4 | -1.7 | 185 | 133 | 48.1 | 53.4 | 5.3 |
| wall-street-wolf | 3.6 | 2.1 | -1.5 | 107 | 62 | 52.3 | 50.0 | -2.3 |
| wiki-leaks | 4.9 | 3.4 | -1.4 | 146 | 103 | 52.0 | 50.5 | -1.6 |
| freedom-fighter | 5.1 | 6.6 | +1.4 | 154 | 197 | 66.2 | 60.9 | -5.3 |
| proxy-pylon | 3.6 | 2.3 | -1.4 | 109 | 68 | 58.7 | 57.4 | -1.4 |
| coyote | 1.7 | 0.5 | -1.2 | 50 | 14 | 54.0 | 57.1 | 3.1 |
| internet-forum-consultant | 3.1 | 4.3 | +1.2 | 93 | 128 | 47.3 | 43.0 | -4.3 |

## 10 biggest WR changes (n>=30 in both)
| card | buy% 146 | buy% 216 | d buy | n 146 | n 216 | WR 146 | WR 216 | d WR |
|---|---|---|---|---|---|---|---|---|
| all-natural-test | 1.2 | 1.4 | +0.2 | 36 | 43 | 61.1 | 39.5 | -21.6 |
| florida-man | 1.5 | 2.7 | +1.2 | 46 | 81 | 73.9 | 54.3 | -19.6 |
| auto-gecko | 1.7 | 1.2 | -0.5 | 50 | 35 | 66.0 | 48.6 | -17.4 |
| operative-paperclip | 2.4 | 1.8 | -0.6 | 71 | 54 | 43.7 | 55.6 | 11.9 |
| lobbyist | 3.3 | 3.3 | +0.0 | 99 | 99 | 46.5 | 57.6 | 11.1 |
| satan | 1.9 | 1.7 | -0.2 | 56 | 50 | 69.6 | 62.0 | -7.6 |
| trading-card-scalper | 2.6 | 1.9 | -0.7 | 78 | 57 | 38.5 | 45.6 | 7.1 |
| ufo | 3.6 | 3.8 | +0.2 | 108 | 114 | 65.7 | 58.8 | -7.0 |
| blonde | 9.1 | 9.1 | -0.0 | 274 | 273 | 56.6 | 63.0 | 6.4 |
| ai-creative-cosiety | 2.3 | 2.0 | -0.3 | 68 | 59 | 52.9 | 59.3 | 6.4 |

## Newly never-bought (bought in 146, not in 216)
(none)

## Started being bought (not in 146, bought in 216)
(none)

Never bought in either run: 9 cards.

## All cards with n>=30 in either run (sorted by buy rate change)
| card | buy% 146 | buy% 216 | d buy | n 146 | n 216 | WR 146 | WR 216 | d WR |
|---|---|---|---|---|---|---|---|---|
| union-worker | 2.4 | 5.4 | +3.1 | 71 | 163 | 49.3 | 49.1 | -0.2 |
| popstar | 0.3 | 2.8 | +2.5 | 10 | 84 | 50.0 | 58.3 | 8.3 |
| luigi | 4.5 | 6.3 | +1.8 | 136 | 189 | 57.4 | 53.4 | -3.9 |
| freedom-fighter | 5.1 | 6.6 | +1.4 | 154 | 197 | 66.2 | 60.9 | -5.3 |
| internet-forum-consultant | 3.1 | 4.3 | +1.2 | 93 | 128 | 47.3 | 43.0 | -4.3 |
| tv-ad | 1.9 | 3.1 | +1.2 | 57 | 92 | 50.9 | 47.8 | -3.1 |
| florida-man | 1.5 | 2.7 | +1.2 | 46 | 81 | 73.9 | 54.3 | -19.6 |
| operative | 6.3 | 7.3 | +1.0 | 189 | 220 | 51.8 | 52.7 | 0.9 |
| dove | 0.2 | 1.1 | +0.9 | 7 | 33 | 28.6 | 39.4 | 10.8 |
| anunnaki | 0.6 | 1.4 | +0.9 | 17 | 43 | 52.9 | 41.9 | -11.1 |
| victim | 0.7 | 1.5 | +0.8 | 20 | 44 | 70.0 | 54.5 | -15.5 |
| master-debater | 0.7 | 1.4 | +0.8 | 20 | 43 | 60.0 | 58.1 | -1.9 |
| old-enough-to-vote | 2.2 | 2.9 | +0.7 | 66 | 88 | 51.5 | 48.9 | -2.7 |
| proletariat | 0.6 | 1.3 | +0.7 | 18 | 38 | 66.7 | 47.4 | -19.3 |
| think-tank | 0.6 | 1.1 | +0.5 | 19 | 33 | 36.8 | 42.4 | 5.6 |
| state-assigned-body | 8.2 | 8.6 | +0.4 | 247 | 259 | 66.4 | 67.2 | 0.8 |
| feminist | 8.6 | 8.9 | +0.3 | 258 | 266 | 49.6 | 47.7 | -1.9 |
| all-natural-test | 1.2 | 1.4 | +0.2 | 36 | 43 | 61.1 | 39.5 | -21.6 |
| tech-bro | 1.0 | 1.2 | +0.2 | 29 | 36 | 48.3 | 50.0 | 1.7 |
| unhoused | 6.4 | 6.6 | +0.2 | 191 | 198 | 62.8 | 64.6 | 1.8 |
| ufo | 3.6 | 3.8 | +0.2 | 108 | 114 | 65.7 | 58.8 | -7.0 |
| self-insert | 6.0 | 6.2 | +0.1 | 181 | 185 | 60.8 | 59.5 | -1.3 |
| lizard | 4.3 | 4.4 | +0.1 | 129 | 133 | 66.7 | 72.9 | 6.3 |
| chinese-businessman | 5.9 | 6.0 | +0.1 | 176 | 179 | 54.0 | 58.1 | 4.1 |
| lobbyist | 3.3 | 3.3 | +0.0 | 99 | 99 | 46.5 | 57.6 | 11.1 |
| blonde | 9.1 | 9.1 | -0.0 | 274 | 273 | 56.6 | 63.0 | 6.4 |
| assassination-attempt | 2.2 | 2.1 | -0.1 | 65 | 63 | 53.8 | 52.4 | -1.5 |
| mail-in-voting | 1.0 | 0.9 | -0.1 | 31 | 27 | 45.2 | 48.1 | 3.0 |
| panther | 4.1 | 4.0 | -0.1 | 123 | 119 | 63.4 | 66.4 | 3.0 |
| purity-tester | 1.9 | 1.7 | -0.1 | 56 | 52 | 46.4 | 50.0 | 3.6 |
| satan | 1.9 | 1.7 | -0.2 | 56 | 50 | 69.6 | 62.0 | -7.6 |
| supreme-commander | 5.3 | 5.1 | -0.3 | 160 | 152 | 56.9 | 59.2 | 2.3 |
| ai-creative-cosiety | 2.3 | 2.0 | -0.3 | 68 | 59 | 52.9 | 59.3 | 6.4 |
| ufc-announcer | 7.6 | 7.3 | -0.3 | 228 | 218 | 59.2 | 53.2 | -6.0 |
| dd | 7.2 | 6.9 | -0.4 | 217 | 206 | 59.5 | 61.7 | 2.2 |
| clockwork-elves | 2.6 | 2.2 | -0.5 | 79 | 65 | 57.0 | 60.0 | 3.0 |
| auto-gecko | 1.7 | 1.2 | -0.5 | 50 | 35 | 66.0 | 48.6 | -17.4 |
| operative-paperclip | 2.4 | 1.8 | -0.6 | 71 | 54 | 43.7 | 55.6 | 11.9 |
| viking | 1.1 | 0.5 | -0.6 | 33 | 14 | 42.4 | 21.4 | -21.0 |
| hawk | 3.7 | 3.0 | -0.6 | 110 | 91 | 50.0 | 53.8 | 3.8 |
| trading-card-scalper | 2.6 | 1.9 | -0.7 | 78 | 57 | 38.5 | 45.6 | 7.1 |
| asylum-seeker | 1.7 | 1.0 | -0.7 | 51 | 29 | 47.1 | 65.5 | 18.5 |
| mafia-for-hire | 6.7 | 5.9 | -0.8 | 202 | 177 | 54.9 | 51.4 | -3.5 |
| plane-2-4 | 2.0 | 1.2 | -0.8 | 60 | 35 | 50.0 | 45.7 | -4.3 |
| fox | 2.1 | 1.2 | -0.9 | 62 | 35 | 45.2 | 45.7 | 0.6 |
| bull | 5.9 | 4.8 | -1.1 | 177 | 144 | 55.4 | 52.1 | -3.3 |
| monkey-chimera | 4.9 | 3.8 | -1.1 | 147 | 113 | 49.7 | 46.9 | -2.8 |
| subversive-socialist | 7.0 | 5.9 | -1.2 | 211 | 176 | 49.8 | 49.4 | -0.3 |
| coyote | 1.7 | 0.5 | -1.2 | 50 | 14 | 54.0 | 57.1 | 3.1 |
| proxy-pylon | 3.6 | 2.3 | -1.4 | 109 | 68 | 58.7 | 57.4 | -1.4 |
| wiki-leaks | 4.9 | 3.4 | -1.4 | 146 | 103 | 52.0 | 50.5 | -1.6 |
| wall-street-wolf | 3.6 | 2.1 | -1.5 | 107 | 62 | 52.3 | 50.0 | -2.3 |
| gay-frogs | 6.2 | 4.4 | -1.7 | 185 | 133 | 48.1 | 53.4 | 5.3 |

