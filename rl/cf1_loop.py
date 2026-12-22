"""Unattended training supervisor (--run cf1 | cf2): runs rl/cycle_expi.py cycles forever (retry on crash) until <run>/STOP exists.
Appends one line per cycle to <run>/progress.md. Stops only at a cycle boundary. Never installs into data/rl-weights.js (cf1.json ship.enabled=false).
Usage: python rl/cf1_loop.py [--run cf1] [--runs-root E:/race-rl/runs]"""
import argparse, glob, json, os, re, subprocess, sys, time, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)


def now():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", default="cf1")
    ap.add_argument("--runs-root", default="E:/race-rl/runs")
    ap.add_argument("--extra", nargs="*", default=[])
    a = ap.parse_args()
    run = os.path.join(a.runs_root, a.run)
    stop_f, prog_f, con_f = os.path.join(run, "STOP"), os.path.join(run, "progress.md"), os.path.join(run, "train-console.log")
    pid_f = os.path.join(run, "loop.pid")
    open(pid_f, "w").write(str(os.getpid()))
    if not os.path.exists(prog_f):
        open(prog_f, "w", encoding="utf-8").write(f"# {a.run} progress (one line per cycle)\n\n")

    def prog(line):
        with open(prog_f, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")

    prog(f"- {now()} | supervisor started (pid {os.getpid()}); stop with E:\\race-rl\\runs\\{a.run}\\stop.ps1")
    cfg_p = os.path.join(HERE, "config", a.run + ".json")  # per-run config (cf2.json, ...); other run names use cf1.json
    if not os.path.exists(cfg_p):
        cfg_p = os.path.join(HERE, "config", "cf1.json")
    cmd = [sys.executable, "-u", os.path.join(HERE, "cycle_expi.py"), "--config", cfg_p,
           "--run", a.run, "--buffer", os.path.join(a.runs_root, a.run, "search_buffer.npz")] + a.extra
    env = dict(os.environ, PYTHONUNBUFFERED="1")
    fails = 0
    while not os.path.exists(stop_f):
        t0 = time.time(); summary = None; promoted_line = None
        with open(con_f, "a", encoding="utf-8", errors="replace") as con:
            con.write(f"\n===== {now()} launching cycle =====\n"); con.flush()
            p = subprocess.Popen(cmd, cwd=REPO, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", bufsize=1)
            for line in p.stdout:
                con.write(line); con.flush()
                if line.startswith("[SUMMARY]"):
                    summary = line.strip()
                if "PROMOTED NEW CHAMPION" in line:
                    promoted_line = line.strip()
            rc = p.wait()
        dt = time.time() - t0
        if rc != 0 or summary is None:
            fails += 1
            wait = min(1800, 120 * fails)
            prog(f"- {now()} | cycle FAILED rc={rc} after {dt/60:.1f} min (consecutive failures {fails}); retrying in {wait}s -- see train-console.log")
            for _ in range(wait // 5):
                if os.path.exists(stop_f):
                    break
                time.sleep(5)
            continue
        fails = 0
        try:
            st = json.load(open(os.path.join(run, "state.json")))
            it = st.get("iter")
        except Exception:
            it = None
        card = None
        cards = sorted(glob.glob(os.path.join(run, "eval", "champ-*.json")), key=os.path.getmtime)
        if cards:
            try:
                card = json.load(open(cards[-1], encoding="utf-8"))
            except Exception:
                card = None
        m = re.search(r"iter (\d+)->(\d+)", summary); it_end = int(m.group(2)) if m else it
        g = re.search(r"SPRT=(\w+) \(([^)]*)\)", summary)
        gate = f"{g.group(1)} ({g.group(2)})" if g else "?"
        po = (card or {}).get("per_opponent", {})
        wr = lambda n: ("%.1f%%" % (100 * po[n]["win_rate"])) if n in po else "n/a"
        rt = (card or {}).get("rating"); ci = (card or {}).get("rating_ci")
        bt = ("%.0f [%.0f, %.0f]" % (rt, ci[0], ci[1])) if rt is not None else "n/a"
        t12 = (card or {}).get("trump_vp12")
        t12s = ("%.1f%%" % (100 * t12["win_rate"])) if t12 else "n/a"
        vp = (card or {}).get("vs_personas") or {}
        pers = " ".join("%s %.1f%%" % (lab, 100 * vp[k]["win_rate"]) for k, lab in (("aggressive", "AGG"), ("economic", "ECO"), ("political", "POL"), ("opportunistic", "OPP"), ("combo", "COMBO")) if k in vp)
        pers = (" | vs " + pers) if pers else ""
        cyc = (it_end + 34) // 35 if it_end is not None else "?"
        prog(f"- {now()} | cycle {cyc} (iter {it_end}) | gate {gate} | {'PROMOTED' if promoted_line else 'not promoted'} | BT {bt} | "
             f"WR TRUMP {wr('TRUMP')} OBAMA-2559 {wr('OBAMA-2559')} DESANTIS {wr('DESANTIS')} BERNIE {wr('BERNIE')} | TRUMP@12 {t12s}{pers} | {dt/60:.0f} min")
    prog(f"- {now()} | STOP file seen: supervisor exiting at cycle boundary")
    try:
        os.remove(pid_f)
    except OSError:
        pass


if __name__ == "__main__":
    main()
