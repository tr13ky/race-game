#!/usr/bin/env python
"""Phase 4 A/B runner: runs clean isolated A/B arms from the same base checkpoint and compares panel ratings."""
import argparse
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
RUN_ROOT = r"E:\race-rl\runs"
SRC_RUN = os.path.join(RUN_ROOT, "gpu1")


def seed_arm(arm_name, src_buf):
    dst = os.path.join(RUN_ROOT, arm_name)
    shutil.rmtree(dst, ignore_errors=True)
    for sub in ("ckpt", "weights", "snaps", "data", "eval"):
        os.makedirs(os.path.join(dst, sub), exist_ok=True)
    for fn in ("champion.json", "best.json", "state.json", "genes.json"):
        sp = os.path.join(SRC_RUN, fn)
        if os.path.exists(sp):
            shutil.copy2(sp, os.path.join(dst, fn))
    shutil.copy2(os.path.join(SRC_RUN, "ckpt", "latest.pt"), os.path.join(dst, "ckpt", "latest.pt"))
    if os.path.isdir(os.path.join(SRC_RUN, "snaps")):
        for fn in os.listdir(os.path.join(SRC_RUN, "snaps")):
            shutil.copy2(os.path.join(SRC_RUN, "snaps", fn), os.path.join(dst, "snaps", fn))
    arm_buf = os.path.join(dst, "data", "search_buffer.npz")
    shutil.copy2(src_buf, arm_buf)
    return dst, arm_buf


def run_cycle(arm_name, arm_buf, db_path, extra_flags):
    cmd = [
        sys.executable, os.path.join(HERE, "cycle_expi.py"),
        "--run", arm_name,
        "--buffer", arm_buf,
        "--ab-eval-only",
        "--eval-db", db_path,
    ] + extra_flags
    print(f"\n=== RUNNING {arm_name}: {' '.join(extra_flags)} ===", flush=True)
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    summary_line = None
    for line in p.stdout:
        print(line, end="", flush=True)
        if "[AB_SUMMARY]" in line:
            summary_line = line.strip()
    rc = p.wait()
    if rc != 0:
        raise subprocess.CalledProcessError(rc, cmd)
    return summary_line


def read_latest_card(arm_dir):
    eval_dir = os.path.join(arm_dir, "eval")
    cards = sorted(fn for fn in os.listdir(eval_dir) if fn.startswith("champ-") and fn.endswith(".json"))
    assert cards, f"No champion card found in {eval_dir}"
    with open(os.path.join(eval_dir, cards[-1]), "r", encoding="utf-8") as fh:
        return json.load(fh)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--experiment", choices=["shaping", "genes"], required=True)
    ap.add_argument("--value-shaping", action="store_true", help="for --experiment genes, pass --value-shaping if shaping won")
    args = ap.parse_args()

    src_db = os.path.join(REPO, "rl", "eval", "results.sqlite")
    ab_db = os.path.join(RUN_ROOT, f"_ab_{args.experiment}_results.sqlite")
    shutil.copy2(src_db, ab_db)
    src_buf = os.path.join(REPO, "rl", "data", "search_buffer.npz")

    if args.experiment == "shaping":
        arms = [
            ("_ab4_noshape", 1, ["--no-value-shaping"]),
            ("_ab4_shape", 1, ["--value-shaping"]),
        ]
    else:
        sh_flag = ["--value-shaping"] if args.value_shaping else ["--no-value-shaping"]
        arms = [
            ("_ab4_gene0", 2, sh_flag + ["--extra-rate", "0"]),
            ("_ab4_gene025", 2, sh_flag + ["--extra-rate", "0.25"]),
        ]

    results = {}
    for arm_name, cycles, flags in arms:
        arm_dir, arm_buf = seed_arm(arm_name, src_buf)
        sums = []
        for c in range(cycles):
            sums.append(run_cycle(arm_name, arm_buf, ab_db, flags))
        card = read_latest_card(arm_dir)
        results[arm_name] = {"rating": card["rating"], "ci": card["rating_ci"], "summaries": sums, "card": card}

    out_path = os.path.join(RUN_ROOT, f"_ab_{args.experiment}_summary.json")
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(results, fh, indent=2)
    print("\n=== A/B FINAL RESULTS ===", flush=True)
    for k, v in results.items():
        print(f"  {k}: rating={v['rating']} CI={v['ci']} | {v['summaries'][-1]}", flush=True)


if __name__ == "__main__":
    main()
