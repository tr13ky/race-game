#!/usr/bin/env node
/* Mirrored-seed 1v1 benchmark: Base RL Bot (search OFF) vs ISMCTS Bot (search ON).
   Usage: node rl/bench_search.cjs [--seeds 10] [--budgets 100,250,500] [--dets 12] [--iters 32] [--depth 2] [--workers 6] [--weights path] */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

function loadPlaywright() {
  const tries = [path.join(__dirname, 'node_modules', 'playwright')];
  try { tries.push(path.join(require('child_process').execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), 'playwright')); } catch (e) {}
  tries.push('playwright');
  for (const t of tries) { try { return require(t); } catch (e) {} }
  throw new Error('playwright not found');
}
const { chromium } = loadPlaywright();

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const SEEDS = Math.max(1, +arg('seeds', 10));
const BUDGETS = String(arg('budgets', '100,250,500')).split(',').map(x => Math.max(0, +x));
const DETS = Math.max(1, +arg('dets', 12));
const ITERS = Math.max(1, +arg('iters', 32));
const DEPTH = Math.max(0, +arg('depth', 0));
const PHASES = arg('phases', null) ? String(arg('phases', '')).split(',').filter(Boolean) : null;
const LOG_SEARCH = arg('log-search-data', null);
const OPP_WEIGHTS = arg('opp-weights', null) ? path.resolve(arg('opp-weights', '')) : null;
const WORKERS = Math.max(1, +arg('workers', Math.min(8, Math.max(1, os.cpus().length - 1))));
const REPO = path.resolve(arg('repo', path.join(__dirname, '..')));
const WEIGHTS = path.resolve(arg('weights', path.join(REPO, 'rl', 'runs', 'gpu1', 'weights', 'iter-01029.json')));
const URL = require('url').pathToFileURL(path.join(REPO, 'index.html')).href;

function resolveChrome() {
  if (process.env.RACE_CHROME) return process.env.RACE_CHROME;
  try { const p = chromium.executablePath(); if (p && fs.existsSync(p)) return p; } catch (e) {}
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find(p => fs.existsSync(p)) || null;
}

async function run() {
  const wJson = fs.existsSync(WEIGHTS) ? fs.readFileSync(WEIGHTS, 'utf8') : null;
  const oppJson = OPP_WEIGHTS && fs.existsSync(OPP_WEIGHTS) ? fs.readFileSync(OPP_WEIGHTS, 'utf8') : null;
  const opts = { args: ['--allow-file-access-from-files', '--blink-settings=imagesEnabled=false', '--enable-precise-memory-info'] };
  const exe = resolveChrome();
  if (exe) opts.executablePath = exe;
  const browser = await chromium.launch(opts);

  try {
    const pages = await Promise.all(Array.from({ length: WORKERS }, async () => {
      const page = await browser.newPage();
      page.on('pageerror', e => console.error('[pageerror]', String(e)));
      await page.goto(URL, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof rlRollout === 'function' && typeof ismctsPick === 'function', null, { timeout: 30000 });
      if (wJson) {
        await page.evaluate(([wj, oj]) => { RL.train = rlLoad(JSON.parse(wj)); RL.net = RL.train; RL.snap = oj ? rlLoad(JSON.parse(oj)) : RL.train; }, [wJson, oppJson]);
      } else {
        await page.evaluate(() => { RL.train = RL.net; RL.snap = RL.net; });
      }
      return page;
    }));

    // 1. Verify determinize() unit invariants & measure single-state clone overhead on page 0.
    const unitCheck = await pages[0].evaluate(async () => {
      newGame(['S1', 'S2'], false, { pool: 'auto', sim: true, onOver: () => {} });
      await new Promise(r => setTimeout(r, 0));
      if (G && !G.over) {
        const beforeHand = G.players[1].hand.map(c => c.uid).join(',');
        const beforeShop = G.shop.join(',');
        const d = determinize(G, 0);
        const afterHand = G.players[1].hand.map(c => c.uid).join(',');
        const afterShop = G.shop.join(',');
        const t0 = performance.now();
        for (let i = 0; i < 1000; i++) cloneSearchState(G);
        const clone1kMs = performance.now() - t0;
        const detPreserved = d.players[0].hand.length === G.players[0].hand.length &&
          d.players[1].hand.length === G.players[1].hand.length &&
          d.players[1].deck.length === G.players[1].deck.length &&
          d.shop.join(',') === beforeShop;
        snap = { liveMutated: beforeHand !== afterHand || beforeShop !== afterShop, detPreserved, cloneUsPerCopy: +(clone1kMs).toFixed(2) };
      }
      if (G) G.over = true;
      RL_SEARCH.resetStats();
      return snap;
    });
    console.log('Determinize & clone check:', JSON.stringify(unitCheck));
    if (!unitCheck || unitCheck.liveMutated || !unitCheck.detPreserved) {
      throw new Error('Determinization / immutability check failed: ' + JSON.stringify(unitCheck));
    }

    console.log(`\nMirrored-seed benchmark: ${SEEDS} seed pairs (${SEEDS * 2} games/budget) | weights=${path.basename(WEIGHTS)} | dets=${DETS} iters=${ITERS} depth=${DEPTH}\n`);

    for (const budgetMs of BUDGETS) {
      const jobs = [];
      for (let s = 1; s <= SEEDS; s++) {
        jobs.push({ seed: 1000 + s * 37, searchSeat: 0 });
        jobs.push({ seed: 1000 + s * 37, searchSeat: 1 });
      }
      let next = 0;
      const results = new Array(jobs.length);
      const tStart = Date.now();

      await Promise.all(pages.map(async page => {
        while (true) {
          const j = next++;
          if (j >= jobs.length) return;
          const job = jobs[j];
          results[j] = await page.evaluate(async ({ seed, searchSeat, budgetMs, dets, iters, depth, phases, logSearch }) => {
            // Seeded PRNG for deterministic mirrored initial deals & tiebreakers
            const origRnd = Math.random;
            let s = seed >>> 0;
            Math.random = () => {
              s += 0x6D2B79F5;
              let t = Math.imul(s ^ (s >>> 15), 1 | s);
              t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
              return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
            RL_SEARCH.enabled = budgetMs > 0;
            if (phases && phases.length) RL_SEARCH.phases = phases;
            RL_SEARCH.numDeterminizations = dets;
            RL_SEARCH.itersPerDet = iters;
            RL_SEARCH.timeBudgetMs = budgetMs;
            RL_SEARCH.maxRolloutDepth = depth;
            RL_SEARCH.resetStats();

            const mem0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
            try {
              const gBest = (RL.train && RL.train.meta && RL.train.meta.bestGene && RL.train.meta.bestGene.apply) ? RL.train.meta.bestGene : null;
              const oNet = RL.snap || RL.train;
              const oBest = (oNet && oNet.meta && oNet.meta.bestGene && oNet.meta.bestGene.apply) ? oNet.meta.bestGene : gBest;
              const a0 = rlAgent(searchSeat === 0 ? RL.train : oNet, 0.2, false, searchSeat === 0 ? gBest : oBest); a0.search = (budgetMs > 0 && searchSeat === 0); if (logSearch && a0.search) a0.logSearch = true;
              const a1 = rlAgent(searchSeat === 1 ? RL.train : oNet, 0.2, false, searchSeat === 1 ? gBest : oBest); a1.search = (budgetMs > 0 && searchSeat === 1); if (logSearch && a1.search) a1.logSearch = true;
              const out = await simGame([a0, a1], 'auto');
              const sLog = [];
              [a0, a1].forEach((a, idx) => {
                if (a.sLog && a.sLog.length) {
                  const z = out.winner == null ? 0 : (out.winner === idx ? 1 : -1);
                  for (const sl of a.sLog) { sl.z = z; sLog.push(sl); }
                  a.sLog = [];
                }
              });
              const mem1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
              return {
                winner: out.winner,
                searchSeat,
                hung: !!out.hung,
                rounds: G ? G.round : 0,
                stats: RL_SEARCH.stats,
                sLog: logSearch ? sLog : null,
                heapMB: mem1 ? +((mem1) / (1024 * 1024)).toFixed(2) : null,
                heapDeltaMB: (mem0 && mem1) ? +((mem1 - mem0) / (1024 * 1024)).toFixed(2) : null,
              };
            } finally {
              RL_SEARCH.enabled = false;
              Math.random = origRnd;
            }
          }, { seed: job.seed, searchSeat: job.searchSeat, budgetMs, dets: DETS, iters: ITERS, depth: DEPTH, phases: PHASES, logSearch: !!LOG_SEARCH });
        }
      }));

      let w = 0, l = 0, t = 0, hung = 0;
      let calls = 0, sims = 0, totalMs = 0, cloneMs = 0, clones = 0, maxHeapMB = 0;
      const byPhase = {};
      for (const r of results) {
        if (r.hung) hung++;
        if (r.winner == null) t++;
        else if (r.winner === r.searchSeat) w++;
        else l++;
        calls += r.stats.calls || 0;
        sims += r.stats.sims || 0;
        totalMs += r.stats.totalMs || 0;
        cloneMs += r.stats.cloneMs || 0;
        clones += r.stats.clones || 0;
        if (r.heapMB && r.heapMB > maxHeapMB) maxHeapMB = r.heapMB;
        for (const [ph, v] of Object.entries(r.stats.byPhase || {})) {
          const acc = byPhase[ph] || (byPhase[ph] = { calls: 0, sims: 0, ms: 0 });
          acc.calls += v.calls; acc.sims += v.sims; acc.ms += v.ms;
        }
      }
      const wr = (w + 0.5 * t) / Math.max(1, w + l + t);
      const avgLat = calls ? totalMs / calls : 0;
      const simsPerSec = totalMs > 0 ? (sims / (totalMs / 1000)) : 0;
      const clonePct = totalMs > 0 ? (cloneMs / totalMs) * 100 : 0;
      const cloneUs = clones ? (cloneMs * 1000) / clones : 0;
      const phStr = Object.entries(byPhase).map(([ph, v]) => `${ph}:${v.calls}c/${(v.ms / Math.max(1, v.calls)).toFixed(1)}ms`).join(' | ');
      console.log(
        `Budget ${String(budgetMs).padStart(3)}ms | Search vs Base: ${w}W-${l}L-${t}T (${(wr * 100).toFixed(1)}%) | ` +
        `lat=${avgLat.toFixed(1)}ms (${calls} calls) | sims/s=${simsPerSec.toFixed(0)} | ` +
        `clone=${cloneUs.toFixed(1)}us (${clonePct.toFixed(1)}% time, ${clones} copies) | heap=${maxHeapMB || '?'}MB | wall=${((Date.now() - tStart) / 1000).toFixed(1)}s`
      );
      if (phStr) console.log(`             phases: ${phStr}${hung ? ` | hung=${hung}` : ''}`);
      if (LOG_SEARCH) {
        const allSamples = [];
        for (const r of results) if (r.sLog && r.sLog.length) allSamples.push(...r.sLog);
        if (allSamples.length) {
          fs.mkdirSync(path.dirname(path.resolve(LOG_SEARCH)), { recursive: true });
          fs.appendFileSync(path.resolve(LOG_SEARCH), allSamples.map(x => JSON.stringify(x)).join('\n') + '\n');
          console.log(`             logged ${allSamples.length} search samples -> ${LOG_SEARCH}`);
        }
      }
    }
  } finally {
    await browser.close();
  }
}

run().catch(e => { console.error(e); process.exit(1); });
