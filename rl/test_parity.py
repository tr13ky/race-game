"""Acceptance tests 1 and 2: rollout shards parse consistently; Python logits match rl.js rlLogits.
Usage: python rl/test_parity.py"""
import json
import os
import sys
import tempfile
import numpy as np
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data as D
from model import RaceNet, save_json, net_from_json, segment_log_softmax
from rollout_client import Rollout


def main():
    ro = Rollout(workers=2, chunk=4)
    try:
        cards = ro.cards()
        assert len(cards) > 100, cards[:5]
        print("cards:", len(cards))
        torch.manual_seed(0)
        net = RaceNet(len(cards))
        with torch.no_grad():  # make the policy non-trivial (default last layer is ~0)
            net.l3.weight.normal_(0, 0.3); net.l3.bias.fill_(0.1)
        tmp = tempfile.mkdtemp(prefix="race-rl-test-")
        wpath = os.path.join(tmp, "w.json")
        save_json(net.export(cards, {"iter": 0}), wpath)
        out = os.path.join(tmp, "iter")
        r = ro.rollout(wpath, out, 8)
        print("rollout stats:", r["stats"])
        d = D.load_dir(out)
        assert d["N"] > 0 and d["OF"][-1] == d["M"]
        cnt = np.diff(d["OF"])
        assert (cnt >= 2).all() or (cnt >= 1).all()
        assert ((d["K"] >= 0) & (d["K"] < cnt)).all()
        assert d["S"].shape == (d["N"], 48) and d["O"].shape == (d["M"], 43)
        assert d["I"].min() >= 0 and d["I"].max() <= len(cards)
        assert np.isfinite(d["S"]).all() and np.isfinite(d["O"]).all() and np.isfinite(d["LP"]).all()
        print("test1 OK: N=%d M=%d, mean options/decision %.1f" % (d["N"], d["M"], d["M"] / d["N"]))

        # test 2: python logprobs under the exported weights vs LP recorded in the page (temp 1)
        t = D.to_torch(d)
        with torch.no_grad():
            z = net.logits(t["S"], t["O"], t["I"], t["DEC"])
            logp, _ = segment_log_softmax(z, t["DEC"], t["N"])
            chosen = logp[t["OF"][:-1] + t["K"]]
        diff = (chosen - t["LP"]).abs().max().item()
        print("max |logp_py - logp_page| over %d decisions: %.2e" % (t["N"], diff))
        assert diff < 1e-4, diff

        # raw logits & value parity against rlLogits / rlValue for recorded decisions, via the page
        ids = np.linspace(0, d["N"] - 1, 12).astype(int)
        diffs, vdiffs = [], []
        with torch.no_grad():
            vp = net.value(t["S"][ids]).numpy()
        for idx_pos, i in enumerate(ids):
            a, b = int(d["OF"][i]), int(d["OF"][i + 1])
            res_p = ro.call(cmd="logits", weights=wpath, s=d["S"][i].tolist(), opts=[[int(d["I"][j]), d["O"][j].tolist()] for j in range(a, b)])
            mine = z[a:b].numpy()
            diffs.append(float(np.abs(np.array(res_p["logits"]) - mine).max()))
            if res_p.get("value") is not None:
                vdiffs.append(abs(float(res_p["value"]) - float(vp[idx_pos])))
        print("max abs logit diff vs rlLogits (page): %.2e" % max(diffs))
        assert max(diffs) < 1e-4
        if vdiffs:
            print("max abs value diff vs rlValue (page): %.2e" % max(vdiffs))
            assert max(vdiffs) < 1e-4
        # import roundtrip
        net2 = net_from_json(json.load(open(wpath)))
        with torch.no_grad():
            z2 = net2.logits(t["S"], t["O"], t["I"], t["DEC"])
        assert (z2 - z).abs().max() < 1e-5
        print("test2 OK")
    finally:
        ro.close()


if __name__ == "__main__":
    main()
