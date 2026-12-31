#!/usr/bin/env node
// Build the ui and put the result into play/ (the live site). Local only: never commits, never pushes.
//   node tools/release-prep.cjs [--out <dir>] [--allow-weights] [--players <draft id>]
// --out writes somewhere else than play/ (to look first). --allow-weights lets the bot weights in play/ change.
// --players builds with ui/src/campaign/drafts/<id>.json as the players' campaign instead of rounds.json; neither file
// changes, so pass it on every release for as long as players should get that draft.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..'), UI = path.join(ROOT, 'ui'), VITE = path.join(UI, 'node_modules', 'vite', 'bin', 'vite.js')
const WEIGHTS = 'legacy/data/rl-weights.js'
const die = msg => { console.error(msg); process.exit(1) }

const args = process.argv.slice(2)
let out = path.join(ROOT, 'play'), allow = false, players = null
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--allow-weights') allow = true
  else if (args[i] === '--out' && args[i + 1]) out = path.resolve(args[++i])
  else if (args[i] === '--players' && args[i + 1]) players = args[++i]
  else die('use: node tools/release-prep.cjs [--out <dir>] [--allow-weights] [--players <draft id>]')
}
const draft = players && path.join(UI, 'src', 'campaign', 'drafts', players + '.json')
if (draft && !(/^[a-z0-9-]+$/.test(players) && fs.existsSync(draft))) die(`there is no campaign draft "${players}" in ui/src/campaign/drafts: nothing was changed.`)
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
const built = spawnSync(process.execPath, [VITE, 'build', '--outDir', tmp, '--emptyOutDir', '--logLevel', 'warn'], { cwd: UI, stdio: 'inherit', env: { ...process.env, CAMPAIGN_PLAYERS: players || '' } })
if (built.status !== 0) { cleanup(); die('the build failed: nothing was changed.') }

// compared with what is committed (line endings aside, for Windows checkouts)
const committed = git(ROOT, 'show', 'HEAD:play/' + WEIGHTS)
const text = b => b.toString('utf8').replace(/\r\n/g, '\n')
if (!allow && (committed.status !== 0 || text(committed.stdout) !== text(fs.readFileSync(path.join(tmp, WEIGHTS))))) {
  cleanup()
  die(`the bot weights (ui/bot/rl-weights.js) differ from the committed play/${WEIGHTS}: nothing was changed.\nIf the new bot is meant to ship, run again with --allow-weights.`)
}

// The live site carries only what the players' campaign uses: its recordings, and of the pictures loaded in the editor its
// own (a draft's would give its story away). Recordings and pictures of drafts stay here.
function onlyPlayers(dir) {
  const text = fs.readFileSync(draft || path.join(UI, 'src', 'campaign', 'rounds.json'), 'utf8').replace(/^\uFEFF/, ''), file = JSON.parse(text), data = draft ? file.data : file
  const words = p => (p && typeof p === 'object' ? p.text : p)
  const lines = [...(data.story?.opening || []), 'To be continued.']
  for (const n of Object.values(data.nodes || {})) lines.push(...Object.values(n.lines || {}), ...(n.text || []), ...(n.intro || []))
  for (const r of data.rounds || []) lines.push(...Object.values(r.lines || {}))
  const keys = new Set(lines.map(words).filter(Boolean).map(t => crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 12)))
  const voice = path.join(dir, 'audio', 'campaign'), index = path.join(voice, 'index.json')
  if (fs.existsSync(index)) {
    const listed = JSON.parse(fs.readFileSync(index, 'utf8')), had = listed.keys
    for (const f of fs.readdirSync(voice)) if (/^[0-9a-f]{12}\.mp3$/.test(f) && !keys.has(f.slice(0, 12))) fs.rmSync(path.join(voice, f))
    fs.writeFileSync(index, JSON.stringify({ ...listed, keys: had.filter(k => keys.has(k)) }) + '\n')
    const missing = [...keys].filter(k => !had.includes(k)).length
    if (missing) console.log(`note: ${missing} campaign lines have no recording (tools/campaign-voice.py); the browser's own voice reads them.`)
  }
  const pictures = path.join(dir, 'icons', 'campaign')
  for (const f of walk(pictures)) if (/^[0-9a-f]{16}\.(webp|jpg|png)$/.test(f) && !text.includes('icons/campaign/' + f)) fs.rmSync(path.join(pictures, f))
}
onlyPlayers(tmp)

const fresh = walk(tmp), have = new Set(fresh)
let added = 0, changed = 0, removed = 0
// the campaign's voice files are named after their lines: clear the ones this build no longer has, so none pile up
for (const f of walk(path.join(out, 'audio', 'campaign'))) {
  if (!have.has('audio/campaign/' + f)) { fs.rmSync(path.join(out, 'audio', 'campaign', f)); removed++ }
}
for (const f of walk(path.join(out, 'icons', 'campaign'))) {
  if (/^[0-9a-f]{16}\./.test(f) && !have.has('icons/campaign/' + f)) { fs.rmSync(path.join(out, 'icons', 'campaign', f)); removed++ }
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
  if (/^assets\/[^/]+-[\w-]{8}\.(js|css|webp|woff2)$/.test(f)) { fs.rmSync(path.join(out, f)); removed++ } else left.push(f)
}
cleanup()
console.log(`${out}: ${added} added, ${changed} changed, ${removed} old bundles and voice files removed.`)
if (left.length) console.log('not made by this build, left in place:\n  ' + left.join('\n  '))
console.log(`The players' campaign in this build: ${players ? `drafts/${players}.json` : 'rounds.json'}.`)
console.log('Nothing was committed or pushed.')
