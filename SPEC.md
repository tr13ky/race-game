# RACE RL v2 Architecture & Pipeline Specification

**Version:** 2.0 (2026-12-18)  
**Scope:** 1v1 (`players = 2`) PPO + Gumbel AlphaZero Offline Distillation for `tr13ky/race-game`  
**Config Source of Truth:** [`rl/config/v2.json`](file:///C:/Users/colin/race-game/rl/config/v2.json)  
**Audit & Phase Log:** [`COLLAB.md`](file:///C:/Users/colin/race-game/COLLAB.md)

---

## 1. Overview & Operating Boundaries
- **Workspace & Artifacts:** Code resides in `C:\Users\colin\race-game\`; all training runs, checkpoints, eval cards, and logs write to `E:\race-rl\runs\` (via `C:\Users\colin\race-game\rl\runs` junction -> `E:\race-rl\runs`).
- **Baseline & Standing Champion:** `B0` is `iter-2454-distill` (`rl/eval/panel_weights/B0-champ-02454.json`, BT rating `1103.73 [1070.39, 1141.03]`). Standing v2 champion at `gpu1` is `iter-2629-distill` (`1104.38 [1084.60, 1124.86]`).
- **Shipped Browser Bot (`data/rl-weights.js`, `OBAMA`):** Updated only when a promoted candidate achieves a strictly higher BT rating than `rl/eval/shipped.json` with non-overlapping 95% CIs (currently `OBAMA-2559` at `1133.83 [1105.18, 1162.04]`).
- **Never auto-push to GitHub.** Engine rules (`engine.js`), card definitions, and game UI remain untouched by RL tooling (seeded RNG and ledger hooks run strictly inside RL harnesses and `ismcts.js` / `rl.js`).

---

## 2. Reproducibility & Evaluation System (Phases 1 & 2)

### 2.1 Deterministic 4-Stream PRNG (`rl.js`)
Every seeded rollout/eval game derives 4 independent `mulberry32` streams from `game_seed`:
- `setup`: starting decks, shop stack order, policy deck, seat-independent initialization.
- `deck[p]`: per-player reshuffles.
- `chance`: residual game chance events.
- `agent[p]`: per-seat sampling and search RNG.

### 2.2 Paired Duplicate Evaluation & Seed Banks (`rl/eval/seeds/`)
Every evaluation runs as paired seat-swapped matches (`game A`: candidate seat 0, `game B`: candidate seat 1) with score `x = (wins_A + wins_B) / 2 in {0, 0.5, 1}` as the independent statistical unit:
- `eval-A.json` (`20,000` seeds): fixed panel evaluations and Champion Cards.
- `gate.json` (`20,000` seeds): fresh disjoint seeds consumed with persistent cursors (`seed_cursors.json`) by GSPRT.
- `select.json` (`20,000` seeds): disjoint 100-pair candidate selector between PPO and Distill (never reused by GSPRT).
- Inference settings: greedy (`temp = 0.0`, `search = false`, `use_best_gene = true`).

### 2.3 Panel, Bradley-Terry Ratings & Champion Cards
- **Panel (`rl/eval/panel.json`):** `TRUMP` (Hard, anchored at `1000.0`), `DESANTIS` (Overthrow), `BERNIE` (Medium), plus frozen neural checkpoints (`iter-500` and `B0` always pinned; up to `12` frozen nets total, dropping oldest non-pinned).
- **Ratings (`rl/eval/results.sqlite`, `rl/eval/bt.py`):** Iterative MM Bradley-Terry MLE over append-only pair outcomes with `1,000` pair-bootstrap resamples for 95% CIs; plots to `runs/<run>/eval/rating_curve.png` via `rating_curve.py`.
- **Champion Card (`rl/eval/champion_card.py`):** On promotion, plays `200` pairs (`400` games) per panel opponent and emits `champ-<iter>.json` (BT rating + CI, per-opponent WR + CI, seat WR, buys/game, top 10 bought cards, regression alarm).

### 2.4 Candidate Selection & GSPRT Promotion Gate (`rl/eval/sprt.py`, `gate_runner.py`)
1. **Select:** Play `100` pairs on `select.json` to pick 1 candidate (`ppo` vs `distill`).
2. **Gate (Generalized SPRT):** Evaluated in batches of `50` pairs on `gate.json` (max `4,000` pairs):
   - `H0: elo = 0` (`s0 = 0.5`), `H1: elo = +15.0` (`s1 = 0.52158`), `alpha = 0.05`, `beta = 0.10`.
   - Upper accept bound `ln((1-beta)/alpha) ≈ +2.890`; lower reject bound `ln(beta/(1-alpha)) ≈ -2.251`.
   - Empirical simulation (`2,000` trials at real pair variance `~0.125`): `fp = 4.25% <= 6%`, `tp = 90.20% >= 88%`.
3. **Next-Cycle Base:** Promoted champion becomes the next cycle base; if rejected, `latest.pt` keeps the chosen candidate if its panel rating lies within or above the champion's 95% CI, otherwise resets to the standing champion.

---

## 3. Model, Value Targets & Optimization (Phase 4 & Encoder v71)

- **State & Action Encoding (`rl.js`, `rl/model.py`):** `S_DIM = 71` (original `48` features + `S[48..70]` covering corporations, entrenched board power/votes, public opponent resources, turn popularity thresholds, `skipDiscard`, and `hasKnownTop`), variable legal action set `(up to 64 actions x 49 features)`.
- **Network Heads (`RaceNet`):**
  - Policy head (`logits`) over legal options + scalar value head `v in [-1, 1]` predicting pure terminal outcome `z in {-1, 0, +1}`.
  - Training-only auxiliary head (`vp_head`) predicting `clip(vp_margin / 12, -1, 1)` with loss weight `0.25` (ignored by JS inference).
- **Correctness Fixes (verified by Phase 4 A/Bs):**
  - **Value shaping dropped** (`value_shaping: false`; `--no-value-shaping` beat `--value-shaping` `1116.71` vs `1059.08` Elo).
  - **Gene hybrid exploration dropped** (`extra_rate: 0.0`; `0.0` beat `0.25` `1092.44` vs `1076.56` Elo over 2 cycles). Behaviour log-probs (`lpVal`) still record post-adjustment `log softmax(z / T)[chosen]` when `extra_rate > 0`.
  - **Separate Optimizers:** Checkpoints persist `opt_ppo` and `opt_distill` independently (`cycle_expi.py` never copies distill Adam state into PPO).
  - **PPO Wave (`rl/train.py`):** `35` iters × `256` games/iter (`8,960` games/cycle), `10` Chromium workers, `cuda`, `lr = 0.0002`, `ent = 0.005`, `epochs = 4`, `minibatch = 4096`.

---

## 4. Zero-Leak Search, Replay Buffer & Offline Distillation (Phases 3 & 5)

### 4.1 Zero-Leak Public-Ledger Determinization (`ismcts.js`)
- Tracks a public card ledger (`G.__pubLedger` updated via `STARTER`, `placeBought`, `shop>discard`/`shop>play`, and `PRIM.createCard` hooks).
- Observer unknown pool = `ledger - observer-visible zones` (`discard`, `purged`, `faceUp`, `seen`, `__publicTop`, and private `__knownTop` where `__knownTopBy === obs`).
- Hidden opponent slots (`hand`, `deck`, `classified`, face-down district slots) are populated strictly from `_ismMkDetCard` without reading true hidden `.id`/`.uid`/zones (plus base-rate weighted sampling fallback for untracked token/secret counts).
- Verified `0 / 200` search leaks in `rl/tests/test_no_leak.cjs --with-search`.

### 4.2 Gumbel AlphaZero Root Search & Sim Budgets
- **Algorithm (`_runGumbelISMCTS`):** Gumbel-top-`k` (`k <= 16`) with Sequential Halving (`c_visit = 50`, `c_scale = 0.1`, `8` determinizations, `rollout_rounds = 2`, `depth = 1`), producing completed-Q policy target `pi' = softmax(logits + sigma(completedQ))`, `root_q`, `q_std`, and `q_gap`.
- **Budgets:** Deterministic simulation-count budgets in data generation (`lay = 256`, `buy = 64`, `vote = 64` sims, `44` games/cycle, `3x` wall safety cap); time budget (`human_budget_ms = 250`) is used solely for shipped interactive UI play.
- **Data-Gen Exploration:** Samples from `pi'^(1 / T)` with `T = 1.0` (`round <= 4`) and `T = 0.25` (`round > 4`). Shipped inference is greedy (`g = 0`, `argmax`).

### 4.3 Schema v2 Buffer, 70/15/15 Split & Golden Test Set
- **Buffer (`rl/search_buffer.py`):** Schema v2 records `game_id`, `cycle`, `net_iter`, `sims`, `root_q`, `q_std`, `q_gap`, `vp_margin`; deduplicates exact `(S, I, legal_mask)` within a game; holds up to `30,000` samples evicted whole-game FIFO by `(cycle, game_id)`; decays age exponentially with `half_life = 3.0` cycles normalized per phase.
- **Game-Level Split:** `blake2b(game_id) % 100` -> `[0..69]` train (`70%`), `[70..84]` val (`15%`), `[85..99]` test (`15%`).
- **Golden Test Set (`rl/data/golden_test.npz`):** Frozen `5,000`-sample yardstick (`3,000` lay, `1,000` buy, `1,000` vote from `257` games at `1,024` sims).
- **Distillation (`8` epochs, `patience = 2` vs epoch 0 baseline):** Phase-share-balanced minibatches (`lay=1.35`, `buy=0.75`, `vote=0.75`, `value_loss_weight=1.5`), policy sample weight `clip(q_gap / (q_std + 0.05), 0.25, 1.0)`. Logs `ce, acc, kl, mse, ev, brier, ece` across `train/val/test/golden` to `log.csv`.

---

## 5. Robustness, Housekeeping & League Status (Phases 6 & 7)

### 5.1 Phase 6 Pipeline Safeguards
- **Config & Drift Checks:** `config.resolved.json` records resolved `v2.json`, git commit, and dirty flag per run; `test_config_defaults.py` asserts CLI defaults equal `v2.json`.
- **Worker & Shard Reliability:** `rollout.cjs` writes shards atomically (`*.tmp` + `fsync` + rename) with `bin_bytes` and IEEE `crc32`; `data.py` validates both and skips corrupt shards; `rollout_client.py` enforces `120s` per-message timeouts with worker restart/requeue; `train.py` retries `<95%`-game rollouts once before raising `RuntimeError`.
- **Structured Hand-Off & Atomic Logs:** `train.py` emits `result_ppo.json` / `result_distill.json` (no stdout regexes); `log.csv` updates atomically with rolling `log.csv.bak-<cycle>` (last `5`).
- **Pruning:** Keeps last `10` `iter-*` ckpts/weights plus all champions and `panel.json` members; deletes older non-pinned files after `3` cycles and warns if `C:` or `E:` free space drops `< 5 GB`.
- **Master Suite (`rl/tests/run_all.py`):** Verifies parity + CRC32 + search-log, determinism, search-ON zero-leak, split disjointness, SPRT simulation, and config defaults.

### 5.2 Phase 7 League A/B Result (`league.enabled: false`)
- Tested optional `--league` PFSP mix (`50%` self, `35%` up to `10` past champions weighted by `(1-p)^2` from `results.sqlite`, `7.5%` TRUMP, `7.5%` DESANTIS; implemented in `rl/eval/pfsp.py`) against default `MIX_SELF` over `3` isolated cycles from `iter-2629-distill`.
- **Result:** `--no-league` scored **`1111.35 [1092.07, 1130.65]`** vs `--league` **`1095.85 [1077.41, 1112.50]`** (`-15.50` Elo). Default stays `league.enabled: false` (`MIX_SELF`), with `--league` retained behind CLI/config flags.
