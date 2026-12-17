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

// Run `jobs` (array of fns taking a worker) over the pool with dynamic scheduling.
async function runPool(jobs, prep) {
  const results = new Array(jobs.length); let next = 0; let firstErr = null;
  await Promise.all(pages.map(async w => {
    while (true) {
      const j = next++; if (j >= jobs.length) return;
      let tries = 0;
      while (true) {
        try { await prep(w); results[j] = await withTimeout(jobs[j](w), TIMEOUT); break; }
        catch (e) {
          log(`worker ${w.id} job ${j} failed: ${e.message}`);
          try { await reloadWorker(w); } catch (e2) { firstErr = firstErr || e2; return; }
          if (++tries >= 2) { results[j] = null; break; }
        }
      }
    }
  }));
  if (firstErr && results.every(r => r == null)) throw firstErr;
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
  const jobs = Array.from({ length: nchunks }, (_, c) => async w => {
    const g = Math.min(CHUNK, G - c * CHUNK);
    const r = await w.page.evaluate(o => rlRollout(o), { ...opts, games: g });
    return writeShard(out, c, r);
  });
  const res = await runPool(jobs, w => setWeights(w, wjson, sjson, snapsJson));
  const stats = {}, shards = [];
  for (const r of res) { if (!r) continue; shards.push(r.name); sumInto(stats, r.stats); }
  reply({ ok: true, shards, stats, dir: out });
}
const FIELDS = ['S', 'O', 'I', 'OF', 'K', 'LP', 'R', 'T', 'GID'];
function writeShard(dir, idx, r) {
  const name = 'shard-' + String(idx).padStart(4, '0');
  const parts = []; const lens = {};
  for (const f of FIELDS) { const b = Buffer.from(r[f], 'base64'); parts.push(b); lens[f] = b.length; }
  fs.writeFileSync(path.join(dir, name + '.bin'), Buffer.concat(parts));
  const hdr = { N: r.N, M: r.M, SD: r.SD, AD: r.AD, stats: r.stats, fields: FIELDS.map(f => ({ name: f, bytes: lens[f] })) };
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(hdr));
  return { name, stats: r.stats };
}

async function cmdEval(m) {
  const wjson = readJson(m.weights), ojson = readJson(m.opp_weights); // opp_weights: evaluate against that net instead of an AI level
  const G = m.games | 0, per = Math.max(2, Math.min(10, Math.ceil(G / (pages.length * 3) / 2) * 2));
  const jobs = []; for (let left = G; left > 0; left -= per) { const n = Math.min(per, left); jobs.push(async w => w.page.evaluate(([n, lv, t, useOpp, g, og]) => rlEval(n, lv, t, useOpp ? RL.snap : null, g, og), [n, m.level || 'hard', m.temp ?? 0.3, !!ojson, m.gene || null, m.opp_gene || null])); }
  const res = await runPool(jobs, w => setWeights(w, wjson, ojson));
  const tot = { w: 0, l: 0, t: 0 }; for (const r of res) if (r) sumInto(tot, r);
  reply({ ok: true, ...tot });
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
