#!/usr/bin/env python
"""Phase 3 test: prove deterministic 70/15/15 split by game_id has zero overlap, plus whole-game eviction & dedup."""
import os
import sys
import tempfile

import numpy as np

RL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RL_DIR)

from search_buffer import (
    S_DIM,
    A_DIM,
    append_to_buffer,
    compute_sample_weights,
    load_buffer,
    split_bucket,
    split_indices,
    split_name,
    validate_buffer,
)


def make_fake_sample(gid_lo, gid_hi, pid, ph, turn, z=1.0, cyc=1, val=0.0):
    s = [0.0] * S_DIM
    s[0] = float(val)
    o = [[float(val), float(i)] + [0.0] * (A_DIM - 2) for i in range(3)]
    return {
        "s": s,
        "o": o,
        "ci": [1, 2, 3],
        "vc": [10.0, 4.0, 1.0],
        "z": z,
        "pid": pid,
        "ph": ph,
        "turn": turn,
        "gid64": [gid_lo, gid_hi],
        "cyc": cyc,
        "ni": cyc * 35,
        "sims": 64,
        "rq": 0.55,
        "qs": 0.04,
        "vpm": 2.0 if z > 0 else -2.0,
    }


def main():
    # 1. Live search_buffer.npz disjointness check
    live = os.path.join(RL_DIR, "data", "search_buffer.npz")
    if os.path.exists(live):
        rep = validate_buffer(live)
        buf = load_buffer(live)
        tr, va, te = split_indices(buf["game_id"])
        g_tr = set(map(int, buf["game_id"][tr]))
        g_va = set(map(int, buf["game_id"][va]))
        g_te = set(map(int, buf["game_id"][te]))
        assert not (g_tr & g_va), "Overlap train vs val!"
        assert not (g_tr & g_te), "Overlap train vs test!"
        assert not (g_va & g_te), "Overlap val vs test!"
        print(f"Live buffer PASS: {rep['games']} games -> train={len(g_tr)}g, val={len(g_va)}g, test={len(g_te)}g", flush=True)

    # 2. Synthetic buffer tests: split disjointness, dedup within game, whole-game eviction, age weighting
    samples = []
    for g in range(200):
        cyc = 1 + (g // 50)
        z = 1.0 if (g % 2 == 0) else -1.0
        for step in range(4):
            samples.append(make_fake_sample(1000 + g, g * 7 + 1, pid=0, ph=(0 if step < 2 else (1 if step == 2 else 6)), turn=step + 1, z=z, cyc=cyc, val=0.1 * step))
        # Exact intra-game duplicate (same S, I, legal_mask, game_id) -> must be dropped
        samples.append(make_fake_sample(1000 + g, g * 7 + 1, pid=0, ph=0, turn=1, z=z, cyc=cyc, val=0.0))

    with tempfile.TemporaryDirectory() as td:
        p = os.path.join(td, "buf.npz")
        n_total = append_to_buffer(p, samples, max_samples=None, deduplicate=True)
        assert n_total == 800, f"Expected 800 after dedup of 200 dupes, got {n_total}"
        buf = load_buffer(p)
        tr, va, te = split_indices(buf["game_id"])
        assert len(tr) + len(va) + len(te) == n_total
        for ix, expected_name in ((tr, "train"), (va, "val"), (te, "test")):
            for g in buf["game_id"][ix]:
                assert split_name(int(g)) == expected_name
                b = split_bucket(int(g))
                if expected_name == "train":
                    assert 0 <= b < 70
                elif expected_name == "val":
                    assert 70 <= b < 85
                else:
                    assert 85 <= b < 100
        g_tr, g_va, g_te = set(map(int, buf["game_id"][tr])), set(map(int, buf["game_id"][va])), set(map(int, buf["game_id"][te]))
        assert not (g_tr & g_va) and not (g_tr & g_te) and not (g_va & g_te)

        # Whole-game eviction test: cap at 410 -> every surviving game must still have ALL 4 rows
        n_ev = append_to_buffer(p, [], max_samples=410, deduplicate=True, evict_by="game_id")
        assert n_ev <= 410 and n_ev % 4 == 0, f"Partial game evicted! n_ev={n_ev}"
        b2 = load_buffer(p)
        _, counts = np.unique(b2["game_id"], return_counts=True)
        assert np.all(counts == 4), f"Found partial game after eviction: {counts}"
        assert int(b2["cycle"].min()) == 2 and int((b2["cycle"] == 1).sum()) == 0
        n_ev2 = append_to_buffer(p, [], max_samples=390, deduplicate=True, evict_by="game_id")
        assert n_ev2 <= 390 and n_ev2 % 4 == 0
        b3 = load_buffer(p)
        assert int(b3["cycle"].min()) >= 3, f"Expected all cycle 1-2 games evicted at 390, got {b3['cycle'].min()}"

        # Exponential age weight check (half-life = 3 cycles, normalized per phase)
        aw = compute_sample_weights(b2["cycle"], b2["phase"], half_life=3.0)
        for ph_v in np.unique(b2["phase"]):
            assert abs(float(aw[b2["phase"] == ph_v].mean()) - 1.0) < 1e-4

    print("SPLIT DISJOINTNESS + DEDUP + WHOLE-GAME EVICTION PASS", flush=True)


if __name__ == "__main__":
    main()
