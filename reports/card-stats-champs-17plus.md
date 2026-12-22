# Card buy/win stats: cf1 champions promoted since cycle 17, mirror only

Method: 8 champion snapshots E:\race-rl\runs\cf1\snaps\champ-*.json, iters 644, 714, 749, 854, 1099, 1204, 1379, 1449, 375 games each (each game is one champion on both seats), no bestGene, temp 0, search off, VP target 12. 3000 champion-vs-champion 2-player games (rlPlaySeeded, eval-A seeds, distinct seeds), both seats counted: 6000 player-games. No games against scripted bots. Buy rate = share of player-games with the card bought at least once. WR = win rate of the seat that bought the card (draws count 0.5; draws 0, hung 0); the average is 50% by construction. Mean rounds 7.2. Wilson 95% CI; it treats player-games as independent, although the two seats of a game are not, and with this many cards some will fall outside by chance. WR when bought is an association, not the card's causal effect. n<50 flagged low confidence. Starter/token cards excluded: ai, dark-money, hoa, intern, protestor, rally, shadow, silence, voter.

## Per champion
Buys per player-game counts every copy bought, starter/token cards excluded.

| champion iter | games | mean rounds | buys per player-game | top 3 most-bought (share of player-games) |
|---|---|---|---|---|
| 644 | 375 | 7.2 | 2.45 | blonde 12.0%, state-assigned-body 9.2%, ufc-announcer 9.2% |
| 714 | 375 | 7.2 | 2.50 | blonde 9.3%, ufc-announcer 8.8%, bull 8.5% |
| 749 | 375 | 7.1 | 2.53 | blonde 9.9%, supreme-commander 8.7%, luigi 8.7% |
| 854 | 375 | 7.1 | 2.57 | chinese-businessman 9.1%, supreme-commander 8.9%, blonde 8.8% |
| 1099 | 375 | 7.1 | 2.67 | blonde 11.2%, supreme-commander 8.8%, dd 8.8% |
| 1204 | 375 | 7.3 | 2.55 | blonde 10.9%, bull 8.8%, chinese-businessman 8.5% |
| 1379 | 375 | 7.3 | 2.56 | supreme-commander 9.5%, blonde 8.9%, insurance-ceo 8.7% |
| 1449 | 375 | 7.2 | 2.57 | blonde 8.8%, bull 8.7%, state-assigned-body 8.0% |

## All cards sorted by buy rate
| card | buy rate | copies/game | n | WR when bought | 95% CI |
|---|---|---|---|---|---|
| blonde | 10.0% | 0.100 | 599 | 50.4% | 46.4-54.4 |
| state-assigned-body | 7.8% | 0.077 | 465 | 54.4% | 49.9-58.9 |
| bull | 7.7% | 0.077 | 460 | 52.0% | 47.4-56.5 |
| dd | 7.6% | 0.076 | 458 | 49.1% | 44.6-53.7 |
| insurance-ceo | 7.6% | 0.076 | 454 | 58.6% | 54.0-63.0 |
| chinese-businessman | 7.5% | 0.075 | 453 | 49.4% | 44.9-54.0 |
| ufc-announcer | 7.5% | 0.075 | 451 | 50.8% | 46.2-55.4 |
| supreme-commander | 7.4% | 0.074 | 446 | 60.1% | 55.5-64.5 |
| unhoused | 7.3% | 0.073 | 438 | 55.5% | 50.8-60.1 |
| luigi | 7.1% | 0.071 | 428 | 49.1% | 44.4-53.8 |
| mafia-for-hire | 7.1% | 0.071 | 426 | 48.8% | 44.1-53.6 |
| freedom-fighter | 7.0% | 0.070 | 419 | 62.3% | 57.6-66.8 |
| operative | 6.2% | 0.062 | 374 | 52.1% | 47.1-57.2 |
| self-insert | 6.2% | 0.062 | 371 | 49.6% | 44.5-54.7 |
| wall-street-wolf | 6.2% | 0.062 | 371 | 52.3% | 47.2-57.3 |
| inside-trader | 6.1% | 0.061 | 367 | 47.4% | 42.4-52.5 |
| ufo | 6.1% | 0.061 | 365 | 61.4% | 56.3-66.2 |
| lizard | 5.9% | 0.059 | 352 | 60.2% | 55.0-65.2 |
| gay-frogs | 5.8% | 0.058 | 349 | 48.1% | 42.9-53.4 |
| victim | 5.8% | 0.058 | 346 | 45.7% | 40.5-50.9 |
| panther | 5.8% | 0.058 | 345 | 68.1% | 63.0-72.8 |
| florida-man | 5.5% | 0.055 | 330 | 51.5% | 46.1-56.9 |
| wiki-leaks | 4.3% | 0.043 | 260 | 43.8% | 37.9-49.9 |
| assassination-attempt | 4.2% | 0.042 | 250 | 52.4% | 46.2-58.5 |
| union-worker | 4.1% | 0.041 | 247 | 55.1% | 48.8-61.1 |
| clockwork-elves | 4.0% | 0.040 | 239 | 63.2% | 56.9-69.0 |
| subversive-socialist | 3.9% | 0.039 | 232 | 46.1% | 39.8-52.5 |
| bear | 3.8% | 0.038 | 226 | 44.7% | 38.4-51.2 |
| old-enough-to-vote | 3.6% | 0.036 | 218 | 45.0% | 38.5-51.6 |
| internet-forum-consultant | 3.1% | 0.031 | 187 | 44.9% | 38.0-52.1 |
| purity-tester | 3.0% | 0.030 | 183 | 47.0% | 39.9-54.2 |
| trading-card-scalper | 3.0% | 0.030 | 182 | 49.5% | 42.3-56.7 |
| tv-ad | 3.0% | 0.030 | 178 | 49.4% | 42.2-56.7 |
| hawk | 2.9% | 0.029 | 177 | 45.2% | 38.0-52.6 |
| satan | 2.8% | 0.028 | 169 | 69.2% | 61.9-75.7 |
| coyote | 2.8% | 0.028 | 167 | 52.1% | 44.6-59.5 |
| proxy-pylon | 2.8% | 0.028 | 166 | 45.8% | 38.4-53.4 |
| all-natural-test | 2.5% | 0.025 | 151 | 49.7% | 41.8-57.6 |
| monkey-chimera | 2.5% | 0.025 | 151 | 49.7% | 41.8-57.6 |
| houthi-pirates | 2.5% | 0.025 | 148 | 56.8% | 48.7-64.5 |
| lobbyist | 2.1% | 0.021 | 128 | 53.1% | 44.5-61.6 |
| ai-creative-cosiety | 2.1% | 0.021 | 125 | 52.8% | 44.1-61.3 |
| plane-2-4 | 2.0% | 0.020 | 122 | 50.8% | 42.1-59.5 |
| master-debater | 1.9% | 0.019 | 114 | 47.4% | 38.4-56.5 |
| fox | 1.9% | 0.019 | 113 | 44.2% | 35.4-53.4 |
| book-worm | 1.8% | 0.018 | 109 | 45.9% | 36.8-55.2 |
| operative-paperclip | 1.8% | 0.018 | 108 | 55.6% | 46.2-64.6 |
| asylum-seeker | 1.8% | 0.018 | 106 | 49.1% | 39.7-58.4 |
| feminist | 1.7% | 0.017 | 104 | 51.9% | 42.4-61.3 |
| migrant-worker | 1.6% | 0.015 | 93 | 45.2% | 35.4-55.3 |
| popstar | 1.4% | 0.014 | 82 | 56.1% | 45.3-66.3 |
| macro-plastics | 1.4% | 0.013 | 81 | 38.3% | 28.4-49.2 |
| t-a-r-o-t-w-i-t-c-h | 1.3% | 0.013 | 77 | 35.1% | 25.3-46.2 |
| viking | 1.2% | 0.012 | 70 | 47.1% | 35.9-58.7 |
| think-tank | 1.0% | 0.010 | 58 | 44.8% | 32.7-57.5 |
| god | 0.9% | 0.009 | 56 | 44.6% | 32.4-57.6 |
| antifa | 0.9% | 0.009 | 54 | 55.6% | 42.4-68.0 |
| dove (low conf) | 0.7% | 0.007 | 43 | 53.5% | 38.9-67.5 |
| proletariat (low conf) | 0.6% | 0.006 | 38 | 52.6% | 37.3-67.5 |
| seeing-stone (low conf) | 0.6% | 0.006 | 35 | 48.6% | 33.0-64.4 |
| masons (low conf) | 0.5% | 0.005 | 33 | 39.4% | 24.7-56.3 |
| mail-in-voting (low conf) | 0.4% | 0.004 | 27 | 48.1% | 30.7-66.0 |
| rust-belt-worker (low conf) | 0.4% | 0.004 | 26 | 61.5% | 42.5-77.6 |
| illuminati-initiate (low conf) | 0.4% | 0.004 | 23 | 47.8% | 29.2-67.0 |
| q (low conf) | 0.4% | 0.004 | 23 | 30.4% | 15.6-50.9 |
| vampiric-recycler (low conf) | 0.4% | 0.004 | 23 | 52.2% | 33.0-70.8 |
| anunnaki (low conf) | 0.4% | 0.004 | 22 | 54.5% | 34.7-73.1 |
| exorcist (low conf) | 0.4% | 0.004 | 22 | 50.0% | 30.7-69.3 |
| adderall (low conf) | 0.3% | 0.003 | 19 | 78.9% | 56.7-91.5 |
| alcohol (low conf) | 0.3% | 0.003 | 19 | 47.4% | 27.3-68.3 |
| battle-droid (low conf) | 0.3% | 0.003 | 19 | 47.4% | 27.3-68.3 |
| cartel (low conf) | 0.3% | 0.003 | 19 | 63.2% | 41.0-80.9 |
| fentanyl (low conf) | 0.3% | 0.003 | 19 | 52.6% | 31.7-72.7 |
| moon (low conf) | 0.3% | 0.003 | 19 | 42.1% | 23.1-63.7 |
| phase-end-police (low conf) | 0.3% | 0.003 | 19 | 47.4% | 27.3-68.3 |
| auto-gecko (low conf) | 0.3% | 0.003 | 18 | 44.4% | 24.6-66.3 |
| bat (low conf) | 0.3% | 0.003 | 18 | 55.6% | 33.7-75.4 |
| hyperstition (low conf) | 0.3% | 0.003 | 18 | 83.3% | 60.8-94.2 |
| chemtrails (low conf) | 0.3% | 0.003 | 17 | 29.4% | 13.3-53.1 |
| real-fake-news (low conf) | 0.3% | 0.003 | 17 | 29.4% | 13.3-53.1 |
| crisis-actor (low conf) | 0.3% | 0.003 | 16 | 56.2% | 33.2-76.9 |
| drain-the-swamp (low conf) | 0.3% | 0.003 | 16 | 50.0% | 28.0-72.0 |
| post-birth-abortion (low conf) | 0.3% | 0.003 | 16 | 50.0% | 28.0-72.0 |
| victim-blamer (low conf) | 0.3% | 0.003 | 16 | 62.5% | 38.6-81.5 |
| fast-food (low conf) | 0.2% | 0.003 | 15 | 73.3% | 48.0-89.1 |
| fish-ins (low conf) | 0.2% | 0.003 | 15 | 53.3% | 30.1-75.2 |
| to-the-moon (low conf) | 0.2% | 0.003 | 15 | 60.0% | 35.7-80.2 |
| vaccination-station (low conf) | 0.2% | 0.003 | 15 | 60.0% | 35.7-80.2 |
| m-e-t-a (low conf) | 0.2% | 0.002 | 14 | 21.4% | 7.6-47.6 |
| student-activist (low conf) | 0.2% | 0.002 | 14 | 21.4% | 7.6-47.6 |
| alien (low conf) | 0.2% | 0.002 | 13 | 38.5% | 17.7-64.5 |
| baby-rattler (low conf) | 0.2% | 0.002 | 13 | 53.8% | 29.1-76.8 |
| info-radio-host (low conf) | 0.2% | 0.002 | 13 | 61.5% | 35.5-82.3 |
| weed (low conf) | 0.2% | 0.002 | 13 | 46.2% | 23.2-70.9 |
| deep-state (low conf) | 0.2% | 0.002 | 12 | 41.7% | 19.3-68.0 |
| hollow-earth (low conf) | 0.2% | 0.002 | 12 | 58.3% | 32.0-80.7 |
| mk-ultra (low conf) | 0.2% | 0.002 | 12 | 66.7% | 39.1-86.2 |
| semi-auto-assault-rifle (low conf) | 0.2% | 0.002 | 12 | 25.0% | 8.9-53.2 |
| ai-polycule (low conf) | 0.2% | 0.002 | 11 | 72.7% | 43.4-90.3 |
| music-cultists (low conf) | 0.2% | 0.002 | 11 | 45.5% | 21.3-72.0 |
| synthetic-flock (low conf) | 0.2% | 0.002 | 11 | 36.4% | 15.2-64.6 |
| terrorist (low conf) | 0.2% | 0.002 | 11 | 36.4% | 15.2-64.6 |
| 5g-tower (low conf) | 0.2% | 0.002 | 10 | 80.0% | 49.0-94.3 |
| assassinate (low conf) | 0.2% | 0.002 | 10 | 50.0% | 23.7-76.3 |
| ghostly-grifter (low conf) | 0.2% | 0.002 | 10 | 50.0% | 23.7-76.3 |
| lame-stream-media (low conf) | 0.2% | 0.002 | 10 | 50.0% | 23.7-76.3 |
| private-island-manager (low conf) | 0.2% | 0.002 | 10 | 30.0% | 10.8-60.3 |
| round-earth (low conf) | 0.2% | 0.002 | 10 | 70.0% | 39.7-89.2 |
| russain-bot-farm (low conf) | 0.2% | 0.002 | 10 | 70.0% | 39.7-89.2 |
| tech-bro (low conf) | 0.2% | 0.002 | 10 | 50.0% | 23.7-76.3 |
| ghosts (low conf) | 0.1% | 0.002 | 9 | 33.3% | 12.1-64.6 |
| prophecy (low conf) | 0.1% | 0.002 | 9 | 44.4% | 18.9-73.3 |
| resentment (low conf) | 0.1% | 0.002 | 9 | 44.4% | 18.9-73.3 |
| voter-id (low conf) | 0.1% | 0.002 | 9 | 44.4% | 18.9-73.3 |
| black-bloc (low conf) | 0.1% | 0.001 | 8 | 25.0% | 7.1-59.1 |
| bureaucrat (low conf) | 0.1% | 0.001 | 8 | 12.5% | 2.2-47.1 |
| patriots (low conf) | 0.1% | 0.001 | 8 | 75.0% | 40.9-92.9 |
| red-40 (low conf) | 0.1% | 0.001 | 8 | 37.5% | 13.7-69.4 |
| voter-fraud (low conf) | 0.1% | 0.001 | 8 | 12.5% | 2.2-47.1 |
| adrenochrome (low conf) | 0.1% | 0.001 | 7 | 42.9% | 15.8-75.0 |
| cancel (low conf) | 0.1% | 0.001 | 7 | 57.1% | 25.0-84.2 |
| education-camp (low conf) | 0.1% | 0.001 | 7 | 42.9% | 15.8-75.0 |
| foreign-aid (low conf) | 0.1% | 0.001 | 7 | 42.9% | 15.8-75.0 |
| ice (low conf) | 0.1% | 0.001 | 7 | 28.6% | 8.2-64.1 |
| pride-boys (low conf) | 0.1% | 0.001 | 7 | 42.9% | 15.8-75.0 |
| weather (low conf) | 0.1% | 0.001 | 7 | 28.6% | 8.2-64.1 |
| ban-shrooms (low conf) | 0.1% | 0.001 | 6 | 33.3% | 9.7-70.0 |
| brat (low conf) | 0.1% | 0.001 | 6 | 66.7% | 30.0-90.3 |
| deepfake (low conf) | 0.1% | 0.001 | 6 | 33.3% | 9.7-70.0 |
| ex-ceo (low conf) | 0.1% | 0.001 | 6 | 50.0% | 18.8-81.2 |
| molotov-cocktail (low conf) | 0.1% | 0.001 | 6 | 16.7% | 3.0-56.4 |
| redact (low conf) | 0.1% | 0.001 | 6 | 66.7% | 30.0-90.3 |
| unalive-vest (low conf) | 0.1% | 0.001 | 5 | 40.0% | 11.8-76.9 |
| black-squares-matter (low conf) | 0.1% | 0.001 | 4 | 0.0% | 0.0-49.0 |
| israel (low conf) | 0.1% | 0.001 | 4 | 50.0% | 15.0-85.0 |
| paranoia (low conf) | 0.1% | 0.001 | 4 | 25.0% | 4.6-69.9 |
| pump-and-dump (low conf) | 0.1% | 0.001 | 4 | 50.0% | 15.0-85.0 |
| transition (low conf) | 0.1% | 0.001 | 4 | 25.0% | 4.6-69.9 |
| space-laser (low conf) | 0.1% | 0.001 | 3 | 33.3% | 6.1-79.2 |

## Sorted by WR when bought (n>=50)
| card | buy rate | copies/game | n | WR when bought | 95% CI |
|---|---|---|---|---|---|
| satan | 2.8% | 0.028 | 169 | 69.2% | 61.9-75.7 |
| panther | 5.8% | 0.058 | 345 | 68.1% | 63.0-72.8 |
| clockwork-elves | 4.0% | 0.040 | 239 | 63.2% | 56.9-69.0 |
| freedom-fighter | 7.0% | 0.070 | 419 | 62.3% | 57.6-66.8 |
| ufo | 6.1% | 0.061 | 365 | 61.4% | 56.3-66.2 |
| lizard | 5.9% | 0.059 | 352 | 60.2% | 55.0-65.2 |
| supreme-commander | 7.4% | 0.074 | 446 | 60.1% | 55.5-64.5 |
| insurance-ceo | 7.6% | 0.076 | 454 | 58.6% | 54.0-63.0 |
| houthi-pirates | 2.5% | 0.025 | 148 | 56.8% | 48.7-64.5 |
| popstar | 1.4% | 0.014 | 82 | 56.1% | 45.3-66.3 |
| antifa | 0.9% | 0.009 | 54 | 55.6% | 42.4-68.0 |
| operative-paperclip | 1.8% | 0.018 | 108 | 55.6% | 46.2-64.6 |
| unhoused | 7.3% | 0.073 | 438 | 55.5% | 50.8-60.1 |
| union-worker | 4.1% | 0.041 | 247 | 55.1% | 48.8-61.1 |
| state-assigned-body | 7.8% | 0.077 | 465 | 54.4% | 49.9-58.9 |
| lobbyist | 2.1% | 0.021 | 128 | 53.1% | 44.5-61.6 |
| ai-creative-cosiety | 2.1% | 0.021 | 125 | 52.8% | 44.1-61.3 |
| assassination-attempt | 4.2% | 0.042 | 250 | 52.4% | 46.2-58.5 |
| wall-street-wolf | 6.2% | 0.062 | 371 | 52.3% | 47.2-57.3 |
| operative | 6.2% | 0.062 | 374 | 52.1% | 47.1-57.2 |
| coyote | 2.8% | 0.028 | 167 | 52.1% | 44.6-59.5 |
| bull | 7.7% | 0.077 | 460 | 52.0% | 47.4-56.5 |
| feminist | 1.7% | 0.017 | 104 | 51.9% | 42.4-61.3 |
| florida-man | 5.5% | 0.055 | 330 | 51.5% | 46.1-56.9 |
| plane-2-4 | 2.0% | 0.020 | 122 | 50.8% | 42.1-59.5 |
| ufc-announcer | 7.5% | 0.075 | 451 | 50.8% | 46.2-55.4 |
| blonde | 10.0% | 0.100 | 599 | 50.4% | 46.4-54.4 |
| all-natural-test | 2.5% | 0.025 | 151 | 49.7% | 41.8-57.6 |
| monkey-chimera | 2.5% | 0.025 | 151 | 49.7% | 41.8-57.6 |
| self-insert | 6.2% | 0.062 | 371 | 49.6% | 44.5-54.7 |
| trading-card-scalper | 3.0% | 0.030 | 182 | 49.5% | 42.3-56.7 |
| chinese-businessman | 7.5% | 0.075 | 453 | 49.4% | 44.9-54.0 |
| tv-ad | 3.0% | 0.030 | 178 | 49.4% | 42.2-56.7 |
| dd | 7.6% | 0.076 | 458 | 49.1% | 44.6-53.7 |
| luigi | 7.1% | 0.071 | 428 | 49.1% | 44.4-53.8 |
| asylum-seeker | 1.8% | 0.018 | 106 | 49.1% | 39.7-58.4 |
| mafia-for-hire | 7.1% | 0.071 | 426 | 48.8% | 44.1-53.6 |
| gay-frogs | 5.8% | 0.058 | 349 | 48.1% | 42.9-53.4 |
| inside-trader | 6.1% | 0.061 | 367 | 47.4% | 42.4-52.5 |
| master-debater | 1.9% | 0.019 | 114 | 47.4% | 38.4-56.5 |
| viking | 1.2% | 0.012 | 70 | 47.1% | 35.9-58.7 |
| purity-tester | 3.0% | 0.030 | 183 | 47.0% | 39.9-54.2 |
| subversive-socialist | 3.9% | 0.039 | 232 | 46.1% | 39.8-52.5 |
| book-worm | 1.8% | 0.018 | 109 | 45.9% | 36.8-55.2 |
| proxy-pylon | 2.8% | 0.028 | 166 | 45.8% | 38.4-53.4 |
| victim | 5.8% | 0.058 | 346 | 45.7% | 40.5-50.9 |
| hawk | 2.9% | 0.029 | 177 | 45.2% | 38.0-52.6 |
| migrant-worker | 1.6% | 0.015 | 93 | 45.2% | 35.4-55.3 |
| old-enough-to-vote | 3.6% | 0.036 | 218 | 45.0% | 38.5-51.6 |
| internet-forum-consultant | 3.1% | 0.031 | 187 | 44.9% | 38.0-52.1 |
| think-tank | 1.0% | 0.010 | 58 | 44.8% | 32.7-57.5 |
| bear | 3.8% | 0.038 | 226 | 44.7% | 38.4-51.2 |
| god | 0.9% | 0.009 | 56 | 44.6% | 32.4-57.6 |
| fox | 1.9% | 0.019 | 113 | 44.2% | 35.4-53.4 |
| wiki-leaks | 4.3% | 0.043 | 260 | 43.8% | 37.9-49.9 |
| macro-plastics | 1.4% | 0.013 | 81 | 38.3% | 28.4-49.2 |
| t-a-r-o-t-w-i-t-c-h | 1.3% | 0.013 | 77 | 35.1% | 25.3-46.2 |

## Never bought
(none)
