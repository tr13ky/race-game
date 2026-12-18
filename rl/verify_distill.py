#!/usr/bin/env python
"""End-to-end verification of ISMCTS logging + offline AlphaZero distillation into a TEMP path (never live buffer)."""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from config_v2 import load_v2_config
from rollout_client import Rollout
from search_buffer import append_to_buffer, validate_buffer


def main():
    cfg = load_v2_config()
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", default="gpu1")
    ap.add_argument("--runs-root", default=cfg["run_root"])
    ap.add_argument("--games", type=int, default=16, help="ISMCTS games to generate")
    ap.add_argument("--dets", type=int, default=int(cfg["search"]["dets"]))
    ap.add_argument("--epochs", type=int, default=int(cfg["distill"]["epochs"]))
    ap.add_argument("--lr", type=float, default=float(cfg["distill"]["lr"]))
    ap.add_argument("--eval-seeds", type=int, default=15, help="mirrored seed pairs (= 2*seeds 1v1 games)")
    ap.add_argument("--workers", type=int, default=int(cfg["ppo"]["workers"]))
    ap.add_argument("--buffer", default="", help="optional buffer path (default: temp dir, NEVER live buffer)")
    ap.add_argument("--init-weights", default="")
    args = ap.parse_args()

    run_dir = os.path.join(args.runs_root, args.run)
    teacher_w = os.path.join(run_dir, "champion.json")
    if not os.path.exists(teacher_w):
        teacher_w = os.path.join(REPO, cfg["baseline_b0"]["weights"])
    init_w = args.init_weights or os.path.join(REPO, cfg["baseline_b0"]["weights"])

    with tempfile.TemporaryDirectory(prefix="race-verify-distill-") as td:
        buf_path = args.buffer or os.path.join(td, "verify_buffer.npz")
        roll_dir = os.path.join(td, "rollout")
        os.makedirs(roll_dir, exist_ok=True)
        out_pt = os.path.join(td, "distill-verify.pt")
        out_js = os.path.join(td, "distill-verify.json")
        res_json = os.path.join(td, "result_distill.json")

        print(f"=== Step 1: Generate {args.games} Gumbel ISMCTS games ({os.path.basename(teacher_w)}) -> TEMP {buf_path} ===", flush=True)
        t0 = time.time()
        ro = Rollout(workers=args.workers, chunk=2)
        try:
            ro.rollout(
                teacher_w, roll_dir, args.games,
                mix={"self": 1.0}, sizes={"2": 1.0}, temp=0.0,
                extraRate=0, searchRate=1.0,
                searchAlgo="gumbel",
                searchPhaseSimBudgets={"lay": 128, "buy": 64, "vote": 64},
                searchDets=args.dets,
                searchRolloutRounds=int(cfg["search"]["rollout_rounds"]),
                searchTempEarly=float(cfg["search"]["temp_early"]),
                searchTempLate=float(cfg["search"]["temp_late"]),
                searchTempSwitchRound=int(cfg["search"]["temp_switch_round"]),
                searchPhases=["lay", "vote", "buy"], logSearch=True,
                runName="_verify", cycle=1, netIter=0,
            )
        finally:
            ro.close()

        sl_path = os.path.join(roll_dir, "search-log.jsonl")
        assert os.path.exists(sl_path), "search-log.jsonl was not written by rollout.cjs"
        with open(sl_path, "r", encoding="utf-8") as fh:
            samples = [json.loads(ln) for ln in fh if ln.strip()]
        total_n = append_to_buffer(buf_path, samples, max_samples=int(cfg["buffer"]["max_samples"]))
        print(f"Generated {len(samples)} search decisions across {args.games} games in {time.time() - t0:.1f}s (total={total_n})", flush=True)

        print("=== Step 2: Validate Temp .npz Replay Buffer ===", flush=True)
        rep = validate_buffer(buf_path)
        print("Buffer validation PASSED:", json.dumps(rep), flush=True)

        print("=== Step 3: Run Standalone Distillation in train.py & Assert Val Loss Decreases vs Epoch 0 ===", flush=True)
        v_run = "_verify_distill_tmp"
        try:
            cmd = [
                sys.executable, os.path.join(HERE, "train.py"),
                "--run", v_run, "--runs-root", td, "--device", "cuda", "--distill-from", buf_path,
                "--distill-init", init_w, "--distill-out", out_pt,
                "--distill-epochs", str(args.epochs), "--distill-lr", str(args.lr),
                "--distill-golden", "none", "--result-json", res_json,
            ]
            subprocess.run(cmd, check=True)
            out_js = os.path.join(td, v_run, "weights", "distill-verify.json")
            assert os.path.exists(out_js) and os.path.exists(res_json)
            with open(res_json, "r", encoding="utf-8") as fh:
                rj = json.load(fh)
            v0 = float(rj["val_loss_ep0"])
            vb = float(rj["val_loss_best"])
            print(f"[verify_distill] val_loss epoch0={v0:.5f} -> best(ep={rj['best_epoch']})={vb:.5f}", flush=True)
            assert vb < v0, f"Expected validation loss to decrease vs epoch 0 ({vb:.5f} >= {v0:.5f})"

            print(f"=== Step 4: Mirrored-Seed 1v1 Eval ({args.eval_seeds * 2} games, search OFF): Post-Distill vs Pre-Distill ===", flush=True)
            subprocess.run([
                "node", os.path.join(HERE, "bench_search.cjs"),
                "--seeds", str(args.eval_seeds), "--budgets", "0", "--workers", str(min(8, args.workers)),
                "--weights", out_js, "--opp-weights", init_w,
            ], check=True)
        finally:
            shutil.rmtree(os.path.join(td, v_run), ignore_errors=True)
        print("VERIFY DISTILL PASSED (temp buffer untouched, val loss decreased vs epoch 0)", flush=True)


if __name__ == "__main__":
    main()
