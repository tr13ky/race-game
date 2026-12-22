# Card pair synergy, dedicated measurement (2026-12-21)

Games: 134506 (champion vs champion, net-only, temp 0, search off, no gene, VP 12, every game seat-swapped on the same seed). Round 1: 3 game pairs for all 9,591 pairs. Rounds 2-3 were first run with an earlier model variant that also gave interaction terms to the opponent-side pair (collinear in cheap-cost groups); they were redone with the final model: round 2: +12 game pairs for top/bottom 5% and most uncertain 5% of pairs (selected on the all-data fit, which includes the earlier extra games); round 3: +20 game pairs for the top/bottom 50. All games from every round are pooled in the final fit.

Method: for each unordered shop pair {X,Y} (139 shop cards, 9,591 pairs) player P starts with X+Y added to its deck (11 cards); the opponent gets X',Y' with the same costs (random per game pair, sharing no card with P). Logistic model, outcome = P wins: logit = intercept + seat + sum(card values of P's cards) - sum(card values of opponent's cards) + interaction(P's pair); opponent-side pairs get no interaction term, light uniform L2 (lambda 0.5 on cards, 1.0 on pair interactions), no card-trait priors. Values are logits (1.0 ~ 23 pts of win prob near 50%). Interaction = effect of holding the two together beyond the sum of their individual values. CI = estimate +-1.96 se (se from the penalised Hessian, pair-pair coupling approximated by its diagonal; slightly optimistic).

Caveats: the champion's play style shapes results (cards it plays badly look weak, mirror only); estimates are shrunk toward 0 by the L2 (rarely-sampled pairs mostly); rounds 2-3 resample the extreme/uncertain pairs chosen from round-1 estimates so the pooled top/bottom lists carry some selection bias (winner's curse), reduced because the extra games are fresh; with few games per pair most single interactions have wide CIs, so trust the z column and the pooled patterns more than any single rank. WR is the raw win rate of P over games where it held the pair, averaged over both seats, with the opponent's random same-cost cards.

## Card base values

| card | value | se |
|---|---|---|
**Top 15**

| insurance-ceo | +1.642 | 0.198 |
| satan | +1.130 | 0.503 |
| blonde | +1.128 | 0.233 |
| unhoused | +1.106 | 0.198 |
| state-assigned-body | +1.031 | 0.197 |
| bull | +0.984 | 0.272 |
| freedom-fighter | +0.955 | 0.272 |
| lizard | +0.933 | 0.405 |
| ufc-announcer | +0.914 | 0.197 |
| assassination-attempt | +0.908 | 0.197 |
| luigi | +0.852 | 0.197 |
| supreme-commander | +0.847 | 0.272 |
| inside-trader | +0.840 | 0.272 |
| dd | +0.791 | 0.197 |
| rust-belt-worker | +0.708 | 0.197 |

**Bottom 15**

| card | value | se |
|---|---|---|
| ghosts | -1.731 | 0.406 |
| assassinate | -1.375 | 0.199 |
| battle-droid | -1.299 | 0.198 |
| redact | -1.284 | 0.233 |
| mail-in-voting | -1.243 | 0.198 |
| private-island-manager | -1.182 | 0.198 |
| ban-shrooms | -1.127 | 0.233 |
| deep-state | -1.125 | 0.198 |
| post-birth-abortion | -1.108 | 0.198 |
| alien | -0.954 | 0.198 |
| transition | -0.877 | 0.197 |
| semi-auto-assault-rifle | -0.860 | 0.197 |
| voter-fraud | -0.792 | 0.232 |
| russain-bot-farm | -0.729 | 0.198 |
| space-laser | -0.650 | 0.197 |

## Top 25 synergies
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| popstar + self-insert | 94 | +1.277 | [+0.74, +1.82] | 0.819 |
| ghosts + god | 94 | +1.096 | [+0.52, +1.67] | 0.160 |
| exorcist + satan | 94 | +1.002 | [+0.44, +1.57] | 0.830 |
| pump-and-dump + union-worker | 70 | +0.975 | [+0.39, +1.56] | 0.800 |
| insurance-ceo + lobbyist | 94 | +0.931 | [+0.28, +1.58] | 0.904 |
| hyperstition + music-cultists | 70 | +0.923 | [+0.36, +1.49] | 0.757 |
| panther + tv-ad | 110 | +0.919 | [+0.33, +1.51] | 0.891 |
| mafia-for-hire + moon | 70 | +0.901 | [+0.25, +1.55] | 0.857 |
| insurance-ceo + wiki-leaks | 94 | +0.882 | [+0.04, +1.73] | 0.957 |
| round-earth + ufc-announcer | 30 | +0.873 | [+0.03, +1.71] | 0.800 |
| adrenochrome + ufo | 70 | +0.867 | [+0.32, +1.41] | 0.729 |
| ai-creative-cosiety + voter-id | 54 | +0.863 | [+0.26, +1.46] | 0.667 |
| crisis-actor + education-camp | 54 | +0.859 | [+0.30, +1.42] | 0.611 |
| 5g-tower + ghosts | 30 | +0.856 | [+0.06, +1.65] | 0.300 |
| cartel + god | 30 | +0.848 | [+0.11, +1.59] | 0.333 |
| lobbyist + pride-boys | 30 | +0.848 | [+0.13, +1.57] | 0.667 |
| feminist + ufo | 30 | +0.844 | [-0.14, +1.83] | 0.900 |
| info-radio-host + round-earth | 54 | +0.840 | [+0.25, +1.43] | 0.648 |
| ban-shrooms + illuminati-initiate | 30 | +0.837 | [+0.13, +1.55] | 0.500 |
| insurance-ceo + q | 30 | +0.832 | [-0.13, +1.79] | 0.900 |
| proletariat + resentment | 30 | +0.826 | [+0.06, +1.59] | 0.733 |
| operative + ufc-announcer | 54 | +0.825 | [+0.04, +1.61] | 0.889 |
| blonde + insurance-ceo | 30 | +0.823 | [-0.64, +2.29] | 1.000 |
| hyperstition + mk-ultra | 94 | +0.823 | [+0.33, +1.31] | 0.702 |
| ai-polycule + transition | 30 | +0.821 | [+0.05, +1.59] | 0.367 |

## Top 25 anti-synergies
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| panther + self-insert | 94 | -1.291 | [-1.74, -0.84] | 0.457 |
| ban-shrooms + private-island-manager | 70 | -1.104 | [-2.11, -0.10] | 0.029 |
| clockwork-elves + panther | 70 | -1.004 | [-1.53, -0.48] | 0.657 |
| adrenochrome + post-birth-abortion | 94 | -0.967 | [-1.75, -0.18] | 0.053 |
| self-insert + supreme-commander | 70 | -0.957 | [-1.46, -0.45] | 0.557 |
| assassination-attempt + weather | 70 | -0.955 | [-1.47, -0.44] | 0.543 |
| anunnaki + self-insert | 94 | -0.943 | [-1.43, -0.45] | 0.245 |
| lizard + satan | 94 | -0.919 | [-1.44, -0.39] | 0.755 |
| cartel + mafia-for-hire | 70 | -0.914 | [-1.47, -0.36] | 0.343 |
| antifa + battle-droid | 30 | -0.893 | [-1.94, +0.16] | 0.067 |
| ghosts + weather | 30 | -0.892 | [-1.94, +0.15] | 0.067 |
| battle-droid + semi-auto-assault-rifle | 54 | -0.892 | [-1.93, +0.14] | 0.037 |
| gay-frogs + wiki-leaks | 54 | -0.889 | [-1.45, -0.33] | 0.556 |
| plane-2-4 + weed | 54 | -0.878 | [-1.45, -0.31] | 0.352 |
| semi-auto-assault-rifle + voter-id | 70 | -0.874 | [-1.61, -0.14] | 0.100 |
| ice + self-insert | 30 | -0.871 | [-1.64, -0.10] | 0.267 |
| israel + resentment | 30 | -0.871 | [-1.78, +0.04] | 0.133 |
| houthi-pirates + phase-end-police | 30 | -0.864 | [-1.79, +0.06] | 0.133 |
| q + rust-belt-worker | 30 | -0.864 | [-1.61, -0.12] | 0.300 |
| freedom-fighter + union-worker | 54 | -0.854 | [-1.43, -0.28] | 0.611 |
| inside-trader + round-earth | 30 | -0.852 | [-1.60, -0.10] | 0.467 |
| fish-ins + god | 30 | -0.851 | [-2.05, +0.34] | 0.033 |
| assassinate + fish-ins | 54 | -0.849 | [-1.72, +0.02] | 0.074 |
| blonde + ice | 30 | -0.844 | [-1.57, -0.12] | 0.400 |
| battle-droid + private-island-manager | 94 | -0.842 | [-1.77, +0.08] | 0.032 |

## Drug cards

### alcohol (base value +0.025 +- 0.708)
Best partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| alcohol + battle-droid | 6 | +0.763 | [-0.65, +2.17] | 0.333 |
| alcohol + masons | 30 | +0.695 | [-0.04, +1.43] | 0.567 |
| alcohol + florida-man | 30 | +0.631 | [-0.15, +1.41] | 0.733 |
| alcohol + operative-paperclip | 6 | +0.631 | [-0.74, +2.00] | 0.833 |
| alcohol + brat | 6 | +0.603 | [-0.66, +1.86] | 0.667 |

Worst partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| alcohol + music-cultists | 6 | -0.702 | [-2.03, +0.62] | 0.167 |
| alcohol + purity-tester | 30 | -0.681 | [-1.39, +0.03] | 0.467 |
| alcohol + mail-in-voting | 6 | -0.639 | [-1.89, +0.61] | 0.333 |
| alcohol + ufc-announcer | 6 | -0.625 | [-1.90, +0.65] | 0.500 |
| alcohol + t-a-r-o-t-w-i-t-c-h | 30 | -0.597 | [-1.31, +0.11] | 0.500 |

alcohol + fentanyl: interaction +0.200 +- 0.667, n=6, WR 0.333

alcohol + weed: interaction +0.541 +- 0.372, n=30, WR 0.700

### adderall (base value +0.439 +- 0.708)
Best partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| adderall + foreign-aid | 6 | +0.655 | [-0.69, +1.99] | 0.833 |
| adderall + synthetic-flock | 30 | +0.620 | [-0.29, +1.53] | 0.867 |
| adderall + victim | 30 | +0.610 | [-0.30, +1.52] | 0.867 |
| adderall + to-the-moon | 30 | +0.554 | [-0.23, +1.34] | 0.767 |
| adderall + inside-trader | 30 | +0.528 | [-0.46, +1.51] | 0.900 |

Worst partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| adderall + patriots | 6 | -0.719 | [-1.99, +0.55] | 0.333 |
| adderall + old-enough-to-vote | 6 | -0.717 | [-1.97, +0.54] | 0.333 |
| adderall + alien | 30 | -0.698 | [-1.49, +0.10] | 0.233 |
| adderall + moon | 70 | -0.683 | [-1.19, -0.17] | 0.657 |
| adderall + operative | 6 | -0.678 | [-1.94, +0.59] | 0.333 |

adderall + alcohol: interaction -0.459 +- 0.359, n=30, WR 0.600

adderall + fentanyl: interaction -0.163 +- 0.356, n=30, WR 0.400

adderall + weed: interaction -0.202 +- 0.667, n=6, WR 0.667

### fentanyl (base value -0.549 +- 0.708)
Best partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| fentanyl + migrant-worker | 6 | +0.738 | [-0.56, +2.04] | 0.500 |
| fentanyl + operative-paperclip | 6 | +0.653 | [-0.62, +1.93] | 0.667 |
| fentanyl + foreign-aid | 6 | +0.639 | [-0.65, +1.93] | 0.500 |
| 5g-tower + fentanyl | 6 | +0.619 | [-0.67, +1.91] | 0.667 |
| fentanyl + unalive-vest | 6 | +0.582 | [-0.74, +1.90] | 0.500 |

Worst partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| assassinate + fentanyl | 30 | -0.662 | [-1.90, +0.57] | 0.033 |
| clockwork-elves + fentanyl | 6 | -0.661 | [-1.91, +0.59] | 0.333 |
| fentanyl + gay-frogs | 6 | -0.659 | [-1.98, +0.67] | 0.167 |
| assassination-attempt + fentanyl | 6 | -0.629 | [-1.89, +0.63] | 0.333 |
| fentanyl + q | 30 | -0.578 | [-1.48, +0.32] | 0.133 |

fentanyl + weed: interaction +0.068 +- 0.378, n=30, WR 0.300

### weed (base value +0.086 +- 0.708)
Best partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| viking + weed | 30 | +0.731 | [+0.00, +1.46] | 0.667 |
| feminist + weed | 6 | +0.722 | [-0.60, +2.05] | 0.833 |
| proletariat + weed | 30 | +0.714 | [-0.10, +1.53] | 0.800 |
| ghostly-grifter + weed | 30 | +0.645 | [-0.16, +1.45] | 0.767 |
| victim + weed | 30 | +0.638 | [-0.13, +1.41] | 0.700 |

Worst partners:
| pair | n games as P | interaction | ~95% CI | WR of P |
|---|---|---|---|---|
| plane-2-4 + weed | 54 | -0.878 | [-1.45, -0.31] | 0.352 |
| macro-plastics + weed | 54 | -0.762 | [-1.36, -0.17] | 0.333 |
| trading-card-scalper + weed | 30 | -0.721 | [-1.48, +0.04] | 0.333 |
| ice + weed | 30 | -0.671 | [-1.47, +0.13] | 0.233 |
| satan + weed | 30 | -0.604 | [-1.35, +0.14] | 0.633 |
