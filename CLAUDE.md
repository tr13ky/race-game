# RACE
Browser card game (2-4 seats, bots, online, Presidents campaign, daily and player-made puzzles): political-satire deck-building and area control.
Plain classic scripts hold the rules; a PixiJS front end draws them. `play/` is the built live site.

## Two branches, one nested in the other
- `main` (this folder): rules, cards, bots, tests, tools, `play/`.
- `ui` (its own branch): PixiJS front end. Checked out at `ui/` inside main (gitignored): `git worktree add ui ui` or `git clone -b ui <url> ui`, then `npm ci` in `ui/`.
- Tests and the build need both. The ui reads main's files from `..`.

## Where things are
Very big, with very long lines: search (`grep -n "function name" file | cut -c1-200`), never read whole.
| file | size | holds |
|---|---|---|
| `engine.js` | 1.6k lines, 220 kB | card ability engine (PRIM steps, triggers, expressions), card editor |
| `core.js` | 1.8k lines, 165 kB | turn flow, prompts, shop, election, legacy panels, card table (CARDS) |
| `rl.js` | 2.2k lines, 160 kB | neural bots (OBAMA, ABE LINCOLN) |
| `ismcts.js` | 1.5k lines, 58 kB | tree search used by the bots |
| `ai.js` | 800 lines, 70 kB | heuristic bots (Easy to Hard) |
| `net.js` | 600 lines, 46 kB | online play, host runs the game (PeerJS) |

- `data/rules.js` card rules, `data/policies.js` policies, `data/keywords.js`, `data/conditions.js`, `data/card-text.js` printed text. `avatars.js` portraits.
- `core-manifest.json`: script load order. `pagebuild.cjs`: test page. `index.html` only redirects to `play/`.
- `data/ai-trained.js`, `data/rl-weights.js`, `ui/bot/rl-weights.js`: generated, huge single lines, never open.
- `ui/src/`: `main.js` startup, `bridge.js` engine hook, `table.js` layout and input, `card.js` card views, `hud.js` lanes/strips/buttons (500 lines),
  `aim*.js` targeting arrows, `votepanel.js`, `manip.js`, `zoneplay.js`, `boardpick.js` prompts, `setup.js` start menu, `settings.js`, `online.js`,
  `puzzle*.js` puzzles, `legacy.css` + `style.css` styles, `legacy-markup.html`, `botworker*.js`.
- Campaign: `campaign.js` rules (main), `ui/src/campaign/` screens, captions and data, `tools/campaign-sim.cjs`, `tools/campaign-voice.py`.
- `ui/database/` Firestore rules, `ui/tools/puzzle/` puzzle solver. `rl/` training. `cardtests/`, `tests/`, `ui/tests/`.

## Which check to run
| change | run |
|---|---|
| small visual or menu change | `node tools/check.cjs --ui` once, then look at the screenshot it prints |
| card, rule, policy, engine or bot | `node tools/check.cjs` (~30 s), plus related browser tests with `--only` |
| online play | `node tools/check.cjs --only online` |
| campaign | `--only campaign,campaign-data,campaign-story,campaign-ui,campaign-branch,campaign-editor` |
| puzzles | `--only puzzle,puzzle-real,puzzle-guard` |
| large or risky change | `node tools/check.cjs --full` (about 30 min on 4 cores; run in the background) |

- After a failure, rerun only what failed (`--only a,b`; the script prints the line). `--list` shows names. `--only` runs browser tests one at a time; a timeout seen only in `--full` is load.
- The puzzle tests need installed Google Chrome. `online` uses PeerJS: it fails where unpkg.com or peerjs.com are blocked.
- A new puzzle set or a change to engine/card data: `puzzle-verify`.

## Release
- After a change, update only the owner's PC folder. Push GitHub, live site and prototype only when Colin says "ship".
- Never `reset` or `checkout` in the PC folder (it holds uncommitted work).
- Build `play/`: `node tools/release-prep.cjs` (local only; `--out <dir>` to preview). Then check, commit `ui` and `main`.
- Never replace `play/legacy/data/rl-weights.js` with the older local `data/rl-weights.js`. The shipped bot is `ui/bot/rl-weights.js`;
  release-prep refuses a change to it unless `--allow-weights`.

## Searching
Leave out `.venv-rl`, `node_modules`, `reports`, `rl/runs*`, `_backup-*`, `_xfer`, and usually `play` (a copy of the sources):
`git grep -n PATTERN -- . ':!play' ':!reports' ':!data/*weights*' ':!data/ai-trained.js'` (in `ui/`: `git -C ui grep`).
