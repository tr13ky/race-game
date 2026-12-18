"""Prioritized Fictitious Self-Play (PFSP) opponent pool & mix helper for RACE RL v2."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
RL_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(RL_DIR)
for d in (HERE, RL_DIR):
    if d not in sys.path:
        sys.path.insert(0, d)

from config_v2 import load_v2_config
from results_db import connect_db, fetch_all_pairs
from bt import rate_from_pairs


def build_pfsp_pool(run_dir, learner_iter=None, cfg=None, db_path=None):
    """Return (mix_dict, champ_paths, snap_probs, summary_list) for Phase 7 PFSP training league."""
    cfg = cfg or load_v2_config()
    lcfg = cfg["league"]
    max_pool = int(lcfg.get("max_pool_champions", 10))
    ecfg = cfg["eval"]

    panel_p = os.path.join(REPO, ecfg["panel_path"])
    candidates = []  # (name, iter_num, abs_path)
    seen_paths = set()
    seen_iters = set()

    def _add(name, it_num, path):
        ap = os.path.abspath(path)
        it_n = int(it_num)
        if learner_iter is not None and it_n == int(learner_iter):
            return
        if not os.path.exists(ap) or ap in seen_paths:
            return
        if it_n > 0 and it_n in seen_iters:
            return
        seen_paths.add(ap)
        if it_n > 0:
            seen_iters.add(it_n)
        candidates.append((name, it_n, ap))

    if os.path.exists(panel_p):
        with open(panel_p, "r", encoding="utf-8") as fh:
            panel = json.load(fh)
        for m in panel.get("members", []):
            if m.get("kind") == "net" and m.get("weights"):
                _add(m["name"], m.get("iter", 0), os.path.join(REPO, m["weights"]))

    snaps_dir = os.path.join(run_dir, "snaps")
    if os.path.isdir(snaps_dir):
        for fn in sorted(os.listdir(snaps_dir)):
            if fn.startswith("champ-") and fn.endswith(".json"):
                digits = "".join(c for c in fn if c.isdigit())
                it_n = int(digits) if digits else 0
                _add(f"champ-{it_n:05d}", it_n, os.path.join(snaps_dir, fn))

    # Keep up to max_pool newest/most relevant past champions cleanly
    candidates.sort(key=lambda x: x[1], reverse=True)
    pool = candidates[:max_pool]
    if not pool:
        # Fallback if pool empty
        return {"self": float(lcfg["self"]) + float(lcfg["champions"]), "hard": float(lcfg["scripted"]) * 0.5, "overthrow": float(lcfg["scripted"]) * 0.5}, [], [], []

    db_file = db_path or os.path.join(REPO, ecfg["db_path"])
    direct = {}
    bt_rats = {}
    learner_rating = None
    if os.path.exists(db_file):
        con = connect_db(db_file)
        try:
            pairs = fetch_all_pairs(con)
        finally:
            con.close()
        if pairs:
            bt_map = rate_from_pairs(
                pairs,
                anchor=ecfg["bt_anchor"],
                anchor_rating=float(ecfg["bt_anchor_rating"]),
                n_boot=1,
            )
            bt_rats = {k: float(v["rating"]) for k, v in bt_map.items()}
            learner_keys = []
            if learner_iter:
                learner_keys = [f"iter-{learner_iter}-distill", f"iter-{learner_iter}-ppo", f"champ-{learner_iter:05d}", f"iter-{learner_iter}"]
            learner_key = next((k for k in learner_keys if k in bt_rats), None)
            if learner_key is None:
                # fallback: highest rated candidate in pool present in bt_rats
                for nm, _, _ in pool:
                    if nm in bt_rats:
                        learner_key = nm
                        break
            if learner_key:
                learner_rating = bt_rats[learner_key]
                for a, b, s in pairs:
                    if a == learner_key:
                        st = direct.setdefault(b, [0.0, 0])
                        st[0] += s; st[1] += 1
                    elif b == learner_key:
                        st = direct.setdefault(a, [0.0, 0])
                        st[0] += (1.0 - s); st[1] += 1

    weights = []
    summary = []
    for nm, it_n, ap in pool:
        p = 0.5
        src = "default"
        aliases = [nm] + ([f"iter-{it_n}-distill", f"iter-{it_n}-ppo", f"champ-{it_n:05d}", f"iter-{it_n}"] if it_n > 0 else [])
        d_key = next((k for k in aliases if k in direct and direct[k][1] >= 20), None)
        b_key = next((k for k in aliases if k in bt_rats), None)
        if d_key is not None:
            p = direct[d_key][0] / direct[d_key][1]
            src = f"direct({direct[d_key][1]}p)"
        elif learner_rating is not None and b_key is not None:
            p = 1.0 / (1.0 + 10.0 ** ((bt_rats[b_key] - learner_rating) / 400.0))
            src = "bt"
        p_clamped = max(0.05, min(0.95, float(p)))
        w = (1.0 - p_clamped) ** 2
        weights.append(w)
        summary.append((nm, round(p, 3), round(w, 4), src))

    w_sum = sum(weights)
    probs = [w / w_sum for w in weights] if w_sum > 0 else [1.0 / len(pool)] * len(pool)
    paths = [p[2] for p in pool]
    mix = {
        "self": float(lcfg["self"]),
        "snap": float(lcfg["champions"]),
        "hard": float(lcfg["scripted"]) * 0.5,
        "overthrow": float(lcfg["scripted"]) * 0.5,
    }
    return mix, paths, probs, summary
