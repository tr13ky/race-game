#!/usr/bin/env node
// Run the tests. Needs the ui branch checked out at ui/ (with `npm ci` done there) and Playwright.
//   node tools/check.cjs                 quick: rule tests, card tests, ui build (~30 s)
//   node tools/check.cjs --ui            small visual / menu change: ui build + start a game in headless Chromium, one screenshot
//   node tools/check.cjs --full          everything            [--jobs N] [--random] [--no-peer]
//   node tools/check.cjs --only a,b      just these (names: --list), e.g. to rerun what failed
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), net = require('net')
const { spawn, spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..'), UI = path.join(ROOT, 'ui'), WIN = process.platform === 'win32'
const VITE = path.join(UI, 'node_modules', 'vite', 'bin', 'vite.js')
const args = process.argv.slice(2)
const flag = n => args.includes('--' + n)
const val = n => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : undefined }
const die = msg => { console.error(msg); process.exit(2) }

// ---------------------------------------------------------------- the --ui smoke page (runs as its own process)
async function smoke(dist, png) {
  const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.wav': 'audio/wav' }
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dist, p)
    if (p === '/favicon.ico') { r.statusCode = 204; return r.end() }
    if (!f.startsWith(dist) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
    r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const { chromium } = require(path.join(ROOT, 'cardtests', 'pw.cjs'))
  // the bundled Chromium, or the installed Chrome when Playwright's own download is missing
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }))
  const errors = []
  try {
    const pg = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    pg.on('pageerror', e => errors.push(String(e.stack || e)))
    pg.on('console', m => { if (m.type() === 'error') errors.push(m.text() + ' ' + (m.location().url || '')) })
    try {
      await pg.goto(`http://127.0.0.1:${server.address().port}/`)
      await pg.waitForFunction(() => window.__ready, null, { timeout: 30000 })
      await pg.click('#ui-start', { timeout: 10000 })
      await pg.waitForFunction(() => window.RACE && RACE.G && RACE.G.round >= 1 && RACE.G.ui && RACE.G.ui.mode !== 'idle', null, { timeout: 30000 })
      await pg.waitForTimeout(2000)
    } catch (e) { errors.push('the game did not start: ' + e.message) }
    await pg.screenshot({ path: png })
  } finally { await browser.close(); server.close() }
  if (errors.length) { console.log(errors.join('\n')); console.log('screenshot: ' + png); process.exit(1) }
  console.log('screenshot: ' + png)
}

// ---------------------------------------------------------------- running one step
const running = new Set()
function killTree(child) {
  try {
    if (WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGKILL')
  } catch (e) { /* already gone */ }
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { running.forEach(killTree); process.exit(130) })

function start(argv, cwd, onData) {
  const child = spawn(process.execPath, argv, { cwd, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] })
  running.add(child)
  child.stdout.on('data', onData); child.stderr.on('data', onData)
  child.done = new Promise(res => {
    child.on('error', e => { onData(String(e)); running.delete(child); res(1) })
    child.on('close', code => { running.delete(child); res(code === null ? 1 : code) })
  })
  return child
}

const portFree = port => new Promise(res => {
  const s = net.createServer().once('error', () => res(0)).listen(port, '127.0.0.1', function () { const p = this.address().port; s.close(() => res(p)) })
})
// a vite dev server for the tests that need one: port 5193 if free, any free port otherwise
async function devServer(onData) {
  const port = await portFree(5193) || await portFree(0)
  const child = start([VITE, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], UI, onData)
  const url = `http://127.0.0.1:${port}/`
  for (let n = 0; n < 150; n++) {
    if (await new Promise(res => http.get(url, r => { r.resume(); res(r.statusCode === 200) }).on('error', () => res(false)))) return { url, stop: () => { killTree(child); return child.done } }
    await new Promise(r => setTimeout(r, 200))
  }
  killTree(child); throw new Error('the dev server did not start')
}

// ---------------------------------------------------------------- the steps
function steps(dist, png) {
  const main = f => path.join('tests', f), ui = f => path.join('tests', f), tool = f => path.join('tools', 'puzzle', f)
  const list = []
  const add = (name, argv, o = {}) => list.push({ name, argv, cwd: ROOT, minutes: 30, ...o })
  add('build', [VITE, 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: UI, quick: true })
  add('cleanup-discard', [main('cleanup-discard.cjs'), '.'], { quick: true })
  add('grifter-notkilled', [main('grifter-notkilled.cjs'), '.'], { quick: true })
  add('popbonus', [main('popbonus.cjs'), '.'], { quick: true })
  add('policies', [main('policies.cjs'), '.'], { quick: true })
  add('collection', [ui('collection.cjs')], { cwd: UI, quick: true })
  // run.cjs exits 0 when a card case fails, so its summary line decides (it also runs fixes-a and fixes-e)
  add('cards', [path.join('cardtests', 'run.cjs'), '.'], { quick: true, ok: out => /^cards: .* fail 0 /m.test(out) })
  add('campaign', [path.join('cardtests', 'campaign.cjs'), '.'], { quick: true })
  add('election-rules', [path.join('cardtests', 'election-rules.cjs'), '.'], { quick: true })
  add('campaign-data', [ui('campaign-data.cjs')], { cwd: UI, quick: true })
  add('campaign-story', [ui('campaign-story.cjs')], { cwd: UI, quick: true })
  add('smoke', [__filename, '--smoke', dist, png], { dist: true, ui: true })
  // the rest runs only with --full / --only; longest first, so the slots stay busy
  add('puzzle-real', [ui('puzzle-real.cjs'), dist], { cwd: UI, dist: true })
  add('online', [main('online.cjs'), '--dist', dist, ...(flag('no-peer') ? ['--no-peer'] : [])], { dist: true })
  add('shop-take', [ui('shop-take.cjs'), dist], { cwd: UI, dist: true })
  add('puzzle', [ui('puzzle.cjs'), dist], { cwd: UI, dist: true })
  add('puzzle-custom', [ui('puzzle-custom.cjs'), dist], { cwd: UI, dist: true })
  add('packs', [ui('packs.cjs'), dist], { cwd: UI, dist: true })
  add('seatguard', [ui('seatguard.cjs')], { cwd: UI, server: true })
  add('puzzle-guard', [ui('puzzle-guard.cjs'), dist], { cwd: UI, dist: true })
  add('votepanel', [ui('votepanel.cjs'), dist], { cwd: UI, dist: true })
  add('campaign-ui', [ui('campaign.cjs'), dist], { cwd: UI, dist: true })
  add('campaign-branch', [ui('campaign-branch.cjs'), dist], { cwd: UI, dist: true })
  add('campaign-editor', [ui('campaign-editor.cjs')], { cwd: UI })
  add('load-retry', [main('load-retry.cjs'), dist], { dist: true })
  add('puzzle-cancel', [tool('cancel.cjs')], { cwd: UI })
  add('puzzle-verify', [tool('verify.cjs')], { cwd: UI })
  add('puzzle-roundtrip', [ui('puzzle-roundtrip.cjs')], { cwd: UI })
  add('puzzle-data', [ui('puzzle-data.cjs')], { cwd: UI })
  // Firestore rules: needs Java 21+ and the tools named at the top of ui/tests/puzzle-rules.cjs
  const fb = process.env.FBTOOLS || path.join(os.tmpdir(), 'fbtools')
  const firebase = path.join(fb, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js')
  add('puzzle-rules', [firebase, 'emulators:exec', '--config', 'database/firebase.json', '--project', 'demo-race', '--only', 'auth,firestore', 'node tests/puzzle-rules.cjs'],
    { cwd: UI, skip: fs.existsSync(firebase) ? null : 'Firebase test tools not installed (see the top of ui/tests/puzzle-rules.cjs)' })
  add('puzzle-random', [ui('puzzle-random.cjs'), dist], { cwd: UI, dist: true, minutes: 240, optional: true })
  return list
}

async function runStep(step, logDir) {
  const log = path.join(logDir, step.name + '.log'), fd = fs.openSync(log, 'w')
  let out = '', server, code = 1, timedOut = false
  const onData = d => { out += d; fs.writeSync(fd, String(d)) }
  const t0 = Date.now()
  try {
    let argv = step.argv
    if (step.server) { server = await devServer(onData); argv = [...argv, server.url] }
    const child = start(argv, step.cwd, onData)
    const timer = setTimeout(() => { timedOut = true; killTree(child) }, step.minutes * 60000)
    code = await child.done; clearTimeout(timer)
  } catch (e) { onData(String(e.stack || e)) }
  if (server) await server.stop()
  fs.closeSync(fd)
  const ok = code === 0 && !timedOut && (!step.ok || step.ok(out))
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step.name.padEnd(18)} ${((Date.now() - t0) / 1000).toFixed(1).padStart(7)}s${timedOut ? `  (stopped after ${step.minutes} min)` : ''}`)
  if (!ok) {
    const lines = out.split(/\r?\n/).filter(Boolean), tail = lines.slice(-20)
    const named = lines.slice(0, -20).filter(l => /^\s*FAIL/.test(l)).slice(0, 15)
    console.log([...named, ...(named.length ? ['...'] : []), ...tail].map(l => '      | ' + l.slice(0, 300)).join('\n'))
    console.log('      full log: ' + log)
  } else if (step.name === 'smoke') console.log('      ' + (out.match(/screenshot: .*/) || [''])[0])
  return ok
}

async function pool(list, jobs, logDir, failed) {
  const queue = [...list]
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) { const s = queue.shift(); if (!await runStep(s, logDir)) failed.push(s.name) }
  }))
}

async function main() {
  if (args[0] === '--smoke') return smoke(path.resolve(args[1]), path.resolve(args[2]))
  const known = ['--ui', '--full', '--only', '--jobs', '--random', '--no-peer', '--list']
  const bad = args.filter((a, i) => !known.includes(a) && !['--only', '--jobs'].includes(args[i - 1]))
  if (bad.length) die('unknown option: ' + bad.join(' ') + '\nuse: node tools/check.cjs [--ui | --full | --only a,b] [--jobs N] [--random] [--no-peer] [--list]')
  if (flag('list')) return console.log(steps('<dist>', '<png>').map(s => s.name).join('\n'))

  if (!fs.existsSync(path.join(UI, 'src'))) die('ui/ is missing: the ui branch must be checked out inside this folder.\n  git worktree add ui ui      (or: git clone -b ui <repo url> ui)')
  if (!fs.existsSync(VITE)) die('ui/node_modules is missing: run `npm ci` in ' + UI)
  try { require(path.join(ROOT, 'cardtests', 'pw.cjs')) } catch (e) { die('Playwright is missing: install it (npm i -g playwright, or in rl/), then `npx playwright install chromium`.\n' + e.message.split('\n')[0]) }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'race-check-')), dist = path.join(tmp, 'dist'), png = path.join(tmp, 'smoke.png')
  const all = steps(dist, png)
  let picked, jobs
  const cpus = os.cpus().length
  if (val('only') !== undefined || flag('only')) {
    const names = String(val('only') || '').split(',').filter(Boolean)
    const unknown = names.filter(n => !all.some(s => s.name === n))
    if (!names.length || unknown.length) die('unknown step: ' + unknown.join(', ') + '\nsteps: ' + all.map(s => s.name).join(', '))
    picked = all.filter(s => names.includes(s.name))
    if (picked.some(s => s.dist) && !picked.some(s => s.name === 'build')) picked.unshift(all[0])
  } else if (flag('full')) picked = all.filter(s => !s.optional || flag('random'))
  else if (flag('ui')) picked = all.filter(s => s.name === 'build' || s.ui)
  else picked = all.filter(s => s.quick)
  // the browser tests mostly wait, but too many at once makes their timeouts fire
  // (so --only, the way to rerun failures, takes them one at a time)
  const light = picked.every(s => s.quick)
  jobs = Math.floor(+val('jobs')) || (light ? picked.length : flag('full') ? Math.max(1, Math.min(4, Math.floor(cpus * 0.75))) : 1)

  const t0 = Date.now(), failed = []
  const skipped = picked.filter(s => s.skip)
  picked = picked.filter(s => !s.skip)
  // tests that load the build wait for it
  const build = picked.find(s => s.name === 'build'), needBuild = picked.some(s => s.dist)
  if (needBuild) {
    if (!await runStep(build, tmp)) failed.push('build')
    const rest = picked.filter(s => s !== build)
    if (failed.length) { rest.filter(s => s.dist).forEach(s => skipped.push({ name: s.name, skip: 'the build failed' })) }
    await pool(failed.length ? rest.filter(s => !s.dist) : rest, jobs, tmp, failed)
  } else await pool(picked, jobs, tmp, failed)

  for (const s of skipped) console.log(`SKIP  ${s.name.padEnd(18)} ${s.skip}`)
  if (flag('full')) console.log('Not part of --full: ' + (flag('random') ? '' : 'puzzle-random (add --random, about 90 min), ') + 'tests/coverage.cjs (reads a folder outside this repo), the compare tools in tests/, rl/.')
  fs.rmSync(dist, { recursive: true, force: true })
  console.log(`\n${failed.length ? 'FAILED: ' + failed.join(', ') : 'all passed'}  (${((Date.now() - t0) / 1000).toFixed(0)}s, ${jobs} at a time; logs in ${tmp})`)
  if (failed.length) console.log('rerun: node tools/check.cjs --only ' + failed.join(',') + (jobs > 1 && !light ? '   (runs them one at a time: browser tests can time out when run together)' : ''))
  process.exitCode = failed.length ? 1 : 0
}
main().catch(e => { console.error(e); process.exit(1) })
