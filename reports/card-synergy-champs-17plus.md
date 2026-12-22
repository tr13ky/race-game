# Card pair synergy, champions promoted since cycle 17

Games: 96024 used (96024 played; games with no winner or hung are dropped). Champions: 644, 714, 749, 854, 1099, 1204, 1379, 1449. Each game pair picks one champion uniformly (seeded); it plays both seats. Net-only, temp 0, search off, no gene, VP 12, seat-swapped on the same seed. 5 game-pair jobs hit the 60 s timeout and were skipped (they match the known recursion-hang pattern in reports/game-hangs-2026-12-21.md; not re-diagnosed).

Method: round 1 = 3 game pairs for every unordered pair of 139 shop cards; round 2 = +12 game pairs for the top/bottom 5% and most uncertain 5% of pairs; round 3 = +20 game pairs for the top/bottom 50. Player P's deck gets X+Y; the opponent gets two same-cost cards sharing none of X, Y. Logistic fit: logit P(P wins) = intercept + seat + card values of P - card values of opponent + interaction of P's pair; uniform light L2 (0.5 cards, 1.0 pairs), no trait priors. Values are logits (1.0 is about 23 win-prob points near 50%). z = estimate / se.

Caveats: measures these champions' play only (mirror); estimates are shrunk toward 0; the two games of a seat swap are treated as independent and the Hessian se is approximate, so CIs are somewhat optimistic; pairs picked for extra games carry some winner's-curse bias; 9,591 pairs are tested, so many |z| of 2-3 arise by chance. WR of P is the raw win rate while holding the pair against random same-cost cards. Cost groups with few cards (including 0-cost drugs) have few possible opponent cards, so their base values are less certain.

## Sanity check: P win rate by champion

| champion iter | games | P win rate | seat-0 win rate |
|---|---|---|---|
| 644 | 11910 | 0.506 | 0.496 |
| 714 | 12172 | 0.506 | 0.503 |
| 749 | 11892 | 0.501 | 0.506 |
| 854 | 11824 | 0.503 | 0.499 |
| 1099 | 12198 | 0.494 | 0.506 |
| 1204 | 12028 | 0.501 | 0.503 |
| 1379 | 11856 | 0.498 | 0.505 |
| 1449 | 12144 | 0.498 | 0.505 |

Expected: near 0.5, since P and the opponent get same-cost cards. Decks not 11 cards: 0 games.

## Coverage

| games per pair (as P) | pairs | share of 9,591 |
|---|---|---|
| >= 1 | 9591 | 100.0% |
| >= 6 | 9589 | 100.0% |
| >= 20 | 1442 | 15.0% |
| >= 30 | 1439 | 15.0% |
| >= 60 | 95 | 1.0% |

## Card base values: top 20

| card | value | se | games |
|---|---|---|---|
| insurance-ceo | +1.548 | 0.201 | 3848 |
| blonde | +1.248 | 0.235 | 2912 |
| state-assigned-body | +1.104 | 0.200 | 2928 |
| freedom-fighter | +1.058 | 0.273 | 3196 |
| unhoused | +1.046 | 0.199 | 3036 |
| satan | +0.982 | 0.516 | 1404 |
| inside-trader | +0.940 | 0.274 | 2956 |
| bull | +0.928 | 0.273 | 2970 |
| lizard | +0.924 | 0.408 | 3150 |
| ufo | +0.853 | 0.408 | 3406 |
| ufc-announcer | +0.814 | 0.199 | 2660 |
| luigi | +0.805 | 0.200 | 2782 |
| assassination-attempt | +0.796 | 0.199 | 2498 |
| supreme-commander | +0.769 | 0.273 | 2912 |
| book-worm | +0.761 | 0.273 | 2938 |
| plane-2-4 | +0.709 | 0.199 | 2824 |
| dd | +0.708 | 0.199 | 2790 |
| wiki-leaks | +0.701 | 0.234 | 2788 |
| drain-the-swamp | +0.687 | 0.273 | 2548 |
| rust-belt-worker | +0.661 | 0.199 | 2704 |

## Card base values: bottom 20

| card | value | se | games |
|---|---|---|---|
| ghosts | -1.757 | 0.409 | 3890 |
| assassinate | -1.730 | 0.201 | 3508 |
| redact | -1.153 | 0.234 | 3356 |
| private-island-manager | -1.041 | 0.200 | 3212 |
| alien | -1.029 | 0.200 | 2924 |
| ban-shrooms | -0.963 | 0.234 | 2612 |
| deep-state | -0.920 | 0.200 | 2804 |
| voter-fraud | -0.840 | 0.234 | 2642 |
| semi-auto-assault-rifle | -0.816 | 0.199 | 2872 |
| transition | -0.810 | 0.199 | 2806 |
| mail-in-voting | -0.808 | 0.199 | 2866 |
| battle-droid | -0.798 | 0.199 | 2898 |
| cartel | -0.781 | 0.407 | 2928 |
| bat | -0.690 | 0.199 | 2828 |
| q | -0.689 | 0.273 | 2888 |
| ice | -0.661 | 0.273 | 2810 |
| fish-ins | -0.643 | 0.273 | 2734 |
| space-laser | -0.640 | 0.199 | 2842 |
| masons | -0.637 | 0.408 | 2954 |
| russain-bot-farm | -0.633 | 0.199 | 2758 |

Interaction rankings use pairs with n >= 20 games (1442 pairs; the rest were not selected for more games).

## Top 25 synergies
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| cancel + ufo | 70 | +1.225 | [+0.47, +1.98] | +3.2 | 0.914 |
| panther + tv-ad | 70 | +1.195 | [+0.47, +1.92] | +3.2 | 0.900 |
| self-insert + unhoused | 70 | +1.150 | [+0.46, +1.84] | +3.3 | 0.886 |
| adderall + assassinate | 70 | +0.971 | [+0.46, +1.48] | +3.7 | 0.514 |
| dd + inside-trader | 30 | +0.883 | [-0.31, +2.08] | +1.4 | 0.967 |
| black-bloc + unhoused | 30 | +0.869 | [+0.01, +1.73] | +2.0 | 0.833 |
| education-camp + popstar | 30 | +0.868 | [+0.13, +1.61] | +2.3 | 0.633 |
| freedom-fighter + pump-and-dump | 30 | +0.865 | [-0.04, +1.77] | +1.9 | 0.867 |
| fox + moon | 30 | +0.859 | [-0.10, +1.82] | +1.8 | 0.900 |
| chemtrails + panther | 70 | +0.858 | [+0.30, +1.42] | +3.0 | 0.743 |
| self-insert + to-the-moon | 30 | +0.856 | [+0.09, +1.62] | +2.2 | 0.733 |
| blonde + chinese-businessman | 30 | +0.855 | [-0.34, +2.05] | +1.4 | 0.967 |
| auto-gecko + israel | 30 | +0.855 | [+0.10, +1.61] | +2.2 | 0.667 |
| info-radio-host + state-assigned-body | 30 | +0.851 | [-0.00, +1.70] | +2.0 | 0.833 |
| luigi + weed | 30 | +0.849 | [-0.02, +1.72] | +1.9 | 0.833 |
| gay-frogs + supreme-commander | 30 | +0.848 | [-0.12, +1.81] | +1.7 | 0.900 |
| m-e-t-a + phase-end-police | 30 | +0.839 | [+0.12, +1.56] | +2.3 | 0.533 |
| ai-creative-cosiety + russain-bot-farm | 30 | +0.836 | [+0.05, +1.63] | +2.1 | 0.733 |
| real-fake-news + voter-id | 70 | +0.831 | [+0.31, +1.35] | +3.2 | 0.429 |
| ghostly-grifter + panther | 30 | +0.828 | [-0.09, +1.74] | +1.8 | 0.833 |
| student-activist + weed | 30 | +0.824 | [+0.04, +1.61] | +2.1 | 0.733 |
| all-natural-test + m-e-t-a | 70 | +0.822 | [+0.31, +1.34] | +3.1 | 0.514 |
| round-earth + semi-auto-assault-rifle | 30 | +0.821 | [+0.04, +1.61] | +2.0 | 0.400 |
| feminist + freedom-fighter | 30 | +0.821 | [-0.11, +1.75] | +1.7 | 0.867 |
| auto-gecko + weed | 30 | +0.820 | [+0.10, +1.54] | +2.2 | 0.633 |

## Top 25 anti-synergies
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| alien + private-island-manager | 70 | -1.605 | [-2.67, -0.54] | -3.0 | 0.014 |
| panther + self-insert | 70 | -1.475 | [-2.01, -0.95] | -5.5 | 0.443 |
| lizard + self-insert | 70 | -1.459 | [-1.98, -0.94] | -5.5 | 0.414 |
| cartel + panther | 70 | -1.274 | [-1.83, -0.72] | -4.5 | 0.329 |
| self-insert + ufo | 70 | -1.087 | [-1.61, -0.56] | -4.0 | 0.600 |
| red-40 + redact | 70 | -1.076 | [-1.87, -0.28] | -2.6 | 0.071 |
| houthi-pirates + mk-ultra | 70 | -1.041 | [-1.62, -0.46] | -3.5 | 0.229 |
| bull + satan | 70 | -1.040 | [-1.58, -0.49] | -3.7 | 0.629 |
| prophecy + proxy-pylon | 70 | -0.954 | [-1.50, -0.41] | -3.4 | 0.314 |
| redact + space-laser | 70 | -0.951 | [-1.81, -0.10] | -2.2 | 0.057 |
| assassinate + m-e-t-a | 30 | -0.942 | [-2.13, +0.24] | -1.6 | 0.033 |
| private-island-manager + semi-auto-assault-rifle | 30 | -0.924 | [-2.11, +0.26] | -1.5 | 0.033 |
| anunnaki + redact | 30 | -0.916 | [-1.97, +0.14] | -1.7 | 0.067 |
| alien + paranoia | 30 | -0.916 | [-1.99, +0.16] | -1.7 | 0.067 |
| dd + state-assigned-body | 30 | -0.911 | [-1.69, -0.14] | -2.3 | 0.667 |
| assassinate + private-island-manager | 30 | -0.900 | [-2.34, +0.54] | -1.2 | 0.000 |
| plane-2-4 + wiki-leaks | 30 | -0.889 | [-1.62, -0.16] | -2.4 | 0.567 |
| panther + ufo | 30 | -0.883 | [-1.76, -0.00] | -2.0 | 0.767 |
| alien + houthi-pirates | 30 | -0.878 | [-1.94, +0.18] | -1.6 | 0.067 |
| self-insert + unalive-vest | 30 | -0.874 | [-1.68, -0.07] | -2.1 | 0.200 |
| phase-end-police + self-insert | 30 | -0.865 | [-1.68, -0.05] | -2.1 | 0.200 |
| exorcist + round-earth | 30 | -0.863 | [-1.76, +0.03] | -1.9 | 0.133 |
| bear + self-insert | 70 | -0.861 | [-1.37, -0.36] | -3.3 | 0.500 |
| luigi + wiki-leaks | 70 | -0.852 | [-1.38, -0.32] | -3.1 | 0.643 |
| master-debater + proletariat | 30 | -0.848 | [-1.58, -0.12] | -2.3 | 0.400 |

## Drug cards

Partner lists include all pairs; small-n rows are very noisy.

### alcohol (base value +0.026, se 0.709)
Best partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| alcohol + music-cultists | 6 | +0.834 | [-0.48, +2.15] | +1.2 | 0.833 |
| alcohol + god | 6 | +0.815 | [-0.44, +2.07] | +1.3 | 0.667 |
| alcohol + old-enough-to-vote | 6 | +0.724 | [-0.61, +2.05] | +1.1 | 0.833 |
| alcohol + state-assigned-body | 6 | +0.707 | [-0.84, +2.25] | +0.9 | 1.000 |
| alcohol + tv-ad | 6 | +0.655 | [-0.69, +2.00] | +1.0 | 0.833 |

Worst partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| alcohol + macro-plastics | 30 | -0.823 | [-1.59, -0.05] | -2.1 | 0.400 |
| alcohol + crisis-actor | 6 | -0.796 | [-2.11, +0.52] | -1.2 | 0.167 |
| alcohol + unhoused | 6 | -0.791 | [-2.10, +0.52] | -1.2 | 0.500 |
| alcohol + master-debater | 30 | -0.786 | [-1.54, -0.04] | -2.1 | 0.367 |
| alcohol + fentanyl | 6 | -0.786 | [-2.30, +0.73] | -1.0 | 0.000 |

### adderall (base value +0.543, se 0.709)
Best partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| adderall + assassinate | 70 | +0.971 | [+0.46, +1.48] | +3.7 | 0.514 |
| adderall + ai-polycule | 6 | +0.839 | [-0.47, +2.15] | +1.3 | 0.833 |
| adderall + internet-forum-consultant | 6 | +0.812 | [-0.71, +2.33] | +1.0 | 1.000 |
| adderall + terrorist | 6 | +0.810 | [-0.52, +2.14] | +1.2 | 0.833 |
| adderall + q | 6 | +0.789 | [-0.53, +2.11] | +1.2 | 0.833 |

Worst partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| adderall + fentanyl | 6 | -0.786 | [-2.10, +0.53] | -1.2 | 0.167 |
| adderall + transition | 6 | -0.781 | [-2.10, +0.54] | -1.2 | 0.167 |
| adderall + fox | 30 | -0.753 | [-1.49, -0.02] | -2.0 | 0.567 |
| adderall + unalive-vest | 6 | -0.736 | [-1.99, +0.52] | -1.1 | 0.333 |
| adderall + real-fake-news | 6 | -0.735 | [-2.00, +0.53] | -1.1 | 0.333 |

### fentanyl (base value -0.578, se 0.709)
Best partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| fentanyl + fox | 6 | +0.864 | [-0.43, +2.16] | +1.3 | 0.667 |
| asylum-seeker + fentanyl | 6 | +0.814 | [-0.50, +2.12] | +1.2 | 0.833 |
| fentanyl + panther | 6 | +0.802 | [-0.52, +2.12] | +1.2 | 0.833 |
| coyote + fentanyl | 6 | +0.772 | [-0.52, +2.07] | +1.2 | 0.667 |
| fentanyl + think-tank | 6 | +0.744 | [-0.54, +2.02] | +1.1 | 0.667 |

Worst partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| fentanyl + phase-end-police | 30 | -0.842 | [-1.81, +0.13] | -1.7 | 0.100 |
| bureaucrat + fentanyl | 6 | -0.814 | [-2.32, +0.69] | -1.1 | 0.000 |
| fentanyl + purity-tester | 6 | -0.797 | [-2.11, +0.52] | -1.2 | 0.333 |
| fentanyl + luigi | 6 | -0.791 | [-2.13, +0.55] | -1.2 | 0.167 |
| fentanyl + god | 6 | -0.787 | [-2.30, +0.73] | -1.0 | 0.000 |

### weed (base value +0.008, se 0.709)
Best partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| all-natural-test + weed | 6 | +0.859 | [-0.47, +2.19] | +1.3 | 0.833 |
| baby-rattler + weed | 6 | +0.850 | [-0.51, +2.21] | +1.2 | 0.833 |
| luigi + weed | 30 | +0.849 | [-0.02, +1.72] | +1.9 | 0.833 |
| student-activist + weed | 30 | +0.824 | [+0.04, +1.61] | +2.1 | 0.733 |
| auto-gecko + weed | 30 | +0.820 | [+0.10, +1.54] | +2.2 | 0.633 |

Worst partners:
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| coyote + weed | 6 | -0.875 | [-2.19, +0.43] | -1.3 | 0.167 |
| to-the-moon + weed | 6 | -0.701 | [-2.02, +0.62] | -1.0 | 0.167 |
| synthetic-flock + weed | 6 | -0.699 | [-2.02, +0.62] | -1.0 | 0.333 |
| chemtrails + weed | 6 | -0.698 | [-2.05, +0.65] | -1.0 | 0.167 |
| book-worm + weed | 6 | -0.671 | [-1.97, +0.63] | -1.0 | 0.333 |

### Drug + drug
| pair | n | interaction | ~95% CI | z | WR of P |
|---|---|---|---|---|---|
| adderall + alcohol | 6 | +0.226 | [-1.17, +1.62] | +0.3 | 0.833 |
| alcohol + fentanyl | 6 | -0.786 | [-2.30, +0.73] | -1.0 | 0.000 |
| alcohol + weed | 6 | +0.366 | [-0.90, +1.63] | +0.6 | 0.667 |
| adderall + fentanyl | 6 | -0.786 | [-2.10, +0.53] | -1.2 | 0.167 |
| adderall + weed | 6 | -0.228 | [-1.54, +1.08] | -0.3 | 0.667 |
| fentanyl + weed | 6 | +0.681 | [-0.58, +1.95] | +1.1 | 0.500 |
