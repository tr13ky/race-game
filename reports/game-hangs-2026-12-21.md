# Game hangs found by the synergy run (2026-12-21)

Read-only diagnosis; no game file was changed. Source: 10 lines (8 unique jobs) in `synergy_hangs.jsonl` (r=1,2,4). Each job replayed in one
page with the exact seed/pair/seat logic of `pairdrive.cjs`; every one hangs deterministically. Stalled page = **synchronous-looking
freeze (a)**: the page is CPU-pegged inside an *async recursion that never yields to the event loop* (every `await` resolves as a microtask in
sim mode), so `simGame`'s 15 s `setTimeout` watchdog (ai.js:547) can never fire and `hung:true` is never reported. Not (b) a stuck
prompt and not (c) rounds running on (the round counter stays fixed, e.g. round 5, phase Activate).
Stacks captured with CDP `Debugger.pause` (Debugger must be enabled *before* the job starts; enabling it on an already-pegged page never returns).

Result: **2 distinct root causes** (1 has three variants), both are the same class: an Activate/play chain with no recursion guard.

## Bug 1 - Crisis Actor copy chain recurses forever (7 of 8 unique jobs)
Cards: **Crisis Actor** (data/rules.js:63) with a second Crisis Actor, or with Alcohol (rules.js:39), or with Deepfake (rules.js:66).
Jobs: lame-stream-media+to-the-moon (opp pair got crisis-actor+fox), cancel+self-insert (opp got crisis-actor), crisis-actor+seeing-stone,
crisis-actor+tv-ad, alcohol+crisis-actor, education-camp+fentanyl (opp got crisis-actor+alcohol), crisis-actor+victim-blamer (opp got deepfake).

Rules text:
- Crisis Actor: Activate: target another Conspiracy card **here**; its controller copies its Activate (all abilities) and Phase End.
- Alcohol: Activate: target a card, trigger its Phase End and Activate **even if used**, then purge it.
- Deepfake: Activate: play an AI, then copy the Activate of another card here.

Log at the freeze (repeats forever, game state frozen at the same round):
`Crisis Actor: AI 2 copies all the Activates of AI 2's Crisis Actor in Capital.` (x thousands), or
`Alcohol activates Crisis Actor (even if used)` -> `Crisis Actor copies all the Activates of Alcohol` -> `Alcohol targets Crisis Actor` -> ...

Root cause - engine.js:407-409 (`PRIM.activate`), the `copy`/`reuse` paths never mark anything as in-progress:
```js
407  const t=await pickT(x,s.tgt,'is activated',c=>inPlay(c)&&!!def(c).act&&(s.reuse||s.all||!c.activated)&&(s.all||actPayable(c,cpOf(c))));...
408  if(s.copy&&s.all){const cp=cpOf(t);log(`...copies all the Activates of ${cardLabel(t)}.`);for(const ab of def(t).acts)await runAbility(t,ab,cp,districtOf(t));return}
409  if(s.copy){... await def(t).act({p:cp,card:t,d:districtOf(t)});return}
```
`s.reuse||s.all` removes the `!c.activated` guard, and the copy branches do not set `t.activated`. Crisis Actor's `notSelf` only excludes
the *running* card (`x.card`), so A copies B, B (now running) copies A, A copies B... With two Crisis Actors in one District (any owners:
`byOwner` copies run as each owner), or Crisis Actor + Alcohol (Alcohol re-triggers Crisis Actor via `reuse`, CA copies Alcohol's Activate, which
re-triggers CA...; the final `purge last` is never reached), or Crisis Actor + Deepfake (mutual copy), the chain is unbounded.
Expected: each card's Activate resolves at most once per chain (the "activated once per turn" idea); copying a card that is already
mid-resolution should do nothing. Actual: unlimited re-entry.

Normal play: **yes, can occur**. All involved cards are shop cards; nothing needs free cards, only two copies (or Crisis Actor plus
Alcohol/Deepfake) in the same District with the AI choosing the looping target (a human is asked to pick the target on every iteration, so it is
an endless loop of prompts rather than a CPU freeze, but with an AI player or in sim/training the process freezes). Frequency: 3,368 of
134,506 logged pair games (2.5 %) contained Crisis Actor; 7 hung jobs out of roughly 1,700 such jobs (about 0.4 % of Crisis Actor games,
about 0.01 % of all games) - and that is with Crisis Actor guaranteed in the opening decks; in ordinary shop-bought play it is rarer but real.
Training loops already see these as "timeouts" (repro_timeout.cjs); the measurement run lost these samples.

Suggested minimal fix (not applied): a chain guard in `runAbility`/`PRIM.activate`. Simplest and covers both bugs - cap nesting in
`runAbility` (engine.js:727, `G.abDepth` is already counted there): at the top of the `try`, `if(G.abDepth>60){log('Ability chain too deep: skipped');return}`.
Rules-accurate version: keep `G.actChain` (set of card uids currently resolving via copy/reuse) and make the target filter at engine.js:407
(and the Phase End filter at 403) exclude cards in it; add on entry, delete in `finally`.
Verified: injecting the depth cap (`FIX=1` in the repro) makes all three variants finish normally.
Repro: `node rl/tests/repro_hang_crisis_actor.cjs` (default job) or `... alcohol crisis-actor 0`.

## Bug 2 - Self Insert + Clockwork Elves play loop (1 of 8 unique jobs)
Cards: **Self Insert** (rules.js:132) and **Clockwork Elves** (rules.js:61). Job: hollow-earth+redact for P; the opponent pair was
self-insert+proletariat and the opponent bought Clockwork Elves in the shop (the P cards are irrelevant).

Rules text: Elves - Activate: play the top card of each deck under your control **and any number of cards from your hand**
(`playFromHand n:99`). Self Insert - Activate: return **all other cards in play** to their controllers' hands.
Log at the freeze (cycle repeats exactly): `Self Insert: 7 card(s) go to owner's hand` -> `Self Insert activates as it is played` -> `Luigi, Lizard,
Assassination Attempt, Shadow, Wall Street Wolf ... is played` -> `Clockwork Elves activates as it is played` -> `Self Insert: 7 card(s)...`

Root cause - engine.js:276 (`PRIM.play`, used by playFromHand), no bound on re-entry:
```js
276  ...onPlayed(t,d);...x.last=t;x.did=true;await activateNow(t,ctlP);   // each played card activates, nested inside the running Elves
```
Elves plays Self Insert (resetCard clears `activated`), it activates as played and bounces every card including Elves back to hand; Elves'
loop then replays them (Elves itself is replayed, activates and starts a new nested 99-card loop), which replays Self Insert, ... Unbounded
mutual refill of the hand. Expected: finite (each card activates once in the resolution, or the loop ends when Elves leaves play).
Actual: infinite. Same stack shape: `activateNow:701 <- run:276` / `aiWantsActivate`.

Normal play: **yes, can occur** whenever one player has both cards in play and hand (both are shop cards) and the player (AI) answers
"activate on play" yes each time; a human can stop it with "Not now". Much rarer than Bug 1 (needs two specific cards), 1 hung job of ~1,700.
Suggested minimal fix: the same depth cap as above; rules-accurate: in PRIM.play's `playFromHand` mode stop the loop if `x.card` is no longer in
play (`if(!inPlay(x.card))break`) after each `activateNow`, and/or do not re-activate a card already activated in the current chain.
Verified: the depth cap (`FIX=1`) lets the job finish. Repro: `node rl/tests/repro_hang_selfinsert_elves.cjs`.

## Side findings
- `simGame`'s 15 s watchdog (ai.js:547) only works if the event loop yields; for these async-recursive loops it cannot. A real guard should be
  step/depth based (or yield via `await new Promise(r=>setTimeout(r))` every N steps), otherwise training workers stall until the harness
  timeout instead of recording `hung`.
- Repro scripts: `rl/tests/repro_hang_lib.cjs` (shared), `repro_hang_crisis_actor.cjs`, `repro_hang_selfinsert_elves.cjs`. Exit code 1 = hang
  reproduced (prints stack, in-play cards, log tail); `FIX=1` demonstrates the depth cap. Weights: `RACE_WEIGHTS` or `E:/race-rl/runs/cf1/champion.json`.
