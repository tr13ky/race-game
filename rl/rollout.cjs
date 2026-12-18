#!/usr/bin/env node
/* Long-lived rollout server: JSON lines on stdin, JSON lines on stdout. See rl/SPEC.md.
   Usage: node rl/rollout.cjs [--workers N] [--chunk G] [--repo DIR] */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

function loadPlaywright() {
  const tries = [path.join(__dirname, 'node_modules', 'playwright')];
  try { tries.push(path.join(require('child_process').execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), 'playwright')); } catch (e) {}
  tries.push('playwright');
  for (const t of tries) { try { return require(t); } catch (e) {} }
  throw new Error('playwright not found. Run: cd rl && npm install && npx playwright install chromium');
}
const { chromium } = loadPlaywright();

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const WORKERS = Math.max(1, +arg('workers', Math.max(1, os.cpus().length - 1)));
const CHUNK = Math.max(1, +arg('chunk', 8));          // games per rollout call (work unit)
const REPO = path.resolve(arg('repo', path.join(__dirname, '..')));
const URL = require('url').pathToFileURL(path.join(REPO, 'index.html')).href;
const TIMEOUT = 120000;

const reply = o => process.stdout.write(JSON.stringify(o) + '\n');
const log = (...a) => process.stderr.write('[rollout] ' + a.join(' ') + '\n');

let browser;
const pages = []; // {page, id}

async function setupPage(page) {
  page.on('pageerror', e => log('pageerror:', String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) log('console.error:', m.text().slice(0, 300)); });
  await page.goto(URL, { waitUntil: 'load' });
  const has = await page.evaluate(() => typeof rlRollout === 'function');
  if (!has) { // index.html does not load rl.js (yet): inject it ourselves
    const w = path.join(REPO, 'data', 'rl-weights.js');
    const hasW = await page.evaluate(() => typeof RL_WEIGHTS !== 'undefined');
    if (!hasW && fs.existsSync(w)) await page.addScriptTag({ path: w });
    await page.addScriptTag({ path: path.join(REPO, 'rl.js') });
  }
  await page.waitForFunction(() => typeof rlRollout === 'function', null, { timeout: 30000 });
}
async function newPage(id) {
  const page = await browser.newPage();
  await setupPage(page);
  return { page, id };
}
async function reloadWorker(w) {
  try { await w.page.close(); } catch (e) {}
  const n = await newPage(w.id); w.page = n.page; w.weights = null;
}
const withTimeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });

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

async function init() {
  const opts = { args: ['--allow-file-access-from-files', '--blink-settings=imagesEnabled=false'] };
  const exe = resolveChrome();
  if (exe) opts.executablePath = exe;
  browser = await chromium.launch(opts);
  const ws = await Promise.all(Array.from({ length: WORKERS }, (_, i) => newPage(i)));
  pages.push(...ws);
  log(`ready: ${WORKERS} workers, chunk ${CHUNK}`);
}

const readJson = p => (p ? fs.readFileSync(p, 'utf8') : null);
async function setWeights(w, wjson, sjson, snapsJson) {
  const sp = snapsJson || [];
  const key = (wjson || '').length + ':' + (sjson || '').length + ':' + sp.map(s => s.length + s.slice(-40)).join('|') + ':' + (wjson || '').slice(-200) + (sjson || '').slice(-200);
  if (w.weights === key) return;
  const ok = await w.page.evaluate(([a, b, arr]) => {
    RL.train = rlLoad(JSON.parse(a));
    RL.snap = b ? rlLoad(JSON.parse(b)) : null;
    RL.snapPool = (arr || []).map(x => rlLoad(JSON.parse(x))).filter(Boolean);
    return !!RL.train && (!b || !!RL.snap);
  }, [wjson, sjson, sp]);
  if (!ok) throw new Error('rlLoad failed (dims mismatch?)');
  w.weights = key;
}

const _CRC32_TBL = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();
function crc32Buf(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = _CRC32_TBL[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function writeFileAtomic(filePath, data) {
  const tmp = filePath + '.tmp.' + process.pid;
  const fd = fs.openSync(tmp, 'w');
  try {
    if (Buffer.isBuffer(data)) fs.writeSync(fd, data, 0, data.length, 0);
    else { const b = Buffer.from(String(data), 'utf8'); fs.writeSync(fd, b, 0, b.length, 0); }
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, filePath);
}

// Run `jobs` (array of fns taking a worker) over the pool with dynamic scheduling.
async function runPool(jobs, prep, onDone) {
  const results = new Array(jobs.length); const failedChunks = [];
  let next = 0; let done = 0; let firstErr = null;
  await Promise.all(pages.map(async w => {
    while (true) {
      const j = next++; if (j >= jobs.length) return;
      let tries = 0;
      while (true) {
        try {
          await prep(w);
          results[j] = await withTimeout(jobs[j](w), TIMEOUT);
          done++;
          if (onDone) onDone(done, jobs.length, j);
          break;
        } catch (e) {
          log(`worker ${w.id} job ${j} failed (try ${tries + 1}): ${e.message}`);
          try { await reloadWorker(w); } catch (e2) { firstErr = firstErr || e2; return; }
          if (++tries >= 2) {
            log(`ERROR: chunk ${j} failed twice and is recorded in failedChunks: ${e.message}`);
            failedChunks.push({ chunk: j, error: String(e && e.message || e) });
            results[j] = null;
            done++;
            if (onDone) onDone(done, jobs.length, j);
            break;
          }
        }
      }
    }
  }));
  if (firstErr && results.every(r => r == null)) throw firstErr;
  results._failedChunks = failedChunks;
  return results;
}

const sumInto = (a, b) => {
  for (const k of Object.keys(b)) {
    if (Array.isArray(b[k])) { a[k] = a[k] || b[k].map(() => 0); b[k].forEach((v, i) => a[k][i] += v); }
    else if (b[k] && typeof b[k] === 'object') { a[k] = a[k] || {}; sumInto(a[k], b[k]); }
    else a[k] = (a[k] || 0) + b[k];
  }
};

async function cmdRollout(m) {
  const wjson = readJson(m.weights), sjson = readJson(m.snap);
  const snapsJson = Array.isArray(m.snaps) ? m.snaps.map(readJson).filter(Boolean) : [];
  const out = path.resolve(m.out); fs.mkdirSync(out, { recursive: true });
  const G = m.games | 0, nchunks = Math.ceil(G / CHUNK);
  const opts = {};
  if (m.mix) opts.mix = m.mix;
  if (m.sizes) opts.sizes = m.sizes;
  if (m.temp != null) opts.temp = m.temp;
  if (m.extraRate != null) opts.extraRate = m.extraRate;
  if (m.genes) opts.genes = m.genes;
  if (Array.isArray(m.snapProbs)) opts.snapProbs = m.snapProbs;
  if (m.searchRate != null) opts.searchRate = m.searchRate;
  if (m.searchBudget != null) opts.searchBudget = m.searchBudget;
  if (m.searchSimBudget != null) opts.searchSimBudget = m.searchSimBudget;
  if (m.searchPhaseBudgets) opts.searchPhaseBudgets = m.searchPhaseBudgets;
  if (m.searchPhaseSimBudgets) opts.searchPhaseSimBudgets = m.searchPhaseSimBudgets;
  if (m.searchWallCapMult != null) opts.searchWallCapMult = m.searchWallCapMult;
  if (m.searchTempEarly != null) opts.searchTempEarly = m.searchTempEarly;
  if (m.searchTempLate != null) opts.searchTempLate = m.searchTempLate;
  if (m.searchTempSwitchRound != null) opts.searchTempSwitchRound = m.searchTempSwitchRound;
  if (m.searchAlgo != null) opts.searchAlgo = m.searchAlgo;
  if (m.searchDepth != null) opts.searchDepth = m.searchDepth;
  if (m.searchRolloutRounds != null) opts.searchRolloutRounds = m.searchRolloutRounds;
  if (m.searchGumbelK != null) opts.searchGumbelK = m.searchGumbelK;
  if (m.searchCVisit != null) opts.searchCVisit = m.searchCVisit;
  if (m.searchCScale != null) opts.searchCScale = m.searchCScale;
  if (m.searchDets != null) opts.searchDets = m.searchDets;
  if (m.searchIters != null) opts.searchIters = m.searchIters;
  if (m.searchPhases) opts.searchPhases = m.searchPhases;
  if (m.logSearch) opts.logSearch = true;
  if (m.logConfidence) opts.logConfidence = true;
  if (m.runName != null) opts.runName = m.runName;
  if (m.cycle != null) opts.cycle = m.cycle;
  if (m.netIter != null) opts.netIter = m.netIter;
  const jobs = Array.from({ length: nchunks }, (_, c) => async w => {
    const g = Math.min(CHUNK, G - c * CHUNK);
    const jobOpts = { ...opts, games: g, workerId: w.id };
    if (Array.isArray(m.seeds)) jobOpts.seeds = m.seeds.slice(c * CHUNK, c * CHUNK + g);
    if (Array.isArray(m.matchups)) jobOpts.matchups = m.matchups.slice(c * CHUNK, c * CHUNK + g);
    const r = await w.page.evaluate(o => rlRollout(o), jobOpts);
    return writeShard(out, c, r);
  });
  let lastHb = Date.now();
  const res = await runPool(jobs, w => setWeights(w, wjson, sjson, snapsJson), (done, total) => {
    const now = Date.now();
    if (now - lastHb >= 5000 || done === total) {
      lastHb = now;
      reply({ progress: true, done, total });
    }
  });
  const stats = {}, shards = [], searchLogs = [], confRecords = [];
  for (const r of res) { if (!r) continue; shards.push(r.name); sumInto(stats, r.stats); if (r.searchLog) searchLogs.push(...r.searchLog); if (r.confRecords) confRecords.push(...r.confRecords); }
  if (m.logSearch && searchLogs.length) {
    writeFileAtomic(path.join(out, 'search-log.jsonl'), searchLogs.map(x => JSON.stringify(x)).join('\n') + '\n');
  }
  const rep = { ok: true, shards, stats, dir: out, searchSamples: searchLogs.length, failedChunks: res._failedChunks || [], requestedGames: G, completedGames: stats.games || 0 };
  if (confRecords.length) rep.confRecords = confRecords;
  reply(rep);
}
const FIELDS = ['S', 'O', 'I', 'OF', 'K', 'LP', 'R', 'T', 'GID', 'SQ', 'GID64', 'CYCLE', 'NETITER', 'SIMS', 'ROOTQ', 'QSTD', 'VPM'];
function writeShard(dir, idx, r) {
  const name = 'shard-' + String(idx).padStart(4, '0');
  const parts = []; const lens = {};
  for (const f of FIELDS) {
    if (!r[f]) continue;
    const b = Buffer.from(r[f], 'base64'); parts.push(b); lens[f] = b.length;
  }
  const binBuf = Buffer.concat(parts);
  writeFileAtomic(path.join(dir, name + '.bin'), binBuf);
  const hdr = { schema_version: r.schema_version || 2, N: r.N, M: r.M, SD: r.SD, AD: r.AD, bin_bytes: binBuf.length, crc32: crc32Buf(binBuf), stats: r.stats, fields: Object.keys(lens).map(f => ({ name: f, bytes: lens[f] })) };
  writeFileAtomic(path.join(dir, name + '.json'), JSON.stringify(hdr));
  return { name, stats: r.stats, searchLog: r.searchLog || null, confRecords: r.confRecords || null };
}

async function cmdEval(m) {
  const wjson = readJson(m.weights), ojson = readJson(m.opp_weights); // opp_weights: evaluate against that net instead of an AI level
  const G = m.games | 0, per = Math.max(2, Math.min(10, Math.ceil(G / (pages.length * 3) / 2) * 2));
  const lc = !!m.logConfidence;
  const jobs = []; for (let left = G; left > 0; left -= per) { const n = Math.min(per, left); jobs.push(async w => w.page.evaluate(([n, lv, t, useOpp, g, og, lc]) => rlEval(n, lv, t, useOpp ? RL.snap : null, g, og, lc), [n, m.level || 'hard', m.temp ?? 0.3, !!ojson, m.gene || null, m.opp_gene || null, lc])); }
  let lastHb = Date.now();
  const res = await runPool(jobs, w => setWeights(w, wjson, ojson), (done, total) => {
    const now = Date.now();
    if (now - lastHb >= 5000 || done === total) { lastHb = now; reply({ progress: true, done, total }); }
  });
  const tot = { w: 0, l: 0, t: 0 }, confRecords = [];
  for (const r of res) { if (!r) continue; tot.w += r.w || 0; tot.l += r.l || 0; tot.t += r.t || 0; if (r.confRecords) confRecords.push(...r.confRecords); }
  if (confRecords.length) tot.confRecords = confRecords;
  reply({ ok: true, failedChunks: res._failedChunks || [], ...tot });
}

async function cmdEvalPairs(m) {
  const wjson = readJson(m.weights), ojson = readJson(m.opp_weights);
  const seeds = Array.isArray(m.seeds) ? m.seeds : [];
  const per = Math.max(2, Math.min(8, Math.ceil(seeds.length / Math.max(1, pages.length * 2))));
  const opt = {
    cand: {
      temp: m.temp ?? 0.0,
      useBestGene: m.use_best_gene !== false,
      gene: m.gene,
      search: !!m.search,
    },
    opp: ojson ? {
      kind: 'net',
      temp: m.opp_temp ?? m.temp ?? 0.0,
      useBestGene: m.opp_use_best_gene !== false,
      gene: m.opp_gene,
      search: !!m.opp_search,
    } : {
      kind: 'scripted',
      level: m.level || 'hard',
    },
    pool: m.pool || 'auto',
    searchCfg: m.searchCfg || null,
  };
  const jobs = [];
  for (let i = 0; i < seeds.length; i += per) {
    const chunkSeeds = seeds.slice(i, i + per);
    jobs.push(async w => w.page.evaluate(([cs, o]) => rlEvalPairs(cs, o), [chunkSeeds, opt]));
  }
  let lastHb = Date.now();
  const res = await runPool(jobs, w => setWeights(w, wjson, ojson), (done, total) => {
    const now = Date.now();
    if (now - lastHb >= 5000 || done === total) { lastHb = now; reply({ progress: true, done, total }); }
  });
  const pairs = [];
  for (const r of res) { if (r && r.pairs) pairs.push(...r.pairs); }
  reply({ ok: true, pairs, failedChunks: res._failedChunks || [] });
}

async function handle(m) {
  try {
    if (m.cmd === 'cards') reply({ ok: true, cards: await pages[0].page.evaluate(() => rlCardList()) });
    else if (m.cmd === 'logits') { // debug/parity: raw rlLogits + rlValue for one decision. opts: [[embRow, a[43]], ...]
      const w = pages[0]; await setWeights(w, readJson(m.weights), null);
      reply({ ok: true, logits: await w.page.evaluate(([s, o]) => rlLogits(RL.train, s, o.map(([k, a]) => ({ id: k ? RL.train.cards[k - 1] : null, a }))), [m.s, m.opts]),
        value: await w.page.evaluate(s => rlValue(RL.train, s), m.s) });
    }
    else if (m.cmd === 'rollout') await cmdRollout(m);
    else if (m.cmd === 'eval') await cmdEval(m);
    else if (m.cmd === 'eval_pairs') await cmdEvalPairs(m);
    else if (m.cmd === 'quit') { await browser.close(); reply({ ok: true }); process.exit(0); }
    else reply({ ok: false, error: 'unknown cmd' });
  } catch (e) { log('error:', e.stack || e); reply({ ok: false, error: String(e.message || e) }); }
}

(async () => {
  await init();
  reply({ ok: true, ready: true, workers: WORKERS });
  let chain = Promise.resolve();
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', line => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch (e) { reply({ ok: false, error: 'bad json' }); return; } chain = chain.then(() => handle(m)); });
  rl.on('close', () => chain.then(async () => { try { await browser.close(); } catch (e) {} process.exit(0); }));
})().catch(e => { log('fatal:', e.stack || e); process.exit(1); });
