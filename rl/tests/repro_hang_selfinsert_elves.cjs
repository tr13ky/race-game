#!/usr/bin/env node
/* Freeze #2: Self Insert + Clockwork Elves loop. Hung job: P = hollow-earth + redact, opponent pair = self-insert + proletariat
   (the opponent also buys Clockwork Elves in normal shop play; the freeze is Elves "play any number of cards from hand" + Self Insert
   "return all other cards to hands" + activate-on-play). Usage: node rl/tests/repro_hang_selfinsert_elves.cjs  (FIX=1 = depth cap) */
require('./repro_hang_lib.cjs')({ r: 1, X: 'hollow-earth', Y: 'redact', k: 1 }).then(c => process.exit(c));
