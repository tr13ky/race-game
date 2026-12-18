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

(async () => {
  const repo = path.resolve(__dirname, '..', '..');
  const seeds = JSON.parse(fs.readFileSync(path.join(repo, 'rl', 'eval', 'seeds', 'eval-A.json'), 'utf8')).slice(0, 20);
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

    const res = await page.evaluate(async (seedList) => {
      const results = [];
      for (let i = 0; i < seedList.length; i++) {
        const s = seedList[i];
        const useSearch = i >= 10; // 10 seeds net-only vs TRUMP, 10 seeds sim-budget search vs DESANTIS
        const runOnce = () => {
          const s0 = _rlMakeSeat({ kind: 'net', net: RL.train, temp: 0.3, useBestGene: true, search: useSearch });
          const s1 = _rlMakeSeat({ kind: 'scripted', level: useSearch ? 'overthrow' : 'hard' });
          return rlPlaySeeded([s0, s1], s, {
            pool: 'auto',
            searchCfg: useSearch ? { enabled: true, simBudget: 32, numDeterminizations: 4, itersPerDet: 8, maxRolloutDepth: 0 } : { enabled: false },
          });
        };
        const a = await runOnce();
        const b = await runOnce();
        results.push({
          seed: s,
          mode: useSearch ? 'search32' : 'net-only',
          byteIdenticalLog: a.log === b.log && a.log.length > 0,
          sameOutcome: a.winner === b.winner && a.rounds === b.rounds && JSON.stringify(a.vps) === JSON.stringify(b.vps),
          logLen: a.log.length,
        });
      }
      // Also verify stream independence: Game A (B0 vs TRUMP) and Game B (TRUMP vs B0) on seed 0 start from identical Turn 1 setup
      const gA = await rlPlaySeeded([
        _rlMakeSeat({ kind: 'net', net: RL.train, temp: 0.0, useBestGene: true, search: false }),
        _rlMakeSeat({ kind: 'scripted', level: 'hard' }),
      ], seedList[0], { pool: 'auto' });
      const gB = await rlPlaySeeded([
        _rlMakeSeat({ kind: 'scripted', level: 'hard' }),
        _rlMakeSeat({ kind: 'net', net: RL.train, temp: 0.0, useBestGene: true, search: false }),
      ], seedList[0], { pool: 'auto' });
      const setupLinesA = gA.log.split('\n').slice(0, 2).join('\n');
      const setupLinesB = gB.log.split('\n').slice(0, 2).join('\n');
      return { results, pairSetupIdentical: setupLinesA === setupLinesB, setupLinesA };
    }, seeds);

    if (pageErrors.length) throw new Error('Page errors: ' + pageErrors.join('; '));
    const failed = res.results.filter(r => !r.byteIdenticalLog || !r.sameOutcome);
    console.log(`Determinism test: ${res.results.length - failed.length}/${res.results.length} byte-identical logs (10 net-only, 10 search32) | pairSetupIdentical=${res.pairSetupIdentical}`);
    if (failed.length || !res.pairSetupIdentical) {
      console.error('Failures:', JSON.stringify(failed));
      process.exit(1);
    }
    console.log('DETERMINISM TEST PASSED');
  } finally {
    await browser.close();
  }
})();
