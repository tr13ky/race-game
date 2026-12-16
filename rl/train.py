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
MIX_SELF = {"self": 0.6, "snap": 0.4}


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
    ap.add_argument("--drop-hard-at", type=float, default=0.6, help="once eval vs Hard reaches this, switch to phase 'self' (champion play only); 0 disables")
    ap.add_argument("--promote-at", type=float, default=0.55, help="phase self: win rate vs champion (decided games) needed to become the new champion")
    ap.add_argument("--snap-every", type=int, default=20)
    ap.add_argument("--snap-pool", type=int, default=10, help="max snapshots kept in the opponent pool")
    ap.add_argument("--save-every", type=int, default=10, help="keep ckpt/iter-N.pt and weights/iter-N.json every N iters")
    ap.add_argument("--keep-iters", type=int, default=20)
    ap.add_argument("--keep-all", action="store_true")
    ap.add_argument("--chunk", type=int, default=8, help="games per rollout work unit")
    ap.add_argument("--temp", type=float, default=1.0, help="sampling temperature during rollouts")
    ap.add_argument("--seed", type=int, default=None)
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
            it0, games_total, best_eval, snaps = 0, 0, -1.0, []
            phase, champ_iter = "hard", None
            if os.path.exists(log_path):
                os.replace(log_path, log_path + ".old")
        if os.path.exists(log_path):
            migrate_log(log_path)
        else:
            with open(log_path, "w", newline="") as fh:
                csv.writer(fh).writerow(LOG_COLS)
        gen = torch.Generator(); gen.manual_seed(args.seed or 0)

        def meta(it, ev=None):
            return {"iter": it, "games": games_total, "evalVsHard": ev, "date": datetime.date.today().isoformat()}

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
                json.dump({"phase": phase, "champion_iter": champ_iter, "best_eval": best_eval, "iter": it, "games": games_total}, fh)
            ck = {"phase": phase, "champion_iter": champ_iter, "model": net.state_dict(), "opt": opt.state_dict(), "iter": it, "games": games_total,
                  "best_eval": best_eval, "snaps": snaps, "cards": cards, "args": vars(args)}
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
                pool = list(snaps)
                if phase == "self":
                    pool = [x for x in pool if os.path.exists(x)] + [champ_path]  # champion is always in the pool
                snap = random.choice(pool) if pool else None
                ddir = os.path.join(run, "data", f"iter-{it:05d}")
                if os.path.exists(ddir):
                    shutil.rmtree(ddir)
                res = ro.rollout(cur_w, ddir, args.games_per_iter, snap=snap, temp=args.temp,
                              mix=(MIX_SELF if phase == "self" else MIX_HARD))
                t1 = time.time()
                d = D.load_dir(ddir)
                if d is None:
                    print("no data collected this iteration", flush=True)
                    continue
                st = d["stats"]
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
                        eval_opp = "champion"
                        r = ro.eval(wpath, args.eval_games, opp_weights=champ_path)
                        dec = r["w"] + r["l"]
                        evc = r["w"] / dec if dec else 0.5
                        print(f"  eval vs champion (iter {champ_iter}): {r['w']}W {r['l']}L {r['t']}T -> {evc:.3f}", flush=True)
                        if evc >= args.promote_at and dec > 0:
                            wj["meta"]["evalVsChampion"] = evc
                            set_champion(wj, it)
                            print(f"  *** NEW CHAMPION: iter {it} (beat previous {evc:.3f} >= {args.promote_at}) ***", flush=True)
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
