# RACE reinforcement learning: spec

Goal: train a neural-net AI for RACE by self-play PPO on Colin's NVIDIA GPU, and ship it in the browser game as "AI: RL (neural net)".

## Architecture

```
 rl/train.py (PyTorch, GPU)  ──JSON lines over stdin/stdout──►  rl/rollout.cjs (Node + Playwright)
   PPO update, checkpoints,                                       W headless Chromium pages, each
   eval log, exports weights  ◄── binary shard files on disk ───   loads index.html and runs rlRollout()
          │
          └──► data/rl-weights.js  (const RL_WEIGHTS={...}; loaded by index.html, run by rl.js)
```

The game engine stays in the browser (index.html + engine.js + ai.js). `rl.js` (already written, in repo root) holds:
features, the network forward pass in plain JS, hooks that let "AI: RL" seats make decisions, and
`rlRollout()` / `rlEval()` / `rlCardList()` for training. Do not edit ai.js (another branch, PR 2, is changing it).

## Network (must match rl.js `rlLoad`/`rlLogits` exactly)

- Inputs per option: state `s` (S=48 floats) ‖ option `a` (A=43 floats) ‖ card embedding `emb[id]` (E=16; row 0 = no card / unknown).
- Policy: `h1=relu(W1·x+b1)` (H=128), `h2=relu(W2·h1+b2)` (H2=128), `logit=w3·h2+b3`. Softmax over the options of one decision.
- Value head (Python only, never exported): `V(s)=v2·relu(V1·s+vb1)+vb2`, hidden 128.
- Export JSON: `{dims:{S,A,E,H,H2}, cards:[card ids in embedding order, row i+1], emb:[(n+1)*E], W1:[H*(S+A+E)] row-major [out][in], b1, W2:[H2*H], b2, w3:[H2], b3:[1], meta:{iter, games, evalVsHard, date}}`.
  Card list comes from the page's `rlCardList()` the first time a run starts, then is fixed for that run.

## Rollout data (output of `rlRollout`, see rl.js)

Per call: `N` decisions, `M` total options. Base64 little-endian arrays:
`S` f32[N*48], `O` f32[M*43], `I` i32[M] (embedding row), `OF` i32[N+1] (option offsets, decision i owns options OF[i]..OF[i+1]),
`K` i32[N] (chosen option index within the decision), `LP` f32[N] (log-prob of choice under the sampling policy at temp 1),
`R` f32[N] (final return of that player's game, in [-1,1]), `T` i32[N] (decision type 0..5), `GID` i32[N] (game*4+seat, unique within a call),
plus `stats` {games, wins, decided, vsHard:[w,n], rounds, hung, dec}.

## Data collection pipeline (rl/rollout.cjs + rl/data.py)

- `rollout.cjs`: long-lived process. Launch one Chromium (Playwright `chromium.launch()`; honour env `RACE_CHROME` for an executablePath), open `--workers` pages (default = CPU cores - 1), each loading `file://<repo>/index.html` and waiting for `rlRollout`. Commands on stdin, one JSON per line, replies on stdout one JSON per line:
  - `{"cmd":"cards"}` → `{"cards":[...]}`
  - `{"cmd":"rollout","weights":"<path json>","snap":"<path json or null>","games":G,"out":"<dir>","mix":{...},"sizes":{...}}` → each page loads weights (`RL.train=rlLoad(json)`, `RL.snap=...`), plays its share of G games via `rlRollout`, and writes one shard per page: `<out>/shard-<page>.npz`-compatible raw format (write `.bin` files + a small `.json` header; Python converts). Reply `{"ok":true,"shards":[...],"stats":{summed}}`.
  - `{"cmd":"eval","weights":"...","games":n,"level":"hard"}` → summed `{w,l,t}` across pages.
  - `{"cmd":"quit"}`.
  Page errors are logged to stderr and never kill the process; a page that hangs >120 s is reloaded.
- On-disk layout under `rl/runs/<run-name>/`:
  - `data/iter-00042/shard-*.{json,bin}` raw rollouts; kept for the last `--keep-iters` (default 20) iterations, older ones deleted unless `--keep-all`.
  - `ckpt/iter-00042.pt` (policy+value+optimizer state), `ckpt/latest.pt`, `weights/iter-00042.json` (exported), `best.json`.
  - `log.csv`: iter, games, decisions, mean return, policy loss, value loss, entropy, KL, clip fraction, winrate vs hard (training), eval vs hard, sec/iter.
  - `config.json`: every CLI arg.
- `rl/data.py`: load shards → torch tensors (S, O, I, OF, K, LP, R, T, GID); helper to stream a whole run's data for offline analysis/BC.

## Trainer (rl/train.py)

- CLI: `python rl/train.py --run NAME [--iters 1000] [--games-per-iter 256] [--workers N] [--device cuda|cpu|auto] [--lr 3e-4] [--epochs 4] [--minibatch 4096] [--clip 0.2] [--ent 0.01] [--vf 0.5] [--eval-every 10] [--eval-games 200] [--resume] [--snap-every 20]`.
- Loop: export current weights → rollout → load shards → PPO epochs → checkpoint → every `eval-every` iters run eval vs Hard (temp 0.3, 2 players) and, if best so far, copy to `rl/runs/NAME/best.json` and write `data/rl-weights.js` (`const RL_WEIGHTS=<json>;`).
- PPO with variable option counts, no padding: compute logits for all M options in a minibatch of decisions, segment log-softmax via `index_reduce_(amax)` + `index_add_` over decision ids. Advantage = R − V(s), normalised per batch. Loss = −min(ratio·A, clip(ratio)·A) + vf·(V−R)² − ent·entropy. Gradient clip 0.5. Adam.
- Snapshot opponents: every `snap-every` iters save the weights into a pool; each rollout passes a random pool member as `snap`.
- Uses CUDA if available; prints device and GPU name at start. Ctrl+C saves a checkpoint; `--resume` continues from latest.pt.
- Mixed precision is not needed (tiny net); keep float32.

## Training phases (`--drop-hard-at`, `--promote-at`)

- Phase `hard` (start): rollout mix `{self:.5, hard:.35, medium:.05, snap:.1}`; eval vs Hard; publish when eval beats best. When an eval vs Hard is >= `--drop-hard-at` (default 0.6, 0 = never) the phase becomes `self` and the current weights become the champion (`champion.json`, `best.json`, `data/rl-weights.js`, and a snapshot in the pool).
- Phase `self`: rollout mix `{self:.6, snap:.4}`, no Hard/Medium games; the snap passed to each rollout is drawn from the pool plus `champion.json`. Eval = current net vs champion (`eval` command with `"opp_weights":"<path>"`, which makes `rlEval(n, level, temp, oppNet)` use `rlAgent(oppNet, temp, false)`; 2 players, seats alternate, both temp 0.3). Win rate w/(w+l) >= `--promote-at` (default 0.55) promotes the current net to champion and adds it to the pool.
- `phase` and `champion_iter` are saved in `ckpt/latest.pt` and `runs/<run>/state.json`. log.csv has extra columns `phase, eval_opp ('hard'|'champion'), eval_vs_champion, champion_iter`; an older log.csv is rewritten with the new header on resume.

## Tests / acceptance

1. `node rl/rollout.cjs` + `{"cmd":"cards"}` works; a rollout of 8 games with random-init weights returns N>0 and shards parse in Python with consistent offsets (OF[-1]==M, 0<=K<counts).
2. Python forward on exported weights gives the same logits as `rlLogits` in the page for a recorded decision (max abs diff < 1e-4).
3. `python rl/train.py --run smoke --iters 3 --games-per-iter 32 --device cpu` completes, writes log.csv, ckpt, weights, and data/rl-weights.js.
4. In the browser game, an "AI: RL (neural net)" option appears when data/rl-weights.js exists, and a 2-player game RL vs Hard runs to the end without errors (headless check).

## Setup docs (rl/README.md)

Windows-first (Colin likely uses Windows with an NVIDIA GPU), also Linux/macOS: install Python 3.11+, Node 20+, `python -m venv .venv-rl`, `pip install torch --index-url https://download.pytorch.org/whl/cu128` (pick the CUDA build for the driver), `pip install numpy`, `cd rl && npm install` (rl/package.json depends on playwright), `npx playwright install chromium`, then the train command, how to watch log.csv, how to resume, how to ship the weights (commit data/rl-weights.js).
