"""Warm-start run cf2 from the cf1 champion: function-preserving widening (H, H2, value hidden 128->256) + zero-connected board view.

Every new unit has ZERO outgoing weights and every new board input column of an old unit is zero, so the cf2 net computes exactly
the source champion at start. Verified on sampled decision states (with board tokens) in PyTorch and in rl.js.
Usage: python rl/upgrade_cf2.py [--src E:/race-rl/runs/cf1] [--dst E:/race-rl/runs/cf2]"""
import argparse, copy, glob, json, os, shutil, sqlite3, sys, tempfile
import numpy as np
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data as D
from model import RaceNet, save_json, load_json, S_DIM, A_DIM, E_DIM, B_D
from rollout_client import Rollout


def widen(sd, cards, seed=0):
    torch.manual_seed(seed)
    net = RaceNet(len(cards), card_feats=sd["card_feats"], board=True)
    new = net.state_dict()
    H0, VH0, S, base = sd["l1.weight"].shape[0], sd["v1.weight"].shape[0], S_DIM, S_DIM + A_DIM + E_DIM
    for k in sd:
        if k.startswith("card_enc") or k in ("null_emb", "card_feats"):
            new[k] = sd[k].clone()
    # new units: random incoming weights with the typical row norm of the trained ones
    for k, n_old in (("l1.weight", H0), ("l2.weight", H0), ("v1.weight", VH0)):
        w = new[k]
        r = torch.randn(w.shape[0] - n_old, w.shape[1])
        new[k][n_old:] = r / r.norm(dim=1, keepdim=True) * sd[k].norm(dim=1).mean()
    w = new["l1.weight"]; w[:H0] = 0; w[:H0, :base] = sd["l1.weight"]
    w = new["l2.weight"]; w[:H0] = 0; w[:H0, :H0] = sd["l2.weight"]
    w = new["v1.weight"]; w[:VH0] = 0; w[:VH0, :S] = sd["v1.weight"]
    for k in ("l1.bias", "l2.bias", "v1.bias"):
        n_old = sd[k].shape[0]
        new[k][:] = 0; new[k][:n_old] = sd[k]
    for k in ("l3.weight", "v2.weight", "vp_head.weight"):
        new[k][:] = 0; new[k][:, :sd[k].shape[1]] = sd[k]
    for k in ("l3.bias", "v2.bias", "vp_head.bias"):
        new[k] = sd[k].clone()
    net.load_state_dict(new)
    return net


def put(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    save_json(obj, path)


def verify(ro, src_json, dst_json, net_old, net_new, games=8, n_js=240):
    with tempfile.TemporaryDirectory(prefix="cf2-verify-") as tmp:
        out = os.path.join(tmp, "it")
        ro.rollout(dst_json, out, games, mix={"self": 1.0}, sizes={"2": 1.0}, temp=1.0, freeCard=None, personas=None)
        d = D.load_dir(out)
    t = D.to_torch(d)
    assert d["N"] >= 200 and int(t["BM"].sum(1).min()) > 0, "states without board tokens"
    B = (t["BI"], t["BF"], t["BM"])
    with torch.no_grad():
        z0 = net_old.logits(t["S"], t["O"], t["I"], t["DEC"])
        z1 = net_new.logits(t["S"], t["O"], t["I"], t["DEC"], B=B)
        v0, a0 = net_old.value_and_aux(t["S"])
        v1, a1 = net_new.value_and_aux(t["S"], B=B)
    # the same comparison in float64: separates real differences from float32 summation-order noise of the wider matmuls
    dbl = lambda x: x.double() if x.is_floating_point() else x
    o2, n2 = copy.deepcopy(net_old).double(), copy.deepcopy(net_new).double()
    with torch.no_grad():
        S64, O64 = dbl(t["S"]), dbl(t["O"])
        zz0 = o2.logits(S64, O64, t["I"], t["DEC"])
        zz1 = n2.logits(S64, O64, t["I"], t["DEC"], B=B)
        d64 = max(float((zz0 - zz1).abs().max()), float((o2.value(S64) - n2.value(S64, B=B)).abs().max()))
    r = {"states": d["N"], "py64": d64, "py_logit": float((z0 - z1).abs().max()), "py_value": float((v0 - v1).abs().max()),
         "py_aux": float((a0 - a1).abs().max()), "mean_tokens": float(t["BM"].sum(1).float().mean()), "max_tokens": int(t["BM"].sum(1).max())}
    bn = np.concatenate([[0], np.cumsum(d["BN"])])
    js_l = js_v = 0.0
    ids = np.unique(np.linspace(0, d["N"] - 1, n_js).astype(int))
    for i in ids:
        a, b = int(d["OF"][i]), int(d["OF"][i + 1])
        opts = [[int(d["I"][j]), d["O"][j].tolist()] for j in range(a, b)]
        board = {"rows": d["BI"][bn[i]:bn[i + 1]].tolist(), "f": d["BF"][bn[i]:bn[i + 1]].flatten().tolist()}
        old = ro.call(cmd="logits", weights=src_json, s=d["S"][i].tolist(), opts=opts)
        new = ro.call(cmd="logits", weights=dst_json, s=d["S"][i].tolist(), opts=opts, board=board)
        js_l = max(js_l, float(np.abs(np.array(old["logits"]) - np.array(new["logits"])).max()))
        js_v = max(js_v, abs(old["value"] - new["value"]))
    r.update(js_states=len(ids), js_logit=js_l, js_value=js_v)
    print("warm-start equality:", json.dumps(r), flush=True)
    assert max(r["py64"], r["js_logit"], r["js_value"]) < 1e-5 and r["py_logit"] < 5e-5, r
    return r


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--src", default="E:/race-rl/runs/cf1")
    ap.add_argument("--dst", default="E:/race-rl/runs/cf2")
    a = ap.parse_args()
    src, dst = a.src.rstrip("/\\"), a.dst.rstrip("/\\")
    assert not os.path.exists(os.path.join(dst, "ckpt", "latest.pt")), f"{dst} already has a checkpoint: refusing to overwrite"
    it = int(json.load(open(os.path.join(src, "state.json")))["champion_iter"])
    champ_json = os.path.join(src, "champion.json")
    wj = load_json(champ_json)
    assert int(wj["meta"]["iter"]) == it, (wj["meta"]["iter"], it)
    ck = torch.load(os.path.join(src, "ckpt", f"champ-{it:05d}.pt"), map_location="cpu", weights_only=False)
    cards = ck["cards"]
    sd = {k: v.detach().cpu() for k, v in ck["model"].items()}
    net_old = RaceNet(len(cards), card_feats=sd["card_feats"])
    net_old.load_state_dict(sd)
    ex = net_old.export(cards)  # the checkpoint must be the very net of champion.json
    for k in ("W1", "b1", "W2", "b2", "w3", "b3", "V1", "vb1", "v2", "vb2"):
        assert np.allclose(ex[k], wj[k], rtol=0, atol=1e-6), f"champ pt differs from champion.json in {k}"
    ro = Rollout(workers=4, chunk=4)
    try:
        feats, fcards, _ = ro.card_feats()
        assert fcards == list(cards) and torch.allclose(feats, sd["card_feats"]), "game cards changed since cf1's checkpoint"
        net = widen(sd, cards)
        meta = dict(wj.get("meta") or {})
        meta["warmstart"] = f"cf1 champion iter {it}"
        dst_w = os.path.join(dst, "warmstart.json")
        put(dst_w, net.export(cards, meta))
        rep = verify(ro, champ_json, dst_w, net_old, net)
    finally:
        ro.close()
    rep.update(source=champ_json, iter=it, params=sum(p.numel() for p in net.parameters()), params_src=sum(p.numel() for p in net_old.parameters()))
    json.dump(rep, open(os.path.join(dst, "warmstart_report.json"), "w"), indent=1)

    # gate anchor = the real cf1 champion file (so the first cf2 promotion means "beats the best small net")
    for p in ("champion.json", "best.json", os.path.join("snaps", f"champ-{it:05d}.json")):
        os.makedirs(os.path.dirname(os.path.join(dst, p)), exist_ok=True)
        shutil.copy2(champ_json, os.path.join(dst, p))
    for p in sorted(glob.glob(os.path.join(src, "snaps", "champ-*.json")))[-10:]:
        shutil.copy2(p, os.path.join(dst, "snaps", os.path.basename(p)))

    for p in ("genes.json", "free_card_counts.json", "free_pair_counts.json"):
        if os.path.exists(os.path.join(src, p)):
            shutil.copy2(os.path.join(src, p), os.path.join(dst, p))
    ev_s, ev_d = os.path.join(src, "eval"), os.path.join(dst, "eval")
    os.makedirs(os.path.join(ev_d, "panel_weights"), exist_ok=True)
    panel = load_json(os.path.join(ev_s, "panel.json"))
    for m in panel["members"]:
        w = m.get("weights")
        if w and os.path.isabs(w):
            to = os.path.join(ev_d, "panel_weights", os.path.basename(w))
            shutil.copy2(w, to)
            m["weights"] = to.replace("\\", "/")
    json.dump(panel, open(os.path.join(ev_d, "panel.json"), "w"), indent=2)
    s_db, d_db = sqlite3.connect(os.path.join(ev_s, "results.sqlite")), sqlite3.connect(os.path.join(ev_d, "results.sqlite"))
    s_db.backup(d_db); s_db.close(); d_db.close()
    for p in (f"champ-{it}.json", "seed_cursors.json"):
        if os.path.exists(os.path.join(ev_s, p)):
            shutil.copy2(os.path.join(ev_s, p), os.path.join(ev_d, p))
    ck_new = {"phase": "self", "champion_iter": it, "model": net.state_dict(), "opt": None, "opt_ppo": None, "opt_distill": None,
              "iter": it, "games": ck.get("games", 0), "best_eval": 0.0, "best_panel": 0.0, "snaps": [], "cards": cards, "args": ck.get("args", {})}
    os.makedirs(os.path.join(dst, "ckpt"), exist_ok=True)
    for p in ("latest.pt", f"champ-{it:05d}.pt"):
        torch.save(ck_new, os.path.join(dst, "ckpt", p))
    json.dump({"phase": "self", "champion_iter": it, "best_eval": 0.0, "best_panel": 0.0, "iter": it, "games": ck.get("games", 0)},
              open(os.path.join(dst, "state.json"), "w"))
    print(f"cf2 run ready at {dst} (from cf1 champion iter {it}; params {rep['params_src']} -> {rep['params']})", flush=True)


if __name__ == "__main__":
    main()
