"""Expert Iteration v2 cycle runner (PPO wave + ISMCTS distillation + select/GSPRT promotion gate + Champion Card)."""
import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import time
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
EVAL_DIR = os.path.join(HERE, "eval")
for d in (HERE, EVAL_DIR):
    if d not in sys.path:
        sys.path.insert(0, d)

from config_v2 import load_v2_config, apply_overrides, write_resolved_config
from rollout_client import Rollout
from search_buffer import append_to_buffer, validate_buffer
from gate_runner import (
    select_candidate,
    run_sprt_gate,
    add_to_panel,
    check_and_ship_obama,
    append_regression_collab,
)
from champion_card import run_champion_card
from results_db import connect_db, fetch_all_pairs
from bt import rate_from_pairs


def parse_args(cfg, argv=None):
    ap = argparse.ArgumentParser(description="Run RACE RL v2 Expert Iteration cycle")
    ap.add_argument("--config", default=None, help="path to v2.json config")
    ap.add_argument("--run", default="gpu1")
    ap.add_argument("--iters-per-cycle", type=int, default=int(cfg["ppo"]["iters_per_cycle"]))
    ap.add_argument("--games-per-iter", type=int, default=int(cfg["ppo"]["games_per_iter"]))
    ap.add_argument("--workers", type=int, default=int(cfg["ppo"]["workers"]))
    ap.add_argument("--device", default=str(cfg["ppo"]["device"]))
    ap.add_argument("--lr", type=float, default=float(cfg["ppo"]["lr"]))
    ap.add_argument("--ent", type=float, default=float(cfg["ppo"]["ent"]))
    ap.add_argument("--minibatch", type=int, default=int(cfg["ppo"]["minibatch"]))
    ap.add_argument("--extra-rate", type=float, default=float(cfg["ppo"]["extra_rate"]))
    ap.add_argument("--aux-vp-weight", type=float, default=float(cfg["ppo"]["aux_vp_weight"]))
    ap.add_argument("--value-shaping", action="store_true", default=bool(cfg["ppo"]["value_shaping"]))
    ap.add_argument("--no-value-shaping", dest="value_shaping", action="store_false")

    # Search data generation: simulation-count budgets (with 3x wall-clock safety cap)
    ap.add_argument("--search-games", type=int, default=int(cfg["search"]["games"]))
    ap.add_argument("--search-chunk", type=int, default=int(cfg["search"]["chunk"]))
    ap.add_argument("--search-budget", type=int, default=int(cfg["search"]["human_budget_ms"]))
    ap.add_argument("--sim-lay", type=int, default=int(cfg["search"]["sims"]["lay"]))
    ap.add_argument("--sim-buy", type=int, default=int(cfg["search"]["sims"]["buy"]))
    ap.add_argument("--sim-vote", type=int, default=int(cfg["search"]["sims"]["vote"]))
    ap.add_argument("--search-wall-cap-mult", type=float, default=float(cfg["search"]["wall_cap_mult"]))
    ap.add_argument("--budget-lay-ms", type=int, default=0)
    ap.add_argument("--budget-buy-ms", type=int, default=0)
    ap.add_argument("--budget-vote-ms", type=int, default=0)
    ap.add_argument("--search-dets", type=int, default=int(cfg["search"]["dets"]))
    ap.add_argument("--search-iters", type=int, default=80)
    ap.add_argument("--search-phases", default="lay,vote,buy")
    ap.add_argument("--search-temp", type=float, default=0.0)
    ap.add_argument("--search-temp-early", type=float, default=float(cfg["search"]["temp_early"]))
    ap.add_argument("--search-temp-late", type=float, default=float(cfg["search"]["temp_late"]))
    ap.add_argument("--search-temp-switch-round", type=int, default=int(cfg["search"]["temp_switch_round"]))

    # Buffer & distillation
    ap.add_argument("--buffer", default=os.path.join(REPO, cfg["buffer"]["path"]))
    ap.add_argument("--max-buffer-samples", type=int, default=int(cfg["buffer"]["max_samples"]))
    ap.add_argument("--distill-epochs", type=int, default=int(cfg["distill"]["epochs"]))
    ap.add_argument("--distill-lr", type=float, default=float(cfg["distill"]["lr"]))
    ap.add_argument("--distill-temp", type=float, default=1.0)
    ap.add_argument("--distill-lay-temp", type=float, default=0.0)
    ap.add_argument("--recency-weight", type=float, default=1.0)
    ap.add_argument("--policy-loss-weight", type=float, default=1.0)
    ap.add_argument("--value-loss-weight", type=float, default=float(cfg["distill"]["value_loss_weight"]))
    ap.add_argument("--lay-loss-weight", type=float, default=float(cfg["distill"]["lay_loss_weight"]))
    ap.add_argument("--buy-loss-weight", type=float, default=float(cfg["distill"]["buy_loss_weight"]))
    ap.add_argument("--vote-loss-weight", type=float, default=float(cfg["distill"]["vote_loss_weight"]))
    ap.add_argument("--dry-run-search", type=int, default=0)
    ap.add_argument("--skip-ppo", action="store_true", help="skip PPO wave if latest.pt already completed PPO at target iter")
    ap.add_argument("--ab-eval-only", action="store_true", help="A/B harness mode: run cycle + select + panel card into --eval-db without mutating panel/OBAMA")
    ap.add_argument("--ab-skip-card", action="store_true", help="in --ab-eval-only, skip panel card on intermediate cycles")
    ap.add_argument("--league", action="store_true", default=bool(cfg.get("league", {}).get("enabled", False)), help="enable Phase 7 PFSP training-opponent league")
    ap.add_argument("--no-league", dest="league", action="store_false", help="disable PFSP league")
    ap.add_argument("--eval-db", default=None, help="optional override for eval.db_path")
    return ap.parse_args(argv)


def backup_log_cycle(log_path, cycle_idx, keep=5):
    if not os.path.exists(log_path):
        return
    bak = f"{log_path}.bak-{int(cycle_idx)}"
    tmp = bak + ".tmp"
    shutil.copy2(log_path, tmp)
    os.replace(tmp, bak)
    baks = sorted(glob.glob(f"{log_path}.bak-*"), key=lambda p: int(p.rsplit(".bak-", 1)[1]) if p.rsplit(".bak-", 1)[1].isdigit() else -1)
    while len(baks) > keep:
        old = baks.pop(0)
        if os.path.exists(old):
            os.remove(old)


def _iter_num_from_name(name):
    digits = "".join(c for c in name if c.isdigit())
    return int(digits) if digits else -1


def prune_run_artifacts(run_dir, cur_iter, cfg):
    """Keep last 10 ckpt/weights, all champions & panel members; delete older artifacts (>3 cycles)."""
    pcfg = cfg.get("pruning", {})
    keep_last = int(pcfg.get("keep_last_iters", 10))
    old_cycles = int(pcfg.get("delete_older_cycles", 3))
    iters_per_cycle = int(cfg["ppo"].get("iters_per_cycle", 35))
    warn_gb = float(pcfg.get("warn_free_gb", 5.0))
    age_cutoff_iter = int(cur_iter) - old_cycles * iters_per_cycle

    protected_names = {"latest.pt", "champion.json", "best.json", "distill-cycle.pt", "distill-cycle.json"}
    panel_p = os.path.join(REPO, cfg["eval"]["panel_path"])
    if os.path.exists(panel_p):
        with open(panel_p, "r", encoding="utf-8") as fh:
            panel = json.load(fh)
        for m in panel.get("members", []):
            if m.get("weights"):
                protected_names.add(os.path.basename(m["weights"]))
            if m.get("iter"):
                protected_names.add(f"iter-{int(m['iter']):05d}.json")
                protected_names.add(f"iter-{int(m['iter']):05d}.pt")

    freed = 0
    for sub, prefix in (("ckpt", "iter-"), ("weights", "iter-")):
        d = os.path.join(run_dir, sub)
        if not os.path.isdir(d):
            continue
        files = sorted((fn for fn in os.listdir(d) if fn.startswith(prefix)), key=_iter_num_from_name)
        keep_set = set(files[-keep_last:]) if keep_last > 0 else set()
        for fn in files:
            it_n = _iter_num_from_name(fn)
            if fn in keep_set or fn in protected_names or "champ" in fn:
                continue
            if it_n >= 0 and it_n < age_cutoff_iter:
                fp = os.path.join(d, fn)
                if os.path.isfile(fp):
                    freed += os.path.getsize(fp)
                    os.remove(fp)

    data_d = os.path.join(run_dir, "data")
    if os.path.isdir(data_d):
        for fn in os.listdir(data_d):
            if fn.startswith("iter-"):
                it_n = _iter_num_from_name(fn)
                if it_n >= 0 and it_n < age_cutoff_iter:
                    dp = os.path.join(data_d, fn)
                    if os.path.isdir(dp):
                        for root_p, _, fns in os.walk(dp):
                            for sf in fns:
                                freed += os.path.getsize(os.path.join(root_p, sf))
                        shutil.rmtree(dp, ignore_errors=True)

    c_free = shutil.disk_usage("C:/").free / 1e9
    e_free = shutil.disk_usage("E:/").free / 1e9 if os.path.exists("E:/") else c_free
    print(f"[prune] freed {freed / (1024 * 1024):.2f} MB | disk free: C={c_free:.2f} GB, E={e_free:.2f} GB", flush=True)
    if c_free < warn_gb:
        print(f"WARNING: Low disk space on C: ({c_free:.2f} GB < {warn_gb:.1f} GB)", flush=True)
    if os.path.exists("E:/") and e_free < warn_gb:
        print(f"WARNING: Low disk space on E: ({e_free:.2f} GB < {warn_gb:.1f} GB)", flush=True)
    return freed


def phase_budgets_dict(args):
    return {k: v for k, v in (("lay", args.budget_lay_ms), ("buy", args.budget_buy_ms), ("vote", args.budget_vote_ms)) if v > 0}


def phase_sim_budgets_dict(args):
    return {k: v for k, v in (("lay", args.sim_lay), ("buy", args.sim_buy), ("vote", args.sim_vote)) if v > 0}


def format_search_stats(st, games, elapsed):
    sbp = st.get("searchByPhase") or {}
    parts = []
    for ph in ("lay", "buy", "vote"):
        if ph in sbp and sbp[ph].get("calls", 0) > 0:
            c = sbp[ph]["calls"]
            sims = sbp[ph]["sims"]
            ms = sbp[ph]["ms"]
            wc = sbp[ph].get("wallCapHits", 0)
            wc_s = f", wc={wc}" if wc else ""
            parts.append(f"{ph}: {sims/c:.1f} sims/dec ({ms/c:.1f}ms, calls={c}{wc_s})")
    s_per_game = elapsed / max(1, games)
    return f"{elapsed:.1f}s ({s_per_game:.2f}s/g) | " + (" | ".join(parts) if parts else "no search calls")


def run_search_batch(weights_json, games, args, run_dir, out_buf, max_samples=None, cycle_idx=0, net_iter=0, cfg=None):
    tmp_dir = os.path.join(run_dir, "data", "_cycle_search_tmp")
    shutil.rmtree(tmp_dir, ignore_errors=True)
    os.makedirs(tmp_dir, exist_ok=True)
    phases = [x.strip() for x in args.search_phases.split(",") if x.strip()]
    pb = phase_budgets_dict(args)
    psb = phase_sim_budgets_dict(args)
    s_cfg = (cfg or {}).get("search", {})
    kw = dict(
        mix={"self": 1.0},
        sizes={"2": 1.0},
        temp=args.search_temp,
        extraRate=0,
        searchRate=1.0,
        searchAlgo="gumbel",
        searchDepth=int(s_cfg.get("depth", 1)),
        searchRolloutRounds=int(s_cfg.get("rollout_rounds", 2)),
        searchGumbelK=int(s_cfg.get("gumbel_k", 16)),
        searchCVisit=float(s_cfg.get("c_visit", 50)),
        searchCScale=float(s_cfg.get("c_scale", 0.1)),
        searchBudget=args.search_budget,
        searchWallCapMult=args.search_wall_cap_mult,
        searchTempEarly=args.search_temp_early,
        searchTempLate=args.search_temp_late,
        searchTempSwitchRound=args.search_temp_switch_round,
        searchDets=args.search_dets,
        searchIters=args.search_iters,
        searchPhases=phases,
        logSearch=True,
        runName=args.run,
        cycle=int(cycle_idx),
        netIter=int(net_iter),
    )
    if s_cfg.get("adaptive"):
        kw["searchAdaptive"] = s_cfg["adaptive"]
    if psb:
        kw["searchPhaseSimBudgets"] = psb
    if pb:
        kw["searchPhaseBudgets"] = pb
    ro = Rollout(workers=args.workers, chunk=args.search_chunk)
    t0 = time.time()
    try:
        res = ro.rollout(weights_json, tmp_dir, games, **kw)
        fc = res.get("failedChunks") or []
        if fc:
            print(f"[ERROR] search batch had {len(fc)} double-failed chunks: {fc}", flush=True)
        comp = int(res.get("completedGames", (res.get("stats") or {}).get("games", 0)))
        if comp < 0.95 * games:
            print(f"[ERROR] search batch completed {comp}/{games} games (<95%); restarting workers & retrying once...", flush=True)
            shutil.rmtree(tmp_dir, ignore_errors=True)
            os.makedirs(tmp_dir, exist_ok=True)
            ro.restart()
            res = ro.rollout(weights_json, tmp_dir, games, **kw)
            comp2 = int(res.get("completedGames", (res.get("stats") or {}).get("games", 0)))
            if comp2 < 0.95 * games:
                raise RuntimeError(f"Search rollout completed only {comp2}/{games} games (<95%) after retry; failedChunks={res.get('failedChunks')}")
    finally:
        ro.close()
    dt = time.time() - t0
    sl = os.path.join(tmp_dir, "search-log.jsonl")
    samples = []
    if os.path.exists(sl):
        with open(sl, "r", encoding="utf-8") as fh:
            samples = [json.loads(ln) for ln in fh if ln.strip()]
    shutil.rmtree(tmp_dir, ignore_errors=True)
    b_cfg = (cfg or {}).get("buffer", {})
    buf_n = append_to_buffer(
        out_buf,
        samples,
        max_samples=max_samples,
        deduplicate=bool(b_cfg.get("deduplicate", True)),
        evict_by=b_cfg.get("evict_by", "game_id"),
    )
    rep = validate_buffer(out_buf)
    print(f"[search] {format_search_stats(res.get('stats', {}), games, dt)}", flush=True)
    print(f"[buffer] +{len(samples)} -> total={buf_n}: {rep}", flush=True)
    return res, samples, rep, dt


def latest_champ_ci(champ_it, run_dir, cfg):
    card_p = os.path.join(run_dir, "eval", f"champ-{champ_it}.json")
    if os.path.exists(card_p):
        with open(card_p, "r", encoding="utf-8") as fh:
            c = json.load(fh)
        return float(c["rating"]), [float(c["rating_ci"][0]), float(c["rating_ci"][1])]
    db_p = os.path.join(REPO, cfg["eval"]["db_path"])
    if os.path.exists(db_p):
        con = connect_db(db_p)
        try:
            rats = rate_from_pairs(fetch_all_pairs(con), anchor=cfg["eval"]["bt_anchor"], anchor_rating=float(cfg["eval"]["bt_anchor_rating"]), n_boot=int(cfg["eval"]["bt_bootstrap"]))
        finally:
            con.close()
        for key in (f"champ-{champ_it:05d}", f"iter-{champ_it}", f"OBAMA-{champ_it}", "B0"):
            if key in rats:
                r = rats[key]
                return r["rating"], [r["ci_low"], r["ci_high"]]
    return None, None


def main():
    base_cfg = load_v2_config()
    args = parse_args(base_cfg)
    if args.config:
        base_cfg = load_v2_config(args.config)
    _vr = cfg_vp = base_cfg.get("vp_range", [12, 12])
    os.environ["RACE_VP_RANGE"] = "%d,%d" % (int(_vr[0]), int(_vr[1])) + ((",%g" % float(base_cfg["vp_p_low"])) if base_cfg.get("vp_p_low") else "")  # inherited by train.py / eval subprocesses and every Rollout client
    _fcc = base_cfg.get("free_card") or {}
    if float(_fcc.get("rate", 0) or 0) > 0:
        os.environ["RACE_FREE_CARD"] = json.dumps(_fcc)  # read by rollout_client.Rollout.rollout (training rollouts only)
    else:
        os.environ.pop("RACE_FREE_CARD", None)
    _pec = base_cfg.get("personas") or {}
    if float(_pec.get("rate", 0) or 0) > 0:
        os.environ["RACE_PERSONAS"] = json.dumps(_pec)  # read by rollout_client.Rollout.rollout (PPO and search data-gen rollouts only)
    else:
        os.environ.pop("RACE_PERSONAS", None)
    cfg = apply_overrides(base_cfg, {
        "eval.db_path": args.eval_db,
        "ppo.iters_per_cycle": args.iters_per_cycle,
        "ppo.games_per_iter": args.games_per_iter,
        "ppo.workers": args.workers,
        "ppo.device": args.device,
        "ppo.lr": args.lr,
        "ppo.ent": args.ent,
        "ppo.extra_rate": args.extra_rate,
        "ppo.aux_vp_weight": args.aux_vp_weight,
        "ppo.value_shaping": bool(args.value_shaping),
        "search.games": args.search_games,
        "search.chunk": args.search_chunk,
        "search.dets": args.search_dets,
        "search.sims.lay": args.sim_lay,
        "search.sims.buy": args.sim_buy,
        "search.sims.vote": args.sim_vote,
        "buffer.max_samples": args.max_buffer_samples,
        "distill.epochs": args.distill_epochs,
        "distill.lr": args.distill_lr,
        "distill.value_loss_weight": args.value_loss_weight,
        "distill.lay_loss_weight": args.lay_loss_weight,
        "distill.buy_loss_weight": args.buy_loss_weight,
        "distill.vote_loss_weight": args.vote_loss_weight,
    })

    py = sys.executable
    run_root = cfg["run_root"]
    run = os.path.join(run_root, args.run)
    write_resolved_config(run, cfg, cli_args=vars(args))

    latest_pt = os.path.join(run, "ckpt", "latest.pt")
    champ_w = os.path.join(run, "champion.json")

    if args.dry_run_search > 0:
        w_src = champ_w if os.path.exists(champ_w) else os.path.join(run, "best.json")
        tmp_npz = os.path.join(HERE, "data", "_dry_run_search.npz")
        if os.path.exists(tmp_npz):
            os.remove(tmp_npz)
        try:
            run_search_batch(w_src, args.dry_run_search, args, run, tmp_npz, max_samples=0)
        finally:
            if os.path.exists(tmp_npz):
                os.remove(tmp_npz)
        print("[dry-run] OK", flush=True)
        return

    with open(os.path.join(run, "state.json"), "r", encoding="utf-8") as fh:
        st0 = json.load(fh)
    champ_it = int(st0.get("champion_iter", 0))
    anchor_prev = os.path.join(run, "snaps", f"champ-{champ_it:05d}.json")
    if os.path.exists(champ_w) and not os.path.exists(anchor_prev):
        shutil.copy2(champ_w, anchor_prev)
    champ_pt = os.path.join(run, "ckpt", f"champ-{champ_it:05d}.pt")
    if not os.path.exists(champ_pt) and os.path.exists(latest_pt):
        ck0 = torch.load(latest_pt, map_location="cpu", weights_only=False)
        if ck0.get("iter") == champ_it:
            shutil.copy2(latest_pt, champ_pt)
    print(f"Benchmark anchor: {os.path.basename(anchor_prev)} (standing champ iter {champ_it})", flush=True)

    ck_lat = torch.load(latest_pt, map_location="cpu", weights_only=False)
    res_ppo_path = os.path.join(run, "result_ppo.json")
    if args.skip_ppo:
        it_end = ck_lat["iter"]
        it_start = it_end - args.iters_per_cycle
        ent_start, ent_end = None, None
        print(f"[skip-ppo] reusing PPO checkpoint at iter {it_end}", flush=True)
    else:
        it_start = ck_lat["iter"]
        it_end = it_start + args.iters_per_cycle

        cmd_ppo = [
            py, os.path.join(HERE, "train.py"),
            "--run", args.run, "--runs-root", run_root,
            "--iters", str(it_end), "--games-per-iter", str(args.games_per_iter),
            "--workers", str(args.workers), "--device", args.device, "--lr", str(args.lr), "--epochs", "4", "--minibatch", str(args.minibatch),
            "--ent", str(args.ent), "--aux-vp-weight", str(args.aux_vp_weight),
            "--eval-every", "0", "--eval-hard-every", "0",
            "--snap-every", "15", "--snap-pool", "10", "--save-every", "10", "--keep-iters", "20",
            "--chunk", "32", "--temp", "1.0", "--extra-rate", str(args.extra_rate), "--gene-pool", "12", "--gene-gen-every", "4",
            "--result-json", res_ppo_path,
            "--no-publish", "--external-gate", "--resume",
        ]
        if args.value_shaping:
            cmd_ppo.append("--value-shaping")
        if args.league:
            cmd_ppo.append("--league")
            if args.eval_db:
                cmd_ppo += ["--league-db", args.eval_db]
        t0 = time.time()
        proc = subprocess.Popen(cmd_ppo, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
        for line in proc.stdout:
            print(line, end="", flush=True)
        rc = proc.wait()
        if rc != 0:
            raise subprocess.CalledProcessError(rc, cmd_ppo)
        with open(res_ppo_path, "r", encoding="utf-8") as fh:
            r_ppo = json.load(fh)
        ent_start, ent_end = r_ppo.get("ent_start"), r_ppo.get("ent_end")
        print(f"PPO wave {it_start+1}->{it_end} finished in {time.time() - t0:.1f}s", flush=True)

    w_ppo = os.path.join(run, "weights", f"iter-{it_end:05d}.json")
    ppo_pt = os.path.join(run, "ckpt", f"iter-{it_end:05d}.pt")
    if not os.path.exists(ppo_pt):
        shutil.copy2(latest_pt, ppo_pt)

    cycle_idx = max(1, (it_end + max(1, args.iters_per_cycle) - 1) // max(1, args.iters_per_cycle))
    run_search_batch(w_ppo, args.search_games, args, run, args.buffer, max_samples=args.max_buffer_samples, cycle_idx=cycle_idx, net_iter=it_end, cfg=cfg)

    dist_pt = os.path.join(run, "ckpt", "distill-cycle.pt")
    dist_js = os.path.join(run, "weights", "distill-cycle.json")
    res_dist_path = os.path.join(run, "result_distill.json")
    d_cfg = cfg.get("distill", {})
    b_cfg = cfg.get("buffer", {})
    cmd_dist = [
        py, os.path.join(HERE, "train.py"), "--run", args.run, "--runs-root", run_root, "--device", args.device,
        "--distill-from", args.buffer, "--distill-init", latest_pt, "--distill-out", dist_pt,
        "--distill-epochs", str(args.distill_epochs), "--distill-lr", str(args.distill_lr),
        "--distill-patience", str(d_cfg.get("patience", 2)),
        "--distill-half-life", str(b_cfg.get("half_life_cycles", 3.0)),
        "--distill-temp", str(args.distill_temp), "--distill-lay-temp", str(args.distill_lay_temp),
        "--recency-weight", str(args.recency_weight),
        "--policy-loss-weight", str(args.policy_loss_weight), "--value-loss-weight", str(args.value_loss_weight),
        "--lay-loss-weight", str(args.lay_loss_weight), "--buy-loss-weight", str(args.buy_loss_weight),
        "--vote-loss-weight", str(args.vote_loss_weight),
        "--aux-vp-weight", str(args.aux_vp_weight),
        "--result-json", res_dist_path,
        "--cycle", str(cycle_idx), "--net-iter", str(it_end),
    ]
    p_dist = subprocess.Popen(cmd_dist, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    for line in p_dist.stdout:
        print(line, end="", flush=True)
    rc_d = p_dist.wait()
    if rc_d != 0:
        raise subprocess.CalledProcessError(rc_d, cmd_dist)
    with open(res_dist_path, "r", encoding="utf-8") as fh:
        r_dist = json.load(fh)
    vl_start = r_dist.get("val_mse_ep0")
    vl_end = r_dist.get("val_mse_last")
    best_ph_s = r_dist.get("best_ph_s", "")
    last_ph_s = r_dist.get("last_ph_s", "")

    # Phase 2.1: Select one candidate using 100 pairs on select.json (never reused by gate)
    pfx = str(cfg.get("name_prefix", ""))  # keeps this run's candidates apart from another run's names in a shared results DB
    candidates = [
        {"name": f"{pfx}iter-{it_end}-ppo", "kind": "ppo", "weights": w_ppo, "ckpt": ppo_pt},
        {"name": f"{pfx}iter-{it_end}-distill", "kind": "distill", "weights": dist_js, "ckpt": dist_pt},
    ]
    chosen, select_stats = select_candidate(candidates, anchor_prev, run, cfg=cfg, workers=args.workers)

    # Phase 2.2: GSPRT gate against standing champion (skipped in --ab-eval-only mode)
    if args.ab_eval_only:
        card = None
        if not args.ab_skip_card:
            card, card_path, curve_path = run_champion_card(chosen["weights"], f"{args.run}-c{cycle_idx}", it_end, run, cfg=cfg, workers=args.workers)
        ck_sel = torch.load(chosen["ckpt"], map_location="cpu", weights_only=False)
        ck_n = torch.load(latest_pt, map_location="cpu", weights_only=False)
        ck_n["model"] = ck_sel["model"]
        if chosen["kind"] == "ppo":
            op = ck_sel.get("opt_ppo") or ck_sel.get("opt")
            if op is not None:
                ck_n["opt_ppo"] = op; ck_n["opt"] = op
        else:
            od = ck_sel.get("opt_distill") or ck_sel.get("opt")
            if od is not None:
                ck_n["opt_distill"] = od
        torch.save(ck_n, latest_pt + ".tmp")
        os.replace(latest_pt + ".tmp", latest_pt)
        ent_s = f"{ent_start:.4f}->{ent_end:.4f}" if ent_start is not None else "n/a"
        vl_s = f"{vl_start:.4f}->{vl_end:.4f}" if vl_start is not None else "n/a"
        ph_summary = best_ph_s or last_ph_s or "n/a"
        sel_s = " | ".join(f"{k}:{v['mean']*100:.1f}%" for k, v in select_stats.items() if v["mean"] is not None)
        rat_s = f"rating={card['rating']} CI={card['rating_ci']}" if card else "rating=skipped"
        print(
            f"[AB_SUMMARY] run={args.run} iter {it_start+1}->{it_end} | select=[{sel_s}] -> {chosen['name']} "
            f"| {rat_s} | ent {ent_s} | vl {vl_s} [{ph_summary}]",
            flush=True,
        )
        return

    gate_res = run_sprt_gate(chosen["weights"], anchor_prev, run, cfg=cfg, workers=args.workers)

    promoted = False
    shipped = False
    card = None
    if gate_res["decision"] == "ACCEPT":
        card, card_path, curve_path = run_champion_card(chosen["weights"], chosen["name"], it_end, run, cfg=cfg, workers=args.workers)
        if card["regression_alarm"]:
            append_regression_collab(card)
            print(f"*** REGRESSION ALARM for {chosen['name']}: held back from publishing and OBAMA shipping ***", flush=True)
        else:
            promoted = True
            with open(chosen["weights"], "r", encoding="utf-8") as fh:
                wj = json.load(fh)
            wj["meta"]["championTag"] = chosen["name"]
            wj["meta"]["sprt"] = {k: gate_res[k] for k in ("pairs", "games", "mean", "llr")}
            wj["meta"]["btRating"] = {"rating": card["rating"], "ci": card["rating_ci"]}
            for dst_p in (champ_w, os.path.join(run, "best.json"), os.path.join(run, "snaps", f"champ-{it_end:05d}.json")):
                with open(dst_p + ".tmp", "w", encoding="utf-8") as fh:
                    json.dump(wj, fh, separators=(",", ":"))
                os.replace(dst_p + ".tmp", dst_p)
            shutil.copy2(chosen["ckpt"], os.path.join(run, "ckpt", f"champ-{it_end:05d}.pt"))

            add_to_panel(chosen["name"], it_end, chosen["weights"], cfg)
            shipped, ship_reason = check_and_ship_obama(card, wj, cfg)

            with open(os.path.join(run, "state.json"), "r", encoding="utf-8") as fh:
                st = json.load(fh)
            st["champion_iter"] = it_end
            with open(os.path.join(run, "state.json") + ".tmp", "w", encoding="utf-8") as fh:
                json.dump(st, fh)
            os.replace(os.path.join(run, "state.json") + ".tmp", os.path.join(run, "state.json"))

            # Base for next cycle = promoted champion (keep opt_ppo & opt_distill strictly separate)
            ck_sel = torch.load(chosen["ckpt"], map_location="cpu", weights_only=False)
            ck_n = torch.load(latest_pt, map_location="cpu", weights_only=False)
            ck_n["model"] = ck_sel["model"]
            ck_n["champion_iter"] = it_end
            if chosen["kind"] == "ppo":
                op = ck_sel.get("opt_ppo") or ck_sel.get("opt")
                if op is not None:
                    ck_n["opt_ppo"] = op
                    ck_n["opt"] = op
            else:
                od = ck_sel.get("opt_distill") or ck_sel.get("opt")
                if od is not None:
                    ck_n["opt_distill"] = od
            torch.save(ck_n, latest_pt + ".tmp")
            os.replace(latest_pt + ".tmp", latest_pt)
            print(f"[base] next cycle starts from promoted champion {chosen['name']} (rating {card['rating']} CI {card['rating_ci']})", flush=True)
            print(f"*** PROMOTED NEW CHAMPION: {chosen['name']} (SPRT {gate_res['mean']*100:.2f}% over {gate_res['pairs']} pairs, LLR={gate_res['llr']:+.3f}) ***", flush=True)

    if not promoted:
        # Phase 2.3: Start next cycle from champion, or from latest.pt (chosen candidate) if its panel rating is within champion's CI
        champ_rat, champ_ci = latest_champ_ci(champ_it, run, cfg)
        if card is None:
            card, card_path, curve_path = run_champion_card(chosen["weights"], chosen["name"], it_end, run, cfg=cfg, workers=args.workers)
        cand_rat = float(card["rating"])
        within_ci = (champ_ci is not None) and (champ_ci[0] <= cand_rat <= champ_ci[1] or cand_rat >= champ_ci[0])
        if within_ci:
            ck_sel = torch.load(chosen["ckpt"], map_location="cpu", weights_only=False)
            ck_n = torch.load(latest_pt, map_location="cpu", weights_only=False)
            ck_n["model"] = ck_sel["model"]
            if chosen["kind"] == "ppo":
                op = ck_sel.get("opt_ppo") or ck_sel.get("opt")
                if op is not None:
                    ck_n["opt_ppo"] = op
                    ck_n["opt"] = op
            else:
                od = ck_sel.get("opt_distill") or ck_sel.get("opt")
                if od is not None:
                    ck_n["opt_distill"] = od
            torch.save(ck_n, latest_pt + ".tmp")
            os.replace(latest_pt + ".tmp", latest_pt)
            print(f"[base] gate={gate_res['decision']}: keeping candidate {chosen['name']} in latest.pt (rating {cand_rat:.1f} within/above champ-{champ_it} CI {champ_ci})", flush=True)
        elif os.path.exists(champ_pt):
            ck_ch = torch.load(champ_pt, map_location="cpu", weights_only=False)
            ck_n = torch.load(latest_pt, map_location="cpu", weights_only=False)
            ck_n["model"] = ck_ch["model"]
            op_ch = ck_ch.get("opt_ppo")
            if op_ch is not None:
                ck_n["opt_ppo"] = op_ch
                ck_n["opt"] = op_ch
            torch.save(ck_n, latest_pt + ".tmp")
            os.replace(latest_pt + ".tmp", latest_pt)
            print(f"[base] gate={gate_res['decision']}: reset latest.pt weights back to champ-{champ_it} (candidate rating {cand_rat:.1f} < champ CI_lo {champ_ci[0] if champ_ci else '?'})", flush=True)
        else:
            print(f"[base] gate={gate_res['decision']}: champ pt missing; kept latest.pt (cand rating {cand_rat:.1f})", flush=True)

    backup_log_cycle(os.path.join(run, "log.csv"), cycle_idx, keep=5)
    prune_run_artifacts(run, it_end, cfg)

    ent_s = f"{ent_start:.4f}->{ent_end:.4f}" if ent_start is not None else "n/a"
    vl_s = f"{vl_start:.4f}->{vl_end:.4f}" if vl_start is not None else "n/a"
    ph_summary = best_ph_s or last_ph_s or "n/a"
    sel_s = " | ".join(f"{k}:{v['mean']*100:.1f}%" for k, v in select_stats.items() if v["mean"] is not None)
    print(
        f"[SUMMARY] iter {it_start+1}->{it_end} | select=[{sel_s}] -> {chosen['name']} "
        f"| SPRT={gate_res['decision']} ({gate_res['pairs']}p/{gate_res['games']}g, mean={gate_res['mean']*100:.2f}%, LLR={gate_res['llr']:+.3f}) "
        f"| rating={card['rating']} CI={card['rating_ci']} | promoted={promoted} shipped={shipped} "
        f"| ent {ent_s} | vl {vl_s} [{ph_summary}]",
        flush=True,
    )


if __name__ == "__main__":
    main()
