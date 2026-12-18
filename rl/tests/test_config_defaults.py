#!/usr/bin/env python
"""Phase 6.7: Assert argparse code defaults in train.py and cycle_expi.py equal rl/config/v2.json."""
import os
import sys

RL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(RL_DIR)
sys.path.insert(0, RL_DIR)

from config_v2 import load_v2_config
import train as T
import cycle_expi as C


def main():
    cfg = load_v2_config()
    p_cfg, s_cfg, b_cfg, d_cfg = cfg["ppo"], cfg["search"], cfg["buffer"], cfg["distill"]

    ta = T.parse(["--run", "_cfg_check"])
    ca = C.parse_args(cfg, [])

    checks = [
        ("train.runs_root", ta.runs_root, cfg["run_root"]),
        ("train.games_per_iter", ta.games_per_iter, p_cfg["games_per_iter"]),
        ("train.workers", ta.workers, p_cfg["workers"]),
        ("train.device", ta.device, p_cfg["device"]),
        ("train.lr", ta.lr, p_cfg["lr"]),
        ("train.epochs", ta.epochs, p_cfg["epochs"]),
        ("train.minibatch", ta.minibatch, p_cfg["minibatch"]),
        ("train.clip", ta.clip, p_cfg["clip"]),
        ("train.ent", ta.ent, p_cfg["ent"]),
        ("train.vf", ta.vf, p_cfg["vf"]),
        ("train.extra_rate", ta.extra_rate, p_cfg["extra_rate"]),
        ("train.aux_vp_weight", ta.aux_vp_weight, p_cfg["aux_vp_weight"]),
        ("train.value_shaping", ta.value_shaping, p_cfg["value_shaping"]),
        ("train.search_budget", ta.search_budget, s_cfg["human_budget_ms"]),
        ("train.search_dets", ta.search_dets, s_cfg["dets"]),
        ("train.max_buffer_samples", ta.max_buffer_samples, b_cfg["max_samples"]),
        ("train.distill_half_life", ta.distill_half_life, b_cfg["half_life_cycles"]),
        ("train.distill_epochs", ta.distill_epochs, d_cfg["epochs"]),
        ("train.distill_patience", ta.distill_patience, d_cfg["patience"]),
        ("train.distill_lr", ta.distill_lr, d_cfg["lr"]),
        ("train.value_loss_weight", ta.value_loss_weight, d_cfg["value_loss_weight"]),
        ("train.lay_loss_weight", ta.lay_loss_weight, d_cfg["lay_loss_weight"]),
        ("train.buy_loss_weight", ta.buy_loss_weight, d_cfg["buy_loss_weight"]),
        ("train.vote_loss_weight", ta.vote_loss_weight, d_cfg["vote_loss_weight"]),

        ("cycle.iters_per_cycle", ca.iters_per_cycle, p_cfg["iters_per_cycle"]),
        ("cycle.games_per_iter", ca.games_per_iter, p_cfg["games_per_iter"]),
        ("cycle.workers", ca.workers, p_cfg["workers"]),
        ("cycle.device", ca.device, p_cfg["device"]),
        ("cycle.lr", ca.lr, p_cfg["lr"]),
        ("cycle.ent", ca.ent, p_cfg["ent"]),
        ("cycle.minibatch", ca.minibatch, p_cfg["minibatch"]),
        ("cycle.extra_rate", ca.extra_rate, p_cfg["extra_rate"]),
        ("cycle.aux_vp_weight", ca.aux_vp_weight, p_cfg["aux_vp_weight"]),
        ("cycle.value_shaping", ca.value_shaping, p_cfg["value_shaping"]),
        ("cycle.search_games", ca.search_games, s_cfg["games"]),
        ("cycle.search_chunk", ca.search_chunk, s_cfg["chunk"]),
        ("cycle.search_budget", ca.search_budget, s_cfg["human_budget_ms"]),
        ("cycle.sim_lay", ca.sim_lay, s_cfg["sims"]["lay"]),
        ("cycle.sim_buy", ca.sim_buy, s_cfg["sims"]["buy"]),
        ("cycle.sim_vote", ca.sim_vote, s_cfg["sims"]["vote"]),
        ("cycle.search_wall_cap_mult", ca.search_wall_cap_mult, s_cfg["wall_cap_mult"]),
        ("cycle.search_dets", ca.search_dets, s_cfg["dets"]),
        ("cycle.search_temp_early", ca.search_temp_early, s_cfg["temp_early"]),
        ("cycle.search_temp_late", ca.search_temp_late, s_cfg["temp_late"]),
        ("cycle.search_temp_switch_round", ca.search_temp_switch_round, s_cfg["temp_switch_round"]),
        ("cycle.max_buffer_samples", ca.max_buffer_samples, b_cfg["max_samples"]),
        ("cycle.buffer", os.path.abspath(ca.buffer), os.path.abspath(os.path.join(REPO, b_cfg["path"]))),
        ("cycle.distill_epochs", ca.distill_epochs, d_cfg["epochs"]),
        ("cycle.distill_lr", ca.distill_lr, d_cfg["lr"]),
        ("cycle.value_loss_weight", ca.value_loss_weight, d_cfg["value_loss_weight"]),
        ("cycle.lay_loss_weight", ca.lay_loss_weight, d_cfg["lay_loss_weight"]),
        ("cycle.buy_loss_weight", ca.buy_loss_weight, d_cfg["buy_loss_weight"]),
        ("cycle.vote_loss_weight", ca.vote_loss_weight, d_cfg["vote_loss_weight"]),
        ("cycle.league", ca.league, bool(cfg["league"]["enabled"])),
    ]

    for name, got, exp in checks:
        assert got == exp, f"Config default drift on {name}: got {got!r}, expected {exp!r}"
    print(f"CONFIG DEFAULTS PASS ({len(checks)}/{len(checks)} matched rl/config/v2.json)", flush=True)


if __name__ == "__main__":
    main()
