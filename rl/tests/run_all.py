#!/usr/bin/env python
"""Phase 6 master test runner: executes all v2 verification checks sequentially."""
import os
import subprocess
import sys
import time

TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
RL_DIR = os.path.dirname(TESTS_DIR)
REPO = os.path.dirname(RL_DIR)


def run_step(name, cmd):
    print(f"\n=== [{name}] {' '.join(cmd)} ===", flush=True)
    t0 = time.time()
    p = subprocess.run(cmd, cwd=REPO)
    dt = time.time() - t0
    if p.returncode != 0:
        raise SystemExit(f"FAILED [{name}] (exit={p.returncode}, {dt:.1f}s)")
    print(f"PASS [{name}] ({dt:.1f}s)", flush=True)


def main():
    py = sys.executable
    t_all = time.time()
    suite = [
        ("1. parity + crc32 + search-log", [py, os.path.join(RL_DIR, "test_parity.py")]),
        ("2. determinism (20 seeds)", ["node", os.path.join(TESTS_DIR, "test_determinism.cjs")]),
        ("3. no-leak (200 swaps, search ON)", ["node", os.path.join(TESTS_DIR, "test_no_leak.cjs"), "--with-search", "--n=200"]),
        ("4. split disjointness & buffer", [py, os.path.join(TESTS_DIR, "test_split_disjoint.py")]),
        ("5. SPRT simulation (2000 trials)", [py, os.path.join(RL_DIR, "eval", "sprt.py"), "--sim", "2000"]),
        ("6. config defaults == v2.json", [py, os.path.join(TESTS_DIR, "test_config_defaults.py")]),
        ("7. legacy OBAMA bit-identical logits (ID-embedding path)", ["node", os.path.join(TESTS_DIR, "legacy_logits.cjs")]),
    ]
    for name, cmd in suite:
        run_step(name, cmd)
    print(f"\nALL {len(suite)} SUITE CHECKS PASSED in {time.time() - t_all:.1f}s", flush=True)


if __name__ == "__main__":
    main()
