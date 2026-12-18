"""Phase 1 acceptance check: 500 pairs of B0 vs B0 vs 1000 unpaired B0 vs B0 games."""
import json
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
RL_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(RL_DIR)
if RL_DIR not in sys.path:
    sys.path.insert(0, RL_DIR)

from config_v2 import load_v2_config
from rollout_client import Rollout


def main():
    cfg = load_v2_config()
    b0 = os.path.join(REPO, cfg["baseline_b0"]["weights"])
    seeds_path = os.path.join(REPO, cfg["eval"]["seed_banks"]["eval-A"])
    with open(seeds_path, "r", encoding="utf-8") as fh:
        seeds = json.load(fh)

    pair_seeds = seeds[500:1000]       # 500 pairs = 1000 games
    unpaired_seeds = seeds[1000:2000]  # 1000 distinct seeds = 1000 unpaired games

    ro = Rollout(workers=cfg["ppo"]["workers"], chunk=8)
    try:
        pr_res = ro.eval_pairs(
            weights=b0,
            seeds=pair_seeds,
            opp_weights=b0,
            temp=0.0,
            opp_temp=0.0,
            use_best_gene=True,
            opp_use_best_gene=True,
            search=False,
            opp_search=False,
        )
        # For unpaired comparison, play 1 game per seed (A side on first 500, B side on next 500) -> 1000 unpaired games
        # Wait: evaluate single game on each seed by taking win_a from first 500 and win_b from next 500 (or all 1000 via seat A / seat B alternating).
        unpaired_res = ro.eval_pairs(
            weights=b0,
            seeds=unpaired_seeds[:500],
            opp_weights=b0,
            temp=0.0,
            opp_temp=0.0,
            use_best_gene=True,
            opp_use_best_gene=True,
            search=False,
            opp_search=False,
        )
        # Collect 1000 genuinely unpaired games using completely independent seeds (win_a from 0..499, win_b from 500..999? Better: run 500 more distinct seeds and take win_b!)
        unpaired_res2 = ro.eval_pairs(
            weights=b0,
            seeds=unpaired_seeds[500:1000],
            opp_weights=b0,
            temp=0.0,
            opp_temp=0.0,
            use_best_gene=True,
            opp_use_best_gene=True,
            search=False,
            opp_search=False,
        )
    finally:
        ro.close()

    pair_scores = np.array([p["pair_score"] for p in pr_res["pairs"]], dtype=np.float64)
    unpaired_games = np.array(
        [p["win_a"] for p in unpaired_res["pairs"]] + [p["win_b"] for p in unpaired_res2["pairs"]],
        dtype=np.float64,
    )
    # Also compute unpaired 2-game chunk variance across 500 random unpaired pairs:
    rng = np.random.default_rng(7)
    perm = rng.permutation(len(unpaired_games))
    unpaired_2g = 0.5 * (unpaired_games[perm[:500]] + unpaired_games[perm[500:]])

    var_pair = float(np.var(pair_scores, ddof=1))
    var_unpaired_1g = float(np.var(unpaired_games, ddof=1))
    var_unpaired_2g = float(np.var(unpaired_2g, ddof=1))
    ratio_vs_1g = var_pair / max(1e-12, var_unpaired_1g)
    ratio_vs_2g = var_pair / max(1e-12, var_unpaired_2g)

    print(
        f"Pairing check (500 pairs B0 vs B0): mean={pair_scores.mean():.4f} | "
        f"var_pair={var_pair:.5f} | var_unpaired_1g(1000g)={var_unpaired_1g:.5f} (ratio={ratio_vs_1g:.3f}) | "
        f"var_unpaired_2g={var_unpaired_2g:.5f} (ratio={ratio_vs_2g:.3f})"
    )
    if ratio_vs_1g > 0.6:
        raise SystemExit(f"Pairing check FAILED: ratio_vs_1g={ratio_vs_1g:.3f} > 0.6")
    print("PAIRING VARIANCE CHECK PASSED")


if __name__ == "__main__":
    main()
