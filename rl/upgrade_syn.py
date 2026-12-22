"""One-off upgrade of a run to the synergy option features (A=49 -> 53, new weights zero). Run ONLY while the run's loop is stopped.
Usage: python rl/upgrade_syn.py [--run-dir E:/race-rl/runs/cf1] [--backup DIR (default <run>/pre-syn)]
Converts champion.json, best.json, weights/iter-<latest>.json, ckpt/*.pt (model + Adam moments) and search_buffer.npz.
snaps/ and panel weights are left alone (rl.js and model.py zero-pad old widths on load).
Search buffer: the card base value is recomputed from the stored card index; the three pair features stay 0
(the owned-card set of a stored position is not recoverable)."""
import argparse
import glob
import json
import os
import shutil
import sys
import numpy as np
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from model import A_DIM, E_DIM, S_DIM, upgrade_state_dict, upgrade_optim_state
from search_buffer import load_buffer, _save_npz_atomic, validate_buffer

OLD_A = 49
# option-vector columns (see rlCardF in rl.js): 16 = owner (+1 me, -1 other, 0 no card object), 22 = face up
COL_OWNER, COL_FACEUP, COL_BASE = 16, 22, OLD_A + 3


def pad_json(path):
    with open(path, "r", encoding="utf-8") as fh:
        w = json.load(fh)
    d = w["dims"]
    if d["A"] == A_DIM:
        return False
    assert d["S"] == S_DIM and d["A"] == OLD_A and d["E"] == E_DIM, (path, d)
    H, old_in = d["H"], d["S"] + d["A"] + d["E"]
    assert len(w["W1"]) == H * old_in, path
    cut, W1 = d["S"] + d["A"], []
    for h in range(H):
        row = w["W1"][h * old_in:(h + 1) * old_in]
        W1 += row[:cut] + [0.0] * (A_DIM - OLD_A) + row[cut:]
    w["W1"], d["A"] = W1, A_DIM
    with open(path + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(w, fh, separators=(",", ":"))
    os.replace(path + ".tmp", path)
    return True


def pad_ckpt(path):
    ck = torch.load(path, map_location="cpu", weights_only=False)
    w1 = ck["model"]["l1.weight"]
    if w1.shape[1] == S_DIM + A_DIM + E_DIM:
        return False
    assert w1.shape[1] == S_DIM + OLD_A + E_DIM, (path, tuple(w1.shape))
    ck["model"] = upgrade_state_dict(ck["model"])
    for k in ("opt", "opt_ppo", "opt_distill"):
        if ck.get(k) is not None:
            ck[k] = upgrade_optim_state(ck[k])[0]
    torch.save(ck, path + ".tmp")
    os.replace(path + ".tmp", path)
    return True


def pad_buffer(path, cards, synergy_path):
    with np.load(path, allow_pickle=False) as d:
        if d["O"].shape[2] == A_DIM:
            return None
    arr = load_buffer(path)  # zero-pads O
    base = np.zeros(len(cards) + 1, dtype=np.float32)
    if os.path.exists(synergy_path):
        with open(synergy_path, "r", encoding="utf-8") as fh:
            vals = json.load(fh).get("cards", {})
        base[1:] = [vals.get(c, 0.0) for c in cards]
    O, I = arr["O"], arr["I"]
    hidden = (O[:, :, COL_OWNER] < 0) & (O[:, :, COL_FACEUP] == 0)
    O[:, :, COL_BASE] = np.where(arr["legal_mask"] & ~hidden, base[I], 0.0)
    _save_npz_atomic(path, arr)
    validate_buffer(path)
    return int(len(arr["z"])), int(np.count_nonzero(O[:, :, COL_BASE]))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--run-dir", default="E:/race-rl/runs/cf1")
    ap.add_argument("--backup", default="")
    ap.add_argument("--synergy", default=os.path.join(HERE, "data", "synergy.json"))
    a = ap.parse_args()
    run = a.run_dir
    bak = a.backup or os.path.join(run, "pre-syn")
    latest = os.path.join(run, "ckpt", "latest.pt")
    ck = torch.load(latest, map_location="cpu", weights_only=False)
    cards, it = ck["cards"], ck["iter"]
    jsons = [p for p in (os.path.join(run, "champion.json"), os.path.join(run, "best.json"),
                         os.path.join(run, "weights", f"iter-{it:05d}.json")) if os.path.exists(p)]
    ckpts = sorted(glob.glob(os.path.join(run, "ckpt", "*.pt")))
    buf = os.path.join(run, "search_buffer.npz")
    for p in jsons + ckpts + [buf, os.path.join(run, "state.json")]:
        if os.path.exists(p):
            dst = os.path.join(bak, os.path.relpath(p, run))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            if not os.path.exists(dst):  # never overwrite the original backup on a re-run
                shutil.copy2(p, dst)
    print(f"backed up to {bak}")
    for p in jsons:
        print("json", os.path.relpath(p, run), "padded" if pad_json(p) else "already current")
    n = sum(pad_ckpt(p) for p in ckpts)
    print(f"ckpt: {n}/{len(ckpts)} padded (latest.pt iter {it})")
    if os.path.exists(buf):
        r = pad_buffer(buf, cards, a.synergy)
        print("buffer:", "already current" if r is None else f"{r[0]} samples padded, {r[1]} options got a card base value; pair features 0")


if __name__ == "__main__":
    main()
