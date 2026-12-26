# RACE

A browser prototype of **RACE**, a 2-4 player political-satire deck-building card game of area control.

Play it at the GitHub Pages address for this repository (Settings → Pages).

## Ways to play
- **Against AI:** pick AI seats (Easy, Medium, Hard, or Hard (Overthrow)) on the setup screen.
- **Pass and play:** several human seats on one screen.
- **Online with friends:** one player presses **Host online game** and shares the 4-letter code. Friends open the same page, press **Join online game** and type the code. The host sets a seat to **Online friend** for each friend and presses **Start game**. The host's browser runs the game, so keep that tab open.

Online play connects browsers directly (WebRTC via the free PeerJS server). Add `?net=local` to the URL to test online play with two tabs of one browser.

## Files
- `core.js`: the game (turn flow, rules, prompts)
- `ui/` (the `ui` branch, checked out inside this folder): the table you see; built into `play/`, the live site
- `index.html`: redirects to `play/`
- `tools/check.cjs`: tests (see `CLAUDE.md`)
- `engine.js`: card ability engine and card editor
- `ai.js`: AI players and self-play training lab
- `net.js`: online play
- `data/policies.js`: the 28 policies as rule data (text, colour, corporation yield, abilities in the same format as cards; edit them in the rules editor under Policies)
- `data/`: card rules, keywords (named macros of primitives + old action-name aliases), conditions (expressions for amounts and conditions + the old condition / count / amount names as aliases), card text, trained AI data
- `cards/`, `icons/`: art
