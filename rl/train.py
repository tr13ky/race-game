#!/usr/bin/env python
"""PPO self-play trainer for the RACE neural-net AI. See rl/SPEC.md and rl/README.md."""
import argparse
import csv
import datetime
import glob
import json
import os
import random
import shutil
import sys
import time

import numpy as np
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import data as D
from model import RaceNet, save_json, load_json, segment_log_softmax, segment_entropy, upgrade_state_dict, upgrade_optim_state, expand_s_weight, S_DIM, A_DIM
from config_v2 import load_v2_config
from rollout_client import Rollout
from search_buffer import append_to_buffer, load_buffer, split_indices, compute_sample_weights, PHASE_NAMES
from eval.pfsp import build_pfsp_pool

DISTILL_SPLITS = ("tr", "va", "te", "go")
DISTILL_PH_KEYS = ("all", "lay", "buy", "vote")
DISTILL_METRIC_KEYS = ("ce", "acc", "kl", "mse", "ev", "brier", "ece")
DISTILL_COLS = ["distill_best_ep", "distill_eff_shares"] + [
    f"d_{s}_{p}_{m}" for s in DISTILL_SPLITS for p in DISTILL_PH_KEYS for m in DISTILL_METRIC_KEYS
]
LOG_COLS = ["iter", "games", "decisions", "mean_return", "policy_loss", "value_loss", "entropy", "kl", "clip_frac",
            "train_winrate_vs_hard", "eval_vs_hard", "sec_iter", "sec_rollout", "sec_update", "games_per_sec", "decisions_per_sec",
            "phase", "eval_opp", "eval_vs_champion", "champion_iter"] + DISTILL_COLS
MIX_HARD = {"self": 0.5, "hard": 0.35, "medium": 0.05, "snap": 0.1}
MIX_SELF = {"self": 0.45, "league": 0.55}
STARTERS = {"protestor", "rally", "intern", "hoa", "shadow", "silence", "voter", "dark-money", "ai", "card-back"}
GENE_BOUNDS = {
    "flip": (0.0, 0.8),
    "threat": (0.0, 0.8),
    "vpUrgency": (0.0, 0.8),
    "localVP": (0.0, 0.8),
    "combo": (0.0, 0.6),
    "shopPlan": (0.0, 0.8),
    "shopMoney": (0.0, 0.8),
    "holdHandMoney": (0.0, 1.0),
    "deckSync": (0.0, 0.8),
    "corpW": (0.0, 0.8),
    "corpPlay": (0.0, 0.8),
    "sfSearch": (0.0, 1.0),
    "wpaW": (0.0, 0.8),
    "clsHold": (-0.5, 0.5),
    "tempScale": (0.75, 1.35),
    "layBias": (-0.35, 0.35),
    "buyBias": (-0.35, 0.35),
    "clsDarkMoney": (0.0, 1.0),
    "silenceDisc": (0.0, 1.0),
    "internTech": (0.0, 1.0),
    "secEcon": (0.0, 1.0),
    "shadowRally": (0.0, 1.0),
    "buyDeny": (0.0, 1.0),
    "comboSyn": (0.0, 1.0),
    "policyCorp": (0.0, 1.0),
    "shopCombo": (0.0, 1.0),
    "atkOverthrow": (0.0, 1.0),
    "gtoAtkPlace": (0.0, 1.0),
    "holdFlipAtk": (0.0, 1.0),
    "typePolCombo": (0.0, 1.0),
    "popLockOpp": (0.0, 1.0),
    "spreadVotes": (0.0, 1.0),
    "econDiscard": (0.0, 1.0),
    "deckTempo": (0.0, 1.0),
    "purgeOpt": (0.0, 1.0),
    "drawEngine": (0.0, 1.0),
    "presCare": (0.0, 1.0),
    "exploitVote": (0.0, 1.0),
    "exploitPlace": (0.0, 1.0),
    "exploitCls": (0.0, 1.0),
}


SPECIALISTS = {
    "vp_rush": ("flip", "vpUrgency", "localVP", "spreadVotes", "exploitVote"),
    "shop_deck": ("shopPlan", "shopMoney", "holdHandMoney", "deckSync", "combo", "econDiscard", "deckTempo"),
    "corp_policy": ("corpW", "corpPlay", "policyCorp", "typePolCombo", "combo", "presCare"),
    "counter_opp": ("threat", "clsHold", "silenceDisc", "popLockOpp", "exploitVote", "exploitPlace", "exploitCls"),
    "stockfish_gto": ("sfSearch", "wpaW", "threat", "tempScale", "gtoAtkPlace", "exploitVote", "exploitPlace"),
    "tempo_aggro": ("tempScale", "layBias", "buyBias", "atkOverthrow", "holdFlipAtk"),
    "tactical_combos": ("shadowRally", "internTech", "silenceDisc", "clsDarkMoney", "spreadVotes"),
    "second_econ": ("secEcon", "clsDarkMoney", "shopPlan", "holdHandMoney", "corpW", "econDiscard", "presCare"),
    "deny_engine": ("buyDeny", "threat", "silenceDisc", "secEcon", "popLockOpp"),
    "combo_engine": ("comboSyn", "shopCombo", "typePolCombo", "econDiscard", "shadowRally", "internTech"),
    "overthrow_corp": ("atkOverthrow", "gtoAtkPlace", "holdFlipAtk", "policyCorp", "shopCombo"),
    "deck_builder": ("deckTempo", "purgeOpt", "drawEngine", "econDiscard", "shopPlan", "holdHandMoney", "internTech"),
    "pres_exploit": ("presCare", "exploitVote", "exploitPlace", "exploitCls", "threat", "silenceDisc", "spreadVotes"),
    "hybrid": tuple(GENE_BOUNDS.keys()),
}
SPEC_NAMES = list(SPECIALISTS.keys())


def _clamp_gene(k, v):
    lo, hi = GENE_BOUNDS[k]
    return round(max(lo, min(hi, float(v))), 4)


def random_gene(gid, elites=None, spec=None):
    spec = spec or random.choice(SPEC_NAMES)
    focus = set(SPECIALISTS.get(spec, ()))
    g = {"id": gid, "extra": True, "spec": spec}
    donor = random.choice(elites) if elites else None
    for k, (lo, hi) in GENE_BOUNDS.items():
        if donor and k in donor and random.random() < (0.65 if k in focus else 0.45):
            g[k] = _clamp_gene(k, donor[k] + random.uniform(-0.15, 0.15) * (hi - lo))
        elif spec != "hybrid" and k in focus and lo >= 0:
            # Specialists strongly emphasize their own variables over others
            g[k] = round(random.uniform(lo + 0.55 * (hi - lo), hi), 4)
        elif spec != "hybrid" and k not in focus and lo >= 0:
            g[k] = round(random.uniform(lo, lo + 0.35 * (hi - lo)), 4)
        else:
            g[k] = round(random.uniform(lo, hi), 4)
    return g


def breed_gene(gid, a, b, scale=0.12, spec=None):
    g = {"id": gid, "extra": True, "spec": spec or a.get("spec", "hybrid")}
    for k, (lo, hi) in GENE_BOUNDS.items():
        va = a.get(k, (lo + hi) * 0.5)
        vb = b.get(k, (lo + hi) * 0.5)
        v = va if random.random() < 0.5 else vb
        if random.random() < 0.35:
            v += random.uniform(-scale, scale) * (hi - lo)
        g[k] = _clamp_gene(k, v)
    return g


def synthesize_shared_gene(gid, scored, spec_best, base_gene=None):
    """Combine the best-performing variables ever seen for each specialist archetype into one shared strategy."""
    g = dict(base_gene or (scored[0][4] if scored else {}))
    g["id"] = gid
    g["extra"] = True
    g["spec"] = "shared"
    for spec, keys in SPECIALISTS.items():
        if spec == "hybrid":
            continue
        spec_now = next((x for x in scored if x[4].get("spec") == spec and x[3] > 0), None)
        if spec_now and spec_now[1] >= 0.45:
            src = spec_now[4]
        else:
            src = spec_best.get(spec) or (spec_now[4] if spec_now else (scored[0][4] if scored else None))
        if not src:
            continue
        for k in keys:
            if k in src:
                g[k] = src[k]
    return g


def pick_one_trick_card(cards, card_wpa):
    pool = [c for c in cards if c not in STARTERS]
    if not pool:
        return None
    weights = [1.0 / (1.0 + (card_wpa.get(c, [0.0, 0])[1]) ** 0.7) for c in pool]
    return random.choices(pool, weights=weights, k=1)[0]


def make_one_trick_gene(gid, target_card, elites=None):
    g = random_gene(gid, elites=elites, spec="stockfish_gto")
    g["spec"] = "one_trick"
    g["oneTrick"] = {"card": target_card, "weight": 2.0}
    return g


def build_wpa_priors(gs):
    cw = gs.get("cardWpa") or {}
    pw = gs.get("pairWpa") or {}
    cards_out = {}
    for cid, (ws, n) in cw.items():
        if n >= 8:
            cards_out[cid] = round(max(-0.5, min(0.5, (ws / n) * 2.5)), 4)
    if len(cards_out) > 60:
        top_c = sorted(cards_out.items(), key=lambda x: abs(x[1]), reverse=True)[:60]
        cards_out = dict(top_c)
    pairs_out = {}
    for pk, (ws, n) in pw.items():
        if n >= 4:
            pairs_out[pk] = round(max(-0.5, min(0.5, (ws / n) * 2.0)), 4)
    if len(pairs_out) > 80:
        top_p = sorted(pairs_out.items(), key=lambda x: abs(x[1]), reverse=True)[:80]
        pairs_out = dict(top_p)
    return {"cards": cards_out, "pairs": pairs_out}


def effective_extra_rate(base_rate, gs, cards):
    if base_rate <= 0:
        return 0.0
    shop_cards = [c for c in cards if c not in STARTERS]
    cw = gs.get("cardWpa") or {}
    covered = sum(1 for c in shop_cards if cw.get(c, [0, 0])[1] >= 10)
    cov = covered / max(1, len(shop_cards))
    # Explore more heavily early / when card WPA coverage is low, then taper smoothly
    return round(min(0.25, max(base_rate, base_rate + 0.14 * (1.0 - cov))), 3)


def init_gene_state(pool_size, cards=None):
    pool = [random_gene(f"g1_{i}", spec=SPEC_NAMES[i % len(SPEC_NAMES)]) for i in range(max(2, pool_size))]
    if cards and pool_size >= 4:
        tc = pick_one_trick_card(cards, {})
        if tc:
            pool[-1] = make_one_trick_gene(f"g1_ot0", tc)
    return {"gen": 1, "pool": pool, "stats": {}, "elites": [], "specBest": {}, "cardWpa": {}, "pairWpa": {}, "best": None}


def evolve_genes(gs, pool_size, cards=None):
    stats = gs.get("stats") or {}
    base = stats.get("_base", [0, 0, 0.0, 0])
    base_wr = base[0] / base[1] if base[1] else 0.5
    base_ret = base[2] / base[3] if base[3] else 0.0
    scored = []
    for g in gs["pool"]:
        w, dec, rsum, n = stats.get(g["id"], [0, 0, 0.0, 0])
        wr = w / dec if dec else 0.0
        mr = rsum / n if n else -1.0
        scored.append((wr + 0.15 * mr, wr, mr, n, g))
    scored.sort(key=lambda x: x[0], reverse=True)
    spec_best = gs.setdefault("specBest", {})
    for sc, wr, mr, n, g in scored:
        sp = g.get("spec")
        if sp in SPECIALISTS and sp != "hybrid" and n >= 6:
            prev_sp = spec_best.get(sp)
            if not prev_sp or wr >= prev_sp.get("winrate", 0.0):
                rec = dict(g); rec["winrate"] = round(wr, 4); rec["meanReturn"] = round(mr, 4)
                spec_best[sp] = rec
    winners = [x for x in scored if x[3] > 0 and (x[1] >= base_wr or x[2] >= base_ret)]
    top = [x[4] for x in (winners if len(winners) >= 2 else scored[:max(2, pool_size // 3)])]
    shared = synthesize_shared_gene(f"g{gs['gen'] + 1}_shared", scored, spec_best, gs.get("best"))
    elites = ([shared] + [x for x in top[:3] if x.get("spec") != "one_trick"] + gs.get("elites", []))[:8]
    if scored and scored[0][3] >= 8:
        best_score, best_wr, best_mr, best_n, best_g = scored[0]
        prev = gs.get("best")
        cand = dict(best_g); cand.pop("oneTrick", None)
        cand["apply"] = bool(best_wr > base_wr and best_n >= 10)
        cand["winrate"] = round(best_wr, 4)
        cand["meanReturn"] = round(best_mr, 4)
        if not prev or best_wr >= prev.get("winrate", 0.0) or best_g.get("spec") in ("shared", "tactical_combos", "combo_engine", "deny_engine", "overthrow_corp", "deck_builder", "pres_exploit"):
            gs["best"] = cand
    ng = gs["gen"] + 1
    nxt = [shared]
    for i, e in enumerate(top[:1]):
        if e.get("spec") == "one_trick":
            continue
        c = dict(e); c["id"] = f"g{ng}_elite{i}"
        nxt.append(c)
    n_ot = 2 if (cards and pool_size >= 6) else (1 if cards and pool_size >= 4 else 0)
    n_imm = max(3, round(pool_size * 0.35))
    # Mix winning bots' genes with new tactical strategies + random mutations
    while len(nxt) < max(2, pool_size - n_imm - n_ot):
        a, b = random.choice(top), random.choice(elites)
        scale = 0.24 if random.random() < 0.4 else 0.12
        child = breed_gene(f"g{ng}_{len(nxt)}", a, b, scale=scale, spec="hybrid")
        if random.random() < 0.5:
            for k in ("clsDarkMoney", "silenceDisc", "internTech", "secEcon", "shadowRally", "buyDeny", "comboSyn", "policyCorp", "shopCombo", "atkOverthrow", "gtoAtkPlace", "holdFlipAtk", "typePolCombo", "popLockOpp", "spreadVotes", "econDiscard", "deckTempo", "purgeOpt", "drawEngine", "presCare", "exploitVote", "exploitPlace", "exploitCls"):
                child[k] = round(random.uniform(0.45, 1.0), 4)
        nxt.append(child)
    new_specs = ["pres_exploit", "tactical_combos", "second_econ", "deny_engine", "combo_engine", "overthrow_corp", "deck_builder", "corp_policy", "stockfish_gto"]
    while len(nxt) < max(2, pool_size - n_ot):
        idx_imm = len(nxt)
        sp = new_specs[idx_imm % len(new_specs)] if idx_imm % 2 == 0 else SPEC_NAMES[(ng + idx_imm) % (len(SPEC_NAMES) - 1)]
        nxt.append(random_gene(f"g{ng}_{idx_imm}", elites=elites, spec=sp))
    for k_ot in range(n_ot):
        tc = pick_one_trick_card(cards, gs.get("cardWpa") or {})
        if tc:
            nxt.append(make_one_trick_gene(f"g{ng}_ot{k_ot}", tc, elites=elites))
    gs["gen"] = ng
    gs["pool"] = nxt
    gs["stats"] = {}
    gs["elites"] = elites
    b = scored[0] if scored else (0, 0, 0, 0, {})
    priors = build_wpa_priors(gs)
    return (f"  [genes gen {gs['gen'] - 1}->{ng}] base={base_wr:.3f} ({base[3]}g) | "
            f"best={b[4].get('spec', '?')}:{b[1]:.3f} ret={b[2]:+.3f} ({b[3]}g) | wpa={len(priors['cards'])}c/{len(priors['pairs'])}p")


def parse(argv=None):
    v2 = load_v2_config()
    p_cfg, s_cfg, b_cfg, d_cfg = v2["ppo"], v2["search"], v2["buffer"], v2["distill"]
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--run", required=True)
    ap.add_argument("--runs-root", default=str(v2["run_root"]), help="root directory for run outputs (e.g. E:\\race-rl\\runs)")
    ap.add_argument("--iters", type=int, default=1000)
    ap.add_argument("--games-per-iter", type=int, default=int(p_cfg["games_per_iter"]))
    ap.add_argument("--workers", type=int, default=int(p_cfg["workers"]), help="browser pages")
    ap.add_argument("--device", default=str(p_cfg["device"]), help="cuda | cpu | auto")
    ap.add_argument("--lr", type=float, default=float(p_cfg["lr"]))
    ap.add_argument("--epochs", type=int, default=int(p_cfg["epochs"]))
    ap.add_argument("--minibatch", type=int, default=int(p_cfg["minibatch"]), help="decisions per minibatch")
    ap.add_argument("--clip", type=float, default=float(p_cfg["clip"]))
    ap.add_argument("--ent", type=float, default=float(p_cfg["ent"]))
    ap.add_argument("--vf", type=float, default=float(p_cfg["vf"]))
    ap.add_argument("--aux-vp-weight", type=float, default=float(p_cfg["aux_vp_weight"]), help="auxiliary vp_margin/12 head MSE loss weight (training-only)")
    if bool(p_cfg["value_shaping"]):
        ap.add_argument("--value-shaping", action="store_true", default=True, help="enable potential-based advantage shaping (r' = r + gamma*Phi(s') - Phi(s))")
    else:
        ap.add_argument("--value-shaping", action="store_true", default=False, help="enable potential-based advantage shaping (r' = r + gamma*Phi(s') - Phi(s))")
    ap.add_argument("--shaping-scale", type=float, default=0.15, help="magnitude of bounded VP-lead potential Phi(s)")
    ap.add_argument("--shaping-gamma", type=float, default=1.0)
    ap.add_argument("--shaping-lam", type=float, default=0.95)
    ap.add_argument("--max-grad-norm", type=float, default=0.5)
    ap.add_argument("--target-kl", type=float, default=0.05, help="stop PPO epochs early when approx KL exceeds this (0 = off)")
    ap.add_argument("--eval-every", type=int, default=10)
    ap.add_argument("--eval-games", type=int, default=200)
    ap.add_argument("--eval-hard-every", type=int, default=20, help="phase self: also benchmark vs Hard every N iters (0 = off)")
    ap.add_argument("--eval-hard-games", type=int, default=100, help="games per Hard benchmark during phase self")
    ap.add_argument("--promote-confirm", type=int, default=100, help="extra confirmation games if champion eval is in [promote_at, promote_at+0.05)")
    ap.add_argument("--drop-hard-at", type=float, default=0.6, help="once eval vs Hard reaches this, switch to phase 'self' (champion play only); 0 disables")
    ap.add_argument("--promote-at", type=float, default=0.51, help="phase self: win rate vs champion (decided games) needed to become the new champion")
    ap.add_argument("--no-gate", action="store_true", default=True, help="gate-free training: latest net drives rolling self-play immediately; offline fixed panel benchmarks track progress")
    ap.add_argument("--gated", dest="no_gate", action="store_false", help="restore strict champion promotion gate during training")
    ap.add_argument("--snap-every", type=int, default=20)
    ap.add_argument("--snap-pool", type=int, default=10, help="max snapshots kept in the opponent pool")
    ap.add_argument("--save-every", type=int, default=10, help="keep ckpt/iter-N.pt and weights/iter-N.json every N iters")
    ap.add_argument("--keep-iters", type=int, default=20)
    ap.add_argument("--keep-all", action="store_true")
    ap.add_argument("--chunk", type=int, default=8, help="games per rollout work unit")
    ap.add_argument("--temp", type=float, default=1.0, help="sampling temperature during rollouts")
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--extra-rate", type=float, default=float(p_cfg["extra_rate"]), help="fraction of rollout games testing extra tactical/behavioral genes (0 = off)")
    ap.add_argument("--gene-pool", type=int, default=6, help="number of candidate genes evolved across generations")
    ap.add_argument("--gene-gen-every", type=int, default=5, help="evolve and spread winning genes every N iters")
    ap.add_argument("--search-rate", type=float, default=0.0, help="fraction of training rollout games using ISMCTS teacher (0 = off)")
    ap.add_argument("--search-budget", type=int, default=int(s_cfg["human_budget_ms"]), help="ISMCTS ms budget per decision during search-guided rollouts")
    ap.add_argument("--budget-lay-ms", type=int, default=0, help="optional ISMCTS ms budget override for lay phase (0 = use --search-budget)")
    ap.add_argument("--budget-buy-ms", type=int, default=0, help="optional ISMCTS ms budget override for buy phase (0 = use --search-budget)")
    ap.add_argument("--budget-vote-ms", type=int, default=0, help="optional ISMCTS ms budget override for vote phase (0 = use --search-budget)")
    ap.add_argument("--search-dets", type=int, default=int(s_cfg["dets"]), help="ISMCTS determinizations during search-guided rollouts")
    ap.add_argument("--search-iters", type=int, default=16, help="ISMCTS iterations per det during search-guided rollouts")
    ap.add_argument("--search-phases", default="", help="comma-separated phases for training search (e.g. 'buy' or 'buy,vote')")
    ap.add_argument("--distill-w", type=float, default=0.0, help="cross-entropy distillation weight toward ISMCTS-selected actions")
    ap.add_argument("--q-blend", type=float, default=0.0, help="blend ISMCTS Q-value (2*Q-1) into value/advantage targets (0..1)")
    ap.add_argument("--log-search-data", default="", help="append completed search-guided games to this .npz/.jsonl replay buffer")
    ap.add_argument("--max-buffer-samples", type=int, default=int(b_cfg["max_samples"]), help="sliding-window cap on logged search replay buffer samples")
    ap.add_argument("--distill-from", default="", help="run standalone offline AlphaZero distillation pass from this .npz/.jsonl buffer")
    ap.add_argument("--distill-epochs", type=int, default=int(d_cfg["epochs"]), help="epochs for offline distillation")
    ap.add_argument("--distill-lr", type=float, default=float(d_cfg["lr"]), help="learning rate for offline distillation")
    ap.add_argument("--distill-batch", type=int, default=256, help="mini-batch size for offline distillation")
    ap.add_argument("--distill-patience", type=int, default=int(d_cfg["patience"]), help="early stopping patience (epochs on val)")
    ap.add_argument("--distill-half-life", type=float, default=float(b_cfg["half_life_cycles"]), help="exponential sample age half-life in cycles (0 = uniform)")
    ap.add_argument("--distill-golden", default="", help="path to golden_test.npz (default: rl/data/golden_test.npz if present, 'none' to disable)")
    ap.add_argument("--distill-temp", type=float, default=1.0, help="temperature on ISMCTS visit counts for target distribution pi")
    ap.add_argument("--distill-lay-temp", type=float, default=0.0, help="optional temperature override for lay visit counts (0 = use --distill-temp)")
    ap.add_argument("--recency-weight", type=float, default=1.0, help="deprecated fallback sampling multiplier if buffer has no cycle metadata")
    ap.add_argument("--policy-loss-weight", type=float, default=1.0, help="policy cross-entropy loss weight during distillation")
    ap.add_argument("--value-loss-weight", type=float, default=float(d_cfg["value_loss_weight"]), help="value MSE loss weight during distillation")
    ap.add_argument("--lay-loss-weight", type=float, default=float(d_cfg["lay_loss_weight"]), help="phase loss share / multiplier for lay during distillation")
    ap.add_argument("--buy-loss-weight", type=float, default=float(d_cfg["buy_loss_weight"]), help="phase loss share / multiplier for buy during distillation")
    ap.add_argument("--vote-loss-weight", type=float, default=float(d_cfg["vote_loss_weight"]), help="phase loss share / multiplier for vote during distillation")
    ap.add_argument("--distill-init", default="", help="source checkpoint (.pt or .json) to initialize distillation from (default: run's latest.pt)")
    ap.add_argument("--distill-out", default="", help="output checkpoint .pt path for distilled weights (never overwrites source)")
    ap.add_argument("--result-json", default="", help="output path for structured stage result JSON")
    ap.add_argument("--cycle", type=int, default=0, help="current cycle index for Schema v2 metadata")
    ap.add_argument("--net-iter", type=int, default=0, help="generating net iteration for Schema v2 metadata")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--feat-net", action="store_true", help="fresh run: use the card-feature encoder instead of ID embeddings")
    ap.add_argument("--no-publish", action="store_true", help="do not write data/rl-weights.js")
    ap.add_argument("--external-gate", action="store_true", help="skip internal train.py eval/promotion when managed by external SPRT gate")
    ap.add_argument("--league", action="store_true", default=False, help="enable Phase 7 PFSP training-opponent league")
    ap.add_argument("--league-db", default="", help="optional results.sqlite path for PFSP win rates")
    ap.add_argument("--log-confidence-stats", action="store_true", help="diagnostic: track value-head confidence crossings vs actual outcomes (no early resign)")
    ap.add_argument("--conf-games", type=int, default=0, help="with --log-confidence-stats, run N standalone 1v1 search-OFF self-play games and exit")
    return ap.parse_args(argv)


def write_json_atomic(path, obj):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, indent=1)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


def write_js(w, path):
    tmp = path + ".tmp"
    with open(tmp, "w") as fh:
        fh.write("const RL_WEIGHTS=")
        json.dump(w, fh, separators=(",", ":"))
        fh.write(";\n")
    os.replace(tmp, path)


def _write_csv_atomic(path, rows):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", newline="") as fh:
        csv.writer(fh).writerows(rows)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


def migrate_log(path):
    """Make an old log.csv match LOG_COLS atomically, preserving rows."""
    if not os.path.exists(path):
        _write_csv_atomic(path, [LOG_COLS])
        return
    with open(path, newline="") as fh:
        rows = list(csv.reader(fh))
    if rows and rows[0] == LOG_COLS:
        return
    if not rows:
        _write_csv_atomic(path, [LOG_COLS])
        return
    hdr = rows[0]
    out = [LOG_COLS]
    for r in rows[1:]:
        d = dict(zip(hdr, r))
        if "phase" not in d:
            d["phase"] = "hard"
            d["eval_opp"] = "hard" if d.get("eval_vs_hard") else ""
        out.append([d.get(c, "") for c in LOG_COLS])
    _write_csv_atomic(path, out)


def append_log_row(path, row_dict_or_list):
    migrate_log(path)
    with open(path, newline="") as fh:
        rows = list(csv.reader(fh))
    if isinstance(row_dict_or_list, dict):
        row = [row_dict_or_list.get(c, "") for c in LOG_COLS]
    else:
        r = list(row_dict_or_list)
        row = r + [""] * max(0, len(LOG_COLS) - len(r))
    rows.append(row[:len(LOG_COLS)])
    _write_csv_atomic(path, rows)


def log_hit_threshold(path, thr):
    if not os.path.exists(path):
        return False
    with open(path, newline="") as fh:
        for r in csv.DictReader(fh):
            try:
                if r.get("eval_vs_hard") and float(r["eval_vs_hard"]) >= thr:
                    return True
            except ValueError:
                pass
    return False


def minibatch_view(t, b):
    """Gather decisions b (LongTensor) and all their options, no padding."""
    cnt = t["CNT"][b]
    n = len(b)
    start = torch.cumsum(cnt, 0) - cnt
    total = int(cnt.sum())
    local = torch.repeat_interleave(torch.arange(n, device=b.device), cnt)
    opt = torch.repeat_interleave(t["OF"][b], cnt) + (torch.arange(total, device=b.device) - start[local])
    return n, local, opt, start


def _compute_shaped_advantages(t, v_old, scale=0.15, gamma=1.0, lam=0.95):
    """Ng et al. potential-based reward shaping inside GAE: r'_t = r_t + gamma*Phi(s_{t+1}) - Phi(s_t)."""
    S = t["S"]
    R = t["R"]
    GID = t["GID"].cpu().numpy()
    phi = float(scale) * torch.clamp(S[:, 1] - S[:, 9], -1.0, 1.0)
    adv = torch.zeros_like(R)
    N = len(R)
    i = 0
    while i < N:
        g = GID[i]
        j = i + 1
        while j < N and GID[j] == g:
            j += 1
        # Trace i..j-1 chronological decisions for one player in one game
        gae = 0.0
        for k in range(j - 1, i - 1, -1):
            if k == j - 1:
                r_p = float(R[k].item()) - float(phi[k].item())
                v_next = 0.0
            else:
                r_p = float(gamma) * float(phi[k + 1].item()) - float(phi[k].item())
                v_next = float(v_old[k + 1].item())
            delta = r_p + float(gamma) * v_next - float(v_old[k].item())
            gae = delta + float(gamma) * float(lam) * gae
            adv[k] = gae
        i = j
    return adv


def board_batch(t, b):
    """cf2 board tokens of decisions b, or None."""
    return (t["BI"][b], t["BF"][b], t["BM"][b]) if "BI" in t else None


def ppo_update(net, opt, t, args, gen):
    dev = t["S"].device
    N = t["N"]
    # Single clean terminal value target z in [-1, 0, +1]
    r_tgt = t["R"]
    has_vpm = "VPM" in t and float(args.aux_vp_weight) > 0
    vp_tgt = (t["VPM"] / 12.0).clamp(-1.0, 1.0) if has_vpm else None
    has_sq = "SQ" in t and args.distill_w > 0
    with torch.no_grad():
        v_old = torch.cat([net.value(t["S"][i:i + 4096], B=board_batch(t, slice(i, i + 4096))) for i in range(0, N, 4096)])
        if getattr(args, "value_shaping", False) and "GID" in t:
            adv = _compute_shaped_advantages(t, v_old, scale=getattr(args, "shaping_scale", 0.15), gamma=getattr(args, "shaping_gamma", 1.0), lam=getattr(args, "shaping_lam", 0.95))
        else:
            adv = r_tgt - v_old
    adv = (adv - adv.mean()) / (adv.std() + 1e-8)
    stats = dict(pl=0.0, vl=0.0, aux_vl=0.0, ent=0.0, kl=0.0, cf=0.0, n=0)
    stop = False
    for ep in range(args.epochs):
        perm = torch.randperm(N, device=dev, generator=gen) if dev.type == "cpu" else torch.randperm(N, device=dev)
        for i in range(0, N, args.minibatch):
            b = perm[i:i + args.minibatch]
            n, local, oi, start = minibatch_view(t, b)
            enc = net.encode(t["S"][b], board_batch(t, b))  # shared by policy and value
            z = net.logits(t["S"][b], t["O"][oi], t["I"][oi], local, enc=enc)
            logp_all, _ = segment_log_softmax(z, local, n)
            logp = logp_all[start + t["K"][b]]
            ratio = (logp - t["LP"][b]).exp()
            a = adv[b]
            pl = -torch.min(ratio * a, ratio.clamp(1 - args.clip, 1 + args.clip) * a).mean()
            v, vp_pred = net.value_and_aux(t["S"][b], enc=enc)
            vl = ((v - r_tgt[b]) ** 2).mean()
            aux_vl = ((vp_pred - vp_tgt[b]) ** 2).mean() if has_vpm else torch.zeros((), device=dev)
            ent = segment_entropy(logp_all, local, n).mean()
            loss = pl + args.vf * vl + (float(args.aux_vp_weight) * aux_vl if has_vpm else 0.0) - args.ent * ent
            if has_sq and args.distill_w > 0:
                sm = t["SQ"][b] >= -0.5
                if sm.any():
                    loss = loss + args.distill_w * (-logp[sm]).mean()
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), args.max_grad_norm)
            opt.step()
            with torch.no_grad():
                kl = (t["LP"][b] - logp).mean().item()
                cf = ((ratio - 1).abs() > args.clip).float().mean().item()
            for k, x in (("pl", pl), ("vl", vl), ("aux_vl", aux_vl), ("ent", ent)):
                stats[k] += x.item()
            stats["kl"] += kl; stats["cf"] += cf; stats["n"] += 1
            if args.target_kl and kl > args.target_kl:
                stop = True
                break
        if stop:
            break
    n = max(1, stats["n"])
    return {k: stats[k] / n for k in ("pl", "vl", "aux_vl", "ent", "kl", "cf")}


def _compute_ece(p_np, y_np, n_bins=10):
    if len(p_np) == 0:
        return 0.0
    ece = 0.0
    n = float(len(p_np))
    for b in range(n_bins):
        lo = b / n_bins
        hi = (b + 1) / n_bins
        m = (p_np >= lo) & (p_np <= hi if b == n_bins - 1 else p_np < hi)
        cnt = int(m.sum())
        if cnt > 0:
            ece += (cnt / n) * abs(float(y_np[m].mean()) - float(p_np[m].mean()))
    return float(ece)


def _metric_bundle(ce_np, kl_np, eq_np, v_np, z_np):
    if len(z_np) == 0:
        return {"n": 0, "ce": 0.0, "acc": 0.0, "kl": 0.0, "mse": 0.0, "ev": 0.0, "brier": 0.0, "ece": 0.0}
    mse = float(np.mean((v_np - z_np) ** 2))
    var_z = float(np.var(z_np))
    ev = float(1.0 - mse / var_z) if var_z > 1e-8 else 0.0
    y = np.clip((z_np + 1.0) * 0.5, 0.0, 1.0)
    p = np.clip((v_np + 1.0) * 0.5, 0.0, 1.0)
    brier = float(np.mean((p - y) ** 2))
    ece = _compute_ece(p, y, n_bins=10)
    return {
        "n": int(len(z_np)),
        "ce": float(np.mean(ce_np)),
        "acc": float(np.mean(eq_np)),
        "kl": float(np.mean(kl_np)),
        "mse": mse,
        "ev": ev,
        "brier": brier,
        "ece": ece,
    }


def _pack_tensors_from_buf(buf, dev, T_dist=1.0, T_lay=0.0):
    b_s = buf["S"]
    if b_s.shape[1] < S_DIM:
        b_s = np.pad(b_s, ((0, 0), (0, S_DIM - b_s.shape[1])), mode="constant")
    S = torch.from_numpy(b_s).to(dev)
    b_o = buf["O"]
    if b_o.shape[2] < A_DIM:
        b_o = np.pad(b_o, ((0, 0), (0, 0), (0, A_DIM - b_o.shape[2])), mode="constant")
    O = torch.from_numpy(b_o).to(dev)
    I = torch.from_numpy(buf["I"]).long().to(dev)
    MASK = torch.from_numpy(buf["legal_mask"]).to(dev)
    VC = torch.from_numpy(buf["visit_counts"]).float().to(dev)
    Z = torch.from_numpy(buf["z"]).float().to(dev)
    PH = torch.from_numpy(buf["phase"]).long().to(dev)
    vc_masked = torch.where(MASK, VC, torch.zeros_like(VC))
    Td = max(1e-3, float(T_dist))
    Tl = max(1e-3, float(T_lay)) if T_lay and T_lay > 0 else Td
    if abs(Td - 1.0) > 1e-4 or abs(Tl - 1.0) > 1e-4:
        T_vec = torch.full((len(Z), 1), Td, device=dev, dtype=VC.dtype)
        T_vec[PH == 0] = Tl
        vc_pow = torch.where(MASK & (vc_masked > 0), vc_masked.pow(1.0 / T_vec), torch.zeros_like(vc_masked))
    else:
        vc_pow = vc_masked
    PI = vc_pow / vc_pow.sum(dim=1, keepdim=True).clamp(min=1e-8)
    out = {"S": S, "O": O, "I": I, "MASK": MASK, "VC": VC, "Z": Z, "PH": PH, "PI": PI}
    if "BN" in buf:
        out["BI"] = torch.from_numpy(buf["BI"]).to(dev)
        out["BF"] = torch.from_numpy(buf["BF"]).to(dev)
        out["BM"] = torch.from_numpy(np.arange(buf["BI"].shape[1])[None, :] < buf["BN"][:, None]).to(dev)
    return out


def make_net(cards, dev, sd=None, feats=None, board=False):
    """Legacy ID-embedding net, or a card-feature net when the checkpoint state dict carries `card_feats` (or feats given)."""
    if feats is None and sd is not None and "card_feats" in sd:
        feats = sd["card_feats"]
    return RaceNet(len(cards), card_feats=feats, board=board or (sd is not None and "board.tok.weight" in sd)).to(dev)


def _json_card_feats(wj):
    if "cardEnc" not in wj:
        return None
    r = Rollout(workers=1, chunk=1)
    try:
        t, ids, _ = r.card_feats(wj["cards"])
        return t
    finally:
        r.close()


def run_distill(args, dev):
    """Standalone offline AlphaZero distillation over Schema v2 replay buffer with deterministic game split."""
    run = os.path.join(args.runs_root, args.run)
    for sub in ("ckpt", "weights"):
        os.makedirs(os.path.join(run, sub), exist_ok=True)

    buf = load_buffer(args.distill_from)
    N = int(len(buf["z"]))
    assert N >= 10, f"Distill buffer too small: {N} samples"

    init_path = args.distill_init or os.path.join(run, "ckpt", "latest.pt")
    opt_ppo_saved = None
    opt_distill_saved = None
    if init_path.endswith(".json"):
        wj = load_json(init_path)
        cards = wj["cards"]
        net = make_net(cards, dev, feats=_json_card_feats(wj), board="board" in wj)
        net.load_policy_json(wj)
        if "V1" in wj and "vb1" in wj and "v2" in wj and "vb2" in wj:
            with torch.no_grad():
                old_s = wj["dims"]["S"]
                if net.use_board:
                    net.v1.weight.copy_(torch.tensor(wj["V1"], dtype=net.v1.weight.dtype).view_as(net.v1.weight))
                else:
                    v1_old = torch.tensor(wj["V1"], dtype=net.v1.weight.dtype).view(net.v1.out_features, old_s)
                    net.v1.weight.copy_(expand_s_weight(v1_old, old_s, net.dims["S"]))
                net.v1.bias.copy_(torch.tensor(wj["vb1"], dtype=net.v1.bias.dtype).view_as(net.v1.bias))
                net.v2.weight.copy_(torch.tensor(wj["v2"], dtype=net.v2.weight.dtype).view_as(net.v2.weight))
                net.v2.bias.copy_(torch.tensor(wj["vb2"], dtype=net.v2.bias.dtype).view_as(net.v2.bias))
        meta0 = dict(wj.get("meta") or {})
        base_iter, base_games, phase, champ_iter = meta0.get("iter", 0), meta0.get("games", 0), "self", meta0.get("iter", 0)
        snaps = []
    else:
        ck = torch.load(init_path, map_location="cpu", weights_only=False)
        cards = ck["cards"]
        net = make_net(cards, dev, sd=ck["model"])
        sd_up = upgrade_state_dict(ck["model"])
        upgraded_d = set(sd_up.keys()) != set(ck["model"].keys()) or any(sd_up[k].shape != ck["model"][k].shape for k in ck["model"])
        net.load_state_dict(sd_up)
        opt_ppo_saved = ck.get("opt_ppo") or ck.get("opt")
        if not upgraded_d:
            opt_distill_saved = ck.get("opt_distill")
        base_iter, base_games = ck.get("iter", 0), ck.get("games", 0)
        phase, champ_iter = ck.get("phase", "self"), ck.get("champion_iter")
        snaps = ck.get("snaps", [])
        meta0 = {"iter": base_iter, "games": base_games}

    td = _pack_tensors_from_buf(buf, dev, T_dist=args.distill_temp, T_lay=args.distill_lay_temp)
    S, O, I, MASK, VC, Z, PH, PI = td["S"], td["O"], td["I"], td["MASK"], td["VC"], td["Z"], td["PH"], td["PI"]
    VP_TGT = torch.from_numpy(np.clip(buf.get("vp_margin", np.zeros_like(buf["z"])) / 12.0, -1.0, 1.0)).float().to(dev)
    VP_M = torch.from_numpy((buf.get("cycle", np.zeros_like(buf["z"], dtype=np.uint32)) > 0) | (buf.get("sims", np.zeros_like(buf["z"], dtype=np.uint16)) > 0)).to(dev)
    Q_STD = torch.from_numpy(buf.get("q_std", np.zeros_like(buf["z"]))).float().to(dev)
    Q_GAP = torch.from_numpy(buf.get("q_gap", np.full_like(buf["z"], -1.0))).float().to(dev)

    golden_td = None
    golden_path = args.distill_golden
    if golden_path == "":
        cand_g = os.path.join(HERE, "data", "golden_test.npz")
        if os.path.exists(cand_g):
            golden_path = cand_g
    if golden_path and golden_path.lower() != "none" and os.path.exists(golden_path):
        golden_td = _pack_tensors_from_buf(load_buffer(golden_path), dev, T_dist=1.0, T_lay=1.0)

    # Deterministic 70/15/15 split by game_id (buckets 0-69 train, 70-84 val, 85-99 test)
    tr_np, va_np, te_np = split_indices(buf["game_id"])
    assert len(tr_np) > 0, "Empty train split!"
    if len(va_np) == 0:
        va_np = tr_np[-max(1, len(tr_np) // 10):]
    tr_idx = torch.from_numpy(tr_np).long().to(dev)
    va_idx = torch.from_numpy(va_np).long().to(dev)
    te_idx = torch.from_numpy(te_np).long().to(dev)

    # Exponential age weighting (half-life in cycles, normalized per phase) + balanced phase sampling weights
    if args.distill_half_life and args.distill_half_life > 0:
        age_w = compute_sample_weights(buf["cycle"][tr_np], buf["phase"][tr_np], half_life=args.distill_half_life)
    else:
        age_w = np.ones((len(tr_np),), dtype=np.float32)

    w_map = {0: float(args.lay_loss_weight), 1: float(args.buy_loss_weight), 6: float(args.vote_loss_weight)}
    tr_ph_np = buf["phase"][tr_np]
    draw_w_np = np.zeros((len(tr_np),), dtype=np.float64)
    target_w_sum = 0.0
    for p_val in np.unique(tr_ph_np):
        m_p = tr_ph_np == p_val
        wp = w_map.get(int(p_val), 1.0)
        age_sum = float(age_w[m_p].sum())
        if age_sum > 0 and wp > 0:
            draw_w_np[m_p] = (wp / age_sum) * age_w[m_p]
            target_w_sum += wp
    if draw_w_np.sum() <= 0:
        draw_w_np[:] = 1.0
    draw_w_np /= draw_w_np.sum()
    draw_prob = torch.from_numpy(draw_w_np).float().to(dev)
    target_shares = {
        PHASE_NAMES.get(int(p), str(p)): float(w_map.get(int(p), 1.0) / max(1e-8, target_w_sum))
        for p in np.unique(tr_ph_np)
    }

    def eval_dataset(ds, idxs=None):
        net.eval()
        idx_t = idxs if idxs is not None else torch.arange(len(ds["Z"]), device=dev, dtype=torch.long)
        if len(idx_t) == 0:
            return None
        ce_list, kl_list, eq_list, v_list, z_list, ph_list = [], [], [], [], [], []
        with torch.no_grad():
            for i in range(0, len(idx_t), args.distill_batch):
                b = idx_t[i:i + args.distill_batch]
                bs = len(b)
                m_b = ds["MASK"][b]
                O_b, I_b = ds["O"][b], ds["I"][b]
                row_ix, opt_ix = torch.nonzero(m_b, as_tuple=True)
                enc = net.encode(ds["S"][b], board_batch(ds, b))
                z_leg = net.logits(ds["S"][b], O_b[row_ix, opt_ix], I_b[row_ix, opt_ix], row_ix, enc=enc)
                logits_pad = torch.full((bs, ds["O"].shape[1]), -1e9, device=dev, dtype=z_leg.dtype)
                logits_pad[row_ix, opt_ix] = z_leg
                logp_pad = torch.log_softmax(logits_pad, dim=1)
                pi_b = ds["PI"][b]
                ce_vec = -(pi_b * torch.where(m_b, logp_pad, torch.zeros_like(logp_pad))).sum(dim=1)
                kl_vec = torch.where(m_b & (pi_b > 1e-12), pi_b * (torch.log(pi_b.clamp(min=1e-12)) - logp_pad), torch.zeros_like(pi_b)).sum(dim=1)
                v_b = net.value(ds["S"][b], enc=enc)
                pred_top = logits_pad.argmax(dim=1)
                tgt_top = torch.where(m_b, ds["VC"][b], torch.full_like(ds["VC"][b], -1.0)).argmax(dim=1)
                eq_b = (pred_top == tgt_top).float()
                ce_list.append(ce_vec.cpu().numpy())
                kl_list.append(kl_vec.cpu().numpy())
                eq_list.append(eq_b.cpu().numpy())
                v_list.append(v_b.cpu().numpy())
                z_list.append(ds["Z"][b].cpu().numpy())
                ph_list.append(ds["PH"][b].cpu().numpy())
        ce_np = np.concatenate(ce_list)
        kl_np = np.concatenate(kl_list)
        eq_np = np.concatenate(eq_list)
        v_np = np.concatenate(v_list)
        z_np = np.concatenate(z_list)
        ph_np = np.concatenate(ph_list)
        out = {"all": _metric_bundle(ce_np, kl_np, eq_np, v_np, z_np)}
        for p_id, p_name in ((0, "lay"), (1, "buy"), (6, "vote")):
            m_p = ph_np == p_id
            out[p_name] = _metric_bundle(ce_np[m_p], kl_np[m_p], eq_np[m_p], v_np[m_p], z_np[m_p])
        return out

    def _val_score(m_dict):
        return args.policy_loss_weight * m_dict["all"]["ce"] + args.value_loss_weight * m_dict["all"]["mse"]

    def _fmt_ep(ep_i, m_tr, m_va):
        ph_s = " ".join(f"{p}:{m_va[p]['acc']*100:.1f}%(ce={m_va[p]['ce']:.3f})" for p in ("lay", "buy", "vote") if m_va[p]["n"] > 0)
        return (f"  epoch {ep_i:2d} | tr ce={m_tr['all']['ce']:.4f} mse={m_tr['all']['mse']:.4f} acc={m_tr['all']['acc']*100:5.1f}% "
                f"| val ce={m_va['all']['ce']:.4f} mse={m_va['all']['mse']:.4f} acc={m_va['all']['acc']*100:5.1f}% [{ph_s}]")

    opt = torch.optim.Adam(net.parameters(), lr=args.distill_lr)
    if opt_distill_saved is not None:
        try:
            opt.load_state_dict(opt_distill_saved)
        except Exception:
            pass
    gen_draw = torch.Generator(device="cpu")
    gen_draw.manual_seed(int(args.seed) if args.seed is not None else 42)
    print(f"[distill] buffer={args.distill_from} N={N} (train={len(tr_np)}, val={len(va_np)}, test={len(te_np)}, golden={len(golden_td['Z']) if golden_td else 0}) | target_shares={ {k: round(v, 3) for k, v in target_shares.items()} }", flush=True)

    t_dist0 = time.time()
    m_tr0 = eval_dataset(td, tr_idx)
    m_va0 = eval_dataset(td, va_idx)
    print(_fmt_ep(0, m_tr0, m_va0), flush=True)

    best_ep = 0
    best_val = _val_score(m_va0)
    best_sd = {k: v.detach().cpu().clone() for k, v in net.state_dict().items()}
    no_improve = 0
    drawn_ph_counts = {0: 0, 1: 0, 6: 0}
    drawn_total = 0
    best_ph_s = " ".join(f"{p}:{m_va0[p]['acc']*100:.1f}%(ce={m_va0[p]['ce']:.3f})" for p in ("lay", "buy", "vote") if m_va0[p]["n"] > 0)
    last_ph_s = best_ph_s
    last_va_mse = m_va0["all"]["mse"]
    last_va_ce = m_va0["all"]["ce"]

    for ep in range(1, args.distill_epochs + 1):
        net.train()
        draw_cpu = torch.multinomial(draw_prob.cpu(), len(tr_idx), replacement=True, generator=gen_draw)
        ep_perm = tr_idx[draw_cpu.to(dev)]
        ep_ph = PH[ep_perm]
        for pid in (0, 1, 6):
            drawn_ph_counts[pid] += int((ep_ph == pid).sum().item())
        drawn_total += len(ep_perm)

        for i in range(0, len(ep_perm), args.distill_batch):
            b = ep_perm[i:i + args.distill_batch]
            bs = len(b)
            m_b = MASK[b]
            O_b, I_b = O[b], I[b]
            row_ix, opt_ix = torch.nonzero(m_b, as_tuple=True)
            enc = net.encode(S[b], board_batch(td, b))
            z_leg = net.logits(S[b], O_b[row_ix, opt_ix], I_b[row_ix, opt_ix], row_ix, enc=enc)
            logits_pad = torch.full((bs, O.shape[1]), -1e9, device=dev, dtype=z_leg.dtype)
            logits_pad[row_ix, opt_ix] = z_leg
            logp_pad = torch.log_softmax(logits_pad, dim=1)
            pl_vec = -(PI[b] * torch.where(m_b, logp_pad, torch.zeros_like(logp_pad))).sum(dim=1)
            nw = torch.where(Q_GAP[b] >= 0.0, torch.clamp(Q_GAP[b] / (Q_STD[b] + 0.05), 0.25, 1.0), torch.ones_like(pl_vec))
            pl = (pl_vec * nw).sum() / nw.sum().clamp(min=1e-6)
            v, vp_pred = net.value_and_aux(S[b], enc=enc)
            vl = ((v - Z[b]) ** 2).mean()
            aux_l = torch.zeros((), device=dev)
            if args.aux_vp_weight > 0 and VP_M[b].any():
                vm = VP_M[b]
                aux_l = ((vp_pred[vm] - VP_TGT[b][vm]) ** 2).mean()
            loss = args.policy_loss_weight * pl + args.value_loss_weight * vl + float(args.aux_vp_weight) * aux_l
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), args.max_grad_norm)
            opt.step()

        m_tr = eval_dataset(td, tr_idx)
        m_va = eval_dataset(td, va_idx)
        va_tot = _val_score(m_va)
        last_va_mse = m_va["all"]["mse"]
        last_va_ce = m_va["all"]["ce"]
        last_ph_s = " ".join(f"{p}:{m_va[p]['acc']*100:.1f}%(ce={m_va[p]['ce']:.3f})" for p in ("lay", "buy", "vote") if m_va[p]["n"] > 0)
        if va_tot < best_val - 1e-7:
            best_val = va_tot
            best_ep = ep
            best_sd = {k: v.detach().cpu().clone() for k, v in net.state_dict().items()}
            best_ph_s = last_ph_s
            no_improve = 0
        else:
            no_improve += 1
        print(_fmt_ep(ep, m_tr, m_va), flush=True)
        if args.distill_patience > 0 and no_improve >= args.distill_patience:
            print(f"  [early-stop] val loss did not improve for {no_improve} epochs; restoring best epoch {best_ep}", flush=True)
            break

    net.load_state_dict(best_sd)
    eff_shares = {PHASE_NAMES[k]: round(drawn_ph_counts[k] / max(1, drawn_total), 4) for k in (0, 1, 6)}
    print(f"  [distill] selected epoch={best_ep} | eff_shares={eff_shares}", flush=True)

    # Report full metrics on train, val, test, and golden (test & golden are report-only).
    splits_out = {
        "tr": eval_dataset(td, tr_idx),
        "va": eval_dataset(td, va_idx),
        "te": eval_dataset(td, te_idx) if len(te_idx) > 0 else None,
        "go": eval_dataset(golden_td, None) if golden_td is not None else None,
    }
    for s_key, s_name in (("tr", "train"), ("va", "val"), ("te", "test"), ("go", "golden")):
        md = splits_out[s_key]
        if not md:
            continue
        a = md["all"]
        ph_part = " | ".join(
            f"{p}:ce={md[p]['ce']:.3f},acc={md[p]['acc']*100:.1f}%,kl={md[p]['kl']:.3f}"
            for p in ("lay", "buy", "vote") if md[p]["n"] > 0
        )
        print(f"  [{s_name:6s}] n={a['n']} ce={a['ce']:.4f} acc={a['acc']*100:.1f}% kl={a['kl']:.4f} "
              f"mse={a['mse']:.4f} ev={a['ev']:.4f} brier={a['brier']:.4f} ece={a['ece']:.4f} || {ph_part}", flush=True)

    tag = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    out_pt = args.distill_out or os.path.join(run, "ckpt", f"distill-{tag}.pt")
    out_js = os.path.join(run, "weights", os.path.splitext(os.path.basename(out_pt))[0] + ".json")
    os.makedirs(os.path.dirname(os.path.abspath(out_pt)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(out_js)), exist_ok=True)

    ck_out = {"phase": phase, "champion_iter": champ_iter, "model": net.state_dict(), "opt": opt.state_dict(),
              "opt_distill": opt.state_dict(), "opt_ppo": opt_ppo_saved,
              "iter": base_iter, "games": base_games, "best_eval": 0.0, "best_panel": 0.0,
              "snaps": snaps, "cards": cards, "args": vars(args)}
    torch.save(ck_out, out_pt + ".tmp")
    os.replace(out_pt + ".tmp", out_pt)

    genes_path = os.path.join(run, "genes.json")
    meta_out = dict(meta0)
    meta_out["distilled"] = {"buffer": os.path.basename(args.distill_from), "samples": N, "epochs": args.distill_epochs, "best_epoch": best_ep, "date": datetime.date.today().isoformat()}
    if os.path.exists(genes_path):
        gs = load_json(genes_path)
        if gs.get("best"):
            meta_out["bestGene"] = gs["best"]
    wj = net.export(cards, meta_out)
    save_json(wj, out_js)

    metrics_payload = {
        "stage": "distill",
        "best_epoch": best_ep,
        "eff_shares": eff_shares,
        "target_shares": target_shares,
        "val_loss_ep0": float(_val_score(m_va0)),
        "val_loss_best": float(best_val),
        "val_mse_ep0": float(m_va0["all"]["mse"]),
        "val_mse_last": float(last_va_mse),
        "val_mse_best": float(splits_out["va"]["all"]["mse"]),
        "val_ce_ep0": float(m_va0["all"]["ce"]),
        "val_ce_last": float(last_va_ce),
        "val_ce_best": float(splits_out["va"]["all"]["ce"]),
        "best_ph_s": best_ph_s,
        "last_ph_s": last_ph_s,
        "splits": splits_out,
        "ckpt": out_pt,
        "weights": out_js,
        "elapsed_sec": round(time.time() - t_dist0, 2),
    }
    write_json_atomic(out_pt + ".metrics.json", metrics_payload)
    res_dist_path = args.result_json or os.path.join(run, "result_distill.json")
    write_json_atomic(res_dist_path, metrics_payload)

    log_path = os.path.join(run, "log.csv")
    row_d = {
        "iter": args.net_iter or base_iter,
        "games": base_games,
        "decisions": N,
        "policy_loss": f"{splits_out['va']['all']['ce']:.5f}",
        "value_loss": f"{splits_out['va']['all']['mse']:.5f}",
        "phase": "distill",
        "champion_iter": champ_iter if champ_iter is not None else "",
        "distill_best_ep": best_ep,
        "distill_eff_shares": json.dumps(eff_shares, separators=(",", ":")),
    }
    for s_key in DISTILL_SPLITS:
        md = splits_out.get(s_key)
        if not md:
            continue
        for p_key in DISTILL_PH_KEYS:
            b = md[p_key]
            for m_key in DISTILL_METRIC_KEYS:
                row_d[f"d_{s_key}_{p_key}_{m_key}"] = f"{b[m_key]:.5f}"
    append_log_row(log_path, row_d)

    print(f"[distill] saved checkpoint={out_pt} and weights={out_js} (source untouched)", flush=True)


def print_confidence_summary(records, label=""):
    n = len(records)
    if not n:
        print(f"[confidence] {label or 'run'}: 0 game records collected.", flush=True)
        return
    tot_turns = sum(r.get("total_turns", 0) for r in records)
    tot_dec = sum(r.get("total_decisions", 0) for r in records)
    hdr = f"[confidence] {label} N={n} games | total_turns={tot_turns} (avg {tot_turns/n:.2f}/g) | total_decisions={tot_dec} (avg {tot_dec/n:.1f}/g)"
    print(hdr, flush=True)
    print(f"{'Bucket':<14} | {'Cross %':>8} | {'Avg Dead T':>10} | {'Med Dead T':>10} | {'Dec Saved %':>11} | {'Comeback % (fp/cross)':>22}", flush=True)
    print("-" * 88, flush=True)
    for tk in ("95", "97", "98"):
        for sk in (1, 3):
            key = f"{tk}_{sk}"
            crossed = [r["crossings"][key] for r in records if (r.get("crossings") or {}).get(key)]
            cnt = len(crossed)
            cross_pct = 100.0 * cnt / n
            if cnt:
                dt = [c["dead_turns"] for c in crossed]
                dd = sum(c["dead_decisions"] for c in crossed)
                fp = sum(1 for c in crossed if c["false_positive"])
                avg_dt = sum(dt) / cnt
                med_dt = float(np.median(dt))
                dec_saved_pct = 100.0 * dd / max(1, tot_dec)
                fp_pct = 100.0 * fp / cnt
                print(f"{f'{tk}% s={sk}':<14} | {cross_pct:7.1f}% | {avg_dt:10.2f} | {med_dt:10.1f} | {dec_saved_pct:10.2f}% | {fp_pct:6.2f}% ({fp:>3d}/{cnt:<3d})", flush=True)
            else:
                print(f"{f'{tk}% s={sk}':<14} | {0.0:7.1f}% | {'-':>10} | {'-':>10} | {0.0:10.2f}% | {'0.00% (0/0)':>22}", flush=True)


def main():
    args = parse()
    if args.seed is not None:
        random.seed(args.seed); np.random.seed(args.seed); torch.manual_seed(args.seed)
    dev = torch.device("cuda" if (args.device == "auto" and torch.cuda.is_available()) else ("cpu" if args.device == "auto" else args.device))
    print("device:", dev, torch.cuda.get_device_name(0) if dev.type == "cuda" else "(cpu)", flush=True)
    if args.distill_from:
        run_distill(args, dev)
        return
    run = os.path.join(args.runs_root, args.run)
    if args.log_confidence_stats and args.conf_games > 0:
        wpath = os.path.join(run, "champion.json")
        if not os.path.exists(wpath):
            wpath = os.path.join(run, "best.json")
        tmp_dir = os.path.join(run, "data", "_conf_diag_tmp")
        shutil.rmtree(tmp_dir, ignore_errors=True)
        os.makedirs(tmp_dir, exist_ok=True)
        ro = Rollout(workers=args.workers, chunk=min(16, max(4, args.chunk)))
        t0 = time.time()
        try:
            res = ro.rollout(wpath, tmp_dir, args.conf_games, mix={"self": 1.0}, sizes={"2": 1.0}, temp=args.temp, extraRate=0, logConfidence=True)
        finally:
            ro.close()
            shutil.rmtree(tmp_dir, ignore_errors=True)
        dt = time.time() - t0
        recs = res.get("confRecords") or []
        print(f"[confidence] {os.path.basename(wpath)} | {args.conf_games}g in {dt:.1f}s ({args.conf_games/max(0.1,dt):.1f} g/s) | search=OFF", flush=True)
        print_confidence_summary(recs, f"{os.path.basename(wpath)} self-play")
        return
    for sub in ("data", "ckpt", "weights", "snaps"):
        os.makedirs(os.path.join(run, sub), exist_ok=True)
    cfg_path = os.path.join(run, "config.json")
    with open(cfg_path, "w") as fh:
        json.dump(vars(args), fh, indent=1)
    log_path = os.path.join(run, "log.csv")
    js_path = os.path.join(REPO, "data", "rl-weights.js")

    ro = Rollout(workers=args.workers, chunk=args.chunk)
    try:
        latest = os.path.join(run, "ckpt", "latest.pt")
        opt_distill = None
        if args.resume and os.path.exists(latest):
            ck = torch.load(latest, map_location="cpu", weights_only=False)
            cards = ck["cards"]
            net = make_net(cards, dev, sd=ck["model"])
            sd_up = upgrade_state_dict(ck["model"])
            upgraded = set(sd_up.keys()) != set(ck["model"].keys()) or any(sd_up[k].shape != ck["model"][k].shape for k in ck["model"])
            net.load_state_dict(sd_up)
            opt = torch.optim.Adam(net.parameters(), lr=args.lr)
            opt_src, n_pad = upgrade_optim_state(ck.get("opt_ppo") or ck.get("opt"))
            same_params = set(sd_up.keys()) == set(ck["model"].keys())
            if (not upgraded or (same_params and n_pad and ck["model"]["v1.weight"].shape[1] == S_DIM)) and opt_src is not None:
                opt.load_state_dict(opt_src)
            opt_distill = upgrade_optim_state(ck.get("opt_distill"))[0]
            it0, games_total, best_eval, snaps = ck["iter"], ck["games"], ck["best_eval"], ck["snaps"]
            best_panel = ck.get("best_panel", 0.0)
            phase, champ_iter = ck.get("phase"), ck.get("champion_iter")
            if phase is None:  # checkpoint from before phases existed
                phase = "self" if (args.drop_hard_at > 0 and log_hit_threshold(log_path, args.drop_hard_at)) else "hard"
            if args.drop_hard_at <= 0:
                phase = "hard"
            print(f"resumed from iter {it0}", flush=True)
        else:
            cards = ro.cards()
            net = make_net(cards, dev, feats=(ro.card_feats()[0] if getattr(args, "feat_net", False) else None))
            opt = torch.optim.Adam(net.parameters(), lr=args.lr)
            it0, games_total, best_eval, best_panel, snaps = 0, 0, -1.0, 0.0, []
            phase, champ_iter = "hard", None
            if os.path.exists(log_path):
                os.replace(log_path, log_path + ".old")
        if os.path.exists(log_path):
            migrate_log(log_path)
        else:
            _write_csv_atomic(log_path, [LOG_COLS])
        gen = torch.Generator(); gen.manual_seed(args.seed or 0)
        genes_path = os.path.join(run, "genes.json")
        if args.resume and os.path.exists(genes_path):
            gene_state = load_json(genes_path)
            gene_state.setdefault("cardWpa", {})
            gene_state.setdefault("pairWpa", {})
            if gene_state.get("pool") and not any(g.get("spec") == "pres_exploit" for g in gene_state["pool"]):
                gene_state["pool"][-1] = random_gene(f"g{gene_state.get('gen', 1)}_pe", elites=gene_state.get("elites"), spec="pres_exploit")
            for g in (gene_state.get("pool") or []):
                if "holdHandMoney" not in g:
                    g["holdHandMoney"] = round(random.uniform(*GENE_BOUNDS["holdHandMoney"]), 4)
        else:
            gene_state = init_gene_state(args.gene_pool, None if net.use_feats else cards)  # feature nets: no ID-keyed one-trick card
        gene_state["lastBatchCardWin"] = {}
        if args.extra_rate > 0:
            save_json(gene_state, genes_path)

        def meta(it, ev=None):
            m = {"iter": it, "games": games_total, "evalVsHard": ev, "date": datetime.date.today().isoformat()}
            if gene_state.get("best"):
                m["bestGene"] = {k: v for k, v in gene_state["best"].items() if not (net.use_feats and k == "oneTrick")}
            priors = build_wpa_priors(gene_state)
            if net.use_feats:
                priors = {"cards": {}, "pairs": {}}  # ID-keyed priors are not shipped with feature nets
            if priors["cards"] or priors["pairs"]:
                m["wpaPriors"] = priors
            return m

        champ_path = os.path.join(run, "champion.json")
        state_path = os.path.join(run, "state.json")
        if phase == "self" and not os.path.exists(champ_path):  # old run switched by hand: best.json is the champion
            best_p = os.path.join(run, "best.json")
            if os.path.exists(best_p):
                shutil.copy(best_p, champ_path)
                champ_iter = champ_iter if champ_iter is not None else (load_json(best_p).get("meta") or {}).get("iter")
            else:
                save_json(net.export(cards, meta(it0)), champ_path)
                champ_iter = it0
        if phase == "self":
            print(f"phase: self (champion from iter {champ_iter})", flush=True)

        def set_champion(wj, it):
            nonlocal champ_iter
            save_json(wj, champ_path)
            save_json(wj, os.path.join(run, "best.json"))
            champ_iter = it
            if not args.no_publish:
                write_js(wj, js_path)
            sp = os.path.join(run, "snaps", f"champ-{it:05d}.json")
            save_json(wj, sp)
            snaps.append(sp)
            while len(snaps) > args.snap_pool:
                old = snaps.pop(0)
                if os.path.exists(old):
                    os.remove(old)

        def save_ckpt(it):
            with open(state_path, "w") as fh:
                json.dump({"phase": phase, "champion_iter": champ_iter, "best_eval": best_eval, "best_panel": best_panel, "iter": it, "games": games_total}, fh)
            ck = {"phase": phase, "champion_iter": champ_iter, "model": net.state_dict(),
                  "opt": opt.state_dict(), "opt_ppo": opt.state_dict(), "opt_distill": opt_distill,
                  "iter": it, "games": games_total,
                  "best_eval": best_eval, "best_panel": best_panel, "snaps": snaps, "cards": cards, "args": vars(args)}
            torch.save(ck, latest + ".tmp"); os.replace(latest + ".tmp", latest)
            if it % args.save_every == 0:
                shutil.copy(latest, os.path.join(run, "ckpt", f"iter-{it:05d}.pt"))

        cur_w = os.path.join(run, "weights", "current.json")
        it = done_it = it0
        interrupted = False
        conf_acc = []
        t_ppo0 = time.time()
        ent_start, ent_end = None, None
        vl_vals = []
        last_m = None
        league_mix, league_snaps, league_probs = None, [], []
        if args.league and phase == "self":
            league_mix, league_snaps, league_probs, league_sum = build_pfsp_pool(
                run, learner_iter=champ_iter, db_path=(args.league_db or None)
            )
            print(f"[league] PFSP pool ({len(league_snaps)} champs, mix={league_mix}): {league_sum}", flush=True)
        try:
            for it in range(it0 + 1, args.iters + 1):
                t0 = time.time()
                save_json(net.export(cards, meta(it - 1)), cur_w)
                pool = [x for x in snaps if os.path.exists(x)]
                snaps_league = []
                mix_use = MIX_SELF if phase == "self" else MIX_HARD
                if phase == "self" and args.league and league_mix is not None:
                    mix_use = league_mix
                    snaps_league = list(league_snaps)
                    snap = snaps_league[0] if snaps_league else None
                elif phase == "self":
                    # Rolling opponent pool: sample up to 6 diverse older checkpoints from pool (no frozen gate)
                    if pool:
                        snaps_league.extend(random.sample(pool, min(6, len(pool))))
                    if os.path.exists(champ_path) and champ_path not in snaps_league:
                        snaps_league.append(champ_path)
                    snap = snaps_league[0] if snaps_league else None
                else:
                    snap = random.choice(pool) if pool else None
                    if snap:
                        snaps_league = [snap]
                ddir = os.path.join(run, "data", f"iter-{it:05d}")
                if os.path.exists(ddir):
                    shutil.rmtree(ddir)
                cur_extra_rate = effective_extra_rate(args.extra_rate, gene_state, cards)
                ro_kw = {}
                if args.log_confidence_stats:
                    ro_kw["logConfidence"] = True
                if args.search_rate > 0:
                    ro_kw.update(searchRate=args.search_rate, searchBudget=args.search_budget, searchDets=args.search_dets, searchIters=args.search_iters)
                    pb = {k: v for k, v in (("lay", args.budget_lay_ms), ("buy", args.budget_buy_ms), ("vote", args.budget_vote_ms)) if v > 0}
                    if pb:
                        ro_kw["searchPhaseBudgets"] = pb
                    if args.search_phases:
                        ro_kw["searchPhases"] = [x.strip() for x in args.search_phases.split(",") if x.strip()]
                    if args.log_search_data:
                        ro_kw["logSearch"] = True
                if phase == "self" and args.league and league_probs:
                    ro_kw["snapProbs"] = league_probs
                res = ro.rollout(cur_w, ddir, args.games_per_iter, snap=snap, snaps=snaps_league, temp=args.temp,
                                 mix=mix_use,
                                 sizes={"2": 1.0},
                                 extraRate=cur_extra_rate,
                                 genes=(gene_state["pool"] if cur_extra_rate > 0 else None), **ro_kw)
                t1 = time.time()
                fc = res.get("failedChunks") or []
                if fc:
                    print(f"[ERROR] iter {it} had {len(fc)} double-failed chunks: {fc}", flush=True)
                comp_g = int(res.get("completedGames", (res.get("stats") or {}).get("games", 0)))
                if comp_g < 0.95 * args.games_per_iter:
                    print(f"[ERROR] iter {it} completed {comp_g}/{args.games_per_iter} games (<95%); retrying rollout once...", flush=True)
                    shutil.rmtree(ddir, ignore_errors=True)
                    ro.restart()
                    res = ro.rollout(cur_w, ddir, args.games_per_iter, snap=snap, snaps=snaps_league, temp=args.temp,
                                     mix=mix_use,
                                     sizes={"2": 1.0},
                                     extraRate=cur_extra_rate,
                                     genes=(gene_state["pool"] if cur_extra_rate > 0 else None), **ro_kw)
                    t1 = time.time()
                    comp_g2 = int(res.get("completedGames", (res.get("stats") or {}).get("games", 0)))
                    if comp_g2 < 0.95 * args.games_per_iter:
                        raise RuntimeError(f"Iteration {it}: only {comp_g2}/{args.games_per_iter} games completed (<95%) after retry; failedChunks={res.get('failedChunks')}")
                if args.log_confidence_stats and res.get("confRecords"):
                    conf_acc.extend(res["confRecords"])
                sl_path = os.path.join(ddir, "search-log.jsonl")
                if args.log_search_data and os.path.exists(sl_path):
                    with open(sl_path, "r", encoding="utf-8") as fh:
                        sl_samples = [json.loads(ln) for ln in fh if ln.strip()]
                    if sl_samples:
                        buf_n = append_to_buffer(args.log_search_data, sl_samples, max_samples=args.max_buffer_samples)
                        print(f"  [search log] +{len(sl_samples)} samples -> {args.log_search_data} (total={buf_n})", flush=True)
                d = D.load_dir(ddir)
                if d is None:
                    print("no data collected this iteration", flush=True)
                    continue
                st = d["stats"]
                for wkey in ("cardWpa", "pairWpa"):
                    if st.get(wkey):
                        acc = gene_state.setdefault(wkey, {})
                        for ck_id, cv in st[wkey].items():
                            cur_c = acc.get(ck_id, [0.0, 0])
                            acc[ck_id] = [cur_c[0] + cv[0], cur_c[1] + cv[1]]
                if st.get("cardWin"):
                    lw = gene_state.setdefault("lastBatchCardWin", {})
                    for ck_id, cv in st["cardWin"].items():
                        cur_c = lw.get(ck_id, [0, 0])
                        lw[ck_id] = [cur_c[0] + cv[0], cur_c[1] + cv[1]]
                    if it == args.iters:
                        gene_state["latestIterCardWin"] = st["cardWin"]
                if cur_extra_rate > 0 and st.get("geneStats"):
                    gs_acc = gene_state.setdefault("stats", {})
                    for gk, gv in st["geneStats"].items():
                        cur_g = gs_acc.get(gk, [0, 0, 0.0, 0])
                        gs_acc[gk] = [cur_g[0] + gv[0], cur_g[1] + gv[1], cur_g[2] + gv[2], cur_g[3] + gv[3]]
                    if it % args.gene_gen_every == 0:
                        msg = evolve_genes(gene_state, args.gene_pool, None if net.use_feats else cards)
                        print(msg, flush=True)
                if cur_extra_rate > 0 or st.get("cardWpa"):
                    save_json(gene_state, genes_path)
                games_total += st["games"]
                tt = D.to_torch(d, dev)
                net.train()
                m = ppo_update(net, opt, tt, args, gen)
                t2 = time.time()
                if not all(np.isfinite(v) for v in m.values()):
                    raise RuntimeError(f"non-finite training stats: {m}")
                vh = st["vsHard"]
                train_wr = vh[0] / vh[1] if vh[1] else ""
                ev = ""; evc = ""; eval_opp = ""
                iter_phase = phase
                if args.eval_every > 0 and not args.external_gate and (it % args.eval_every == 0 or it == args.iters):
                    wpath = os.path.join(run, "weights", "eval.json")
                    wj = net.export(cards, meta(it))
                    save_json(wj, wpath)
                    if phase == "hard":
                        eval_opp = "hard"
                        r = ro.eval(wpath, args.eval_games)
                        n = r["w"] + r["l"] + r["t"]
                        ev = (r["w"] + 0.5 * r["t"]) / max(1, n)
                        wj["meta"]["evalVsHard"] = ev
                        print(f"  eval vs Hard: {r['w']}W {r['l']}L {r['t']}T -> {ev:.3f}", flush=True)
                        if ev > best_eval:
                            best_eval = ev
                            save_json(wj, os.path.join(run, "best.json"))
                            if not args.no_publish:
                                write_js(wj, js_path)
                        if args.drop_hard_at > 0 and ev >= args.drop_hard_at:
                            phase = "self"
                            set_champion(wj, it)
                            print(f"  *** PHASE CHANGE: eval vs Hard {ev:.3f} >= {args.drop_hard_at}: no more Hard games. "
                                  f"Phase 'self' from iter {it + 1}; champion = iter {it} ***", flush=True)
                    else:
                        eval_opp = "panel" if args.no_gate else "champion"
                        bg = gene_state.get("best")
                        sg = next((x for x in gene_state.get("pool", []) if x.get("spec") == "shared"), None)
                        cands = []
                        if bg and bg.get("apply"):
                            cands.append(bg)
                        if sg and (not bg or sg.get("id") != bg.get("id")):
                            sg_eval = dict(sg); sg_eval["apply"] = True
                            cands.append(sg_eval)
                        if args.no_gate:
                            # Strictly intergenerational offline benchmark against fixed panel of older RL checkpoints (no Hard AI baseline)
                            anchors = [x for x in sorted(glob.glob(os.path.join(run, "snaps", "*.json"))) if os.path.exists(x)]
                            if os.path.exists(champ_path) and champ_path not in anchors:
                                anchors.append(champ_path)
                            if len(anchors) > 4:
                                step_a = max(1, len(anchors) // 4)
                                anchors = [anchors[0], anchors[step_a], anchors[2 * step_a], anchors[-1]]
                            per_anchor = max(40, args.eval_games // max(1, len(anchors)))
                            pw_tot, pl_tot, pt_tot, det = 0, 0, 0, []
                            for ap_path in anchors:
                                ra = ro.eval(wpath, per_anchor, opp_weights=ap_path)
                                aw, al, at = ra["w"], ra["l"], ra["t"]
                                pw_tot += aw; pl_tot += al; pt_tot += at
                                det.append(f"{os.path.splitext(os.path.basename(ap_path))[0]}:{aw / max(1, aw + al):.2f}")
                            evc = pw_tot / max(1, pw_tot + pl_tot)
                            print(f"  intergen panel ({pw_tot}W {pl_tot}L {pt_tot}T -> {evc:.3f}): " + " | ".join(det), flush=True)
                            best_cand = None
                            test_anchor = anchors[-1] if anchors else champ_path
                            if test_anchor and os.path.exists(test_anchor):
                                r_base = ro.eval(wpath, per_anchor, opp_weights=test_anchor)
                                ev_base = r_base["w"] / max(1, r_base["w"] + r_base["l"])
                                for cg in cands:
                                    rg = ro.eval(wpath, per_anchor, opp_weights=test_anchor, gene=cg)
                                    evg = rg["w"] / max(1, rg["w"] + rg["l"])
                                    print(f"  panel+gene ({cg.get('spec','?')}) vs {os.path.splitext(os.path.basename(test_anchor))[0]}: {rg['w']}W {rg['l']}L -> {evg:.3f}", flush=True)
                                    if evg >= ev_base and (not best_cand or evg > best_cand.get("_evg", 0)):
                                        cg["_evg"] = evg
                                        best_cand = cg
                            if evc >= best_panel or not os.path.exists(js_path):
                                best_panel = max(best_panel, evc)
                                wj["meta"]["evalPanel"] = evc
                                if best_cand:
                                    bc_clean = {k: v for k, v in best_cand.items() if k != "_evg"}
                                    wj["meta"]["bestGene"] = bc_clean
                                set_champion(wj, it)
                                save_json(wj, os.path.join(run, "best.json"))
                                print(f"  *** NEW BEST INTERGEN PANEL: iter {it} (panel {evc:.3f}) ***", flush=True)
                        else:
                            r = ro.eval(wpath, args.eval_games, opp_weights=champ_path)
                            w, l, t_cnt = r["w"], r["l"], r["t"]
                            dec = w + l
                            evc = w / dec if dec else 0.5
                            best_cand = None
                            print(f"  eval vs champion (iter {champ_iter}): {w}W {l}L {t_cnt}T -> {evc:.3f}", flush=True)
                            for cg in cands:
                                rg = ro.eval(wpath, args.eval_games, opp_weights=champ_path, gene=cg)
                                wg, lg, tg = rg["w"], rg["l"], rg["t"]
                                decg = wg + lg
                                evg = wg / decg if decg else 0.5
                                print(f"  eval+gene ({cg.get('spec','?')}) vs champion (iter {champ_iter}): {wg}W {lg}L {tg}T -> {evg:.3f}", flush=True)
                                if evg > evc:
                                    w, l, t_cnt, dec, evc = wg, lg, tg, decg, evg
                                    best_cand = cg
                            if evc >= args.promote_at and evc < args.promote_at + 0.05 and args.promote_confirm > 0 and dec > 0:
                                r2 = ro.eval(wpath, args.promote_confirm, opp_weights=champ_path, gene=best_cand)
                                w += r2["w"]; l += r2["l"]; t_cnt += r2["t"]
                                dec = w + l
                                evc = w / dec if dec else 0.5
                                print(f"  confirm vs champion (+{args.promote_confirm}g): {w}W {l}L {t_cnt}T -> {evc:.3f}", flush=True)
                            if evc >= args.promote_at and dec > 0:
                                wj["meta"]["evalVsChampion"] = evc
                                if best_cand:
                                    wj["meta"]["bestGene"] = best_cand
                                set_champion(wj, it)
                                print(f"  *** NEW CHAMPION: iter {it} (beat previous {evc:.3f} >= {args.promote_at}) ***", flush=True)
                            if args.eval_hard_every > 0 and (it % args.eval_hard_every == 0 or it == args.iters):
                                rh = ro.eval(wpath, args.eval_hard_games)
                                nh = rh["w"] + rh["l"] + rh["t"]
                                ev = (rh["w"] + 0.5 * rh["t"]) / max(1, nh)
                                print(f"  bench vs Hard ({args.eval_hard_games}g): {rh['w']}W {rh['l']}L {rh['t']}T -> {ev:.3f}", flush=True)
                                hard_g = best_cand or (cands[0] if cands else None)
                                if hard_g:
                                    rhg = ro.eval(wpath, args.eval_hard_games, gene=hard_g)
                                    nhg = rhg["w"] + rhg["l"] + rhg["t"]
                                    evhg = (rhg["w"] + 0.5 * rhg["t"]) / max(1, nhg)
                                    print(f"  bench+gene ({hard_g.get('spec','?')}) vs Hard ({args.eval_hard_games}g): {rhg['w']}W {rhg['l']}L {rhg['t']}T -> {evhg:.3f}", flush=True)
                elif it == it0 + 1 and best_eval < 0 and not args.no_publish:
                    write_js(net.export(cards, meta(it)), js_path)  # the game always has some weights
                if it % args.save_every == 0 or it == args.iters:
                    save_json(net.export(cards, meta(it, ev if ev != "" else None)), os.path.join(run, "weights", f"iter-{it:05d}.json"))
                if it % args.snap_every == 0:
                    sp = os.path.join(run, "snaps", f"snap-{it:05d}.json")
                    save_json(net.export(cards, meta(it)), sp)
                    snaps.append(sp)
                    while len(snaps) > args.snap_pool:
                        old = snaps.pop(0)
                        if os.path.exists(old):
                            os.remove(old)
                save_ckpt(it)
                done_it = it
                if not args.keep_all:
                    old = os.path.join(run, "data", f"iter-{it - args.keep_iters:05d}")
                    if os.path.isdir(old):
                        shutil.rmtree(old)
                dt = time.time() - t0
                row = [it, games_total, d["N"], f"{float(tt['R'].mean()):.4f}", f"{m['pl']:.5f}", f"{m['vl']:.5f}", f"{m['ent']:.4f}",
                       f"{m['kl']:.5f}", f"{m['cf']:.4f}", (f"{train_wr:.3f}" if train_wr != "" else ""), (f"{ev:.3f}" if ev != "" else ""),
                       f"{dt:.1f}", f"{t1 - t0:.1f}", f"{t2 - t1:.1f}", f"{st['games'] / (t1 - t0):.2f}", f"{d['N'] / (t1 - t0):.0f}",
                       iter_phase, eval_opp, (f"{evc:.3f}" if evc != "" else ""), (champ_iter if champ_iter is not None else "")]
                if os.path.exists(log_path):
                    migrate_log(log_path)
                append_log_row(log_path, row)
                if ent_start is None:
                    ent_start = float(m["ent"])
                ent_end = float(m["ent"])
                vl_vals.append(float(m["vl"]))
                last_m = dict(m)
                print(f"iter {it:4d} | games {games_total:6d} | dec {d['N']:6d} | ret {row[3]:>7} | ent {row[6]} | kl {row[7]} | "
                      f"{iter_phase} | vsHard(train) {row[9] or '-':>5} | eval {row[10] or row[18] or '-':>5} | {dt:.1f}s ({row[14]} g/s)", flush=True)
        except KeyboardInterrupt:
            interrupted = True
            print("\nInterrupted: saving checkpoint", flush=True)
            save_ckpt(done_it)
        res_ppo_path = args.result_json or os.path.join(run, "result_ppo.json")
        write_json_atomic(res_ppo_path, {
            "stage": "ppo",
            "it_start": it0 + 1,
            "it_end": done_it,
            "games_total": games_total,
            "ent_start": ent_start,
            "ent_end": ent_end,
            "mean_vl": (sum(vl_vals) / len(vl_vals)) if vl_vals else None,
            "last_metrics": last_m,
            "ckpt": latest,
            "weights": os.path.join(run, "weights", f"iter-{done_it:05d}.json") if done_it else cur_w,
            "log_path": log_path,
            "interrupted": interrupted,
            "elapsed_sec": round(time.time() - t_ppo0, 2),
        })
        print("done." if not interrupted else "stopped.", flush=True)
        if args.log_confidence_stats and conf_acc:
            print_confidence_summary(conf_acc, "Training Rollout")
    finally:
        ro.close()


if __name__ == "__main__":
    main()
