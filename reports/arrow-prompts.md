# Arrow-related prompts in RACE (catalogue, 2026-12-20)

Nothing was deleted or changed. This is a list of everything in the game that draws an arrow, shows an arrow symbol, or is the prompt that goes with an arrow.

**Two tables exist.** The old table is the page built by `index.html` (DOM). The new table is the PixiJS one in `ui/` (the one you play). The new table loads the old game code and replaces only `render()`. So:
- The game rules, prompts, pop-up windows (`#modal`), the target banner (`#tbanner`) and the card viewer are the old code and still show on the new table, restyled dark.
- Anything the old `render()` drew itself (board DOM, `drawArrows`, popularity bar text, speech bubbles, the Menu) is gone on the new table. The new table draws its own version in `ui/src/hud.js`, `table.js`, `card.js`.

"Where" below says OLD, NEW or BOTH (which table shows it). Line numbers are approximate (other people are editing); function names are exact.

There are 16 entries: 1-10 are interactive prompts / controls, 11-16 are decorative or display-only. There are **no arrow-key (Up/Down/Left/Right) prompts anywhere**; the only keyboard cycling uses Tab / Shift+Tab / Enter (entry 6).

---

## A. Interactive prompts and controls

### 1. Red targeting arrow (source card to your mouse)
- **Where:** OLD (works). NEW: the code still runs but in practice you will not see it (see note).
- **When:** while you must choose a target for a card ability that has a source card, e.g. ICE "Move target unit", Plane 2-4 "Kill a unit you control", Voter Fraud / DD "remove 1 vote from target card", Private Island Manager "silence target card", Viking "+1 Attack on target". Any step of type target / move / kill / purge / vote / +1 Attack that asks you to click something and is run by a card (not by a policy).
- **What you see:** a thick red curved line with an arrowhead, starting at the middle of the card whose ability is resolving and ending at the mouse pointer. It follows the mouse. Disappears when you pick or cancel. No text on it.
- **What it does:** purely visual. It shows which card is asking. Right-click cancels (if cancel is allowed).
- **Caused by:** `chooseCard`, `chooseDistrict`, `pickPrompt` set `G.target.src` from `window.CURSRC` (the card that is running a step, set in `runPrims`). Examples above.
- **Code:** `index.html` `drawTgtArrow` (~833), called from `renderBanner` (~1402) and the mousemove handler right after it; SVG `#tgtarrow` with marker `ah2`; CSS `#tgtarrow` (~305); right-click cancel in the `contextmenu` handler under it; clear in `pickTarget` (~845).
- **Note (new table):** the arrow finds its start by `document.querySelector('[data-uid=...]')`. On the new table in-play cards are Pixi objects without that DOM attribute, only the hidden hand/Classified DOM has it, so the path is empty for cards in play. The new table instead puts the source card in a small fanned "stack" at the right edge (`table.js` `render`, the `stk` block) and outlines it orange. Not tested in a browser.
- **Possible replacement:** keep the stack-fan + keyword banner, or draw the line in Pixi.

### 2. Short keyword banner that goes with the arrow
- **Where:** BOTH (DOM element `#tbanner`, shown over the new table at top 150px).
- **When:** same moments as entry 1, when the step is run by a card.
- **What you see:** a small bar with one bold word, e.g. **Kill**, **Vote**, **+1 Attack**, **Move**, **Silence**, **Purge**, **Target**, and on the right a button **Cancel** (or the "None" label when the choice is optional). New table also draws a **Skip** button next to the phase button (`hud.js` `drawPhase`) when the pick can be cancelled.
- **What it does:** tells you what the click will do; the button cancels or skips the choice.
- **Caused by:** word comes from `kwOf` (engine.js ~477): moveZone to discard on a unit = Kill, modify votes = Vote, modify atk n=1 = "+1 Attack", etc.
- **Code:** `index.html` `renderBanner` (compact branch, `t.kw&&t.src!=null`); `engine.js` `kwOf`, `pickT` (passes `bare:true, src, kw`); `ui/src/hud.js` Skip button at end of the phase-button function.

### 3. Long banner prompt (no arrow is drawn)
- **Where:** BOTH.
- **When:** a choice with no source card, or one that is not card-sourced: the +1 Attack you place when you Activate a corporation in an Attack district ("ugly prompt" in your screenshot), "Kill:" from the Tools menu, "commit Classified X to which district?" when you reveal a Classified card (old table, online and pass-the-device seats only: the new table plays a Classified card by clicking a highlighted District, no prompt), choose a District for a card, choose a player, choose a corporation, etc.
- **What you see (exact):** `🎯 <title>` then in grey: `Click a highlighted card or pile (Discard, Purged, Classified, Deck).` (or `Click a highlighted District.` / `Click a highlighted player.` / `Click a highlighted corporation.`) then `Tab cycles, Enter picks`. Buttons: **List** (old menu) and **Cancel** (or the none label). Example titles: `You: place +1 Attack (1 corporation in Heartland) on one of your units in play.`; `You: commit Classified <card> to which district?`; `Kill: choose a unit in play to put in its owner's discard pile.`; for a remote player: `🎯 <title> Waiting for the player to choose…`.
- **What it does:** you click a glowing card/district/player/pile, or press Tab / Enter, or cancel. There is no arrow because there is no `src`.
- **Caused by:** `placeAtk` (corporation yield "atk", `sellYield`), `playClassified`, `kill`, `chooseDistrict`/`choosePlayer` without a running card. The vote equivalent (`placeVotes` with `cur`) and the popularity bonuses use the cursor icon instead (entry 7).
- **Code:** `index.html` `renderBanner` (non-bare branch), `placeAtk` (~718), `playClassified` (~1223), `kill`, `chooseCard` (~887), `chooseDistrict` (~880). The "List" button calls `tgtList`.
- **Possible replacement:** for +1 Attack use the same on-cursor icon as votes (entry 7).

### 4. Policy-bar prompt: hint + Skip / Yes / No
- **Where:** OLD shows it on the policy box of the District. **NEW: not drawn** (see bug note below).
- **When:** a policy's own effect needs an answer, e.g. Capital "Start of Election: each player may swap 1 of their cards here for the top card of their deck" (Yes / Skip), "Control: Purge a card you control from play or discard" (Skip), Fascist "Cards here have Activate: Purge a card you control here".
- **What you see:** on the policy box: a short hint (`Click a card to Purge`, `Click a highlighted card`, or the question e.g. `Swap 1 of your cards here for the top card of your deck?`) and buttons **Yes** (key Y) and **Skip** (key N / Esc) or just **Skip**.
- **What it does:** answers the policy question. Keys Y / N / Esc also answer (old keyboard handler, which also runs on the new table).
- **Caused by:** `polYesno` (engine.js ~604), `pickT` with `pol`, `runAbility` for policy sources.
- **Code:** `index.html` `polPromptHTML` (~636), drawn in `renderBoard`; engine `polYesno`; keys in the `keydown` handler (~2015, `kind==='yesno'`).
- **Bug note:** on the new table `renderBanner` hides the banner for policy prompts (bare, no src) and the Pixi HUD has no Yes/No buttons, so the question is invisible. See the code map (Capital freeze).

### 5. "Click <District> to enact this policy" banner
- **Where:** BOTH (it is the `#tbanner` DOM).
- **When:** after you win the presidency or a local election and draw a new policy.
- **What you see:** `Click <District name> to enact this policy` (or `Choose a District for this policy`), then the new policy box (which contains the arrow in entry 12), and **Discard it**. Key 1-3 picks a district, next number discards. On a District with a policy, hovering shows `Enact here: replaces this policy`.
- **What it does:** enact in a District, or discard.
- **Code:** `index.html` `offerPolicy` (~1099), `pickPrompt` (districts branch sets `polPick`), `renderBanner` polPick branch, `policyHTML`; CSS `.district.pk .polbox.pkbox:hover::after`.

### 6. Tab / Shift+Tab / Enter target cycling (keyboard "arrow" replacement)
- **Where:** OLD. On NEW the keys are swallowed but do nothing (they look for DOM `.tgt` elements that the new table does not render).
- **When:** whenever a target banner (entries 2, 3) is open.
- **What you see:** the words `Tab cycles, Enter picks` in the banner and the help window row `Tab / Shift+Tab: While picking a target: move through the valid targets...`; a focus ring (`.kf`) on the marked target.
- **What it does:** Tab/Shift+Tab move through glowing targets in screen order, Enter picks the marked one. No Up/Down/Left/Right keys exist.
- **Code:** `index.html` `tgtEls`, `tgtKey`, `tgtEnter` (~2010) and the `keydown` handler; `openHelp` (~1967).

### 7. Vote / Attack icon stuck to the mouse cursor
- **Where:** BOTH (DOM `img.popcursor`, `#popbonus` tag).
- **When:** you get a popularity bonus (net +3 this turn: place 1 vote on any card; net -3: place +1 Attack on any unit) and when a policy gives you a vote (`placeVotes` with `cur`).
- **What you see:** a small vote or Attack icon follows the cursor, a `+1` tag appears over your popularity bar, and the thin banner shows **Vote** / **+1 Attack**. Text in the log: `Net popularity +3 this turn: ... gains +1 vote, placed on ...`.
- **What it does:** click a card to place it. Not an arrow, listed because it is the style you want for +1 Attack in entry 3.
- **Code:** `index.html` `popBonus` (~776), `popBonusToast` (~767), `popCurMove`, `placeVotes` (~710).
- **Note:** both bonuses allow choosing opponents' cards; see code map.

### 8. Card editor: step Up / Down buttons
- **Where:** OLD only (editor is hidden on the new table).
- **When:** in the Card editor, every step row of a card's ability.
- **What you see:** two small buttons `↑` (title "Move up") and `↓` (title "Move down") next to a delete button.
- **What it does:** moves the step up/down in the ability. `edMove`.
- **Code:** `engine.js` `stepEditor` (~1125).

### 9. Card editor: ability-row Up / Down buttons
- **Where:** OLD only.
- **When:** in the Card editor, the header row of each ability (Activate, Phase End, ...).
- **What you see:** `↑` `↓` buttons (no tooltip) and Delete.
- **What it does:** reorders abilities. `edMove`.
- **Code:** `engine.js` `edAbilities` (~1164).

### 10. "Menu ▾" button
- **Where:** OLD only. The new table has Shop / Log / New game buttons instead.
- **When:** top bar during a game.
- **What you see:** button `Menu ▾`; opens a list: Back to main menu, Concede…, Card editor (only if cards are "All"), Rules, Settings, Shortcuts (?).
- **Code:** `index.html` `renderTop` (~1437), `toggleMenu`, `menuGo`.

---

## B. Decorative / display-only arrows

### 11. Arrows from a resolving ability to its targets
- **Where:** OLD only. The new table's `render()` never calls `drawArrows`.
- **When:** while an Activate / Phase End ability is waiting for Classified responses ("stack"), and for a moment when a card picks a target.
- **What you see:** red curved arrows from the ability's card to each target (cards, piles, or a player portrait).
- **What it does:** visual only; shows who will be hit before opponents respond.
- **Caused by:** any activate/phaseEnd ability with targets (ICE, Plane, Voter Fraud...), via `G.stack` entries `{src, tg}` filled in `runAbility` and `showTarget`.
- **Code:** `index.html` `drawArrows` (~1768), SVG `#arrows` (CSS ~295, marker `ah`); `engine.js` `runAbility` (~615), `showTarget` (~594).
- **New table substitute:** the stack fan (source card, orange outline) and pink outline on targeted cards: `table.js` `render` stack block and `cardSpec` (`res`, `rt`), `card.js` `update`.

### 12. "corporation icon → yield" chip on every policy
- **Where:** BOTH.
- **When:** always, on each District's policy box.
- **What you see:** `[corp icon] → [resource icon]` (e.g. corp → $2, corp → 1 popularity, `—` if none). Hover: `Corporation Activate here: gain this` (new: `Corporation Activate here: gain N <res>`).
- **What it does:** tells what a corporation in that District gives when Activated.
- **Code:** OLD `index.html` `policyHTML` (~641, literal `→`); NEW `ui/src/hud.js` lane strip code (`'\u2192'` text next to the corp icon).

### 13. Popularity bar preview label "→ N"
- **Where:** OLD only. NEW draws the ghost marker and glow but no text arrow.
- **When:** during the Lay phase, while you hover or drag a hand card.
- **What you see:** next to the popularity bar a label like `→ 3`, a shaded ghost bar and highlighted Atk/Vote thresholds. Hover text: `Preview: +2 popularity would put you at 3`.
- **What it does:** shows where your popularity will be after the face-down cards plus this card reveal. Never changes game state.
- **Code:** OLD `index.html` `popPv` (~1459), `popBar` (~1473, literal `\u2192`), `popPvRefresh`; NEW `ui/src/table.js` `updatePreview` + `hud.js` `setPreview`, `tickPreview`, `popBar`.

### 14. Speech-bubble tail (small triangle)
- **Where:** OLD only (`placeBubbles` is not called by the new `render()`).
- **When:** a bot "says" something.
- **What you see:** the little triangle pointing from the bubble to the avatar (CSS border trick, no glyph).
- **Code:** CSS `.avbubble::after` (~37), `placeBubbles`, `sayLine`.

### 15. Popularity-bar threshold pointer
- **Where:** OLD only (new bar draws round markers).
- **When:** always on the popularity bar.
- **What you see:** tiny triangle under the "Atk" / "Vote" tags pointing at the threshold.
- **Code:** CSS `.pbar .th::after` (~180).

### 16. Other glyphs checked, not arrows (for completeness)
`★` President, `✓` claimed bonus / used corporation, `⏳` Entrench counter (old), `·` separators, `…` waiting, `—` empty. The new table's `Swap` label on Classified slots, gold/teal drop highlights and the toast texts ("The policy there blocks playing another card.", "You can Classify only one card per turn. Drop on a Classified card to swap.") contain no arrows.
