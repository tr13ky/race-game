# Starting-hand win rates (champion cf1), 2026-12-21

Games: 5999 (hard-matchup 3000, mirror 2999); player-observations: 11998; draws/hung/null-winner games: 0 (scored 0.5). Seeds eval-A[1500:] (hard: 1500 seeds x both champion seats; mirror: 3000 seeds). Champion net, temp 0, no search, useBestGene=false, VP 12.

Starter deck: 9 cards (hoa, rally, dark-money, voter x2, protestor, intern, silence, shadow); opening hand = 5 cards drawn at round 1 upkeep. "First player" = round-1 president (acts first in Lay phase; random, seeded).

## Baselines (WR by stratum)

| matchup | seat | n | WR |
|---|---|---|---|
| TRUMP-vs-champ | second | 1500 | 0.369 |
| TRUMP-vs-champ | first | 1500 | 0.385 |
| champ-vs-TRUMP | second | 1500 | 0.615 |
| champ-vs-TRUMP | first | 1500 | 0.631 |
| mirror | second | 2999 | 0.485 |
| mirror | first | 2999 | 0.515 |

## First vs second player

Overall: first 0.511 (n=5999, CI 0.499-0.524); second 0.489 (n=5999, CI 0.476-0.501).

- mirror: first 0.515 (n=2999), second 0.485 (n=2999)
- champ-vs-TRUMP: first 0.631 (n=1500), second 0.615 (n=1500)
- TRUMP-vs-champ: first 0.385 (n=1500), second 0.369 (n=1500)

Champion vs TRUMP overall WR: 0.623 (n=3000).

## Hand combinations (91 distinct; 91 with n>=50)

Lift = actual WR minus expected WR given each observation's matchup and seat. Sorted by lift; * = n<50 (low confidence). Full list in the CSV.

| hand | n | freq | WR | 95% CI | lift |
|---|---|---|---|---|---|
| protestor + rally + silence + voter + voter | 99 | 0.83% | 0.616 | 0.518-0.706 | +0.117 |
| intern + rally + shadow + voter + voter | 81 | 0.68% | 0.605 | 0.496-0.704 | +0.106 |
| intern + protestor + rally + voter + voter | 96 | 0.80% | 0.604 | 0.504-0.696 | +0.106 |
| protestor + rally + shadow + voter + voter | 108 | 0.90% | 0.593 | 0.498-0.681 | +0.093 |
| dark-money + intern + protestor + rally + voter | 210 | 1.75% | 0.590 | 0.523-0.655 | +0.090 |
| hoa + protestor + shadow + voter + voter | 98 | 0.82% | 0.592 | 0.493-0.684 | +0.088 |
| dark-money + intern + protestor + voter + voter | 122 | 1.02% | 0.582 | 0.493-0.666 | +0.081 |
| hoa + protestor + shadow + silence + voter | 183 | 1.53% | 0.579 | 0.507-0.648 | +0.080 |
| dark-money + protestor + rally + shadow + voter | 226 | 1.88% | 0.580 | 0.514-0.642 | +0.080 |
| dark-money + protestor + shadow + voter + voter | 95 | 0.79% | 0.579 | 0.478-0.673 | +0.077 |
| hoa + intern + protestor + voter + voter | 103 | 0.86% | 0.573 | 0.476-0.664 | +0.073 |
| dark-money + hoa + protestor + rally + voter | 163 | 1.36% | 0.571 | 0.494-0.644 | +0.072 |
| protestor + shadow + silence + voter + voter | 91 | 0.76% | 0.560 | 0.458-0.658 | +0.061 |
| hoa + intern + silence + voter + voter | 116 | 0.97% | 0.560 | 0.470-0.647 | +0.059 |
| dark-money + protestor + rally + voter + voter | 99 | 0.83% | 0.556 | 0.457-0.650 | +0.056 |
| hoa + protestor + rally + shadow + silence | 85 | 0.71% | 0.553 | 0.447-0.654 | +0.054 |
| intern + protestor + rally + silence + voter | 204 | 1.70% | 0.554 | 0.485-0.621 | +0.054 |
| dark-money + intern + protestor + rally + shadow | 98 | 0.82% | 0.551 | 0.452-0.646 | +0.052 |
| dark-money + protestor + silence + voter + voter | 94 | 0.78% | 0.553 | 0.453-0.650 | +0.051 |
| hoa + protestor + rally + shadow + voter | 191 | 1.59% | 0.550 | 0.479-0.619 | +0.049 |
| dark-money + intern + protestor + silence + voter | 199 | 1.66% | 0.548 | 0.478-0.615 | +0.046 |
| hoa + intern + protestor + shadow + voter | 205 | 1.71% | 0.546 | 0.478-0.613 | +0.046 |
| intern + protestor + silence + voter + voter | 100 | 0.83% | 0.540 | 0.443-0.634 | +0.040 |
| hoa + intern + rally + shadow + voter | 171 | 1.43% | 0.538 | 0.463-0.611 | +0.038 |
| protestor + rally + shadow + silence + voter | 184 | 1.53% | 0.533 | 0.461-0.603 | +0.035 |
| dark-money + intern + protestor + rally + silence | 99 | 0.83% | 0.535 | 0.438-0.630 | +0.035 |
| intern + shadow + silence + voter + voter | 92 | 0.77% | 0.533 | 0.431-0.631 | +0.033 |
| dark-money + intern + rally + silence + voter | 201 | 1.68% | 0.532 | 0.463-0.600 | +0.032 |
| intern + protestor + shadow + silence + voter | 205 | 1.71% | 0.532 | 0.463-0.599 | +0.031 |
| dark-money + intern + shadow + voter + voter | 96 | 0.80% | 0.531 | 0.432-0.628 | +0.031 |
| dark-money + rally + shadow + silence + voter | 196 | 1.63% | 0.531 | 0.461-0.599 | +0.030 |
| dark-money + intern + silence + voter + voter | 108 | 0.90% | 0.528 | 0.434-0.619 | +0.028 |
| hoa + protestor + rally + voter + voter | 90 | 0.75% | 0.522 | 0.420-0.622 | +0.024 |
| dark-money + hoa + protestor + voter + voter | 65 | 0.54% | 0.523 | 0.404-0.640 | +0.024 |
| dark-money + hoa + intern + rally + voter | 196 | 1.63% | 0.520 | 0.451-0.589 | +0.021 |
| hoa + rally + shadow + silence + voter | 182 | 1.52% | 0.516 | 0.444-0.588 | +0.017 |
| dark-money + protestor + rally + shadow + silence | 105 | 0.88% | 0.514 | 0.420-0.608 | +0.016 |
| dark-money + rally + silence + voter + voter | 93 | 0.78% | 0.516 | 0.416-0.615 | +0.015 |
| dark-money + intern + protestor + shadow + voter | 208 | 1.73% | 0.514 | 0.447-0.581 | +0.015 |
| hoa + intern + shadow + silence + voter | 144 | 1.20% | 0.514 | 0.433-0.594 | +0.013 |
| intern + protestor + rally + shadow + silence | 80 | 0.67% | 0.512 | 0.405-0.619 | +0.011 |
| hoa + intern + protestor + rally + silence | 73 | 0.61% | 0.507 | 0.395-0.618 | +0.008 |
| hoa + intern + protestor + silence + voter | 209 | 1.74% | 0.507 | 0.440-0.574 | +0.007 |
| hoa + intern + protestor + shadow + silence | 95 | 0.79% | 0.505 | 0.406-0.604 | +0.006 |
| hoa + rally + shadow + voter + voter | 95 | 0.79% | 0.505 | 0.406-0.604 | +0.005 |
| rally + shadow + silence + voter + voter | 93 | 0.78% | 0.505 | 0.406-0.605 | +0.004 |
| dark-money + hoa + shadow + voter + voter | 117 | 0.98% | 0.504 | 0.415-0.593 | +0.004 |
| hoa + intern + rally + voter + voter | 92 | 0.77% | 0.500 | 0.400-0.600 | +0.000 |
| intern + protestor + shadow + voter + voter | 106 | 0.88% | 0.500 | 0.406-0.594 | -0.001 |
| hoa + shadow + silence + voter + voter | 99 | 0.83% | 0.495 | 0.399-0.592 | -0.004 |
| hoa + protestor + rally + silence + voter | 190 | 1.58% | 0.495 | 0.424-0.565 | -0.007 |
| dark-money + hoa + protestor + rally + silence | 94 | 0.78% | 0.489 | 0.391-0.589 | -0.009 |
| dark-money + hoa + intern + silence + voter | 177 | 1.48% | 0.492 | 0.419-0.565 | -0.009 |
| dark-money + hoa + intern + protestor + rally | 108 | 0.90% | 0.491 | 0.398-0.584 | -0.009 |
| dark-money + hoa + intern + protestor + shadow | 88 | 0.73% | 0.489 | 0.387-0.591 | -0.010 |
| dark-money + hoa + silence + voter + voter | 82 | 0.68% | 0.488 | 0.383-0.594 | -0.012 |
| intern + rally + silence + voter + voter | 109 | 0.91% | 0.486 | 0.394-0.579 | -0.015 |
| hoa + protestor + silence + voter + voter | 77 | 0.64% | 0.481 | 0.373-0.590 | -0.020 |
| dark-money + rally + shadow + voter + voter | 113 | 0.94% | 0.478 | 0.388-0.569 | -0.024 |
| intern + rally + shadow + silence + voter | 200 | 1.67% | 0.475 | 0.407-0.544 | -0.025 |
| dark-money + hoa + protestor + rally + shadow | 80 | 0.67% | 0.475 | 0.369-0.583 | -0.025 |
| dark-money + hoa + intern + shadow + voter | 173 | 1.44% | 0.474 | 0.401-0.548 | -0.025 |
| dark-money + hoa + intern + protestor + voter | 213 | 1.78% | 0.469 | 0.404-0.536 | -0.031 |
| hoa + intern + protestor + rally + shadow | 105 | 0.88% | 0.467 | 0.374-0.562 | -0.032 |
| hoa + intern + shadow + voter + voter | 101 | 0.84% | 0.465 | 0.371-0.562 | -0.033 |
| dark-money + hoa + intern + rally + shadow | 105 | 0.88% | 0.467 | 0.374-0.562 | -0.036 |
| dark-money + intern + rally + shadow + voter | 171 | 1.43% | 0.462 | 0.389-0.537 | -0.037 |
| dark-money + intern + shadow + silence + voter | 156 | 1.30% | 0.462 | 0.385-0.540 | -0.038 |
| dark-money + hoa + rally + voter + voter | 112 | 0.93% | 0.455 | 0.366-0.548 | -0.043 |
| intern + protestor + rally + shadow + voter | 172 | 1.43% | 0.453 | 0.381-0.528 | -0.046 |
| hoa + intern + rally + silence + voter | 204 | 1.70% | 0.451 | 0.384-0.520 | -0.049 |
| dark-money + protestor + rally + silence + voter | 198 | 1.65% | 0.449 | 0.382-0.519 | -0.049 |
| dark-money + hoa + intern + protestor + silence | 82 | 0.68% | 0.451 | 0.348-0.559 | -0.050 |
| hoa + intern + protestor + rally + voter | 216 | 1.80% | 0.449 | 0.384-0.516 | -0.051 |
| dark-money + hoa + intern + voter + voter | 94 | 0.78% | 0.447 | 0.350-0.547 | -0.051 |
| dark-money + intern + rally + shadow + silence | 94 | 0.78% | 0.447 | 0.350-0.547 | -0.052 |
| dark-money + intern + rally + voter + voter | 121 | 1.01% | 0.446 | 0.361-0.535 | -0.054 |
| dark-money + shadow + silence + voter + voter | 81 | 0.68% | 0.444 | 0.341-0.553 | -0.057 |
| dark-money + hoa + protestor + shadow + silence | 97 | 0.81% | 0.433 | 0.339-0.532 | -0.067 |
| dark-money + hoa + protestor + silence + voter | 183 | 1.53% | 0.432 | 0.362-0.504 | -0.068 |
| hoa + intern + rally + shadow + silence | 100 | 0.83% | 0.430 | 0.337-0.528 | -0.069 |
| dark-money + protestor + shadow + silence + voter | 174 | 1.45% | 0.431 | 0.360-0.505 | -0.070 |
| dark-money + hoa + rally + shadow + voter | 166 | 1.38% | 0.422 | 0.349-0.498 | -0.080 |
| dark-money + hoa + rally + silence + voter | 167 | 1.39% | 0.413 | 0.341-0.489 | -0.087 |
| dark-money + hoa + protestor + shadow + voter | 185 | 1.54% | 0.411 | 0.342-0.483 | -0.089 |
| dark-money + intern + protestor + shadow + silence | 91 | 0.76% | 0.407 | 0.311-0.509 | -0.094 |
| dark-money + hoa + intern + shadow + silence | 97 | 0.81% | 0.402 | 0.310-0.502 | -0.099 |
| dark-money + hoa + shadow + silence + voter | 169 | 1.41% | 0.391 | 0.320-0.466 | -0.109 |
| dark-money + hoa + rally + shadow + silence | 93 | 0.78% | 0.387 | 0.294-0.489 | -0.112 |
| dark-money + hoa + intern + rally + silence | 90 | 0.75% | 0.367 | 0.274-0.470 | -0.135 |
| hoa + rally + silence + voter + voter | 110 | 0.92% | 0.345 | 0.263-0.438 | -0.154 |

## Per-card: WR by copies in opening hand

| card | k | n | WR | 95% CI | lift |
|---|---|---|---|---|---|
| dark-money | 0 | 5354 | 0.516 | 0.503-0.529 | +0.016 |
| dark-money | 1 | 6644 | 0.487 | 0.475-0.499 | -0.013 |
| hoa | 0 | 5468 | 0.520 | 0.507-0.533 | +0.020 |
| hoa | 1 | 6530 | 0.483 | 0.471-0.495 | -0.017 |
| intern | 0 | 5222 | 0.497 | 0.484-0.511 | -0.003 |
| intern | 1 | 6776 | 0.502 | 0.490-0.514 | +0.002 |
| protestor | 0 | 5257 | 0.477 | 0.464-0.491 | -0.023 |
| protestor | 1 | 6741 | 0.518 | 0.506-0.529 | +0.018 |
| rally | 0 | 5270 | 0.498 | 0.485-0.512 | -0.002 |
| rally | 1 | 6728 | 0.501 | 0.490-0.513 | +0.002 |
| shadow | 0 | 5458 | 0.502 | 0.489-0.516 | +0.002 |
| shadow | 1 | 6540 | 0.498 | 0.486-0.510 | -0.002 |
| silence | 0 | 5454 | 0.511 | 0.498-0.525 | +0.011 |
| silence | 1 | 6544 | 0.491 | 0.478-0.503 | -0.009 |
| voter | 0 | 1959 | 0.470 | 0.448-0.492 | -0.030 |
| voter | 1 | 6591 | 0.499 | 0.486-0.511 | -0.001 |
| voter | 2 | 3448 | 0.520 | 0.503-0.536 | +0.020 |
