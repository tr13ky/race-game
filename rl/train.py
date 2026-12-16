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
            "train_winrate_vs_hard", "eval_vs_hard", "sec_iter", "sec_rollout", "sec_update", "games_per_sec", "decisions_per_sec"]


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
            print(f"resumed from iter {it0}", flush=True)
        else:
            cards = ro.cards()
            net = RaceNet(len(cards)).to(dev)
            opt = torch.optim.Adam(net.parameters(), lr=args.lr)
            it0, games_total, best_eval, snaps = 0, 0, -1.0, []
            if os.path.exists(log_path):
                os.replace(log_path, log_path + ".old")
        if not os.path.exists(log_path):
            with open(log_path, "w", newline="") as fh:
                csv.writer(fh).writerow(LOG_COLS)
        gen = torch.Generator(); gen.manual_seed(args.seed or 0)

        def meta(it, ev=None):
            return {"iter": it, "games": games_total, "evalVsHard": ev, "date": datetime.date.today().isoformat()}

        def save_ckpt(it):
            ck = {"model": net.state_dict(), "opt": opt.state_dict(), "iter": it, "games": games_total,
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
                snap = random.choice(snaps) if snaps else None
                ddir = os.path.join(run, "data", f"iter-{it:05d}")
                if os.path.exists(ddir):
                    shutil.rmtree(ddir)
                res = ro.rollout(cur_w, ddir, args.games_per_iter, snap=snap, temp=args.temp)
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
                ev = ""
                if it % args.eval_every == 0 or it == args.iters:
                    wpath = os.path.join(run, "weights", "eval.json")
                    wj = net.export(cards, meta(it))
                    save_json(wj, wpath)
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
                       f"{dt:.1f}", f"{t1 - t0:.1f}", f"{t2 - t1:.1f}", f"{st['games'] / (t1 - t0):.2f}", f"{d['N'] / (t1 - t0):.0f}"]
                with open(log_path, "a", newline="") as fh:
                    csv.writer(fh).writerow(row)
                print(f"iter {it:4d} | games {games_total:6d} | dec {d['N']:6d} | ret {row[3]:>7} | ent {row[6]} | kl {row[7]} | "
                      f"vsHard(train) {row[9] or '-':>5} | eval {row[10] or '-':>5} | {dt:.1f}s ({row[14]} g/s)", flush=True)
        except KeyboardInterrupt:
            interrupted = True
            print("\nInterrupted: saving checkpoint", flush=True)
            save_ckpt(done_it)
        print("done." if not interrupted else "stopped.", flush=True)
    finally:
        ro.close()


if __name__ == "__main__":
    main()
