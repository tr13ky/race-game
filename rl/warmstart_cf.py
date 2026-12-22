"""Warm start of the card-feature net (cf1) from the shipped OBAMA-2559 teacher (see rl/CARDFEAT-SPEC.md).
Steps: (1) copy teacher weights except emb, (2) fit card encoder to teacher.emb (R2 all + 10% hold-out),
(3) distill policy/value on search_buffer + golden + fresh teacher rollouts, (4) paired evals, (5) scaffold the cf1 run dir.
Usage: python rl/warmstart_cf.py --out E:/race-rl/runs/cf1 [--games 400] [--hid 48] [--epochs 6] [--eval-pairs 400] [--no-eval] [--scaffold]
"""
import argparse, json, os, shutil, sys, time
import numpy as np
import torch
import torch.nn as nn

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import data as D
from model import RaceNet, net_from_json, segment_log_softmax, save_json, load_json, S_DIM, A_DIM
from rollout_client import Rollout


def load_teacher_json():
    t = open(os.path.join(REPO, "data", "rl-weights.js"), encoding="utf-8").read()
    return json.loads(t[t.index("{"): t.rindex("}") + 1])


def load_value_heads(net, wj):
    with torch.no_grad():
        net.v1.weight.copy_(torch.tensor(wj["V1"]).view_as(net.v1.weight)); net.v1.bias.copy_(torch.tensor(wj["vb1"]))
        net.v2.weight.copy_(torch.tensor(wj["v2"]).view_as(net.v2.weight)); net.v2.bias.copy_(torch.tensor(wj["vb2"]))
        net.vp_head.weight.zero_(); net.vp_head.bias.zero_()


def r2(pred, tgt):
    sst = ((tgt - tgt.mean(0, keepdim=True)) ** 2).sum().item()
    return 1.0 - ((pred - tgt) ** 2).sum().item() / max(sst, 1e-12)


def fit_encoder(F, Y, hid, steps=6000, lr=3e-3, wd=1e-5, seed=0, dev="cpu"):
    torch.manual_seed(seed)
    enc = nn.Sequential(nn.Linear(F.shape[1], hid), nn.ReLU(), nn.Linear(hid, Y.shape[1])).to(dev)
    opt = torch.optim.Adam(enc.parameters(), lr=lr, weight_decay=wd)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, steps)
    F, Y = F.to(dev), Y.to(dev)
    for _ in range(steps):
        opt.zero_grad(); loss = ((enc(F) - Y) ** 2).mean(); loss.backward(); opt.step(); sched.step()
    return enc.cpu()


def ragged_from_padded(z, idmap):
    """padded npz (I indexes the TEACHER card list) -> ragged arrays + teacher/student card rows."""
    m = z["legal_mask"].astype(bool)
    cnt = m.sum(1); keep = cnt >= 2
    n = int(keep.sum())
    S = torch.from_numpy(z["S"][keep]).float()
    mm = m[keep]
    O = torch.from_numpy(z["O"][keep][mm]).float()
    It = torch.from_numpy(z["I"][keep][mm].astype(np.int64))
    Is = idmap[It]
    DEC = torch.repeat_interleave(torch.arange(n), torch.from_numpy(cnt[keep]).long())
    return dict(S=S, O=O, It=It, Is=Is, DEC=DEC, N=n)


def ragged_from_shards(d, idmap):
    t = D.to_torch(d)
    keep = t["CNT"] >= 2
    # re-index decisions to those kept
    new_id = torch.cumsum(keep.long(), 0) - 1
    mopt = keep[t["DEC"]]
    return dict(S=t["S"][keep], O=t["O"][mopt], It=t["I"][mopt], Is=idmap[t["I"][mopt]], DEC=new_id[t["DEC"][mopt]], N=int(keep.sum()))


def cat_ragged(parts):
    off, out = 0, {k: [] for k in ("S", "O", "It", "Is", "DEC")}
    for p in parts:
        for k in ("S", "O", "It", "Is"):
            out[k].append(p[k])
        out["DEC"].append(p["DEC"] + off); off += p["N"]
    r = {k: torch.cat(v) for k, v in out.items()}; r["N"] = off
    return r


@torch.no_grad()
def teacher_targets(T, R, dev, bs=200000):
    zs, vs = [], []
    for a in range(0, R["N"], 4096):
        b = min(R["N"], a + 4096)
        # options of decisions a..b
        o0 = int((R["DEC"] < a).sum()); o1 = int((R["DEC"] < b).sum())
        dec = R["DEC"][o0:o1] - a
        zs.append(T.logits(R["S"][a:b].to(dev), R["O"][o0:o1].to(dev), R["It"][o0:o1].to(dev), dec.to(dev)).cpu())
        vs.append(T.value(R["S"][a:b].to(dev)).cpu())
    return torch.cat(zs), torch.cat(vs)


def batches(R, bs, shuffle, gen=None):
    N = R["N"]
    ofs = torch.zeros(N + 1, dtype=torch.long); ofs[1:] = torch.cumsum(torch.bincount(R["DEC"], minlength=N), 0)
    order = torch.randperm(N, generator=gen) if shuffle else torch.arange(N)
    for a in range(0, N, bs):
        ids = order[a:a + bs]
        cnt = ofs[ids + 1] - ofs[ids]
        opt_idx = torch.cat([torch.arange(int(ofs[i]), int(ofs[i + 1])) for i in ids.tolist()])
        dec = torch.repeat_interleave(torch.arange(len(ids)), cnt)
        yield ids, opt_idx, dec


def kl_top1(S_net, R, ZT, VT, dev, bs=4096):
    """mean KL(teacher||student), top-1 agreement, value MSE of student net on R."""
    S_net.eval(); kls, agree, vmse, n = 0.0, 0, 0.0, 0
    with torch.no_grad():
        for ids, oi, dec in batches(R, bs, False):
            zs = S_net.logits(R["S"][ids].to(dev), R["O"][oi].to(dev), R["Is"][oi].to(dev), dec.to(dev)).cpu()
            zt = ZT[oi]; k = len(ids)
            lps, _ = segment_log_softmax(zs, dec, k); lpt, _ = segment_log_softmax(zt, dec, k)
            kls += (lpt.exp() * (lpt - lps)).sum().item()
            ms = torch.full((k,), -1e9).index_reduce_(0, dec, zs, "amax", include_self=True)
            mt = torch.full((k,), -1e9).index_reduce_(0, dec, zt, "amax", include_self=True)
            # top-1 agreement: argmax option positions
            def am(z, mx):
                pos = torch.where(z >= mx[dec] - 1e-9, torch.arange(len(z)).float(), torch.full((len(z),), 1e9))
                return torch.full((k,), 1e9).index_reduce_(0, dec, pos, "amin", include_self=True)
            agree += (am(zs, ms) == am(zt, mt)).sum().item()
            vmse += ((S_net.value(R["S"][ids].to(dev)).cpu() - VT[ids]) ** 2).sum().item(); n += k
    return kls / n, agree / n, vmse / n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="E:/race-rl/runs/cf1")
    ap.add_argument("--games", type=int, default=400, help="fresh teacher self-play games for distill states")
    ap.add_argument("--hid", type=int, default=48)
    ap.add_argument("--fit-steps", type=int, default=6000)
    ap.add_argument("--epochs", type=int, default=6)
    ap.add_argument("--lr", type=float, default=5e-4)
    ap.add_argument("--vw", type=float, default=1.0)
    ap.add_argument("--eval-pairs", type=int, default=400)
    ap.add_argument("--workers", type=int, default=10)
    ap.add_argument("--no-eval", action="store_true")
    ap.add_argument("--scaffold", action="store_true", help="write the cf1 run dir (ckpt/latest.pt, champion, state, ...) from warmstart.json/.pt")
    args = ap.parse_args()
    out = args.out; os.makedirs(out, exist_ok=True)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    ws_json, ws_pt = os.path.join(out, "warmstart.json"), os.path.join(out, "warmstart.pt")
    teacher_path = os.path.join(out, "panel_weights", "OBAMA-2559.json")
    os.makedirs(os.path.dirname(teacher_path), exist_ok=True)
    tj = load_teacher_json()
    save_json(tj, teacher_path)
    report = {}
    rep_path = os.path.join(out, "warmstart_report.json")

    if args.scaffold:
        return scaffold(out, ws_json, ws_pt)

    ro = Rollout(workers=args.workers, chunk=8)
    try:
        cur_cards = ro.cards()
        feats, _, ver = ro.card_feats()
        t_cards = tj["cards"]; assert tj["dims"]["S"] == S_DIM and tj["dims"]["A"] == A_DIM
        # teacher-row -> student-row map (0 -> 0)
        pos = {c: i + 1 for i, c in enumerate(cur_cards)}
        idmap = torch.tensor([0] + [pos[c] for c in t_cards], dtype=torch.long)
        T = net_from_json(tj).to(dev); load_value_heads(T, tj); T.eval()
        emb_t = T.emb.weight.detach().cpu()  # [144,16]
        srows = idmap[1:]  # student rows of teacher cards
        F, Y = feats[srows], emb_t[1:]

        # ---- (2) encoder fit + R2
        t0 = time.time()
        enc = fit_encoder(F, Y, args.hid, steps=args.fit_steps)
        r2_all = r2(enc(F), Y)
        W1e = T.l1.weight.detach().cpu()[:, S_DIM + A_DIM:]  # [128,16] projection used by logits
        proj = lambda e: e @ W1e.T
        r2_proj_all = r2(proj(enc(F)), proj(Y))
        ho = []
        g = torch.Generator().manual_seed(1)
        for sd in range(5):
            perm = torch.randperm(len(F), generator=g); nh = max(1, round(0.1 * len(F)))
            te, tr = perm[:nh], perm[nh:]
            e2 = fit_encoder(F[tr], Y[tr], args.hid, steps=args.fit_steps, seed=sd + 10)
            ho.append((r2(e2(F[te]), Y[te]), r2(proj(e2(F[te])), proj(Y[te])), r2(e2(F[tr]), Y[tr])))
        ho = np.array(ho)
        report["encoder_fit"] = {"hidden": args.hid, "cf_dims": int(feats.shape[1]), "cards_fit": len(F), "r2_all_cards": r2_all, "r2_proj_all_cards": r2_proj_all,
                                 "holdout10pct_r2_emb_mean": float(ho[:, 0].mean()), "holdout10pct_r2_emb_each": ho[:, 0].round(3).tolist(),
                                 "holdout10pct_r2_proj_mean": float(ho[:, 1].mean()), "holdout_train_r2_mean": float(ho[:, 2].mean()), "secs": time.time() - t0}
        print("[encoder fit]", json.dumps(report["encoder_fit"]), flush=True)

        # ---- (1) build student
        S_net = RaceNet(len(cur_cards), card_feats=feats, enc_hidden=args.hid).to(dev)
        with torch.no_grad():
            for n in ("l1", "l2", "l3", "v1", "v2", "vp_head"):
                getattr(S_net, n).load_state_dict(getattr(T, n).state_dict())
            S_net.card_enc.load_state_dict(enc.state_dict())
            S_net.null_emb.copy_(emb_t[0].to(dev))

        # ---- (3) distill data
        parts_tr, parts_val = [], None
        sb = np.load(os.path.join(HERE, "data", "search_buffer.npz"), allow_pickle=True)
        parts_tr.append(ragged_from_padded(sb, idmap))
        gz = np.load(os.path.join(HERE, "data", "golden_test.npz"), allow_pickle=True)
        parts_val = ragged_from_padded(gz, idmap)
        if args.games > 0:
            rd = os.path.join(out, "_teacher_rollouts"); shutil.rmtree(rd, ignore_errors=True)
            t0 = time.time()
            ro.rollout(teacher_path, rd, args.games, temp=1.0)
            d = D.load_dir(rd)
            parts_tr.append(ragged_from_shards(d, idmap))
            print(f"[rollouts] {args.games} teacher games -> {parts_tr[-1]['N']} decisions in {time.time()-t0:.0f}s", flush=True)
            shutil.rmtree(rd, ignore_errors=True)
        TR = cat_ragged(parts_tr); VA = parts_val
        TR["ZT"], TR["VT"] = teacher_targets(T, TR, dev); VA["ZT"], VA["VT"] = teacher_targets(T, VA, dev)
        print(f"[distill] train decisions {TR['N']} (options {len(TR['Is'])}), golden val {VA['N']}", flush=True)
        pre = kl_top1(S_net, VA, VA["ZT"], VA["VT"], dev)
        pre_tr = kl_top1(S_net, TR, TR["ZT"], TR["VT"], dev)
        print(f"[distill] BEFORE golden: KL={pre[0]:.4f} top1={pre[1]*100:.1f}% vmse={pre[2]:.5f} | train KL={pre_tr[0]:.4f} top1={pre_tr[1]*100:.1f}%", flush=True)

        opt = torch.optim.Adam(S_net.parameters(), lr=args.lr)
        nb = (TR["N"] + 2047) // 2048
        sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs * nb)
        gen = torch.Generator().manual_seed(0)
        hist = []
        best = (1e9, None)
        for ep in range(args.epochs):
            S_net.train(); tl = 0.0
            for ids, oi, dec in batches(TR, 2048, True, gen):
                k = len(ids)
                zs = S_net.logits(TR["S"][ids].to(dev), TR["O"][oi].to(dev), TR["Is"][oi].to(dev), dec.to(dev))
                lps, _ = segment_log_softmax(zs, dec.to(dev), k)
                lpt, _ = segment_log_softmax(TR["ZT"][oi].to(dev), dec.to(dev), k)
                kl = (lpt.exp() * (lpt - lps)).sum() / k
                vl = ((S_net.value(TR["S"][ids].to(dev)) - TR["VT"][ids].to(dev)) ** 2).mean()
                loss = kl + args.vw * vl
                opt.zero_grad(); loss.backward(); opt.step(); sched.step(); tl += kl.item() * k
            m = kl_top1(S_net, VA, VA["ZT"], VA["VT"], dev)
            hist.append({"epoch": ep + 1, "train_kl": tl / TR["N"], "golden_kl": m[0], "golden_top1": m[1], "golden_vmse": m[2]})
            print(f"[distill] epoch {ep+1}: train KL={tl/TR['N']:.4f} | golden KL={m[0]:.4f} top1={m[1]*100:.1f}% vmse={m[2]:.5f}", flush=True)
            if m[0] < best[0]:
                best = (m[0], {k_: v.detach().clone() for k_, v in S_net.state_dict().items()})
        S_net.load_state_dict(best[1])
        post = kl_top1(S_net, VA, VA["ZT"], VA["VT"], dev)
        report["distill"] = {"train_decisions": TR["N"], "golden_decisions": VA["N"], "golden_before": {"kl": pre[0], "top1": pre[1], "vmse": pre[2]},
                             "golden_after": {"kl": post[0], "top1": post[1], "vmse": post[2]}, "epochs": hist}
        # ---- export
        meta = {k: v for k, v in tj["meta"].items() if k not in ("wpaPriors", "championTag", "sprt", "btRating", "evalVsPrevChamp")}
        bg = dict(meta.get("bestGene") or {}); bg.pop("oneTrick", None)
        if bg: meta["bestGene"] = bg
        meta.update(iter=0, games=0, warmStartFrom="OBAMA-2559", cfVersion=ver)
        wj = S_net.export(cur_cards, meta)
        save_json(wj, ws_json)
        ck = {"phase": "self", "champion_iter": 0, "model": {k_: v.cpu() for k_, v in S_net.state_dict().items()}, "opt": None, "opt_ppo": None, "opt_distill": None,
              "iter": 0, "games": 0, "best_eval": 0.0, "best_panel": 0.0, "snaps": [], "cards": cur_cards, "args": {"warmstart": True}}
        torch.save(ck, ws_pt)
        print("saved", ws_json, ws_pt, flush=True)

        # ---- (4) paired evals (temp 0, search off)
        if not args.no_eval:
            seeds = json.load(open(os.path.join(HERE, "eval", "seeds", "select.json")))[:args.eval_pairs]
            def ev(label, **kw):
                t0 = time.time()
                r = ro.eval_pairs(seeds=seeds, temp=0.0, search=False, **kw)
                sc = np.array([p["pair_score"] for p in r["pairs"]])
                se = float(sc.std(ddof=1) / np.sqrt(len(sc))) if len(sc) > 1 else 0.0
                res = {"pairs": len(sc), "win_rate": float(sc.mean()), "se": se}
                print(f"[eval] {label}: {res['win_rate']*100:.2f}% +-{1.96*se*100:.2f} ({len(sc)} pairs, {time.time()-t0:.0f}s)", flush=True)
                report.setdefault("eval", {})[label] = res
                json.dump(report, open(rep_path, "w"), indent=1)
            ev("student(gene off) vs OBAMA-2559(gene off)", weights=ws_json, opp_weights=teacher_path, use_best_gene=False, opp_use_best_gene=False)
            ev("student(gene on) vs OBAMA-2559(gene on)", weights=ws_json, opp_weights=teacher_path, use_best_gene=True, opp_use_best_gene=True)
            ev("student(gene off) vs OBAMA-2559(gene on)", weights=ws_json, opp_weights=teacher_path, use_best_gene=False, opp_use_best_gene=True)
            ev("student(gene off) vs TRUMP", weights=ws_json, level="hard", use_best_gene=False)
            ev("student(gene on) vs TRUMP", weights=ws_json, level="hard", use_best_gene=True)
            ev("teacher(gene off) vs TRUMP", weights=teacher_path, level="hard", use_best_gene=False)
            ev("teacher(gene on) vs TRUMP", weights=teacher_path, level="hard", use_best_gene=True)
        json.dump(report, open(rep_path, "w"), indent=1)
        print("report ->", rep_path, flush=True)
    finally:
        ro.close()


def scaffold(out, ws_json, ws_pt):
    """Create the cf1 run directory so cycle_expi.py / train.py --resume can start from the warm-started net."""
    for sub in ("ckpt", "weights", "snaps", "data", "eval"):
        os.makedirs(os.path.join(out, sub), exist_ok=True)
    wj = load_json(ws_json)
    wj["meta"]["championTag"] = "cf1-warmstart"
    for dst in ("champion.json", "best.json", os.path.join("snaps", "champ-00000.json"), os.path.join("weights", "iter-00000.json")):
        save_json(wj, os.path.join(out, dst))
    for dst in ("latest.pt", "champ-00000.pt", "iter-00000.pt"):
        shutil.copy2(ws_pt, os.path.join(out, "ckpt", dst))
    json.dump({"phase": "self", "champion_iter": 0, "best_eval": 0.0, "best_panel": 0.0, "iter": 0, "games": 0}, open(os.path.join(out, "state.json"), "w"))
    print("scaffolded", out)


if __name__ == "__main__":
    main()
