"""Evaluate a candidate against the fixed panel using paired seat-swapped games and write a Champion Card."""
import argparse
from collections import Counter
import json
import os
import sys
import uuid
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
RL_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(RL_DIR)
for d in (HERE, RL_DIR):
    if d not in sys.path:
        sys.path.insert(0, d)

from config_v2 import load_v2_config
from rollout_client import Rollout
from results_db import connect_db, record_eval_run, record_pairs, fetch_all_pairs, record_rating, now_iso
from bt import rate_from_pairs
from rating_curve import render_curve


PERSONA_NAMES = ("aggressive", "economic", "political", "opportunistic", "combo")  # keys of RL_PERSONAS in rl.js


def bootstrap_wr_ci(pair_scores, n_boot=1000, seed=123):
    arr = np.asarray(pair_scores, dtype=np.float64)
    if len(arr) == 0:
        return 0.0, 0.0, 0.0
    mean = float(arr.mean())
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(arr), size=(n_boot, len(arr)))
    means = arr[idx].mean(axis=1)
    lo, hi = np.percentile(means, [2.5, 97.5])
    return round(mean, 4), round(float(lo), 4), round(float(hi), 4)


def run_champion_card(weights_path, cand_name, cand_iter, run_dir, pairs_per_opp=None, cfg=None, workers=None, eval_id=None, record_to_db=True):
    cfg = cfg or load_v2_config()
    ecfg = cfg["eval"]
    pairs_n = int(pairs_per_opp or ecfg["panel_pairs"])
    panel_path = os.path.join(REPO, ecfg["panel_path"])
    with open(panel_path, "r", encoding="utf-8") as fh:
        panel = json.load(fh)
    seed_path = os.path.join(REPO, ecfg["seed_banks"]["eval-A"])
    with open(seed_path, "r", encoding="utf-8") as fh:
        seeds = json.load(fh)[:pairs_n]
    if len(seeds) < pairs_n:
        raise RuntimeError(f"eval-A seed bank has only {len(seeds)} seeds, need {pairs_n}")

    settings = {
        "temp": float(ecfg["temp"]),
        "search": bool(ecfg["search"]),
        "use_best_gene": bool(ecfg["use_best_gene"]),
        "pairs_per_opp": pairs_n,
        "seed_bank": "eval-A",
    }
    eval_id = eval_id or f"{cand_name}-{uuid.uuid4().hex[:8]}"
    db_path = os.path.join(REPO, ecfg["db_path"])
    con = connect_db(db_path)
    if record_to_db:
        record_eval_run(con, eval_id, cand_name, cand_iter, settings)

    n_workers = int(workers or cfg["ppo"]["workers"])
    ro = Rollout(workers=n_workers, chunk=8)
    per_opp = {}
    all_pair_scores = []
    seat0_wins = []
    seat1_wins = []
    rounds_all = []
    cand_buys_all = []
    buy_counter = Counter()

    try:
        for mem in panel["members"]:
            if mem["name"] == cand_name:
                continue
            opp_name = mem["name"]
            if mem["kind"] == "scripted":
                res = ro.eval_pairs(
                    weights=weights_path,
                    seeds=seeds,
                    level=mem["level"],
                    temp=settings["temp"],
                    use_best_gene=settings["use_best_gene"],
                    search=settings["search"],
                )
            else:
                opp_w = mem["weights"] if os.path.isabs(mem["weights"]) else os.path.join(REPO, mem["weights"])
                res = ro.eval_pairs(
                    weights=weights_path,
                    seeds=seeds,
                    opp_weights=opp_w,
                    temp=settings["temp"],
                    opp_temp=settings["temp"],
                    use_best_gene=settings["use_best_gene"],
                    opp_use_best_gene=settings["use_best_gene"],
                    search=settings["search"],
                    opp_search=settings["search"],
                )
            prs = res["pairs"]
            if record_to_db:
                record_pairs(con, eval_id, cand_name, opp_name, prs, settings)

            scores = [p["pair_score"] for p in prs]
            mean_wr, ci_lo, ci_hi = bootstrap_wr_ci(scores)
            s0 = sum(p["win_a"] for p in prs) / max(1, len(prs))
            s1 = sum(p["win_b"] for p in prs) / max(1, len(prs))
            per_opp[opp_name] = {
                "pairs": len(prs),
                "win_rate": mean_wr,
                "ci_low": ci_lo,
                "ci_high": ci_hi,
                "seat0_wr": round(s0, 4),
                "seat1_wr": round(s1, 4),
            }
            all_pair_scores.extend(scores)
            for p in prs:
                seat0_wins.append(p["win_a"])
                seat1_wins.append(p["win_b"])
                rounds_all.extend([p["rounds_a"], p["rounds_b"]])
                cand_buys_all.extend([p["buys_a_n"], p["buys_b_n"]])
                for k, v in (p.get("buys_a") or {}).items():
                    buy_counter[k] += int(v)
                for k, v in (p.get("buys_b") or {}).items():
                    buy_counter[k] += int(v)
    finally:
        ro.close()

    all_db_pairs = fetch_all_pairs(con)
    ratings = rate_from_pairs(
        all_db_pairs,
        anchor=ecfg["bt_anchor"],
        anchor_rating=float(ecfg["bt_anchor_rating"]),
        n_boot=int(ecfg["bt_bootstrap"]),
    )
    cand_rating = ratings.get(cand_name, {"rating": 1000.0, "ci_low": 1000.0, "ci_high": 1000.0, "pairs": len(all_pair_scores)})
    if record_to_db:
        record_rating(
            con,
            eval_id,
            cand_name,
            cand_iter,
            cand_rating["rating"],
            cand_rating["ci_low"],
            cand_rating["ci_high"],
            anchor=ecfg["bt_anchor"],
        )

    # Check regression alarm vs B0 on TRUMP & DESANTIS
    regression_alarm = []
    if cand_name != cfg["baseline_b0"]["name"]:
        b0_rows = con.execute(
            "SELECT opponent, pair_score FROM pair_results WHERE candidate=?", (cfg["baseline_b0"]["name"],)
        ).fetchall()
        b0_by_opp = {}
        for opp_n, ps in b0_rows:
            b0_by_opp.setdefault(opp_n, []).append(ps)
        for guard_opp in ("TRUMP", "DESANTIS"):
            if guard_opp in b0_by_opp and guard_opp in per_opp:
                b0_m, b0_lo, b0_hi = bootstrap_wr_ci(b0_by_opp[guard_opp])
                c_hi = per_opp[guard_opp]["ci_high"]
                if c_hi < b0_lo:
                    regression_alarm.append({
                        "opponent": guard_opp,
                        "cand_ci_high": c_hi,
                        "b0_ci_low": b0_lo,
                    })
    con.close()

    # 12-VP check: candidate vs TRUMP (scripted hard), VP fixed at 12, same settings/seeds as panel (first 200 pairs of eval-A)
    trump12 = None
    try:
        ro12 = Rollout(workers=n_workers, chunk=8)
        try:
            ro12.vp_range = [12, 12]
            r12 = ro12.eval_pairs(weights=weights_path, seeds=json.load(open(seed_path, encoding='utf-8'))[:200], level="hard", temp=settings["temp"],
                                  use_best_gene=settings["use_best_gene"], search=settings["search"])
        finally:
            ro12.close()
        s12 = [p["pair_score"] for p in r12["pairs"]]
        m12, lo12, hi12 = bootstrap_wr_ci(s12)
        trump12 = {"pairs": len(s12), "win_rate": m12, "ci_low": lo12, "ci_high": hi12}
    except Exception as exc:
        print("[champion_card] TRUMP@12 check failed: %r" % (exc,), flush=True)

    # Extra report only (not recorded in the DB, so not in the BT rating): candidate vs the standing champion net playing each persona, VP 12.
    personas = {}
    if ecfg.get("persona_pairs", 100):
        try:
            champ_w = os.path.join(run_dir, "champion.json")
            opp_w = champ_w if os.path.exists(champ_w) else weights_path
            with open(seed_path, encoding="utf-8") as fh:
                p_seeds = json.load(fh)[: int(ecfg.get("persona_pairs", 100))]
            rop = Rollout(workers=n_workers, chunk=8)
            try:
                rop.vp_range = [12, 12]
                for pname in PERSONA_NAMES:
                    rp = rop.eval_pairs(weights=weights_path, seeds=p_seeds, opp_weights=opp_w, temp=settings["temp"], opp_temp=settings["temp"],
                                        use_best_gene=settings["use_best_gene"], opp_use_best_gene=settings["use_best_gene"],
                                        search=settings["search"], opp_search=False, opp_persona=pname)
                    m_p, lo_p, hi_p = bootstrap_wr_ci([p["pair_score"] for p in rp["pairs"]])
                    personas[pname] = {"pairs": len(rp["pairs"]), "win_rate": m_p, "ci_low": lo_p, "ci_high": hi_p}
            finally:
                rop.close()
            print("[champion_card] vs personas: " + " ".join("%s %.1f%%" % (k, 100 * v["win_rate"]) for k, v in personas.items()), flush=True)
        except Exception as exc:
            print("[champion_card] persona check failed: %r" % (exc,), flush=True)

    card = {
        "vs_personas": personas,
        "trump_vp12": trump12,
        "eval_id": eval_id,
        "candidate": cand_name,
        "iter": cand_iter,
        "weights_path": os.path.abspath(weights_path),
        "created_at": now_iso(),
        "eval_settings": settings,
        "rating": cand_rating["rating"],
        "rating_ci": [cand_rating["ci_low"], cand_rating["ci_high"]],
        "overall_win_rate": round(float(np.mean(all_pair_scores)), 4) if all_pair_scores else 0.0,
        "win_rate_by_seat": {
            "seat0": round(float(np.mean(seat0_wins)), 4) if seat0_wins else 0.0,
            "seat1": round(float(np.mean(seat1_wins)), 4) if seat1_wins else 0.0,
        },
        "avg_game_length_rounds": round(float(np.mean(rounds_all)), 3) if rounds_all else 0.0,
        "cards_bought_per_game": round(float(np.mean(cand_buys_all)), 3) if cand_buys_all else 0.0,
        "top_10_cards_bought": [{"id": k, "count": int(v)} for k, v in buy_counter.most_common(10)],
        "per_opponent": per_opp,
        "panel_ratings_snapshot": ratings,
        "regression_alarm": regression_alarm,
    }

    eval_dir = os.path.join(run_dir, "eval")
    os.makedirs(eval_dir, exist_ok=True)
    card_path = os.path.join(eval_dir, f"champ-{cand_iter}.json")
    with open(card_path, "w", encoding="utf-8") as fh:
        json.dump(card, fh, indent=2)
    curve_path = os.path.join(eval_dir, "rating_curve.png")
    render_curve(curve_path, db_path)
    return card, card_path, curve_path


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--iter", type=int, required=True)
    ap.add_argument("--run", default="gpu1")
    ap.add_argument("--pairs", type=int, default=None)
    ap.add_argument("--workers", type=int, default=None)
    args = ap.parse_args()
    cfg = load_v2_config()
    run_dir = os.path.join(cfg["run_root"], args.run)
    card, cpath, png = run_champion_card(args.weights, args.name, args.iter, run_dir, pairs_per_opp=args.pairs, cfg=cfg, workers=args.workers)
    print(json.dumps(card, indent=2))
    print("Saved card:", cpath, "| Curve:", png)
