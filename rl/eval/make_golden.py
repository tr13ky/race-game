#!/usr/bin/env python
"""One-off generator for rl/data/golden_test.npz (3,000 lay / 1,000 buy / 1,000 vote at 1,024 sims)."""
import argparse
import json
import os
import shutil
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
RL_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(RL_DIR)
sys.path.insert(0, RL_DIR)

from rollout_client import Rollout
from search_buffer import (
    PHASE_NAMES,
    SCHEMA_VERSION,
    _save_npz_atomic,
    deduplicate_arrays,
    samples_to_arrays,
    validate_buffer,
)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default=os.path.join(RL_DIR, "data", "golden_test.npz"))
    ap.add_argument("--workers", type=int, default=10)
    ap.add_argument("--sims", type=int, default=1024)
    ap.add_argument("--dets", type=int, default=8)
    ap.add_argument("--seed-offset", type=int, default=10000)
    ap.add_argument("--batch-games", type=int, default=40)
    ap.add_argument("--target-lay", type=int, default=3000)
    ap.add_argument("--target-buy", type=int, default=1000)
    ap.add_argument("--target-vote", type=int, default=1000)
    args = ap.parse_args()

    with open(os.path.join(HERE, "seeds", "eval-A.json"), "r", encoding="utf-8") as fh:
        raw_s = json.load(fh)
    seeds_bank = raw_s["seeds"] if isinstance(raw_s, dict) else raw_s

    w_b0 = os.path.join(REPO, "rl", "eval", "panel_weights", "B0-champ-02454.json")
    w_1029 = os.path.join(REPO, "rl", "eval", "panel_weights", "iter-01029.json")
    assert os.path.exists(w_b0) and os.path.exists(w_1029), "Missing panel weights"

    tmp_dir = os.path.join(RL_DIR, "data", "_golden_tmp")
    shutil.rmtree(tmp_dir, ignore_errors=True)
    os.makedirs(tmp_dir, exist_ok=True)
    partial_jsonl = os.path.join(RL_DIR, "data", "_golden_partial.jsonl")

    # 1 searched seat per game prevents 2x CPU spikes & worker timeouts while sampling B0, iter-1029, and TRUMP evenly
    matchup_templates = [
        {"kind": "golden_b0_1029_s0", "me": 0, "seats": ["net", "snap"], "searchSeats": [True, False], "logSeats": [True, False]},
        {"kind": "golden_b0_1029_s1", "me": 1, "seats": ["net", "snap"], "searchSeats": [False, True], "logSeats": [False, True]},
        {"kind": "golden_b0_trump", "me": 0, "seats": ["net", "hard"], "searchSeats": [True, False], "logSeats": [True, False]},
        {"kind": "golden_1029_trump", "me": 1, "seats": ["hard", "snap"], "searchSeats": [False, True], "logSeats": [False, True]},
    ]

    all_samples = []
    if os.path.exists(partial_jsonl):
        with open(partial_jsonl, "r", encoding="utf-8") as fh:
            for ln in fh:
                if ln.strip():
                    all_samples.append(json.loads(ln))

    ro = Rollout(workers=args.workers, chunk=1)
    t0 = time.time()
    batch_idx = 0
    cursor = args.seed_offset + len(all_samples) % 1000
    try:
        while True:
            n_lay = sum(1 for d in all_samples if int(d.get("ph", -1)) == 0)
            n_buy = sum(1 for d in all_samples if int(d.get("ph", -1)) == 1)
            n_vote = sum(1 for d in all_samples if int(d.get("ph", -1)) == 6)
            print(
                f"[golden] batch={batch_idx} collected={len(all_samples)} "
                f"(lay={n_lay}/{args.target_lay}, buy={n_buy}/{args.target_buy}, vote={n_vote}/{args.target_vote}) "
                f"elapsed={time.time() - t0:.1f}s",
                flush=True,
            )
            if n_lay >= args.target_lay and n_buy >= args.target_buy and n_vote >= args.target_vote:
                break

            phases = []
            if n_lay < args.target_lay:
                phases.append("lay")
            if n_buy < args.target_buy:
                phases.append("buy")
            if n_vote < args.target_vote:
                phases.append("vote")

            g = args.batch_games
            b_seeds = seeds_bank[cursor:cursor + g]
            assert len(b_seeds) == g, "Exhausted eval-A seed bank!"
            b_matchups = [matchup_templates[(batch_idx * g + i) % len(matchup_templates)] for i in range(g)]
            cursor += g

            sub_out = os.path.join(tmp_dir, f"b{batch_idx}")
            ro.rollout(
                w_b0,
                sub_out,
                g,
                snap=w_1029,
                mix={"self": 1.0},
                sizes={"2": 1.0},
                temp=0.0,
                extraRate=0,
                searchRate=1.0,
                searchSimBudget=int(args.sims),
                searchDets=int(args.dets),
                searchPhases=phases,
                logSearch=True,
                runName="golden",
                cycle=0,
                netIter=0,
                seeds=b_seeds,
                matchups=b_matchups,
            )
            sl = os.path.join(sub_out, "search-log.jsonl")
            if os.path.exists(sl):
                new_lines = []
                with open(sl, "r", encoding="utf-8") as fh:
                    for ln in fh:
                        if ln.strip():
                            new_lines.append(ln)
                            all_samples.append(json.loads(ln))
                with open(partial_jsonl, "a", encoding="utf-8") as out_f:
                    out_f.writelines(new_lines)
            shutil.rmtree(sub_out, ignore_errors=True)
            batch_idx += 1
    finally:
        ro.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)

    arr = samples_to_arrays(all_samples)
    arr, dropped = deduplicate_arrays(arr)
    rng = np.random.default_rng(20261218)

    picks = []
    for ph_id, tgt in ((0, args.target_lay), (1, args.target_buy), (6, args.target_vote)):
        ix = np.nonzero(arr["phase"] == ph_id)[0]
        assert len(ix) >= tgt, f"Not enough {PHASE_NAMES[ph_id]} samples: {len(ix)} < {tgt}"
        chosen = rng.choice(ix, size=tgt, replace=False)
        picks.append(chosen)
    keep_idx = np.sort(np.concatenate(picks))

    out_arr = {"schema_version": np.array([SCHEMA_VERSION], dtype=np.int32)}
    for k, v in arr.items():
        if k == "schema_version":
            continue
        out_arr[k] = v[keep_idx]

    _save_npz_atomic(args.out, out_arr)
    if os.path.exists(partial_jsonl):
        os.remove(partial_jsonl)
    rep = validate_buffer(args.out)
    print(f"[golden] SAVED {args.out} (dedup_dropped={dropped}, total_time={time.time() - t0:.1f}s): {rep}", flush=True)


if __name__ == "__main__":
    main()
