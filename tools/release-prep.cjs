#!/usr/bin/env node
// Build the ui and put the result into play/ (the live site). Local only: never commits, never pushes.
//   node tools/release-prep.cjs [--out <dir>] [--allow-weights]
// --out writes somewhere else than play/ (to look first). --allow-weights lets the bot weights in play/ change.
const fs = require('fs'), path = require('path'), os = require('os')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..'), UI = path.join(ROOT, 'ui'), VITE = path.join(UI, 'node_modules', 'vite', 'bin', 'vite.js')
const WEIGHTS = 'legacy/data/rl-weights.js'
const die = msg => { console.error(msg); process.exit(1) }

const args = process.argv.slice(2)
let out = path.join(ROOT, 'play'), allow = false
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--allow-weights') allow = true
  else if (args[i] === '--out' && args[i + 1]) out = path.resolve(args[++i])
  else die('use: node tools/release-prep.cjs [--out <dir>] [--allow-weights]')
}
if (!fs.existsSync(path.join(UI, 'src'))) die('ui/ is missing: check out the ui branch inside this folder first.')
if (!fs.existsSync(VITE)) die('ui/node_modules is missing: run `npm ci` in ' + UI)
// without ui/bot the build would silently take the old training weights in data/
if (!fs.existsSync(path.join(UI, 'bot', 'rl-weights.js'))) die('ui/bot/rl-weights.js is missing: nothing was changed.')

const git = (cwd, ...a) => spawnSync('git', a, { cwd, maxBuffer: 256 * 1024 * 1024 })
const walk = (dir, rel = '') => fs.existsSync(path.join(dir, rel))
  ? fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, rel + e.name + '/') : [rel + e.name])
  : []

for (const [name, dir, paths] of [['main', ROOT, ['.', ':!play']], ['ui', UI, ['.']]]) {
  const s = String(git(dir, 'status', '--porcelain', '--', ...paths).stdout || '').trim()
  if (s) console.log(`note: ${name} has uncommitted changes, and they go into the build:\n${s}`)
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'race-release-'))
const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true })
const built = spawnSync(process.execPath, [VITE, 'build', '--outDir', tmp, '--emptyOutDir', '--logLevel', 'warn'], { cwd: UI, stdio: 'inherit' })
if (built.status !== 0) { cleanup(); die('the build failed: nothing was changed.') }

// compared with what is committed (line endings aside, for Windows checkouts)
const committed = git(ROOT, 'show', 'HEAD:play/' + WEIGHTS)
const text = b => b.toString('utf8').replace(/\r\n/g, '\n')
if (!allow && (committed.status !== 0 || text(committed.stdout) !== text(fs.readFileSync(path.join(tmp, WEIGHTS))))) {
  cleanup()
  die(`the bot weights (ui/bot/rl-weights.js) differ from the committed play/${WEIGHTS}: nothing was changed.\nIf the new bot is meant to ship, run again with --allow-weights.`)
}

const fresh = walk(tmp), have = new Set(fresh)
let added = 0, changed = 0, removed = 0
// the campaign's voice files are named after their lines: clear the ones this build no longer has, so none pile up
for (const f of walk(path.join(out, 'audio', 'campaign'))) {
  if (!have.has('audio/campaign/' + f)) { fs.rmSync(path.join(out, 'audio', 'campaign', f)); removed++ }
}
for (const f of fresh) {
  const to = path.join(out, f), data = fs.readFileSync(path.join(tmp, f))
  if (!fs.existsSync(to)) added++
  else if (!fs.readFileSync(to).equals(data)) changed++
  else continue
  fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data)
}
// old bundles (every build renames them) go; anything else the build no longer makes is only listed
const left = []
for (const f of walk(out)) {
  if (have.has(f)) continue
  if (/^assets\/[^/]+-[\w-]{8}\.(js|css)$/.test(f)) { fs.rmSync(path.join(out, f)); removed++ } else left.push(f)
}
cleanup()
console.log(`${out}: ${added} added, ${changed} changed, ${removed} old bundles and voice files removed.`)
if (left.length) console.log('not made by this build, left in place:\n  ' + left.join('\n  '))
console.log('Nothing was committed or pushed.')
