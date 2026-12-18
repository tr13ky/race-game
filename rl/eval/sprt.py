"""Generalized SPRT (normal approximation on pair scores x in {0, 0.5, 1}) and unit simulation."""
import argparse
import math
import numpy as np


def elo_to_score(elo):
    return 1.0 / (1.0 + 10.0 ** (-float(elo) / 400.0))


def gs_llr(scores, elo0=0.0, elo1=15.0):
    arr = np.asarray(scores, dtype=np.float64)
    n = len(arr)
    if n < 2:
        return 0.0, float(arr.mean()) if n else 0.5, 0.0
    s0 = elo_to_score(elo0)
    s1 = elo_to_score(elo1)
    mean = float(arr.mean())
    var = max(float(arr.var(ddof=1)), 1e-4)
    llr = n * (s1 - s0) * (2.0 * mean - s0 - s1) / (2.0 * var)
    return float(llr), mean, float(var)


class SPRTGate:
    def __init__(self, elo0=0.0, elo1=15.0, alpha=0.05, beta=0.10, batch_pairs=50, max_pairs=4000):
        self.elo0 = float(elo0)
        self.elo1 = float(elo1)
        self.s0 = elo_to_score(elo0)
        self.s1 = elo_to_score(elo1)
        self.alpha = float(alpha)
        self.beta = float(beta)
        self.batch_pairs = int(batch_pairs)
        self.max_pairs = int(max_pairs)
        self.upper = math.log((1.0 - self.beta) / self.alpha)
        self.lower = math.log(self.beta / (1.0 - self.alpha))
        self.scores = []
        self._sum = 0.0
        self._sumsq = 0.0

    def add_batch(self, pair_scores):
        for x in pair_scores:
            fx = float(x)
            self.scores.append(fx)
            self._sum += fx
            self._sumsq += fx * fx
        n = len(self.scores)
        mean = self._sum / max(1, n)
        if n >= 2:
            var = max((self._sumsq - n * mean * mean) / (n - 1), 1e-4)
            llr = n * (self.s1 - self.s0) * (2.0 * mean - self.s0 - self.s1) / (2.0 * var)
        else:
            var = 0.0
            llr = 0.0
        decision = None
        if llr >= self.upper:
            decision = "ACCEPT"
        elif llr <= self.lower or n >= self.max_pairs:
            decision = "REJECT"
        return {
            "pairs": n,
            "games": 2 * n,
            "mean": mean,
            "var": var,
            "llr": llr,
            "upper": self.upper,
            "lower": self.lower,
            "decision": decision,
        }


def simulate_sprt(n_runs=2000, elo0=0.0, elo1=15.0, alpha=0.05, beta=0.10, batch_pairs=50, max_pairs=4000, pair_var=None, seed=2026):
    """Vectorized SPRT simulation over n_runs at true Elo 0 and true Elo elo1."""
    rng = np.random.default_rng(seed)
    s0 = elo_to_score(elo0)
    s1 = elo_to_score(elo1)
    upper = math.log((1.0 - beta) / alpha)
    lower = math.log(beta / (1.0 - alpha))
    steps = max_pairs // batch_pairs
    ns = np.arange(1, steps + 1, dtype=np.float64) * batch_pairs

    results = {}
    for true_elo in (elo0, elo1):
        p = elo_to_score(true_elo)
        if pair_var is None:
            # Independent games per pair: var(pair_score) = p(1-p)/2 ~= 0.125
            g = (rng.random((n_runs, steps, batch_pairs, 2)) < p).astype(np.float64)
            batch_pairs_vals = 0.5 * (g[:, :, :, 0] + g[:, :, :, 1])
        else:
            # Symmetric pair distribution {0, 0.5, 1} matching E[x]=p, Var(x)=pair_var
            # p1 = Var + p^2 - p/2? More directly: E[X^2] = Var + p^2 = P(1) + 0.25*P(0.5), E[X] = P(1) + 0.5*P(0.5) = p
            # => P(1) + 0.25*(2*(p - P(1))) = Var + p^2 => 0.5*P(1) + 0.5*p = Var + p^2 => P(1) = 2*(Var + p^2 - 0.5*p)
            p1 = max(0.0, min(p, 2.0 * (pair_var + p * p - 0.5 * p)))
            ph = max(0.0, min(1.0 - p1, 2.0 * (p - p1)))
            u = rng.random((n_runs, steps, batch_pairs))
            batch_pairs_vals = np.where(u < p1, 1.0, np.where(u < p1 + ph, 0.5, 0.0))

        b_sum = batch_pairs_vals.sum(axis=2)
        b_sq = (batch_pairs_vals ** 2).sum(axis=2)
        c_sum = np.cumsum(b_sum, axis=1)
        c_sq = np.cumsum(b_sq, axis=1)
        means = c_sum / ns[None, :]
        vars_ = np.maximum((c_sq - ns[None, :] * (means ** 2)) / np.maximum(1.0, ns[None, :] - 1.0), 1e-4)
        llrs = ns[None, :] * (s1 - s0) * (2.0 * means - s0 - s1) / (2.0 * vars_)

        hit_up = llrs >= upper
        hit_lo = llrs <= lower
        stopped = hit_up | hit_lo
        has_stop = stopped.any(axis=1)
        first_idx = np.where(has_stop, np.argmax(stopped, axis=1), steps - 1)
        accepted = hit_up[np.arange(n_runs), first_idx]
        stop_pairs = (first_idx + 1) * batch_pairs

        results[true_elo] = {
            "runs": n_runs,
            "accept_rate": float(accepted.mean()),
            "avg_pairs": float(stop_pairs.mean()),
            "avg_games": float(2.0 * stop_pairs.mean()),
            "empirical_var": float(batch_pairs_vals.var()),
        }
    return results


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sim", type=int, default=2000)
    ap.add_argument("--elo1", type=float, default=15.0)
    ap.add_argument("--max-pairs", type=int, default=4000)
    ap.add_argument("--pair-var", type=float, default=None)
    args = ap.parse_args()
    res = simulate_sprt(n_runs=args.sim, elo1=args.elo1, max_pairs=args.max_pairs, pair_var=args.pair_var)
    for elo, r in res.items():
        print(f"true_elo={elo:+.1f} | accept_rate={r['accept_rate']*100:.2f}% | avg_pairs={r['avg_pairs']:.1f} (avg_games={r['avg_games']:.1f}) | var={r['empirical_var']:.5f}")
    fp = res[0.0]["accept_rate"]
    tp = res[args.elo1]["accept_rate"]
    assert fp <= 0.06, f"False promotion rate {fp:.4f} > 0.06"
    assert tp >= 0.88, f"True positive rate {tp:.4f} < 0.88"
    print("SPRT SIMULATION PASSED")
