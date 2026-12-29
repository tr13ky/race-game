# Daily puzzle

A puzzle is a fixed board. You win THIS turn. What matters is the order and targets of your activations,
when and where you play your Classified cards, and where votes go.

## Where a puzzle starts

The engine's turn (`playRound()` in core.js) is: Upkeep, Lay, Reveal, Activate, Phase end, Election, Clean up, Buy.
A puzzle starts at the **Activate** step: the cards are already laid and revealed.

`position.js` calls the real `playRound()` on an empty game. Upkeep then has nothing to draw and no board triggers.
The first `step('lay')` call writes the whole position into the game and returns "nothing to lay", so Reveal
finds no face-down cards. The next thing that happens is the real Activate step.

"When played" and "when this enters a District" triggers of pre-placed cards do **not** run again. They are already
resolved: the popularity, votes, attack and Entrenched counters they produced are written in the position.
(`bake.cjs` gets these numbers by laying the cards through the real engine when a puzzle is made.)

A turn wins only at its Election (or at once, from a card that gains VP). The rival plays nothing, never responds,
and votes with its own picked-up votes for itself. Votes you pick up are placed by you.

A Classified card can only be played when the game offers a response (`G.resp`): right after you use an ability,
and before that ability takes effect. The same goes for using it as an answer to a Phase End ability.

## Use in the browser

Load after the game scripts (core.js, engine.js, data/*.js):

    import '../tools/puzzle/position.js'          // sets globalThis.RacePuzzle
    import data from './puzzles.json'
    RacePuzzle.load(data.puzzles[n], { onEnd: ({ won }) => ... })   // starts the turn; do not call newGame yourself
    RacePuzzle.unload()                            // when leaving, or before loading a normal game

- `onEnd({won:true})` is called when you win. `onEnd({won:false})` is called where Clean up would start: the turn is
  over without a win. The board stays as it was after the Election.
- There is no Lay step, Buy step or policy draw. Show none of them.
- To retry, call `load` again with the same puzzle.

## File format (`ui/src/puzzles.json`)

    { "version": 1, "puzzles": [ {
        "id": "...", "title": "...", "goal": "...", "hint": "...", "difficulty": 1..3,
        "requires": ["shopBuy", "handPlay"],        // optional: there is no win without this kind of choice
        "position": {
          "phase": "Activate",                      // the only value accepted
          "rules": 2,                               // 1 = the old rules (local election 2 votes, overthrow with 2 more
                                                    // Districts); no tag in a player's puzzle means 1
          "round": 5, "president": 0, "vpTarget": 10,
          "seed": 1,                                // optional; puzzles must not depend on it
          "players": [ {                            // 0 = you, 1 = rival
             "vp": 0, "pop": 0, "money": 0,
             "net": 0, "popStart": 0,               // popularity change this turn (bonuses, some cards)
             "upHit": false, "downHit": false, "hit10": false,
             "hand": [card], "deck": [card], "discard": [card], "purged": [card], "classified": [card]
          }, {...} ],                                // deck is listed top card first
          "districts": [ { "policy": 0, "corps": [ownerIndex], "cards": [card] }, x3 ],   // Capital, Heartland, Coast
          "shop": ["card-id"],                       // face up
          "shopDeck": ["card-id"]                    // optional, next card first; unseen
        },
        "solution": ["action label", ...]            // one winning line, as readable steps
    } ] }

`card` is an engine card id (`"blonde"`), or an object `{ "id": "hawk", "owner": 1, "votes": 1, ... }` for a board card
that belongs to the rival or carries counters (votes, atkMod, entX, campVotes, ...). `owner` defaults to 0.

## Tools

- `solver.cjs` - exhaustive search using the real engine. Search not finished = puzzle rejected.
- `bake.cjs` - turns "what was laid" into a position. `puzzles-src.cjs` - the puzzles as written.
- `generate.cjs` - bakes, checks and writes puzzles.json.
- `verify.cjs` - re-checks every puzzle. Exit code 1 on any failure.
- `reviewed.json` - printed text of each used card, as read against its rule. A changed text fails verification.

- `puzzles-next.json` - the next full set (the live entries plus more), ordered so neighbouring days differ. Built by
  `build-next.cjs` from `found.jsonl` and `next-meta.cjs`. `hunt.cjs` finds new boards from `themes*.cjs`.
- `cancel.cjs` - confirms Cancel on an Activate only goes back, so the solver can leave it out. "None" on a target is searched.
- `verify.cjs [file.json]` prints a hash of the engine and card data files. If a hash changes, verify again.
- Before adding a card to a puzzle, read its text against its rule and add it to `reviewed.json`.

Checks: (a) the solution wins on 5 seeds; (b) nothing unseen is used and the rival has no choices; (c) some other order
of the same actions is legal and loses; (d) at least 3 needed actions, some first actions lose, activating left to right
loses; (e) cards are in the current pool and reviewed; plus `requires`, and the order of unseen shop cards is irrelevant.

The solver does not branch on where the rival's held votes go; the checks replay each solution against every placement.
Order and removal checks compare moves without their District, votes or attack, which change with the order of play.

    node generate.cjs [ids]
    node verify.cjs [file.json] [ids]
