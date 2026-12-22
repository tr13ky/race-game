// Legacy OBAMA (data/rl-weights.js, ID embeddings) must load and give IDENTICAL logits/values before/after the card-feature change.
//   node rl/tests/legacy_logits.cjs --gen <path-to-ORIGINAL-rl.js>   (writes legacy_obama_logits.json using that rl.js)
//   node rl/tests/legacy_logits.cjs                                  (checks the current rl.js against the stored baseline)
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('../node_modules/playwright');
const REPO = path.resolve(__dirname, '..', '..');
const BASE = path.join(__dirname, 'legacy_obama_logits.json');
const gi = process.argv.indexOf('--gen');
const rlPath = gi >= 0 ? path.resolve(process.argv[gi + 1]) : path.join(REPO, 'rl.js');
(async () => {
  const html = require('../../pagebuild.cjs').buildHtml(REPO, { base: true })
    .replace('<script src="rl.js"></script>', '<script src="file:///' + rlPath.replace(/\\/g, '/') + '"></script>');
  const tmp = path.join(require('os').tmpdir(), 'legacy-logits-page.html'); fs.writeFileSync(tmp, html);
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const p = await b.newPage(); p.on('pageerror', e => console.error('pageerror', String(e).slice(0, 200)));
  await p.goto('file:///' + tmp.replace(/\\/g, '/'), { waitUntil: 'load' });
  const out = await p.evaluate(() => {
    let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const net = rlLoad(RL_WEIGHTS), ids = rlCardList(), res = [];
    for (let t = 0; t < 60; t++) {
      const s = Array.from({ length: RL_SD }, () => rnd() < 0.5 ? 0 : rnd() * 2 - 0.5);
      const n = 2 + Math.floor(rnd() * 8), opts = [];
      for (let i = 0; i < n; i++) opts.push({ id: rnd() < 0.15 ? null : ids[Math.floor(rnd() * ids.length)], a: Array.from({ length: 49 }, () => rnd() < 0.6 ? 0 : rnd()) });
      const z = rlLogits(net, s, opts);
      // appended inputs have zero weights in legacy nets: arbitrary values there must not change any logit
      const z2 = rlLogits(net, s, opts.map(o => ({ id: o.id, a: o.a.concat(Array.from({ length: RL_AD - 49 }, (_, k) => k - 1.5)) })));
      if (JSON.stringify(z) !== JSON.stringify(z2)) throw new Error('padded option features changed legacy logits');
      res.push({ s, opts, z, v: rlValue(net, s) });
    }
    return res;
  });
  await b.close();
  if (gi >= 0) { fs.writeFileSync(BASE, JSON.stringify(out)); console.log('baseline written', out.length, 'cases'); return; }
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8')); let md = 0;
  for (let i = 0; i < base.length; i++) {
    md = Math.max(md, Math.abs(base[i].v - out[i].v));
    for (let j = 0; j < base[i].z.length; j++) md = Math.max(md, Math.abs(base[i].z[j] - out[i].z[j]));
    if (JSON.stringify(base[i].s) !== JSON.stringify(out[i].s)) throw new Error('input mismatch');
  }
  console.log('legacy OBAMA max |logit/value diff| vs pre-change baseline over', base.length, 'cases:', md);
  if (md !== 0) { console.error('FAIL: not identical'); process.exit(1); }
  console.log('legacy OBAMA parity OK (bit-identical)');
})();
