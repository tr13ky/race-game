# RACE RL — Card-Feature Encoder (replace card-ID embeddings)

Author: Claude (Opus, planner) · 2026-12-20 · Status: approved by Colin's request ("evaluate cards by stats and abilities, not IDs")

## Why
Today every option's logit uses `emb[cardIndex]` (an `nn.Embedding(n_cards+1, 16)` keyed by card ID, see `rl/model.py` `RaceNet.emb`
and `rl.js` `rlLoad` -> `n.ep`). The net memorizes per-ID values, so a new or edited card gets row 0 ("unknown") or a stale
embedding. Goal: the 16-dim card vector must be a learned function of the card's **definition** (stats + abilities), so new or
edited cards are evaluated sensibly with no retraining.

## Design
1. **Card feature vector `CF` (fixed length `RL_CF`, ~64–112 dims), computed from `CARDS[id]` only.**
   New JS function `rlCardFeat(id)` in `rl.js` (cached per id, like `_rlStaticFor`), plus `rlCardFeatTable(ids)` returning a flat
   Float32 array for a list of ids. Contents (all scaled to roughly [0,1] or [-1,1]):
   - Stats: is-unit, atk (numeric/5), atk-is-variable flag, cost/6, pop/5 (signed), votes/3, has `act`, entrenched / entX,
     number of factions, the 9 `RL_FACS` one-hots, starter/token flags if derivable from the definition.
   - Ability structure from `rule.abilities` (walk the JSON recursively): for a **frozen vocabulary** of action verbs (`"a"` values),
     triggers (`"on"` values), target owner (`me`/`opp`/`any`), zones (`hand`,`deck`,`top`,`discard`,`purge`,`play`, ...), and
     stats touched (`atk`,`votes`,`pop`,`money`,...): counts (clipped, /3) and summed numeric magnitudes where present
     (e.g. amounts of money/pop/atk/votes gained or removed, signed). Unknown verbs/triggers go to an `other` bucket.
     Build the vocabulary ONCE by scanning all current `CARDS`, then hard-code it as constants in `rl.js`
     (`RL_CF_VERBS`, `RL_CF_TRIGGERS`, ...) with `RL_CF_VERSION = 1`. Never derive it at runtime (feature layout must be stable).
   - The existing `_rlCardTags` booleans.
   - A few text keyword flags from the card text (reuse the `rlHarmful` idea: harm / gain / draw / kill / control ...).
   - NO card-ID, name hash or index of any kind.
   Document every slot in a comment block (index -> meaning).
2. **Card encoder** replaces the embedding: `emb(id) = W_b · relu(W_a · CF + b_a) + b_b` (hidden 32–48, output E=16).
   - Python `rl/model.py`: `RaceNet(card_feats=Tensor[n_cards+1, RL_CF])` registers the table as a buffer (row 0 = zeros = no card);
     `self.card_enc` MLP; `logits()` uses `card_enc(card_feats)[I]`. Data format (`I` = row index into the weights' `cards` list)
     is unchanged, so shards, `search_buffer.npz` and `golden_test.npz` keep working.
   - Python gets the feature table from the browser: add an RPC in `rl/rollout.cjs` / `rollout_client.py` (or reuse the page
     loader) that calls `rlCardFeatTable(rlCardList())`. Single source of truth = JS.
   - Export JSON: replace `emb` with `cardEnc:{Wa,ba,Wb,bb,cf:RL_CF,version:RL_CF_VERSION}`; keep `cards` list for reference.
   - `rl.js rlLoad`: if `w.cardEnc` present, build the projected table `n.ep` for **every id in `rlCardList()`** (current CARDS,
     not just `w.cards`) by running the encoder then the existing `W1[:, S+A:]` projection; `ix` maps every current id. Legacy
     weights (`w.emb`) must still load exactly as before (OBAMA in `data/rl-weights.js` must keep working unchanged).
     `ismcts.js` and anything else touching `net.ep` / `net.ix` must keep working.
   - Inference cost per decision unchanged (table precomputed at load). If `CARDS` changes at runtime (card editor), expose
     `rlRebuildCardTable(net)`.
3. **Gene / priors:** `meta.wpaPriors.cards` and `bestGene.oneTrick.card` are ID-keyed. Feature nets ship with **no** wpaPriors
   card table and no `oneTrick.card` (faction-based gene parts are fine). Evaluate feature nets with `use_best_gene=false` unless
   a gene with no ID-keyed parts is attached; record which.

## Warm start (keep OBAMA's strength)
Teacher = shipped `OBAMA-2559` (`data/rl-weights.js`, also `E:\race-rl\runs\gpu1\_pre-v2\`).
1. Copy all teacher weights except `emb`.
2. Fit the card encoder by MSE so `card_enc(CF[k]) ≈ teacher.emb[k]` for all cards (report R²; also report held-out R² with a
   10% card hold-out fit as a generalization diagnostic).
3. Policy/value distill from the teacher: on states from `rl/data/search_buffer.npz` + `golden_test.npz` (+ fresh teacher
   self-play rollouts if useful), minimize KL(teacher logits || student logits) + MSE on value, all params trainable, a few epochs.
4. Acceptance: paired eval (existing `rlEvalPairs` / gate tooling, `select.json` seeds, ≥400 pairs, temp 0, search off)
   student vs teacher ≥ 46%, and student vs TRUMP within ~3 pts of teacher vs TRUMP. If worse, iterate (bigger encoder,
   more CF slots, longer distill) before training.

## Training
- New run `E:\race-rl\runs\cf1` (never write to `runs/gpu1` or `data/rl-weights.js`). Use the existing v2 pipeline
  (`rl/cycle_expi.py`, `rl/config/v2.json`, GSPRT gate, champion cards) pointed at the new run and the warm-started net.
- Add the teacher (`OBAMA-2559`) to the cf1 eval panel. The champion card must report BT rating plus WR vs TRUMP (Hard),
  DESANTIS, BERNIE and OBAMA-2559.
- Run cycles in the background on the GPU (GTX 1660 Ti, 6 GB). Log progress to `E:\race-rl\runs\cf1\progress.md`.

## Generalization check (the point of the change)
After training, build a "edited cards" variant: in a test harness only (not game files), perturb N shop cards
(e.g. +1/−1 cost, ±1 atk, swap a vote value) and add 2–3 synthetic cards cloned from existing ones with changed stats.
Show the feature net's buy/lay preferences shift in the sensible direction (cheaper/stronger => more picked) while the legacy
ID net cannot see the change. Report a small table.

## Tests that must pass
`python rl/test_parity.py` (extended: random encoder weights, max |logit diff| < 1e-5), `python rl/tests/run_all.py`
(update tests that assume `emb`), `node --check rl.js ismcts.js rl/rollout.cjs`, and a check that the current shipped
OBAMA still loads and produces identical logits to before the change.

## Do not
- Edit `engine.js`, card rules, UI, or `data/rl-weights.js`. Push to GitHub. Install a new champion into the game (report first).
