# RACE table (Pixi frontend)

Run: `cd C:\Users\colin\race-game\ui; npm run dev` then open http://127.0.0.1:5173/ . Build: `npm run build` (output in `dist/`).

Architecture
1. The game rules/engine/AI are NOT copied. The shared game code lives in the repo root: `core.js` (rules flow, prompts, bot glue) plus the scripts in `../core-manifest.json` (served under `/legacy/` and copied into `dist/legacy` on build). The markup and CSS the table still uses are `src/legacy-markup.html` and `src/legacy.css`, bundled by `main.js`. The bots/test harnesses build their page with `../pagebuild.cjs` from the same files.
2. `src/main.js` injects the legacy markup into a hidden `#legacy-root` (so every `getElementById` works), loads `core.js` and the game scripts as classic scripts, then `bridge.js`.
3. `src/bridge.js` (classic script, shares the game's global scope) replaces the global `render()` so the engine's render calls go to Pixi, and exposes `window.RACE` (G, newGame, laySelect, layTo, quickAct, pickTarget, ...).
4. `cards/`, `icons/`, `audio/` are served from the repo root at the site root, so legacy relative paths (`cards/x.webp`) work unchanged. No `<base>` tag is needed.
5. `src/table.js` lays out the table and diffs card views by uid (`src/card.js`: one reusable `CardView` per card, eased movement, hover lift); `src/hud.js` draws lanes, strips, portraits, piles and the phase button, rebuilt only when its signature changes; `src/bg.js` draws the warm 2.5D tabletop.
6. Still legacy DOM (dark-styled overlays): choice prompts (`#modal`), the targeting banner (`#tbanner`), card inspect menu, the vote panel, the shop drawer and the game log drawer. The vote panel still uses the legacy inputs; the Pixi "Commit votes" button calls `commitVotes()`.
7. Changing the original game (rules, cards, AI) needs no change here; reload the page.
