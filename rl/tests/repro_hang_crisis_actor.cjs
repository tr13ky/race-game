#!/usr/bin/env node
/* Freeze #1: Crisis Actor copy recursion (activate-copy chain that never ends). Hung job from the synergy run:
   P = lame-stream-media + to-the-moon (opponent got a cost-matched pair that includes crisis-actor + fox). Other jobs: node ... alcohol crisis-actor 0.
   Usage: node rl/tests/repro_hang_crisis_actor.cjs [X Y k]   (env FIX=1 applies a depth cap to show the freeze disappears) */
const [X = 'lame-stream-media', Y = 'to-the-moon', k = '0'] = process.argv.slice(2);
require('./repro_hang_lib.cjs')({ r: 1, X, Y, k: +k }).then(c => process.exit(c));
