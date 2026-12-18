#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const url = require('url');

function loadPlaywright() {
  const tries = [path.join(__dirname, '..', 'node_modules', 'playwright'), 'playwright'];
  for (const t of tries) { try { return require(t); } catch (e) {} }
  throw new Error('playwright not found');
}
const { chromium } = loadPlaywright();

function resolveChrome() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find(p => fs.existsSync(p)) || undefined;
}

const TARGET = { lay: 150, buy: 60, vote: 60 };

(async () => {
  const repo = path.resolve(__dirname, '..', '..');
  const seeds = JSON.parse(fs.readFileSync(path.join(repo, 'rl', 'eval', 'seeds', 'eval-A.json'), 'utf8')).slice(10000, 10200);
  const b0Json = fs.readFileSync(path.join(repo, 'rl', 'eval', 'panel_weights', 'B0-champ-02454.json'), 'utf8');
  const w1029Json = fs.readFileSync(path.join(repo, 'rl', 'eval', 'panel_weights', 'iter-01029.json'), 'utf8');

  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveChrome(),
    args: ['--allow-file-access-from-files', '--blink-settings=imagesEnabled=false'],
  });
  try {
    const page = await browser.newPage();
    await page.goto(url.pathToFileURL(path.join(repo, 'index.html')).href, { waitUntil: 'load' });
    await page.evaluate(({ b0, w1029 }) => {
      RL.train = rlLoad(JSON.parse(b0));
      RL.snap = rlLoad(JSON.parse(w1029));
    }, { b0: b0Json, w1029: w1029Json });

    const rows = await page.evaluate(async ({ seeds, target }) => {
      const counts = { lay: 0, buy: 0, vote: 0 };
      const doneAll = () => counts.lay >= target.lay && counts.buy >= target.buy && counts.vote >= target.vote;
      const out = [];
      const _origPick = rlPick;

      const norm = arr => {
        let s = 0; for (const x of arr) s += Math.max(0, x);
        if (s <= 0) return arr.map(() => 1 / arr.length);
        return arr.map(x => Math.max(0, x) / s);
      };
      const argmax = arr => {
        let bi = 0; for (let i = 1; i < arr.length; i++) if (arr[i] > arr[bi]) bi = i;
        return bi;
      };
      const ce = (pRef, pCand) => {
        let s = 0;
        for (let i = 0; i < pRef.length; i++) {
          if (pRef[i] > 0) s -= pRef[i] * Math.log(Math.max(1e-6, pCand[i]));
        }
        return s;
      };

      const runMode = (algo, sims, seed, type, p, opts, net, gene) => {
        const saved = _rlRng;
        _rlRng = _rlMakeRngState(seed);
        RL_SEARCH.algo = algo;
        RL_SEARCH.simBudget = sims;
        RL_SEARCH.phaseSimBudgets = null;
        RL_SEARCH.numDeterminizations = 8;
        RL_SEARCH.maxRolloutDepth = 2;
        RL_SEARCH.sampleTemp = 0;
        RL_SEARCH.useGumbelNoise = false;
        RL_SEARCH.searchDepth = 1;
        const idx = _rlWithStream(_rlRng.agent[p.idx], () => {
          const pr = _computePriors(type, p, opts, net, gene);
          return _runISMCTS(type, p, opts, pr, net);
        });
        const dist = norm(RL_SEARCH.lastPi || RL_SEARCH.lastVisits || opts.map((_, i) => (i === idx ? 1 : 0)));
        _rlRng = saved;
        return { idx, dist };
      };

      let stepN = 0;
      rlPick = function(p, type, opts) {
        if (!doneAll() && opts && opts.length >= 2 && counts[type] != null && counts[type] < target[type] && !(typeof _ismInSearch !== 'undefined' && _ismInSearch)) {
          counts[type]++;
          stepN++;
          const net = (p.ai && p.ai.net) || RL.train;
          const gene = p.ai && p.ai.gene;
          const probeSeed = 770000 + stepN;
          const r1024 = runMode('puct', 1024, probeSeed, type, p, opts, net, gene);
          const p256 = runMode('puct', 256, probeSeed, type, p, opts, net, gene);
          const g64 = runMode('gumbel', 64, probeSeed, type, p, opts, net, gene);
          const refTop = argmax(r1024.dist);
          out.push({
            type,
            nOpts: opts.length,
            puct256_top1: p256.idx === refTop ? 1 : 0,
            gumbel64_top1: g64.idx === refTop ? 1 : 0,
            puct256_ce: ce(r1024.dist, p256.dist),
            gumbel64_ce: ce(r1024.dist, g64.dist),
          });
        }
        return _origPick(p, type, opts);
      };

      try {
        for (let i = 0; i < seeds.length && !doneAll(); i++) {
          const s0 = _rlMakeSeat({ kind: 'net', net: RL.train, temp: 0.3, useBestGene: true, search: false });
          const s1 = (i % 3 === 0)
            ? _rlMakeSeat({ kind: 'net', net: RL.snap, temp: 0.3, useBestGene: true, search: false })
            : _rlMakeSeat({ kind: 'scripted', level: 'hard' });
          await rlPlaySeeded([s0, s1], seeds[i], { pool: 'auto', searchCfg: { enabled: false } });
        }
      } finally {
        rlPick = _origPick;
      }
      return out;
    }, { seeds, target: TARGET });

    const summarize = (sub, label) => {
      const n = sub.length;
      if (!n) return;
      const pTop = sub.reduce((s, r) => s + r.puct256_top1, 0) / n;
      const gTop = sub.reduce((s, r) => s + r.gumbel64_top1, 0) / n;
      const pCe = sub.reduce((s, r) => s + r.puct256_ce, 0) / n;
      const gCe = sub.reduce((s, r) => s + r.gumbel64_ce, 0) / n;
      console.log(`${label.padEnd(7)} n=${String(n).padStart(3)} | PUCT@256: top1=${(pTop*100).toFixed(1)}% ce=${pCe.toFixed(4)} | Gumbel@64: top1=${(gTop*100).toFixed(1)}% ce=${gCe.toFixed(4)}`);
    };
    summarize(rows, 'ALL');
    for (const ph of ['lay', 'buy', 'vote']) summarize(rows.filter(r => r.type === ph), ph);
  } finally {
    await browser.close();
  }
})();
