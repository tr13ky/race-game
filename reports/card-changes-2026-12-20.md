# Card changes 2026-12-20 (5 new cards, 33 updated cards)

Source: `_xfer/art-2026-12-20/changes.md` sections (a) and (b) plus the designer's rulings. All 148 cards now compile as "Runs automatically" (none partial/manual). Nothing is marked non-automatic.

Files touched: `core.js` (RAW stats, Union Worker corporation choice, cleanup reset), `engine.js` (new primitive/params/event, condition path), `data/rules.js`, `data/keywords.js`, `data/conditions.js`, `data/card-text.txt` + `data/card-text.js` (printed text, both files kept in step), `cardtests/cases.cjs`, `cardtests/rulings.cjs`.

## New general pieces (reusable)

- `stealCorp` primitive (+ keyword alias): take control of an opponent's corporation (here / anywhere). Used by Wall Street Wolf.
- `corpDestroyed` event (fired by `destroyCorp`), usable in any `whenever` rule. Used by Insurance CEO.
- `whenever` abilities now receive the event (`x.ev`), so a target owner of `evBy` ("they control") works for any event (`corpCreated` etc.), not only for replacement effects. Used by Luigi.
- `trigAct` / `trigPE` params `byOwner` (the target's controller copies it: they pay, choose and gain; its own District is "here") and `all` (copy every Activate, not just one). Used by Crisis Actor.
- `removeVote` param `all` (every card here loses all its votes). Used by Voter ID.
- Player status `corpChoice` (keyword `corpChoice`): until end of turn the player chooses what resource each of their corporations gives. `sellYield` asks (choices: the District's own yield plus $1, 2 popularity, 1 Attack, 1 vote). Cleared at clean up. Used by Union Worker.
- Condition `sharesType` (path `me.sharesType`): all your face-up cards in play share at least 1 card type (all-types cards match everything). Used by Purity Tester.
- "X played here gain +1 Attack" uses the existing persistent `enterAtk` district mod (the one policies use) with a faction filter, not one-off code. Used by Molotov Cocktail and Semi-Auto Assault Rifle.

## Updated cards (old -> new, implementation)

| Card | Change | Implementation / interpretation |
|---|---|---|
| Pump and Dump | text entry added | Activate: gain $1 per popularity you have (negative counts as 0), then purge this card (`money` with `{v:'me.pop',atLeast:0}`, `purgeSelf`). Old "1 per 2" removed. |
| Voter Fraud | text only | "remove 1 vote from target card; if you did, gain +1 vote" was already built (R5). |
| GOD | pop -7 -> -5, atk 7 -> 5 | RAW only. Buy box "Put in Discard" already built (`buyAb`). |
| Real Fake News | opponents lose 3 -> 4 popularity | rule value. Losing is never blocked (R1 test still holds). |
| Voter ID | "Removes all votes here and each player purges a card from hand" | `removeVote all` + the existing each-player hand purge. Votes in other Districts are untouched. |
| Hyperstition | pop 2 -> 4 | RAW only. |
| Drain the Swamp | second Activate removed; Entrenched | `entrenched:'always'`, only the "whenever a card is purged gain +1 vote (on itself)" trigger remains. |
| Israel | pop 1 -> -3, cost 2 -> 3; Activate purge -> "Gain 2 votes" | `votes n:2 on self` (same reading as Drain the Swamp). Buy box `Put in Discard` kept. |
| To the Moon | pop 1 -> 3 | RAW only (text unchanged apart from the icon). |
| Auto Gecko | pop -3 -> -1 | RAW only. |
| Subversive Socialist | pop 0 -> -1 | RAW only. |
| State-Assigned Body | atk 2 -> 1 | RAW only. |
| Antifa | pop -3 -> -2 | RAW only. |
| Molotov Cocktail | now "Kill the unit with the most Attack here. Progressives played here gain +1 Attack" | `killStrongest` + persistent `enterAtk` (Progressive, this District). The old "or target Progressive +2" choice is gone. Applies to units played by anyone. |
| Semi-Auto Assault Rifle | "If you control this District, kill target unit. Fascists played here gain +1 Attack" | `actIf controlHere kill` + persistent `enterAtk` (Fascist). The old "otherwise +3" branch is gone. |
| Adderall, Alcohol, Weed, Fentanyl | cost 1 -> 0, "Has 1 vote" | RAW cost 0 and rule `votes:1` (same as Voter). Abilities unchanged. Fentanyl's "Put in Discard" banner already built. |
| Union Worker | "If there are 2 Citizens here. Choose what resources are gained by corporations." | Was by hand, now automatic. Condition: at least 2 Citizens here (Union Worker counts as one). Effect: `corpChoice` status for the rest of the turn. Interpretation: "choose" offers the four standard resources plus the District's own yield; it applies when you activate a corporation. |
| Anunnaki | "...take control of target unit here, it gains Entrenched" | control (until it leaves play, as before) + `entrench n:99` on it. Interpretation: "gains Entrenched" is modelled as a very large Entrench X counter (same as Black Squares Matter), since a plain permanent Entrenched flag on a single card instance does not exist. |
| Crisis Actor | target Conspiracy here: its controller copies all its Activates and Phase End abilities | `target` + `trigAct copy byOwner all` + `trigPE copy byOwner`. The target's controller pays, chooses and gains, and its own District is "here". The copied Activate does not use the card up. Crisis Actor itself is not a valid target. |
| HOA | text only | the rule already had no control condition (designer edit 2026-12-17); printed text now matches. |
| Assassinate | pop -4 -> -3 | RAW only. |
| Think Tank | pop -2 -> -1 | RAW; text only re-broken into lines. |
| Purity Tester | pop 2 -> 3; "Has all card types. Activate: if all your cards in play share at least 1 card type gain +2 votes" | `allTypes` (reused from Ghostly Grifter) + `sharesType` condition. Choice of type removed. |
| Deepfake | pop -2 -> -1, cost 2 -> 1 | RAW only. |
| Blonde | pop 3 -> 2 | RAW only. |
| Rust Belt Worker | "Purge a card from hand or you control to gain 2 money" | `purge` of a card of yours in hand or in play, then `money 2 if did`. Interpretation: "you control" means in play (it may be Rust Belt Worker itself). |
| Moon | pop 3 -> 2; "Entrenched 1" -> "Entrenched" | `entX:1` replaced by `entrenched:'always'` (the game treats no number as always, e.g. Blonde, Round Earth). |
| Ban Shrooms | pop -1 -> -3; Manipulate 2 -> Classify the top card of your deck | `classifyTop 1` (respects the Classified limit of 2). |
| Weather | "Manipulate 3, draw a card" | `manipulate 3` then `draw 1`. |
| DD | text only | remove/gain "if you did" already built. |

## New cards

Image paths follow the slug convention: `cards/prophecy.webp`, `cards/wall-street-wolf.webp`, `cards/luigi.webp`, `cards/paranoia.webp`, `cards/insurance-ceo.webp` (files already present from the image agent). The game stores no flavor text, so the flavor lines of Wall Street Wolf and Luigi are not stored anywhere. Every card list is derived from RAW (shop pool, editor, counts, AI shop ids), so adding the RAW row was enough.

| Card | Stats | Implementation / interpretation |
|---|---|---|
| Prophecy | cost 3, pop 3, no attack, Conspiracy | three Activates (each once per turn, chosen via the existing "which Activate" prompt when several are legal): exactly 3 units here -> Manipulate 3; exactly 3 cards in your discard -> play one of them (forced); exactly 3 cards in your purge -> play up to 3 AI (three optional `playAI` steps). |
| Wall Street Wolf | cost 2, pop 0 ("-"), atk 4, Corporate | Phase End: `stealCorp` an opponent's corporation here. Interpretation: you cannot steal your own, so "a corporation here" means an opponent's. |
| Luigi | cost 2, pop 2, atk 3, Child | `allTypes` + `whenever corpCreated by an opponent: kill target unit they control` (you choose which; `evBy`). |
| Paranoia | cost 3, pop 1, no attack, Cabal Parasite | banner "Purge 1" = `buyPurge` (on buy purge one of your cards). `whenever classifiedPlayed by an opponent`: may Classify a different card in play (any owner, not the one just played). Classified limit applies. |
| Insurance CEO | cost 2, pop 0 ("-"), atk 1, Corporate | `entrenched:'always'`; on enter create a corporation here; whenever a unit is killed / a card is purged / a corporation is destroyed / sold: target player draws a card (4 `whenever` rules). Corporations cannot be sold in the current rules, so "sold" never fires; it is wired anyway. |

## Bots and RL

- Bots read the rules as data (step weights, tags, `ai` descriptors): new primitive `stealCorp` has `ai:{w:2.5,harm:1,tags:['corp','control']}`, the new status `corpChoice` has weight 1, the new event `corpDestroyed` has pay-tags like the other corporation events. The Union Worker resource question uses `ai:{kind:'corpYield'}`, an unknown kind that falls back to the bots' generic choice. No per-card tables exist in `ai.js`.
- RL vocabulary: `data/rl-weights.js` has a fixed list of card ids (`RL_WEIGHTS.cards`, 143 cards). `rl.js` maps ids with `net.ix.get(id)||0`, so the 5 new cards map to the shared "unknown card" slot 0 and nothing breaks; the RL bot simply has no learned embedding for them (and changed stats are not re-learned). To get real embeddings the net must be retrained. rl.js, ismcts.js and rl-weights.js were not touched.

## Tests

- `node cardtests/run.cjs`: before 163 cards (159 pass, 2 fail, 2 manual); after 168 cards (165 pass, 2 fail, 1 manual). The 2 failures (Black Squares Matter, Florida Man) are the same pre-existing ones; Union Worker is no longer manual.
- New cases: Prophecy (7), Wall Street Wolf (3), Luigi (4), Paranoia (4), Insurance CEO (5); changed rules: Union Worker (4), Crisis Actor (4), Purity Tester (4), Molotov Cocktail, Semi-Auto Assault Rifle, Rust Belt Worker, Voter ID, Ban Shrooms, Weather, Pump and Dump, Real Fake News, Israel, Moon, Drain the Swamp, Anunnaki. Rulings R3/R4 used Weather as the Manipulate 3 source; they now use Prophecy because Weather also draws.
- Other suites run: `tests/policies.cjs` 28/28, `popbonus.cjs` 12/12, `cleanup-discard.cjs` 28/28, `grifter-notkilled.cjs` 10/10.
- Soak: 150 bot-vs-bot games (50 each at 2, 3, 4 players, mixed difficulty levels) with no page errors and no stalls; the new cards appear in the logs.
- Pixi table (own Vite on port 5194, now stopped): played Insurance CEO, Luigi and Wall Street Wolf, art and +1 Attack from the Capital policy showed; the corporation resource prompt (Union Worker) rendered and worked.
