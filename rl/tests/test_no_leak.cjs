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
  if (process.env.RACE_CHROME) return process.env.RACE_CHROME;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find(p => fs.existsSync(p)) || undefined;
}

const WITH_SEARCH = process.argv.includes('--with-search');
const TARGET_SAMPLES = +(process.argv.find(a => a.startsWith('--n='))?.split('=')[1] || 200);

(async () => {
  const repo = path.resolve(__dirname, '..', '..');
  const seeds = JSON.parse(fs.readFileSync(path.join(repo, 'rl', 'eval', 'seeds', 'eval-A.json'), 'utf8'));
  const b0Json = fs.readFileSync(path.join(repo, 'rl', 'eval', 'panel_weights', 'B0-champ-02454.json'), 'utf8');

  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveChrome(),
    args: ['--allow-file-access-from-files', '--blink-settings=imagesEnabled=false'],
  });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    await page.goto(url.pathToFileURL(path.join(repo, 'index.html')).href, { waitUntil: 'load' });
    await page.evaluate(wj => { RL.train = rlLoad(JSON.parse(wj)); }, b0Json);

    const out = await page.evaluate(async ({ seedList, targetN, withSearch }) => {
      const obsUnseenList = (q, obsIdx) => {
        const out = [];
        const seeAll = typeof seesHidden === 'function' && seesHidden(obsIdx);
        const hiddenFromObs = (c, isTop, isCls) => {
          if (!c) return false;
          if (typeof canSee === 'function' && canSee(c, obsIdx)) return false;
          if (seeAll && (isTop || isCls)) return false;
          if (c.__publicTop != null) return false;
          if (c.__knownTop != null && c.__knownTopBy === obsIdx) return false;
          return true;
        };
        for (let i = 0; i < q.hand.length; i++) if (hiddenFromObs(q.hand[i], false, false)) out.push({ arr: q.hand, idx: i, zone: 'hand' });
        for (let i = 0; i < q.deck.length; i++) if (hiddenFromObs(q.deck[i], i === q.deck.length - 1, false)) out.push({ arr: q.deck, idx: i, zone: 'deck' });
        for (let i = 0; i < q.classified.length; i++) if (hiddenFromObs(q.classified[i], false, true)) out.push({ arr: q.classified, idx: i, zone: 'classified' });
        return out;
      };

      let checked = 0, netLeaks = 0, searchLeaks = 0, maxLogitDiff = 0;
      const sampleLogs = [];
      const _origRlPick = rlPick;
      const hookPick = function(p, type, opts) {
        if (checked < targetN && p && opts && opts.length > 1 && !(typeof _ismInSearch !== 'undefined' && _ismInSearch)) {
          const q = G.players.find(x => x !== p);
          const slots = q ? obsUnseenList(q, p.idx) : [];
          // Prefer swapping two slots from different zones (or different card IDs) so the swap is non-trivial.
          let a = null, b = null;
          for (let i = 0; i < slots.length && !b; i++) {
            for (let j = i + 1; j < slots.length; j++) {
              const ca = slots[i].arr[slots[i].idx], cb = slots[j].arr[slots[j].idx];
              if (ca.id !== cb.id && slots[i].zone !== slots[j].zone) { a = slots[i]; b = slots[j]; break; }
            }
          }
          if (!b) {
            for (let i = 0; i < slots.length && !b; i++) {
              for (let j = i + 1; j < slots.length; j++) {
                const ca = slots[i].arr[slots[i].idx], cb = slots[j].arr[slots[j].idx];
                if (ca.id !== cb.id) { a = slots[i]; b = slots[j]; break; }
              }
            }
          }
          if (a && b) {
            checked++;
            const net = (p.ai && p.ai.net) || RL.train;
            const gene = p.ai && p.ai.gene;
            const evalLogits = () => {
              const s = rlState(p);
              const z = rlLogits(net, s, opts);
              if (gene && typeof _rlGeneAdjust === 'function') _rlGeneAdjust(p, type, opts, z, gene, s, net);
              return z;
            };
            const z1 = evalLogits();
            let s1 = null;
            if (withSearch && typeof ismctsPick === 'function' && ['lay', 'buy', 'vote'].includes(type)) {
              const rngSaved = _rlRng;
              const probeSeed = 900001 + checked;
              _rlRng = _rlMakeRngState(probeSeed);
              RL_SEARCH.enabled = true; RL_SEARCH.simBudget = 32; RL_SEARCH.numDeterminizations = 4; RL_SEARCH.itersPerDet = 8; RL_SEARCH.maxRolloutDepth = 0;
              const c1 = _rlWithStream(_rlRng.agent[p.idx], () => _runISMCTS(type, p, opts, _computePriors(type, p, opts, net, gene), net));
              const v1 = RL_SEARCH.lastVisits ? RL_SEARCH.lastVisits.slice() : [];
              s1 = { c: c1, v: v1 };
              _rlRng = rngSaved;
            }
            // Swap the two hidden opponent cards!
            const tmp = a.arr[a.idx];
            a.arr[a.idx] = b.arr[b.idx];
            b.arr[b.idx] = tmp;

            const z2 = evalLogits();
            let diff = 0;
            for (let i = 0; i < z1.length; i++) diff = Math.max(diff, Math.abs(z1[i] - z2[i]));
            if (diff > maxLogitDiff) maxLogitDiff = diff;
            if (diff > 1e-9) netLeaks++;

            if (withSearch && s1) {
              const rngSaved = _rlRng;
              const probeSeed = 900001 + checked;
              _rlRng = _rlMakeRngState(probeSeed);
              RL_SEARCH.enabled = true; RL_SEARCH.simBudget = 32; RL_SEARCH.numDeterminizations = 4; RL_SEARCH.itersPerDet = 8; RL_SEARCH.maxRolloutDepth = 0;
              const c2 = _rlWithStream(_rlRng.agent[p.idx], () => _runISMCTS(type, p, opts, _computePriors(type, p, opts, net, gene), net));
              const v2 = RL_SEARCH.lastVisits ? RL_SEARCH.lastVisits.slice() : [];
              _rlRng = rngSaved;
              if (c1Diff(s1.c, c2) || JSON.stringify(s1.v) !== JSON.stringify(v2)) {
                searchLeaks++;
                if (sampleLogs.length < 3) sampleLogs.push({ type, zA: a.zone, zB: b.zone, c1: s1.c, c2, v1: s1.v, v2 });
              }
            }
            // Swap back so the game continues undisturbed.
            const tmp2 = a.arr[a.idx];
            a.arr[a.idx] = b.arr[b.idx];
            b.arr[b.idx] = tmp2;
          }
        }
        return _origRlPick(p, type, opts);
      };
      function c1Diff(a, b) { return a !== b; }

      rlPick = hookPick;
      try {
        for (let si = 0; si < seedList.length && checked < targetN; si++) {
          const s0 = _rlMakeSeat({ kind: 'net', net: RL.train, temp: 0.3, useBestGene: true, search: false });
          const s1 = _rlMakeSeat({ kind: 'net', net: RL.train, temp: 0.3, useBestGene: true, search: false });
          await rlPlaySeeded([s0, s1], seedList[si], { pool: 'auto', searchCfg: { enabled: false } });
        }
      } finally {
        rlPick = _origRlPick;
      }
      return { checked, netLeaks, searchLeaks, maxLogitDiff, sampleLogs };
    }, { seedList: seeds, targetN: TARGET_SAMPLES, withSearch: WITH_SEARCH });

    if (pageErrors.length) throw new Error('Page errors: ' + pageErrors.join('; '));
    console.log(`Leak test: sampled=${out.checked}/${TARGET_SAMPLES} | net_leaks=${out.netLeaks} (maxLogitDiff=${out.maxLogitDiff.toExponential(2)})${WITH_SEARCH ? ` | search_leaks=${out.searchLeaks}` : ''}`);
    if (out.checked < TARGET_SAMPLES || out.netLeaks > 0) {
      console.error('NO-LEAK TEST FAILED (net-only)');
      process.exit(1);
    }
    if (WITH_SEARCH && out.searchLeaks > 0) {
      console.error('NO-LEAK TEST FAILED WITH SEARCH (expected until Phase 5):', JSON.stringify(out.sampleLogs));
      process.exit(2);
    }
    console.log('NO-LEAK TEST PASSED');
  } finally {
    await browser.close();
  }
})();
