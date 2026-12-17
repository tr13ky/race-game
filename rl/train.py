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
from model import RaceNet, save_json, load_json, segment_log_softmax, segment_entropy
from rollout_client import Rollout

LOG_COLS = ["iter", "games", "decisions", "mean_return", "policy_loss", "value_loss", "entropy", "kl", "clip_frac",
            "train_winrate_vs_hard", "eval_vs_hard", "sec_iter", "sec_rollout", "sec_update", "games_per_sec", "decisions_per_sec",
            "phase", "eval_opp", "eval_vs_champion", "champion_iter"]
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
    "shop_deck": ("shopPlan", "shopMoney", "deckSync", "combo", "econDiscard", "deckTempo"),
    "corp_policy": ("corpW", "corpPlay", "policyCorp", "typePolCombo", "combo", "presCare"),
    "counter_opp": ("threat", "clsHold", "silenceDisc", "popLockOpp", "exploitVote", "exploitPlace", "exploitCls"),
    "stockfish_gto": ("sfSearch", "wpaW", "threat", "tempScale", "gtoAtkPlace", "exploitVote", "exploitPlace"),
    "tempo_aggro": ("tempScale", "layBias", "buyBias", "atkOverthrow", "holdFlipAtk"),
    "tactical_combos": ("shadowRally", "internTech", "silenceDisc", "clsDarkMoney", "spreadVotes"),
    "second_econ": ("secEcon", "clsDarkMoney", "shopPlan", "corpW", "econDiscard", "presCare"),
    "deny_engine": ("buyDeny", "threat", "silenceDisc", "secEcon", "popLockOpp"),
    "combo_engine": ("comboSyn", "shopCombo", "typePolCombo", "econDiscard", "shadowRally", "internTech"),
    "overthrow_corp": ("atkOverthrow", "gtoAtkPlace", "holdFlipAtk", "policyCorp", "shopCombo"),
    "deck_builder": ("deckTempo", "purgeOpt", "drawEngine", "econDiscard", "shopPlan", "internTech"),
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


def parse():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--run", required=True)
    ap.add_argument("--iters", type=int, default=1000)
    ap.add_argument("--games-per-iter", type=int, default=256)
    ap.add_argument("--workers", type=int, default=None, help="browser pages (default: CPU cores - 1)")
    ap.add_argument("--device", default="auto", help="cuda | cpu | auto")
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--minibatch", type=int, default=4096, help="decisions per minibatch")
    ap.add_argument("--clip", type=float, default=0.2)
    ap.add_argument("--ent", type=float, default=0.01)
    ap.add_argument("--vf", type=float, default=0.5)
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
    ap.add_argument("--extra-rate", type=float, default=0.10, help="fraction of rollout games testing extra tactical/behavioral genes (0 = off)")
    ap.add_argument("--gene-pool", type=int, default=6, help="number of candidate genes evolved across generations")
    ap.add_argument("--gene-gen-every", type=int, default=5, help="evolve and spread winning genes every N iters")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--no-publish", action="store_true", help="do not write data/rl-weights.js")
    return ap.parse_args()


def write_js(w, path):
    tmp = path + ".tmp"
    with open(tmp, "w") as fh:
        fh.write("const RL_WEIGHTS=")
        json.dump(w, fh, separators=(",", ":"))
        fh.write(";\n")
    os.replace(tmp, path)


def migrate_log(path):
    """Make an old log.csv (without the phase columns) match LOG_COLS, keeping its rows."""
    with open(path, newline="") as fh:
        rows = list(csv.reader(fh))
    if not rows or rows[0] == LOG_COLS:
        return
    hdr = rows[0]
    out = [LOG_COLS]
    for r in rows[1:]:
        d = dict(zip(hdr, r))
        if "phase" not in d:
            d["phase"] = "hard"
            d["eval_opp"] = "hard" if d.get("eval_vs_hard") else ""
        out.append([d.get(c, "") for c in LOG_COLS])
    with open(path, "w", newline="") as fh:
        csv.writer(fh).writerows(out)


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


def ppo_update(net, opt, t, args, gen):
    dev = t["S"].device
    N = t["N"]
    with torch.no_grad():
        v_old = net.value(t["S"])
        adv = t["R"] - v_old
    adv = (adv - adv.mean()) / (adv.std() + 1e-8)
    stats = dict(pl=0.0, vl=0.0, ent=0.0, kl=0.0, cf=0.0, n=0)
    stop = False
    for ep in range(args.epochs):
        perm = torch.randperm(N, device=dev, generator=gen) if dev.type == "cpu" else torch.randperm(N, device=dev)
        for i in range(0, N, args.minibatch):
            b = perm[i:i + args.minibatch]
            n, local, oi, start = minibatch_view(t, b)
            z = net.logits(t["S"][b], t["O"][oi], t["I"][oi], local)
            logp_all, _ = segment_log_softmax(z, local, n)
            logp = logp_all[start + t["K"][b]]
            ratio = (logp - t["LP"][b]).exp()
            a = adv[b]
            pl = -torch.min(ratio * a, ratio.clamp(1 - args.clip, 1 + args.clip) * a).mean()
            v = net.value(t["S"][b])
            vl = ((v - t["R"][b]) ** 2).mean()
            ent = segment_entropy(logp_all, local, n).mean()
            loss = pl + args.vf * vl - args.ent * ent
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), args.max_grad_norm)
            opt.step()
            with torch.no_grad():
                kl = (t["LP"][b] - logp).mean().item()
                cf = ((ratio - 1).abs() > args.clip).float().mean().item()
            for k, x in (("pl", pl), ("vl", vl), ("ent", ent)):
                stats[k] += x.item()
            stats["kl"] += kl; stats["cf"] += cf; stats["n"] += 1
            if args.target_kl and kl > args.target_kl:
                stop = True
                break
        if stop:
            break
    n = max(1, stats["n"])
    return {k: stats[k] / n for k in ("pl", "vl", "ent", "kl", "cf")}


def main():
    args = parse()
    if args.seed is not None:
        random.seed(args.seed); np.random.seed(args.seed); torch.manual_seed(args.seed)
    dev = torch.device("cuda" if (args.device == "auto" and torch.cuda.is_available()) else ("cpu" if args.device == "auto" else args.device))
    print("device:", dev, torch.cuda.get_device_name(0) if dev.type == "cuda" else "(cpu)", flush=True)
    run = os.path.join(HERE, "runs", args.run)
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
        if args.resume and os.path.exists(latest):
            ck = torch.load(latest, map_location="cpu", weights_only=False)
            cards = ck["cards"]
            net = RaceNet(len(cards)).to(dev)
            net.load_state_dict(ck["model"])
            opt = torch.optim.Adam(net.parameters(), lr=args.lr)
            opt.load_state_dict(ck["opt"])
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
            net = RaceNet(len(cards)).to(dev)
            opt = torch.optim.Adam(net.parameters(), lr=args.lr)
            it0, games_total, best_eval, best_panel, snaps = 0, 0, -1.0, 0.0, []
            phase, champ_iter = "hard", None
            if os.path.exists(log_path):
                os.replace(log_path, log_path + ".old")
        if os.path.exists(log_path):
            migrate_log(log_path)
        else:
            with open(log_path, "w", newline="") as fh:
                csv.writer(fh).writerow(LOG_COLS)
        gen = torch.Generator(); gen.manual_seed(args.seed or 0)
        genes_path = os.path.join(run, "genes.json")
        if args.resume and os.path.exists(genes_path):
            gene_state = load_json(genes_path)
            gene_state.setdefault("cardWpa", {})
            gene_state.setdefault("pairWpa", {})
            if gene_state.get("pool") and not any(g.get("spec") == "pres_exploit" for g in gene_state["pool"]):
                gene_state["pool"][-1] = random_gene(f"g{gene_state.get('gen', 1)}_pe", elites=gene_state.get("elites"), spec="pres_exploit")
        else:
            gene_state = init_gene_state(args.gene_pool, cards)
        gene_state["lastBatchCardWin"] = {}
        if args.extra_rate > 0:
            save_json(gene_state, genes_path)

        def meta(it, ev=None):
            m = {"iter": it, "games": games_total, "evalVsHard": ev, "date": datetime.date.today().isoformat()}
            if gene_state.get("best"):
                m["bestGene"] = gene_state["best"]
            priors = build_wpa_priors(gene_state)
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
            ck = {"phase": phase, "champion_iter": champ_iter, "model": net.state_dict(), "opt": opt.state_dict(), "iter": it, "games": games_total,
                  "best_eval": best_eval, "best_panel": best_panel, "snaps": snaps, "cards": cards, "args": vars(args)}
            torch.save(ck, latest + ".tmp"); os.replace(latest + ".tmp", latest)
            if it % args.save_every == 0:
                shutil.copy(latest, os.path.join(run, "ckpt", f"iter-{it:05d}.pt"))

        cur_w = os.path.join(run, "weights", "current.json")
        it = done_it = it0
        interrupted = False
        try:
            for it in range(it0 + 1, args.iters + 1):
                t0 = time.time()
                save_json(net.export(cards, meta(it - 1)), cur_w)
                pool = [x for x in snaps if os.path.exists(x)]
                snaps_league = []
                if phase == "self":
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
                res = ro.rollout(cur_w, ddir, args.games_per_iter, snap=snap, snaps=snaps_league, temp=args.temp,
                              mix=(MIX_SELF if phase == "self" else MIX_HARD),
                              sizes={"2": 1.0},
                              extraRate=cur_extra_rate,
                              genes=(gene_state["pool"] if cur_extra_rate > 0 else None))
                t1 = time.time()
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
                        msg = evolve_genes(gene_state, args.gene_pool, cards)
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
                if it % args.eval_every == 0 or it == args.iters:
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
                with open(log_path, "a", newline="") as fh:
                    csv.writer(fh).writerow(row)
                print(f"iter {it:4d} | games {games_total:6d} | dec {d['N']:6d} | ret {row[3]:>7} | ent {row[6]} | kl {row[7]} | "
                      f"{iter_phase} | vsHard(train) {row[9] or '-':>5} | eval {row[10] or row[18] or '-':>5} | {dt:.1f}s ({row[14]} g/s)", flush=True)
        except KeyboardInterrupt:
            interrupted = True
            print("\nInterrupted: saving checkpoint", flush=True)
            save_ckpt(done_it)
        print("done." if not interrupted else "stopped.", flush=True)
    finally:
        ro.close()


if __name__ == "__main__":
    main()
