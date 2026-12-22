"""Acceptance tests: rollout shards + CRC32 validation, Python/JS logits & value parity with search logging on.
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
from model import RaceNet, save_json, net_from_json, segment_log_softmax, S_DIM, A_DIM
from rollout_client import Rollout
from search_buffer import append_to_buffer, validate_buffer


def main():
    ro = Rollout(workers=2, chunk=4)
    try:
        cards = ro.cards()
        assert len(cards) > 100, cards[:5]
        print("cards:", len(cards))
        feats, fcards, ver = ro.card_feats()
        assert fcards == cards and feats.shape == (len(cards) + 1, feats.shape[1]) and ver == 1
        assert float(feats[0].abs().max()) == 0.0 and torch.isfinite(feats).all()
        print("card feature table:", tuple(feats.shape), "nonzero rows:", int((feats.abs().sum(1) > 0).sum()))
        for kind in ("legacy", "feat", "cf2"):
            print("=== net kind:", kind, "===")
            check(ro, cards, feats if kind != "legacy" else None, board=kind == "cf2")
        print("PARITY OK (legacy + cf1 card-feature + cf2 board nets)")
    finally:
        ro.close()


def check(ro, cards, feats, board=False):
    if True:
        torch.manual_seed(0)
        net = RaceNet(len(cards), card_feats=feats, board=board)
        with torch.no_grad():  # make EVERY head & newly added S[48..]/A[43..] column non-zero
            for p in net.parameters():
                p.normal_(0, 0.05 if board and p.dim() == 2 and p.shape[1] >= 128 else 0.15)
            assert net.l1.weight[:, 48:S_DIM].abs().max() > 0
            assert net.l1.weight[:, S_DIM + 43:S_DIM + A_DIM].abs().max() > 0
            assert net.v1.weight[:, 48:S_DIM].abs().max() > 0
            if board:
                assert net.l1.weight[:, S_DIM + A_DIM + 16:].abs().max() > 0 and net.v1.weight[:, S_DIM:].abs().max() > 0
            v_main, vp_aux = net.value_and_aux(torch.randn(4, S_DIM))
            assert v_main.shape == (4,) and vp_aux.shape == (4,)
        with tempfile.TemporaryDirectory(prefix="race-rl-test-") as tmp:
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
            assert d["S"].shape == (d["N"], S_DIM) and d["O"].shape == (d["M"], A_DIM)
            assert d["I"].min() >= 0 and d["I"].max() <= len(cards)
            assert np.isfinite(d["S"]).all() and np.isfinite(d["O"]).all() and np.isfinite(d["LP"]).all()
            print("test1 OK: N=%d M=%d, mean options/decision %.1f" % (d["N"], d["M"], d["M"] / d["N"]))

            # Corrupt a shard CRC32 in a cloned copy and confirm data.load_dir skips it cleanly.
            bad_out = os.path.join(tmp, "bad_iter")
            os.makedirs(bad_out, exist_ok=True)
            for fn in os.listdir(out):
                if fn.startswith("shard-"):
                    src_f, dst_f = os.path.join(out, fn), os.path.join(bad_out, fn)
                    if fn.endswith(".json"):
                        hj = json.load(open(src_f, "r", encoding="utf-8"))
                        assert "bin_bytes" in hj and "crc32" in hj
                        hj["crc32"] = (int(hj["crc32"]) ^ 0x12345) & 0xFFFFFFFF
                        json.dump(hj, open(dst_f, "w", encoding="utf-8"))
                    else:
                        with open(src_f, "rb") as sf, open(dst_f, "wb") as df:
                            df.write(sf.read())
            assert D.load_dir(bad_out) is None, "Expected corrupted CRC32 shards to be skipped"
            print("crc32 bad-shard skip OK")

            # Search-logging parity & buffer test (2 games, searchRate=1.0, logSearch=True, Gumbel)
            s_out = os.path.join(tmp, "iter_search")
            rs = ro.rollout(
                wpath, s_out, 2,
                mix={"self": 1.0}, sizes={"2": 1.0}, temp=0.0, extraRate=0,
                searchRate=1.0, searchAlgo="gumbel", searchPhaseSimBudgets={"lay": 16, "buy": 8, "vote": 8},
                searchDets=2, searchRolloutRounds=1, searchPhases=["lay", "buy", "vote"],
                logSearch=True, runName="_parity", cycle=1, netIter=0,
            )
            ds = D.load_dir(s_out)
            assert ds is not None and ds["N"] > 0 and rs.get("searchSamples", 0) > 0
            assert "SIMS" in ds and (ds["SIMS"] >= 0).all()
            sl_path = os.path.join(s_out, "search-log.jsonl")
            samples = [json.loads(ln) for ln in open(sl_path, "r", encoding="utf-8") if ln.strip()]
            s_buf = os.path.join(tmp, "sbuf.npz")
            append_to_buffer(s_buf, samples, max_samples=5000)
            s_rep = validate_buffer(s_buf)
            print("search logging parity OK:", s_rep)

            # test 2: python logprobs under the exported weights vs LP recorded in the page (temp 1)
            t = D.to_torch(d)
            assert ("BN" in d) == board
            B = (t["BI"], t["BF"], t["BM"]) if board else None
            bn = np.concatenate([[0], np.cumsum(d["BN"])]) if board else None
            if board:
                print("board tokens per decision: mean %.1f max %d" % (d["BN"].mean(), d["BN"].max()))
                assert d["BN"].min() > 0
                assert s_rep["samples"] > 0 and "BN" in np.load(s_buf).files
            with torch.no_grad():
                z = net.logits(t["S"], t["O"], t["I"], t["DEC"], B=B)
                logp, _ = segment_log_softmax(z, t["DEC"], t["N"])
                chosen = logp[t["OF"][:-1] + t["K"]]
            diff = (chosen - t["LP"]).abs().max().item()
            print("max |logp_py - logp_page| over %d decisions: %.2e" % (t["N"], diff))
            assert diff < 1e-4, diff

            # raw logits & value parity against rlLogits / rlValue for recorded decisions, via the page
            ids = np.linspace(0, d["N"] - 1, 12).astype(int)
            diffs, vdiffs = [], []
            with torch.no_grad():
                vp = net.value(t["S"][ids], B=(t["BI"][ids], t["BF"][ids], t["BM"][ids]) if board else None).numpy()
            for idx_pos, i in enumerate(ids):
                a, b = int(d["OF"][i]), int(d["OF"][i + 1])
                kw = {"board": {"rows": d["BI"][bn[i]:bn[i + 1]].tolist(), "f": d["BF"][bn[i]:bn[i + 1]].flatten().tolist()}} if board else {}
                res_p = ro.call(cmd="logits", weights=wpath, s=d["S"][i].tolist(), opts=[[int(d["I"][j]), d["O"][j].tolist()] for j in range(a, b)], **kw)
                mine = z[a:b].numpy()
                diffs.append(float(np.abs(np.array(res_p["logits"]) - mine).max()))
                if res_p.get("value") is not None:
                    vdiffs.append(abs(float(res_p["value"]) - float(vp[idx_pos])))
            print("max abs logit diff vs rlLogits (page): %.2e" % max(diffs))
            assert max(diffs) < (1e-5 if feats is not None and not board else 1e-4), max(diffs)
            if vdiffs:
                print("max abs value diff vs rlValue (page): %.2e" % max(vdiffs))
                assert max(vdiffs) < 1e-4
            # import roundtrip
            net2 = net_from_json(json.load(open(wpath)), card_feats=feats)
            with torch.no_grad():
                z2 = net2.logits(t["S"], t["O"], t["I"], t["DEC"], B=B)
            assert (z2 - z).abs().max() < 1e-5
            print("test2 OK")


if __name__ == "__main__":
    main()
