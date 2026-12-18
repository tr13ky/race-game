"""Bradley-Terry (Elo scale) MLE via iterative MM algorithm + pair bootstrap CIs."""
import math
from collections import defaultdict
import numpy as np

ELO_SCALE = 400.0 / math.log(10.0)


def fit_bt_mm(players, wins, games, anchor="TRUMP", anchor_rating=1000.0, max_iter=500, tol=1e-9, eps=1e-3):
    """Fit Bradley-Terry strengths p_i using Newman's MM fixed-point algorithm."""
    n = len(players)
    if n == 0:
        return {}
    p = np.ones(n, dtype=np.float64)
    w = wins + eps * (games > 0)
    g = games + 2.0 * eps * (games > 0)
    w_row = w.sum(axis=1)

    for _ in range(max_iter):
        p_sum = p[:, None] + p[None, :]
        np.fill_diagonal(p_sum, 1.0)
        denom = (g / p_sum).sum(axis=1)
        mask = denom > 0
        p_new = np.where(mask, w_row / np.maximum(denom, 1e-12), p)
        gm = np.exp(np.mean(np.log(np.maximum(p_new, 1e-12))))
        p_new = np.maximum(p_new / max(gm, 1e-12), 1e-12)
        if np.max(np.abs(np.log(p_new) - np.log(p))) < tol:
            p = p_new
            break
        p = p_new

    idx = {name: i for i, name in enumerate(players)}
    a_idx = idx.get(anchor, 0)
    log_p = np.log(p)
    elos = anchor_rating + ELO_SCALE * (log_p - log_p[a_idx])
    return {name: float(elos[i]) for i, name in enumerate(players)}


def rate_from_pairs(pair_rows, anchor="TRUMP", anchor_rating=1000.0, n_boot=1000, boot_seed=42):
    """Compute BT Elo point estimates and 95% pair-bootstrap CIs from (cand, opp, pair_score) rows."""
    names_set = set()
    matchup_scores = defaultdict(list)
    for c, o, s in pair_rows:
        if c == o:
            continue
        names_set.add(c)
        names_set.add(o)
        if c < o:
            matchup_scores[(c, o)].append(float(s))
        else:
            matchup_scores[(o, c)].append(1.0 - float(s))

    players = sorted(names_set)
    if not players:
        return {}
    if anchor not in players:
        anchor = players[0]
    idx = {name: i for i, name in enumerate(players)}
    n = len(players)

    wins = np.zeros((n, n), dtype=np.float64)
    games = np.zeros((n, n), dtype=np.float64)
    matchup_arrays = []
    for (a, b), sc in matchup_scores.items():
        arr = np.asarray(sc, dtype=np.float64)
        ia, ib = idx[a], idx[b]
        w_ab = float(arr.sum())
        m = float(len(arr))
        wins[ia, ib] = w_ab
        wins[ib, ia] = m - w_ab
        games[ia, ib] = m
        games[ib, ia] = m
        matchup_arrays.append((ia, ib, arr))

    point = fit_bt_mm(players, wins, games, anchor=anchor, anchor_rating=anchor_rating)

    rng = np.random.default_rng(boot_seed)
    boot_elos = np.zeros((n_boot, n), dtype=np.float64)
    for b_idx in range(n_boot):
        bw = np.zeros((n, n), dtype=np.float64)
        for ia, ib, arr in matchup_arrays:
            m = len(arr)
            picks = rng.integers(0, m, size=m)
            w_ab = float(arr[picks].sum())
            bw[ia, ib] = w_ab
            bw[ib, ia] = float(m) - w_ab
        b_map = fit_bt_mm(players, bw, games, anchor=anchor, anchor_rating=anchor_rating, max_iter=150, tol=1e-6)
        for i, name in enumerate(players):
            boot_elos[b_idx, i] = b_map[name]

    out = {}
    for i, name in enumerate(players):
        col = boot_elos[:, i]
        lo, hi = np.percentile(col, [2.5, 97.5])
        out[name] = {
            "rating": round(point[name], 2),
            "ci_low": round(float(lo), 2),
            "ci_high": round(float(hi), 2),
            "pairs": int(games[i].sum()),
        }
    return out
