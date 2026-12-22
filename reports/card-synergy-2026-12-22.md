# Card value and pair synergy (free-card games)

Source: `C:/Users/colin/AppData/Local/Temp/claude/s/427321349385/scratchpad/strong_pairs.jsonl`. Games used: 177425 (170249 pair-mode, 7176 single-mode). Orientation: outcome is the win of the seat holding card A / pair P. Penalised logistic fit, lam_card=2.0, lam_pair=8.0, interaction terms for pairs with >= 10 games (6355 terms). Values are logits (1.0 ~ +25 pts win prob near 50%).

Raw P-side winrate by opponent type: mirror 0.507 (n=134506), self 0.503 (n=42919). Seat coefficient +0.014, intercept +0.001.

## Coverage

Total possible shop pairs: 9591.

| games per pair | pairs assigned as P | pairs seen on either side |
|---|---|---|
| >= 1 | 9591 (100.0%) | 9591 (100.0%) |
| >= 10 | 6355 (66.3%) | 9567 (99.7%) |
| >= 30 | 2819 (29.4%) | 5104 (53.2%) |

Distinct cards seen: 139.

## Card values (logit effect of holding the card, vs same-cost opponent card)

### Top 20

| card | value | se | games |
|---|---|---|---|
| insurance-ceo | +1.603 | 0.103 | 6158 |
| blonde | +1.087 | 0.119 | 5095 |
| unhoused | +1.068 | 0.102 | 5086 |
| satan | +1.054 | 0.243 | 4105 |
| state-assigned-body | +1.004 | 0.102 | 5266 |
| bull | +0.954 | 0.138 | 4945 |
| freedom-fighter | +0.940 | 0.138 | 4792 |
| lizard | +0.915 | 0.203 | 6553 |
| ufc-announcer | +0.843 | 0.102 | 5420 |
| inside-trader | +0.829 | 0.138 | 4860 |
| assassination-attempt | +0.813 | 0.102 | 5108 |
| luigi | +0.798 | 0.102 | 5131 |
| dd | +0.765 | 0.102 | 4811 |
| supreme-commander | +0.761 | 0.138 | 4629 |
| ufo | +0.704 | 0.203 | 5701 |
| rust-belt-worker | +0.686 | 0.102 | 5205 |
| moon | +0.684 | 0.119 | 4848 |
| panther | +0.624 | 0.203 | 6777 |
| wiki-leaks | +0.605 | 0.119 | 4605 |
| ai-creative-cosiety | +0.591 | 0.102 | 5063 |

### Bottom 20

| card | value | se | games |
|---|---|---|---|
| ghosts | -1.701 | 0.204 | 6661 |
| assassinate | -1.352 | 0.103 | 5197 |
| redact | -1.213 | 0.119 | 5447 |
| battle-droid | -1.161 | 0.102 | 5553 |
| private-island-manager | -1.154 | 0.102 | 5535 |
| mail-in-voting | -1.095 | 0.102 | 5227 |
| ban-shrooms | -1.085 | 0.119 | 5264 |
| deep-state | -0.994 | 0.102 | 5408 |
| post-birth-abortion | -0.989 | 0.102 | 5161 |
| alien | -0.986 | 0.102 | 5150 |
| transition | -0.834 | 0.102 | 5010 |
| semi-auto-assault-rifle | -0.796 | 0.102 | 4994 |
| voter-fraud | -0.731 | 0.119 | 4786 |
| russain-bot-farm | -0.675 | 0.102 | 4762 |
| q | -0.649 | 0.138 | 4801 |
| adrenochrome | -0.642 | 0.118 | 5134 |
| ice | -0.600 | 0.138 | 4712 |
| space-laser | -0.589 | 0.102 | 5165 |
| ai-polycule | -0.588 | 0.119 | 4731 |
| cartel | -0.569 | 0.203 | 5812 |

## Pair synergy (interaction beyond the sum of the two card values; logit)

### Top positive (25)

| pair | synergy | se | z | games |
|---|---|---|---|---|
| popstar + self-insert | +0.891 | 0.205 | +4.3 | 100 |
| panther + tv-ad | +0.646 | 0.216 | +3.0 | 115 |
| exorcist + satan | +0.626 | 0.207 | +3.0 | 97 |
| hyperstition + mk-ultra | +0.594 | 0.198 | +3.0 | 98 |
| pump-and-dump + union-worker | +0.578 | 0.218 | +2.7 | 74 |
| hyperstition + music-cultists | +0.574 | 0.215 | +2.7 | 73 |
| ghosts + god | +0.572 | 0.238 | +2.4 | 98 |
| adrenochrome + ufo | +0.557 | 0.210 | +2.7 | 77 |
| cartel + purity-tester | +0.539 | 0.227 | +2.4 | 56 |
| mafia-for-hire + moon | +0.537 | 0.230 | +2.3 | 74 |
| insurance-ceo + lobbyist | +0.532 | 0.228 | +2.3 | 95 |
| hollow-earth + ufc-announcer | +0.518 | 0.227 | +2.3 | 55 |
| hollow-earth + satan | +0.508 | 0.229 | +2.2 | 60 |
| info-radio-host + round-earth | +0.502 | 0.228 | +2.2 | 57 |
| clockwork-elves + m-e-t-a | +0.502 | 0.217 | +2.3 | 72 |
| 5g-tower + ghosts | +0.484 | 0.278 | +1.7 | 34 |
| florida-man + victim | +0.480 | 0.220 | +2.2 | 71 |
| m-e-t-a + plane-2-4 | +0.480 | 0.191 | +2.5 | 99 |
| rust-belt-worker + voter-fraud | +0.466 | 0.225 | +2.1 | 58 |
| battle-droid + satan | +0.460 | 0.225 | +2.0 | 57 |
| insurance-ceo + wiki-leaks | +0.459 | 0.261 | +1.8 | 96 |
| proletariat + resentment | +0.455 | 0.255 | +1.8 | 35 |
| crisis-actor + education-camp | +0.455 | 0.220 | +2.1 | 57 |
| clockwork-elves + molotov-cocktail | +0.454 | 0.213 | +2.1 | 72 |
| coyote + victim | +0.449 | 0.230 | +2.0 | 71 |

### Top negative (25)

| pair | synergy | se | z | games |
|---|---|---|---|---|
| panther + self-insert | -0.979 | 0.191 | -5.1 | 96 |
| anunnaki + self-insert | -0.759 | 0.198 | -3.8 | 95 |
| lizard + satan | -0.656 | 0.214 | -3.1 | 98 |
| self-insert + supreme-commander | -0.603 | 0.212 | -2.8 | 72 |
| assassination-attempt + weather | -0.558 | 0.210 | -2.7 | 75 |
| ex-ceo + m-e-t-a | -0.539 | 0.198 | -2.7 | 96 |
| gay-frogs + wiki-leaks | -0.518 | 0.225 | -2.3 | 56 |
| plane-2-4 + weed | -0.516 | 0.221 | -2.3 | 56 |
| adrenochrome + post-birth-abortion | -0.516 | 0.247 | -2.1 | 98 |
| bureaucrat + victim | -0.516 | 0.222 | -2.3 | 59 |
| semi-auto-assault-rifle + voter-id | -0.513 | 0.248 | -2.1 | 73 |
| ai-creative-cosiety + asylum-seeker | -0.509 | 0.248 | -2.1 | 38 |
| assassination-attempt + god | -0.507 | 0.223 | -2.3 | 60 |
| book-worm + clockwork-elves | -0.497 | 0.314 | -1.6 | 12 |
| cartel + mafia-for-hire | -0.493 | 0.218 | -2.3 | 72 |
| israel + resentment | -0.492 | 0.274 | -1.8 | 33 |
| freedom-fighter + union-worker | -0.488 | 0.230 | -2.1 | 60 |
| satan + unhoused | -0.478 | 0.223 | -2.1 | 95 |
| clockwork-elves + panther | -0.477 | 0.219 | -2.2 | 72 |
| antifa + redact | -0.475 | 0.246 | -1.9 | 73 |
| satan + supreme-commander | -0.467 | 0.242 | -1.9 | 57 |
| hawk + ufc-announcer | -0.467 | 0.227 | -2.1 | 56 |
| inside-trader + round-earth | -0.465 | 0.265 | -1.8 | 32 |
| ban-shrooms + private-island-manager | -0.464 | 0.278 | -1.7 | 71 |
| adderall + moon | -0.462 | 0.214 | -2.2 | 72 |

