// Inference time per decision in the browser: cf1-shape net vs cf2 net on identical recorded decisions.
//   node rl/bench_cf2.cjs <cf1.json> <cf2.json> [n=600]
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('./node_modules/playwright');
const REPO = path.resolve(__dirname, '..');
(async () => {
  const [a, b, N] = [process.argv[2], process.argv[3], +(process.argv[4] || 600)];
  const br = await chromium.launch({ args: ['--allow-file-access-from-files', '--blink-settings=imagesEnabled=false'] });
  const p = await br.newPage(); p.on('pageerror', e => console.error('pageerror', String(e).slice(0, 200)));
  await p.goto(require('../pagebuild.cjs').pageUrl(REPO), { waitUntil: 'load' });
  const r = await p.evaluate(async ([wa, wb, N]) => {
    const n1 = rlLoad(JSON.parse(wa)), n2 = rlLoad(JSON.parse(wb)), rec = [];
    const orig = rlPick; let boardMs = 0, boardN = 0;
    rlPick = function (pl, type, opts) {
      if (opts.length > 1 && rec.length < N && Math.random() < 0.25) {
        const s = rlState(pl); rec.push({ s, opts: opts.slice(0, 64).map(o => ({ id: o.id, a: o.a.slice() })) });
        const t = performance.now(); for (let i = 0; i < 50; i++) rlBoard(pl); boardMs += performance.now() - t; boardN += 50;
      }
      return orig(pl, type, opts);
    };
    while (rec.length < N) await simGame([0, 1].map(() => rlAgent(n1, 1, false)), 'auto', 12 + Math.floor(Math.random() * 9));
    rlPick = orig;
    const time = net => { let best = 1e9; for (let rep = 0; rep < 8; rep++) { const t = performance.now(); for (const d of rec) { d.s._bn = null; rlLogits(net, d.s, d.opts); } best = Math.min(best, performance.now() - t); } return best / rec.length * 1000; };
    time(n1); time(n2);
    const u1 = time(n1), u2 = time(n2);
    return { decisions: rec.length, options: rec.reduce((x, d) => x + d.opts.length, 0) / rec.length, tokens: rec.reduce((x, d) => x + d.s.board.n, 0) / rec.length,
      cf1_us: u1, cf2_us: u2, ratio: u2 / u1, board_build_us: boardMs / boardN * 1000 };
  }, [fs.readFileSync(a, 'utf8'), fs.readFileSync(b, 'utf8'), N]);
  console.log(JSON.stringify(r));
  await br.close();
})();
