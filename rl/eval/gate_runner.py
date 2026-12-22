"""Phase 2: Candidate selection (select seeds), GSPRT promotion gate (gate seeds), panel update, and OBAMA shipping rule."""
import json
import os
import shutil
import sys
import numpy as np
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
RL_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(RL_DIR)
for d in (HERE, RL_DIR):
    if d not in sys.path:
        sys.path.insert(0, d)

from config_v2 import load_v2_config
from rollout_client import Rollout
from sprt import SPRTGate
from champion_card import run_champion_card
from results_db import connect_db, now_iso


def _load_seeds(path):
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _cursor_path(run_dir):
    p = os.path.join(run_dir, "eval", "seed_cursors.json")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


def _next_seeds(bank_name, bank_list, count, run_dir):
    cp = _cursor_path(run_dir)
    cur = {}
    if os.path.exists(cp):
        with open(cp, "r", encoding="utf-8") as fh:
            cur = json.load(fh)
    pos = int(cur.get(bank_name, 0)) % len(bank_list)
    out = []
    for i in range(count):
        out.append(bank_list[(pos + i) % len(bank_list)])
    cur[bank_name] = (pos + count) % len(bank_list)
    with open(cp + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(cur, fh, indent=2)
    os.replace(cp + ".tmp", cp)
    return out


def select_candidate(candidates, champion_weights, run_dir, cfg=None, workers=None):
    """Select one candidate using 100 pairs on the disjoint select seed bank."""
    cfg = cfg or load_v2_config()
    if len(candidates) <= 1:
        c = candidates[0]
        print(f"[select] single candidate {c['name']} (no selection needed)", flush=True)
        return c, {c["name"]: {"pairs": 0, "mean": None}}

    n_pairs = int(cfg["eval"]["select_pairs"])
    select_bank = _load_seeds(os.path.join(REPO, cfg["eval"]["seed_banks"]["select"]))
    seeds = _next_seeds("select", select_bank, n_pairs, run_dir)
    temp = float(cfg["eval"]["temp"])
    use_bg = bool(cfg["eval"]["use_best_gene"])
    use_s = bool(cfg["eval"]["search"])
    n_workers = int(workers or cfg["ppo"]["workers"])

    stats = {}
    ro = Rollout(workers=n_workers, chunk=8)
    try:
        for c in candidates:
            res = ro.eval_pairs(
                weights=c["weights"],
                seeds=seeds,
                opp_weights=champion_weights,
                temp=temp,
                opp_temp=temp,
                use_best_gene=use_bg,
                opp_use_best_gene=use_bg,
                search=use_s,
                opp_search=use_s,
            )
            scores = [p["pair_score"] for p in res["pairs"]]
            mean = float(np.mean(scores)) if scores else 0.5
            s0 = float(np.mean([p["win_a"] for p in res["pairs"]])) if res["pairs"] else 0.5
            s1 = float(np.mean([p["win_b"] for p in res["pairs"]])) if res["pairs"] else 0.5
            stats[c["name"]] = {"pairs": len(scores), "mean": round(mean, 4), "seat0": round(s0, 4), "seat1": round(s1, 4)}
            print(f"[select] {c['name']} vs champ on {len(scores)} select pairs: mean={mean*100:.2f}% (s0={s0*100:.1f}%, s1={s1*100:.1f}%)", flush=True)
    finally:
        ro.close()

    chosen = max(candidates, key=lambda c: stats[c["name"]]["mean"])
    print(f"[select] chosen candidate for SPRT gate -> {chosen['name']} ({stats[chosen['name']]['mean']*100:.2f}%)", flush=True)
    return chosen, stats


def run_sprt_gate(candidate_weights, champion_weights, run_dir, cfg=None, workers=None):
    """Run Generalized SPRT in batches of 50 pairs on disjoint gate seeds."""
    cfg = cfg or load_v2_config()
    gcfg = cfg["gate"]
    ecfg = cfg["eval"]
    gate_bank = _load_seeds(os.path.join(REPO, ecfg["seed_banks"]["gate"]))
    batch_n = int(gcfg["batch_pairs"])
    max_n = int(gcfg["max_pairs"])
    temp = float(ecfg["temp"])
    use_bg = bool(ecfg["use_best_gene"])
    use_s = bool(ecfg["search"])
    n_workers = int(workers or cfg["ppo"]["workers"])

    sprt = SPRTGate(
        elo0=float(gcfg["elo0"]),
        elo1=float(gcfg["elo1"]),
        alpha=float(gcfg["alpha"]),
        beta=float(gcfg["beta"]),
        batch_pairs=batch_n,
        max_pairs=max_n,
    )

    ro = Rollout(workers=n_workers, chunk=8)
    history = []
    st = None
    try:
        batch_idx = 0
        while len(sprt.scores) < max_n:
            batch_idx += 1
            take = min(batch_n, max_n - len(sprt.scores))
            seeds = _next_seeds("gate", gate_bank, take, run_dir)
            res = ro.eval_pairs(
                weights=candidate_weights,
                seeds=seeds,
                opp_weights=champion_weights,
                temp=temp,
                opp_temp=temp,
                use_best_gene=use_bg,
                opp_use_best_gene=use_bg,
                search=use_s,
                opp_search=use_s,
            )
            scores = [p["pair_score"] for p in res["pairs"]]
            st = sprt.add_batch(scores)
            history.append(st)
            print(
                f"[gate] batch={batch_idx} pairs={st['pairs']} ({st['games']}g) | "
                f"mean={st['mean']:.4f} var={st['var']:.4f} | "
                f"LLR={st['llr']:+.3f} bounds=[{st['lower']:+.3f}, {st['upper']:+.3f}]",
                flush=True,
            )
            if st["decision"] is not None:
                break
    finally:
        ro.close()

    print(f"[gate] DECISION={st['decision']} after {st['pairs']} pairs ({st['games']}g) | mean={st['mean']*100:.2f}% | LLR={st['llr']:+.3f}", flush=True)
    return {
        "decision": st["decision"],
        "pairs": st["pairs"],
        "games": st["games"],
        "mean": round(st["mean"], 4),
        "var": round(st["var"], 5),
        "llr": round(st["llr"], 4),
        "upper": round(st["upper"], 4),
        "lower": round(st["lower"], 4),
        "batches": history,
    }


def add_to_panel(cand_name, cand_iter, weights_path, cfg):
    """Add promoted champion to panel.json, capping frozen nets at max_frozen_nets (keeping iter-500 & B0 pinned)."""
    panel_path = os.path.join(REPO, cfg["eval"]["panel_path"])
    with open(panel_path, "r", encoding="utf-8") as fh:
        panel = json.load(fh)
    if any(m["name"] == cand_name for m in panel["members"]):
        return panel
    if os.path.isabs(cfg["eval"]["panel_path"]):  # run-specific panel (e.g. cf1): keep its frozen nets next to it, referenced by absolute path
        pw_dir = os.path.join(os.path.dirname(panel_path), "panel_weights")
        rel_w = os.path.join(pw_dir, f"{cand_name}.json")
        os.makedirs(pw_dir, exist_ok=True)
        shutil.copy2(weights_path, rel_w)
    else:
        pw_dir = os.path.join(REPO, "rl", "eval", "panel_weights")
        os.makedirs(pw_dir, exist_ok=True)
        rel_w = f"rl/eval/panel_weights/{cand_name}.json"
        shutil.copy2(weights_path, os.path.join(REPO, rel_w))
    panel["members"].append({
        "name": cand_name,
        "kind": "net",
        "iter": int(cand_iter),
        "weights": rel_w,
        "pinned": False,
    })
    max_nets = int(panel.get("max_frozen_nets", cfg["eval"].get("max_frozen_nets", 12)))
    pinned = set(panel.get("pinned_nets", ["iter-500", "B0"]))
    nets = [m for m in panel["members"] if m["kind"] == "net"]
    while len(nets) > max_nets:
        drop_idx = next((i for i, m in enumerate(panel["members"]) if m["kind"] == "net" and not m.get("pinned") and m["name"] not in pinned), None)
        if drop_idx is None:
            break
        panel["members"].pop(drop_idx)
        nets = [m for m in panel["members"] if m["kind"] == "net"]
    with open(panel_path + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(panel, fh, indent=2)
    os.replace(panel_path + ".tmp", panel_path)
    return panel


def check_and_ship_obama(card, weights_json_dict, cfg):
    """Ship new weights to data/rl-weights.js (OBAMA) ONLY if rating CI is strictly above shipped OBAMA's rating CI."""
    if not (cfg.get("ship") or {}).get("enabled", True):
        print("[ship] disabled by config (ship.enabled=false): data/rl-weights.js untouched", flush=True)
        return False, "ship disabled"
    ship_meta_path = os.path.join(REPO, "rl", "eval", "shipped.json")
    c_lo, c_hi = float(card["rating_ci"][0]), float(card["rating_ci"][1])
    if os.path.exists(ship_meta_path):
        with open(ship_meta_path, "r", encoding="utf-8") as fh:
            shipped = json.load(fh)
        s_lo, s_hi = float(shipped["rating_ci"][0]), float(shipped["rating_ci"][1])
        should_ship = c_lo > s_hi
        reason = f"cand CI [{c_lo:.1f}, {c_hi:.1f}] vs shipped({shipped['name']}) CI [{s_lo:.1f}, {s_hi:.1f}]"
    else:
        should_ship = False
        reason = "shipped.json missing; refusing uncalibrated overwrite"

    if should_ship:
        obama_path = os.path.join(REPO, "data", "rl-weights.js")
        with open(obama_path + ".tmp", "w", encoding="utf-8") as fh:
            fh.write("const RL_WEIGHTS=")
            json.dump(weights_json_dict, fh, separators=(",", ":"))
            fh.write(";\n")
        os.replace(obama_path + ".tmp", obama_path)
        new_ship = {
            "name": card["candidate"],
            "iter": card["iter"],
            "rating": card["rating"],
            "rating_ci": card["rating_ci"],
            "shipped_at": now_iso(),
        }
        with open(ship_meta_path + ".tmp", "w", encoding="utf-8") as fh:
            json.dump(new_ship, fh, indent=2)
        os.replace(ship_meta_path + ".tmp", ship_meta_path)
        print(f"[ship] SHIPPED {card['candidate']} to data/rl-weights.js (OBAMA): {reason}", flush=True)
    else:
        print(f"[ship] KEPT existing OBAMA in data/rl-weights.js (overlapping/not strictly higher CI): {reason}", flush=True)
    return should_ship, reason


def append_regression_collab(card):
    collab = os.path.join(REPO, "COLLAB.md")
    if not os.path.exists(collab):
        return
    alarms = ", ".join(f"{a['opponent']} (cand CI_hi={a['cand_ci_high']} < B0 CI_lo={a['b0_ci_low']})" for a in card["regression_alarm"])
    entry = f"\n### REGRESSION ALARM — {card['candidate']} ({now_iso()})\n- Champion candidate failed B0 non-regression guard: {alarms}. Held back from publishing and OBAMA shipping.\n"
    txt = open(collab, "r", encoding="utf-8").read()
    marker = "## Review Requests"
    if marker in txt:
        txt = txt.replace(marker, entry.lstrip("\n") + "\n" + marker, 1)
    else:
        txt = txt + entry
    with open(collab, "w", encoding="utf-8") as fh:
        fh.write(txt)
