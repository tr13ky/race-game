import { defineConfig } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')          // the game repo (read-only)
const STATIC_DIRS = ['cards', 'icons', 'audio'] // served at the site root so legacy relative paths work
const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css' }

const MANIFEST = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'core-manifest.json'), 'utf8'))

// The shared game code lives in the repo root (core.js + the scripts listed in core-manifest.json), read at request time
// so the rules, cards and bots never drift from this UI. The legacy markup and CSS now belong to ui/src (legacy-markup.html,
// legacy.css) and are bundled by main.js.
function legacyFile(url) {
  const m = MANIFEST()
  switch (url) {
    case 'core.js': return [fs.readFileSync(path.join(ROOT, m.core), 'utf8'), 'text/javascript']
    case 'manifest.json': return [JSON.stringify({ scripts: m.scripts }), 'application/json']
    case 'bridge.js': return [fs.readFileSync(path.join(HERE, 'src', 'bridge.js'), 'utf8'), 'text/javascript']
  }
  // the champion bot ships with the UI (ui/bot), so the training run's own data/rl-weights.js is never touched
  if (url === 'data/rl-weights.js' && fs.existsSync(path.join(HERE, 'bot', 'rl-weights.js'))) return [fs.readFileSync(path.join(HERE, 'bot', 'rl-weights.js'), 'utf8'), 'text/javascript']
  if (m.scripts.includes(url)) return [fs.readFileSync(path.join(ROOT, url), 'utf8'), 'text/javascript']
  return null
}

function safeJoin(base, rel) {
  const full = path.resolve(base, rel)
  return full.startsWith(base + path.sep) ? full : null
}

function legacyPlugin() {
  let outDir = 'dist'
  return {
    name: 'race-legacy',
    configResolved(cfg) { outDir = path.resolve(cfg.root, cfg.build.outDir) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url || '').split('?')[0])
        let m = url.match(/^\/legacy\/(.+)$/)
        if (m) {
          const f = legacyFile(m[1])
          if (!f) { res.statusCode = 404; return res.end('not found') }
          res.setHeader('Content-Type', f[1] + '; charset=utf-8'); res.setHeader('Cache-Control', 'no-store')
          return res.end(f[0])
        }
        m = url.match(/^\/(cards|icons|audio)\/(.+)$/)
        if (m) {
          const full = safeJoin(path.join(ROOT, m[1]), m[2])
          if (full && fs.existsSync(full) && fs.statSync(full).isFile()) {
            res.setHeader('Content-Type', MIME[path.extname(full).toLowerCase()] || 'application/octet-stream')
            return fs.createReadStream(full).pipe(res)
          }
          res.statusCode = 404; return res.end('not found')
        }
        next()
      })
    },
    closeBundle() {
      const ld = path.join(outDir, 'legacy'); fs.mkdirSync(ld, { recursive: true })
      const p = MANIFEST()
      for (const n of ['core.js', 'manifest.json', 'bridge.js']) fs.writeFileSync(path.join(ld, n), legacyFile(n)[0])
      for (const s of p.scripts) { fs.mkdirSync(path.dirname(path.join(ld, s)), { recursive: true }); fs.writeFileSync(path.join(ld, s), legacyFile(s)[0]) }
      for (const d of STATIC_DIRS) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(outDir, d), { recursive: true })
    },
  }
}

// Dev server only: the campaign editor's "Save to game files". It takes a POST from this computer and this page only,
// checks it, and writes one file: src/campaign/rounds.json.
const ROUNDS = path.join(HERE, 'src', 'campaign', 'rounds.json')
const LOCAL = ['127.0.0.1', '::1', '::ffff:127.0.0.1']
const SAVE_LIMIT = 512 * 1024

function campaignSavePlugin() {
  return {
    name: 'race-campaign-save',
    apply: 'serve',
    // writing the file must not reload the page the editor is open in (a reload still gets the new rounds)
    hotUpdate({ file }) { if (path.resolve(file) === ROUNDS) return [] },
    configureServer(server) {
      server.middlewares.use('/__campaign/save', (req, res) => {
        const answer = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)) }
        const host = req.headers.host || ''
        if (req.method !== 'POST') return answer(405, { error: 'POST only' })
        if (!LOCAL.includes(req.socket.remoteAddress) || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return answer(403, { error: 'only from this computer' })
        if (req.headers.origin !== `http://${host}` && req.headers.origin !== `https://${host}`) return answer(403, { error: 'only from the game page itself' })
        if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return answer(415, { error: 'JSON only' })
        const parts = []
        let size = 0
        req.on('data', c => { size += c.length; if (size <= SAVE_LIMIT) parts.push(c) })
        req.on('end', async () => {
          if (size > SAVE_LIMIT) return answer(413, { error: 'the file is too large' })
          try {
            const D = await server.ssrLoadModule('/src/campaign/data.js')
            const data = D.importJson(Buffer.concat(parts).toString('utf8'))
            const CARDS = D.parseCards(fs.readFileSync(path.join(ROOT, MANIFEST().core), 'utf8'))
            const bad = D.validate(data, CARDS).find(p => p.level === 'error')
            if (bad) return answer(422, { error: (bad.round === null ? '' : `round ${bad.round + 1}: `) + bad.msg })
            fs.writeFileSync(ROUNDS + '.tmp', D.exportJson(data))
            fs.renameSync(ROUNDS + '.tmp', ROUNDS)
            answer(200, { ok: true })
          } catch (e) { answer(400, { error: e.message }) }
        })
      })
    },
  }
}

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },   // see src/loader.js
  plugins: [legacyPlugin(), campaignSavePlugin()],
  server: { fs: { allow: ['..'] }, host: '127.0.0.1' },
  build: { chunkSizeWarningLimit: 1500 },
})
