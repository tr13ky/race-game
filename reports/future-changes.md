# Future changes (parked by Colin)

- **P key: full pass.** Colin's notes asked for P to do a "full pass" (pass for the rest of the phase or turn, instead of toggling auto-pass). Parked on 2026-12-20; P stays a toggle for now.

## Fix later (2026-12-21)
- Page crash: the table page crashes when a card is added while Adderall or 5G Tower is in play (both can move corporations). Possibly the same as the designer's "Insurance CEO crashes the game" report. Not yet reproduced by normal play or explained. Suspects: corporation-move target pre-choice (engine preSteps/chooseD), corporation click targeting (ui hud.js), arrows to corporations (ui table.js drawArrows), engine showTarget's temporary stack entry.
- Red border stays on a card after it is selected for the election "swap a card" policy.
- Adderall's click-to-pick and target-first flow not yet checked on the real table.
