# RACE reinforcement learning (self-play PPO)

Trains the "AI: RL (neural net)" player. Python (PyTorch) does the learning; the game engine runs in
headless Chromium pages (Node + Playwright) that play games and send back every decision. See `SPEC.md`.

## Setup

### Windows (PowerShell)

1. Install Python 3.11+ and Node 20+ (python.org / nodejs.org). Keep the NVIDIA driver up to date.
2. From the repo root:

```powershell
python -m venv .venv-rl
.\.venv-rl\Scripts\Activate.ps1
# pick the CUDA build that matches your driver (nvidia-smi shows the max supported CUDA version)
pip install torch --index-url https://download.pytorch.org/whl/cu128
pip install numpy
cd rl
npm install
npx playwright install chromium
cd ..
```

(If PowerShell refuses to run the activate script: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.)

### Linux / macOS

```bash
python3 -m venv .venv-rl && source .venv-rl/bin/activate
pip install torch numpy        # on Linux add --index-url https://download.pytorch.org/whl/cu128 for NVIDIA
cd rl && npm install && npx playwright install chromium && cd ..
```

Set `RACE_CHROME` to a Chrome/Chromium executable path to use an existing browser instead of Playwright's.

## Run

```powershell
python rl/train.py --run main --games-per-iter 256
```

It prints the device (and GPU name) first. Useful options: `--workers N` (browser pages, default CPU cores - 1),
`--games-per-iter`, `--eval-every 10 --eval-games 200`, `--lr 3e-4`, `--epochs 4`, `--minibatch 4096`,
`--ent 0.01`, `--snap-every 20`, `--device cuda|cpu|auto`. Quick check (a minute or so):

```powershell
python rl/train.py --run smoke --iters 3 --games-per-iter 32 --eval-every 2 --eval-games 20
```

The game must not be open in another process that rewrites `data/rl-weights.js` while you train; training
rewrites that file whenever the evaluation win rate against Hard improves (and after the first iteration).

### Watch progress

`rl/runs/<name>/log.csv` has one row per iteration: games, decisions, mean return, policy/value loss,
entropy, KL, clip fraction, win rate vs Hard while training (2-player games, sampled actions), `eval_vs_hard`
(every `--eval-every` iterations, low temperature, seats alternating), seconds per iteration, games/s.
Open it in Excel, or `Get-Content rl\runs\main\log.csv -Tail 5 -Wait`. The things to look for: `eval_vs_hard`
trending up (0.5 = parity with the Hard AI), entropy declining slowly (not collapsing in the first iterations), no NaNs.

### Two phases: Hard, then self-play

Training starts in phase `hard` (opponents: self 50%, Hard 35%, Medium 5%, snapshots 10%; eval vs Hard). Once an eval vs Hard
reaches `--drop-hard-at` (default 0.6; 0 disables), the run switches to phase `self`: no more games against Hard/Medium,
rollouts are self 60% + snapshot pool 40% (the champion is always in the pool), and every `--eval-every` iterations the
current net plays `--eval-games` games against the champion (both temp 0.3). If it wins >= `--promote-at` (default 0.55)
of the decided games it becomes the new champion (`runs/<name>/champion.json`, `best.json`, `data/rl-weights.js`).
`log.csv` gets `phase`, `eval_opp`, `eval_vs_champion`, `champion_iter` (`eval_vs_hard` stays empty in phase self).
The phase is stored in the checkpoint and `runs/<name>/state.json`, so `--resume` keeps it (an old checkpoint is
switched to `self` if its log already shows an eval vs Hard >= the threshold).

### Stop / resume

Ctrl+C saves a checkpoint. Continue with `python rl/train.py --run main --resume --iters 2000` (the same run name;
`--iters` is the total target). Checkpoints: `runs/<name>/ckpt/latest.pt` (every iteration), `ckpt/iter-N.pt` and
`weights/iter-N.json` every `--save-every` iterations, `best.json` = best eval so far.

### Ship the weights

`data/rl-weights.js` (`const RL_WEIGHTS={...};`) is what the game loads. Commit it. To ship an older/other
checkpoint: `rl/runs/<name>/best.json` or `weights/iter-N.json` -> prefix `const RL_WEIGHTS=` and suffix `;`.

## Files

| File | Purpose |
|---|---|
| `train.py` | PPO loop, evaluation, checkpoints, weight export |
| `model.py` | policy + value nets, JSON export/import, segment softmax |
| `data.py` | read shards from `rollout.cjs` into tensors |
| `rollout.cjs` / `rollout_client.py` | Node/Playwright worker pool and its Python wrapper |
| `test_parity.py` | checks shards parse and Python logits equal the browser's `rlLogits` |
| `runs/` | all run output (git-ignored) |

Run `python rl/test_parity.py` after any change to features or the network.

## Troubleshooting

- `playwright not found` / browser missing: redo `cd rl && npm install && npx playwright install chromium`.
- Slow rollouts: games are CPU-bound in the browser. Raise `--workers` up to your physical core count; the GPU only helps the update step.
- Changing features in `rl.js` (state/option sizes) invalidates old checkpoints; start a new `--run`.

## Large artifacts (not in git)

`rl/eval/panel_weights/`, `rl/data/*.npz`, `*.sqlite` and `rl/runs/` are git-ignored. Panel weights and training runs live in `E:\race-rl` (the owner's PC).
